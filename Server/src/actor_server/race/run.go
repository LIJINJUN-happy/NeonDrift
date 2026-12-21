package race

import (
	"encoding/binary"
	"encoding/json"
	"google.golang.org/protobuf/proto"
	"log"
	"mixture/proto/mutual_pb/pb"
	common "mixture/src/common/server_common"
	gate "mixture/src/gateway_server"
	"net/http"
	"os"
	"sync"
	"time"
)

func send(sid uint32, msg *pb.S2CRace) {
	data, err := proto.Marshal(msg)
	if err != nil || len(data) > int(gate.MaxPacketBodySize)-6 {
		return
	}
	ptr := gate.DistributeDataPool.Get().(*[]byte)
	b := (*ptr)[:6+len(data)]
	binary.BigEndian.PutUint32(b, sid)
	binary.BigEndian.PutUint16(b[4:], gate.ProtocolDistributeInfo.ProtoNameMap["S2CRace"])
	copy(b[6:], data)
	*ptr = b
	gate.SafeSendToGateClient(ptr, sid, "S2CRace", false)
}
func Run() {
	rules = loadRules()
	loadTracks()
	loadFormats()
	g := &game{loaded: make(chan loadedReplay, 512), rooms: map[string]*room{}, players: map[string]*player{}, sessions: map[uint32]*player{}, store: startStore(), send: send}
	var wg sync.WaitGroup
	common.ServicePrt = &common.ServerInfo{ServerName: "actorSer", ServerId: 1}
	server := &http.Server{Addr: os.Getenv("NEON_ADDR"), ReadHeaderTimeout: 5 * time.Second}
	if server.Addr == "" {
		server.Addr = ":17860"
	}
	type event struct {
		sid uint32
		c   *pb.C2SRace
	}
	events := make(chan event, 4096)
	mod := common.CreateMod("race", 4096, func() error { return nil }, func() error { return server.Close() }, &wg)
	mod.RegisterProtoHandleCaller("C2SRace", func(data []byte, _ int, sid uint32) {
		c := new(pb.C2SRace)
		if len(data) <= 512 && proto.Unmarshal(data, c) == nil && c.Op != "disconnect" {
			events <- event{sid, c}
		}
	})
	mod.RegisterProtoHandleCaller("RaceClosed", func(_ []byte, _ int, sid uint32) { events <- event{sid, &pb.C2SRace{Op: "disconnect"}} })
	route := func(data []byte, sid uint32) {
		ptr := common.ReceivePacketBufPool.Get().(*[]byte)
		*ptr = append((*ptr)[:0], data...)
		common.TranspondProtoPack(ptr, "C2SRace", 1, sid)
	}
	closeSession := func(sid uint32) {
		ptr := common.ReceivePacketBufPool.Get().(*[]byte)
		*ptr = (*ptr)[:6]
		common.TranspondProtoPack(ptr, "RaceClosed", 1, sid)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/formats.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(tuning)
	})
	mux.HandleFunc("/flight.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(map[string]float64{
			"hz": hz, "lap": lap, "finish": finish, "interval": interval,
			"xRange": flightX, "yRange": flightY,
			"lateralSpeed": lateralSpeed, "verticalSpeed": verticalSpeed, "boostSteering": boostSteering,
			"steerResponse": steerResponse, "brakeResponse": brakeResponse, "reverseResponse": reverseResponse,
			"wideRadius": wideRadius, "smallRadius": smallRadius, "gateMargin": gateMargin,
		})
	})
	mux.HandleFunc("/balance.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(rules)
	})
	mux.HandleFunc("/tracks.json", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		json.NewEncoder(w).Encode(tracks)
	})
	mux.Handle("/ws", gate.LocalActor(route, closeSession))
	mux.HandleFunc("/race.proto", func(w http.ResponseWriter, r *http.Request) {
		http.ServeFile(w, r, "proto/mutual_pb/pb_src/race.proto")
	})
	mux.Handle("/", http.FileServer(http.Dir("../Client")))
	server.Handler = mux
	go func() {
		ticker := time.NewTicker(time.Second / hz)
		defer ticker.Stop()
		for {
			select {
			case result := <-g.loaded:
				g.acceptReplay(result)
			case e := <-events:
				g.command(e.sid, e.c)
			case <-ticker.C:
				g.advance()
			}
		}
	}()
	log.Println("Neon Drift", server.Addr)
	if err := server.ListenAndServe(); err != http.ErrServerClosed {
		log.Fatal(err)
	}
}
