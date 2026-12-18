package race

import (
	"mixture/proto/mutual_pb/pb"
	"testing"
)

func TestRoomTracks(t *testing.T) {
	var snapshots = map[uint32]*pb.S2CRace{}
	g := game{rooms: map[string]*room{}, sessions: map[uint32]*player{}, store: &storage{}, send: func(id uint32, m *pb.S2CRace) { snapshots[id] = m }}
	a, b := &player{sid: 1, Rider: &pb.Rider{Id: "a", Online: true}}, &player{sid: 2, Rider: &pb.Rider{Id: "b", Online: true}}
	g.sessions[1] = a
	g.sessions[2] = b
	g.command(1, &pb.C2SRace{Op: "create"})
	r := a.room
	g.command(2, &pb.C2SRace{Op: "join", Room: r.code})
	g.command(2, &pb.C2SRace{Op: "ready"})
	choose := func(s, id uint32) { g.command(s, &pb.C2SRace{Op: "track", Track: id}) }
	choose(2, 3)
	choose(1, trackCount)
	if r.track != 0 || !b.Ready {
		t.Fatal("guest or invalid track changed room")
	}
	choose(1, 4)
	if b.Ready || snapshots[1].Track != 4 || snapshots[2].Track != 4 {
		t.Fatal("track sync or ready reset")
	}
	g.command(1, &pb.C2SRace{Op: "start"})
	if r.phase != "waiting" {
		t.Fatal("changed map without ready")
	}
	g.command(2, &pb.C2SRace{Op: "ready"})
	g.command(1, &pb.C2SRace{Op: "start"})
	choose(1, 1)
	if r.phase != "countdown" || r.track != 4 {
		t.Fatal("track not locked")
	}
	r.phase = "result"
	g.command(1, &pb.C2SRace{Op: "again"})
	g.command(2, &pb.C2SRace{Op: "again"})
	if a.room != b.room || a.room.track != 4 {
		t.Fatal("rematch lost map")
	}
	g.command(1, &pb.C2SRace{Op: "leave"})
	choose(2, 2)
	if b.room.track != 2 {
		t.Fatal("new host cannot select")
	}
	g.command(2, &pb.C2SRace{Op: "leave"})
	g.command(1, &pb.C2SRace{Op: "quick", Track: 90})
	g.command(2, &pb.C2SRace{Op: "quick"})
	if a.room != b.room || a.room.track >= trackCount {
		t.Fatal("invalid quick track")
	}
	id := a.room.track
	choose(1, (id+1)%trackCount)
	if a.room.track != id {
		t.Fatal("quick match track changed")
	}
}
func TestAllCourses(t *testing.T) {
	for id := uint32(0); id < trackCount; id++ {
		r := room{track: id, mode: "private", members: []*player{{Rider: &pb.Rider{Id: "a", Bot: true}}}}
		r.countdown(-90)
		for i := 1; i <= 36; i++ {
			x, y, z := r.center(i)
			if id == 0 {
				sign := float32(1)
				if i%2 == 0 {
					sign = -1
				}
				if x != -.41*sign || y != .32*float32(i%3-1) || z != .64*sign {
					t.Fatal("classic changed", i)
				}
			}
		}
		for i := 1; i <= 3600; i++ {
			r.step(i)
		}
		for _, p := range r.members {
			if p.Finish == 0 {
				t.Fatal("unfinished", id, p.Id)
			}
		}
	}
}
