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
	switch c.Op {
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
				if next == nil || next.phase != "waiting" || len(next.members) >= 4 {
					next = g.create("private")
					next.track = r.track
					r.next = next.code
				}
				g.join(p, next)
			} else {
				g.command(s, &pb.C2SRace{Op: r.mode, Track: r.track})
			}
		}
		return
	}
	switch c.Op {
	case "join":
		r = g.rooms[c.Room]
		if r == nil || r.code != c.Room || r.mode != "private" || r.phase != "waiting" || len(r.members) >= 4 {
			g.fail(s, "房间不存在、已满或已开赛")
			return
		}
	case "quick":
		for _, q := range g.rooms {
			if q.phase == "matching" && len(q.members) < 4 {
				r = q
				break
			}
		}
		if r == nil {
			r = g.create("quick")
			r.phase = "matching"
			r.track = drawTrack()
		}
	case "practice":
		if c.Track >= trackCount {
			g.fail(s, "未知赛道")
			return
		}
		r = g.create("practice")
		r.track = c.Track
	case "create":
		r = g.create("private")
	default:
		return
	}
	g.join(p, r)
	if r.mode == "practice" || r.mode == "quick" && len(r.members) == 4 {
		r.countdown(g.tick)
	}
}
func (g *game) create(mode string) *room {
	for {
		n, _ := rand.Int(rand.Reader, big.NewInt(900000))
		code := fmt.Sprint(n.Int64() + 100000)
		if g.rooms[code] == nil {
			r := &room{code: code, mode: mode, phase: "waiting", start: g.tick}
			g.rooms[code] = r
			return r
		}
	}
}
func (g *game) join(p *player, r *room) {
	p.room = r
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
	for j, m := range r.members {
		if m == p {
			r.members = append(r.members[:j], r.members[j+1:]...)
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
	if r.mode != "practice" {
		var used [characterCount]bool
		for _, m := range r.members {
			used[m.Character] = true
		}
		for len(r.members) < 4 {
			i := len(r.members)
			skin := i
			for used[skin] {
				skin = (skin + 1) % characterCount
			}
			used[skin] = true
			r.members = append(r.members, &player{Rider: &pb.Rider{Id: fmt.Sprint("bot", i), Name: []string{"", "彗星", "极光", "光锥"}[i], Bot: true, Online: true, Character: uint32(skin)}})
		}
	}
	for i, m := range r.members {
		m.Rider = &pb.Rider{Id: m.Id, Name: m.Name, Bot: m.Bot, Online: m.Online, Ready: true, Energy: 3, Slot: uint32(i), Character: m.Character}
		if r.mode != "practice" {
			m.X = float32(i)*.38 - .57
		}
		m.input = nil
		m.slow = 0
		m.charge = 0
		m.skill = ability{}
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
			}
		case "race":
			r.step(g.tick)
			done := true
			for _, p := range r.members {
				if p.Finish == 0 {
					done = false
				}
			}
			if done {
				r.phase = "result"
				for _, rider := range r.standings() {
					r.results = append(r.results, proto.Clone(rider).(*pb.Rider))
				}
				r.start = g.tick
				if r.mode != "practice" {
					g.store.save(r.results, r.track)
				}
			}
		}
		if g.tick%2 == 0 && (r.phase == "race" || g.tick%6 == 0) {
			for _, p := range r.members {
				g.snapshot(p)
			}
		}
	}
}
