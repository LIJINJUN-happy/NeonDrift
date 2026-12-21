package race

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"google.golang.org/protobuf/proto"
	"math"
	"math/big"
	"mixture/proto/mutual_pb/pb"
	"strings"
	"unicode"
	"unicode/utf8"
)

const characterCount = 5

type game struct {
	loaded   chan loadedReplay
	tick     int
	rooms    map[string]*room
	players  map[string]*player
	sessions map[uint32]*player
	store    *storage
	send     func(uint32, *pb.S2CRace)
}

func (g *game) login(s uint32, c *pb.C2SRace) {
	name := strings.TrimSpace(c.Name)
	token, err := hex.DecodeString(c.Token)
	if err != nil || len(token) != 16 || name == "" || utf8.RuneCountInString(name) > 12 || strings.IndexFunc(name, unicode.IsControl) >= 0 {
		g.fail(s, "请输入 1～12 个字符的昵称")
		return
	}
	id := fmt.Sprintf("%x", sha256.Sum256(token))[:24]
	p := g.players[id]
	if p == nil {
		p = &player{Rider: &pb.Rider{Id: id, Name: name}}
		g.players[id] = p
	}
	if p.sid != 0 && p.sid != s {
		g.fail(s, "该飞行员已在线，请使用新标签页")
		return
	}
	if p.room == nil {
		p.Name = name
		if c.Character < characterCount {
			p.Character = c.Character
		}
	}
	p.loading = false
	p.Online = true
	p.sid = s
	p.input = nil
	p.Seq = 0
	g.sessions[s] = p
	g.store.profile(id, p.Name, p.Character)
	g.snapshot(p)
}
func (g *game) fail(s uint32, msg string) { g.send(s, &pb.S2CRace{Error: msg}) }
func (g *game) command(s uint32, c *pb.C2SRace) {
	p := g.sessions[s]
	if p == nil {
		if c.Op == "login" {
			g.login(s, c)
		}
		return
	}
	r := p.room
	if r != nil && r.commands(p, c, g.tick) {
		return
	}
	if r != nil && p.Out != 0 && (c.Op == "input" || c.Op == "skill") {
		return
	}
	switch c.Op {
	case "survivalBoard", "ghostBoard":
		if r == nil && c.Track < trackCount {
			g.store.specialBoard(s, c.Op, c.Track, c.Name)
		}
		return
	case "mate":
		if r == nil || r.kind != teams || r.mode != "private" || r.phase != "waiting" || r.members[0] != p {
			return
		}
		found := c.Rival == ""
		for _, q := range r.members[1:] {
			if q.Id == c.Rival {
				found = true
			}
		}
		if !found || r.mate == c.Rival {
			return
		}
		r.mate = c.Rival
		for i, m := range r.members {
			m.Team = r.team(i)
			m.Ready = i == 0
		}
		for _, m := range r.members {
			g.snapshot(m)
		}
		return
	case "track":
		if r == nil || r.phase != "waiting" || r.mode != "private" || r.members[0] != p || c.Track >= trackCount {
			g.fail(s, "仅房主可在等待时选择有效赛道")
			return
		}
		if r.track != c.Track {
			r.track = c.Track
			for _, m := range r.members[1:] {
				m.Ready = false
			}
			for _, m := range r.members {
				g.snapshot(m)
			}
		}
		return
	case "select":
		if r != nil || c.Character >= characterCount {
			g.fail(s, "请在大厅选择有效的飞行员")
			return
		}
		p.Character = c.Character
		g.store.profile(p.Id, p.Name, p.Character)
		g.snapshot(p)
		return
	case "skill":
		if r != nil && r.phase == "race" && p.Finish == 0 && p.Charges > 0 && p.skill.active == 0 && !p.skill.request && !math.IsNaN(float64(c.X)) && !math.IsNaN(float64(c.Y)) {
			p.skill.request = true
			p.skill.x = clamp(c.X)
			p.skill.y = clamp(c.Y)
		}
		return
	case "disconnect":
		p.skill.request = false
		delete(g.sessions, s)
		p.sid = 0
		p.lost = g.tick
		p.Online = false
		p.input = nil
		return
	case "ping":
		g.snapshot(p)
		return
	case "leave":
		p.loading = false
		g.leave(p)
		g.snapshot(p)
		return
	case "input":
		if r != nil && r.phase == "race" && !math.IsNaN(float64(c.X)) && !math.IsNaN(float64(c.Y)) && (p.input == nil || c.Seq > p.input.Seq) {
			p.input = c
			p.lastInput = g.tick
		}
		return
	case "board", "history":
		if r == nil {
			g.store.query(s, p.Id, c.Op)
		}
		return
	}
	if r != nil {
		switch {
		case c.Op == "ready" && r.phase == "waiting":
			p.Ready = !p.Ready
		case c.Op == "start" && r.phase == "waiting" && r.members[0] == p:
			for _, m := range r.members[1:] {
				if !m.Ready || !m.Online {
					g.fail(s, "请等待队友准备")
					return
				}
			}
			r.countdown(g.tick)
		case c.Op == "again" && r.phase == "result":
			g.leave(p)
			if r.mode == "private" {
				next := g.rooms[r.next]
				if next == nil || next.phase != "waiting" || len(next.members) >= next.capacity() {
					next = g.create("private")
					next.track = r.track
					next.kind = r.kind
					r.next = next.code
				}
				g.join(p, next)
			} else {
				g.command(s, &pb.C2SRace{Op: r.mode, Track: r.track, Kind: r.kind, Rival: r.rival})
			}
		}
		return
	}
	kind := c.Kind
	if kind == "" {
		kind = standard
	}
	soloKind := kind == standard || kind == endurance || kind == timeTrial
	if (c.Op == "practice" && !soloKind) || ((c.Op == "quick" || c.Op == "create") && !validKind(kind)) {
		g.fail(s, "无效赛制")
		return
	}
	switch c.Op {
	case "join":
		r = g.rooms[c.Room]
		if r == nil || r.code != c.Room || r.mode != "private" || r.phase != "waiting" || len(r.members) >= r.capacity() {
			g.fail(s, "房间不存在、已满或已开赛")
			return
		}
	case "quick":
		for _, q := range g.rooms {
			if q.phase == "matching" && q.kind == kind && len(q.members) < q.capacity() {
				r = q
				break
			}
		}
		if r == nil {
			r = g.create("quick")
			r.kind = kind
			r.phase = "matching"
			r.track = drawTrack()
		}
	case "practice":
		if c.Track >= trackCount {
			g.fail(s, "未知赛道")
			return
		}
		if kind == timeTrial && c.Rival != "guide" {
			if !p.loading {
				p.loading = true
				g.loadReplay(p, c)
			}
			return
		}
		r = g.create("practice")
		r.kind = kind
		if kind == timeTrial {
			r.rival = "guide"
			r.replay = guide(c.Track)
		}
		r.track = c.Track
	case "create":
		r = g.create("private")
		r.kind = kind
	default:
		return
	}
	g.join(p, r)
	if r.mode == "practice" || r.mode == "quick" && len(r.members) == r.capacity() {
		r.countdown(g.tick)
	}
}
func (g *game) create(mode string) *room {
	for {
		n, _ := rand.Int(rand.Reader, big.NewInt(900000))
		code := fmt.Sprint(n.Int64() + 100000)
		if g.rooms[code] == nil {
			r := &room{kind: standard, code: code, mode: mode, phase: "waiting", start: g.tick}
			g.rooms[code] = r
			return r
		}
	}
}
func (g *game) join(p *player, r *room) {
	p.room = r
	p.loading = false
	p.Rider = &pb.Rider{Id: p.Id, Name: p.Name, Character: p.Character, Online: p.Online, Team: r.team(len(r.members))}
	p.trace = nil
	p.Ready = r.mode != "private" || len(r.members) == 0
	p.Distance = 0
	p.Finish = 0
	p.Slot = uint32(len(r.members))
	r.members = append(r.members, p)
}
func (g *game) leave(p *player) {
	r := p.room
	if r == nil {
		return
	}
	p.room = nil
	if p.Id == r.mate || r.members[0] == p {
		r.mate = ""
	}
	p.trace = nil
	for j, m := range r.members {
		if m == p {
			if (r.kind == teams || r.kind == knockout) && (r.phase == "countdown" || r.phase == "race") {
				copyRider := proto.Clone(p.Rider).(*pb.Rider)
				copyRider.Bot = true
				copyRider.Online = true
				copyRider.Name = "替补" + fmt.Sprint(p.Slot+1)
				bot := *p
				bot.Rider = copyRider
				bot.sid = 0
				bot.room = r
				bot.input = nil
				r.members[j] = &bot
			} else {
				r.members = append(r.members[:j], r.members[j+1:]...)
			}
			break
		}
	}
	humans := 0
	for i, m := range r.members {
		if !m.Bot {
			humans++
		}
		if r.phase == "waiting" || r.phase == "matching" {
			m.Slot = uint32(i)
			m.Team = r.team(i)
			if i == 0 && r.mode == "private" {
				m.Ready = true
			}
		}
	}
	if humans == 0 {
		delete(g.rooms, r.code)
	}
}
func (r *room) countdown(t int) {
	r.phase = "countdown"
	r.start = t + 3*hz
	r.cutAt = tuning.CutSeconds * hz
	if r.mode != "practice" {
		var used [characterCount]bool
		for _, m := range r.members {
			used[m.Character] = true
		}
		for len(r.members) < r.capacity() {
			i := len(r.members)
			skin := i % characterCount
			for attempts := 0; attempts < characterCount && used[skin]; attempts++ {
				skin = (skin + 1) % characterCount
			}
			used[skin] = true
			r.members = append(r.members, &player{Rider: &pb.Rider{Id: fmt.Sprint("bot", i), Name: []string{"", "彗星", "极光", "光锥", "飞羽", "流光", "流岚", "星辰"}[i], Bot: true, Online: true, Character: uint32(skin)}})
		}
	}
	for i, m := range r.members {
		m.Rider = &pb.Rider{Id: m.Id, Name: m.Name, Bot: m.Bot, Online: m.Online, Ready: true, Team: r.team(i), Armor: uint32(tuning.Shields), Kind: r.kind, Energy: 3, Slot: uint32(i), Character: m.Character}
		if r.mode != "practice" {
			m.X = (float32(i) - float32(r.capacity()-1)/2) * 1.52 / float32(r.capacity())
		}
		m.input = nil
		m.slow = 0
		m.charge = 0
		m.skill = ability{}
		m.buff = powers{}
		m.trace = nil
		if !m.Bot && (r.kind == standard || r.kind == timeTrial) {
			m.record(0)
		}
		m.Charges = m.capacity()
	}
}
func (g *game) snapshot(p *player) {
	if p.sid == 0 {
		return
	}
	out := &pb.S2CRace{Id: p.Id, Phase: "lobby", Persistent: g.store.online.Load(), Character: p.Character}
	if r := p.room; r != nil {
		out.Room = r.code
		out.Track = r.track
		out.Mode = r.mode
		out.Phase = r.phase
		out.Host = r.members[0].Id
		t := g.tick - r.start
		if r.phase == "matching" {
			t = 10*hz - t
		}
		if r.phase == "countdown" {
			t = -t
		}
		out.Ms = uint32(max(0, t) * 1000 / hz)
		r.extras(out, p, t)
		if r.phase == "result" {
			out.Riders = r.results
		} else {
			out.Riders = r.standings()
		}
		for _, w := range r.wakes {
			out.Wakes = append(out.Wakes, w.Wake)
		}
	}
	g.send(p.sid, out)
}
func (g *game) advance() {
	g.tick++
	for id, p := range g.players {
		if p.sid == 0 && g.tick-p.lost > hz*30 {
			g.leave(p)
			delete(g.players, id)
		}
	}
	for _, r := range g.rooms {
		switch r.phase {
		case "matching":
			if g.tick-r.start >= 10*hz {
				r.countdown(g.tick)
			}
		case "countdown":
			if g.tick >= r.start {
				r.phase = "race"
				r.launch(g.tick)
			}
		case "race":
			r.step(g.tick)
			done := r.resolve(g.tick)
			if done {
				r.phase = "result"
				for _, rider := range r.standings() {
					r.results = append(r.results, proto.Clone(rider).(*pb.Rider))
				}
				r.start = g.tick
				r.finishGame(g)
			}
		}
		if g.tick%2 == 0 && (r.phase == "race" || r.phase == "countdown" || g.tick%6 == 0) {
			for _, p := range r.members {
				g.snapshot(p)
			}
		}
	}
}
