package race

import (
	"fmt"
	"google.golang.org/protobuf/proto"
	"mixture/proto/mutual_pb/pb"
	"testing"
)

func grid(k string) *room {
	r := &room{kind: k, mode: "private", members: []*player{{sid: 1, Rider: &pb.Rider{Id: "pilot", Name: "测试", Online: true}}}}
	if k == timeTrial || k == endurance {
		r.mode = "practice"
	}
	r.countdown(-3 * hz)
	return r
}
func TestStartWindow(t *testing.T) {
	for _, tc := range []struct {
		left int
		want string
	}{{22, "hot"}, {18, "perfect"}, {13, "perfect"}, {9, "perfect"}, {8, "normal"}} {
		r := grid(standard)
		p := r.members[0]
		r.commands(p, &pb.C2SRace{Op: "input", Fire: true}, -tc.left)
		r.launch(0)
		if (p.buff.launch > 0) != (tc.want == "perfect") || (p.slow > 0) != (tc.want == "hot") {
			t.Fatal(tc)
		}
	}
}
func TestForkAndContact(t *testing.T) {
	r := grid(items)
	p := r.members[0]
	for _, test := range []struct {
		distance, x float32
		lane        int32
	}{{260, -.7, -1}, {260, 0, 0}, {260, .7, 1}, {1460, .7, -1}} {
		p.X = test.x
		p.Distance = test.distance + 1
		r.crossings(p, 1, test.distance-1, p.X, 0)
		if p.Lane != test.lane {
			t.Fatal("fork", test)
		}
		p.Distance = test.distance + 301
		r.crossings(p, 1, p.Distance-2, p.X, 0)
		if p.Lane != 0 {
			t.Fatal("merge")
		}
	}
	p.X = 0
	p.Distance = 51
	r.crossings(p, 1, 46, 0, 0)
	if p.Item == "" {
		t.Fatal("box")
	}
	r.track = 1
	f := r.feature(0, 1, 0)
	p.Distance = 101
	p.X = (f.X + f.Width + 1) / flightX
	r.crossings(p, 1, 98, p.X, 0)
	if p.Near != 1 || p.Armor != 3 {
		t.Fatal("graze", p.Rider)
	}
	p.X = f.X / flightX
	r.crossings(p, 1, 98, p.X, 0)
	if p.Armor != 2 || p.Streak != 0 {
		t.Fatal("collision")
	}
	p.buff.shield = 20
	p.crash(2)
	if p.Armor != 2 || p.buff.shield != 0 {
		t.Fatal("shield")
	}
}
func TestPowerAndItems(t *testing.T) {
	for id := uint32(0); id < 5; id++ {
		r := grid(items)
		p := r.members[0]
		p.Character = id
		p.Meter = 100
		p.buff.ult = true
		r.step(1)
		if p.UltMs == 0 || !p.Spent || p.Meter != 0 {
			t.Fatal(id, p.Rider)
		}
		p.buff.ultimate = 0
		p.earn(100)
		p.buff.ult = true
		r.step(2)
		if p.UltMs != 0 {
			t.Fatal("ultimate repeated")
		}
	}
	for _, item := range loot {
		r := grid(items)
		p, q := r.members[0], r.members[1]
		q.room = r
		p.Item = item
		p.buff.use = true
		p.Energy = 0
		q.Distance = 5
		r.startPowers(p, 1)
		r.act(p, 1)
		if p.Item != "" {
			t.Fatal(item)
		}
		switch item {
		case "mine":
			if len(r.mines) != 1 {
				t.Fatal(item)
			}
		case "missile":
			if len(r.missiles) != 1 {
				t.Fatal("missile lock")
			}
			r.incoming(1 + hz)
			if q.skill.shock == 0 {
				t.Fatal(item)
			}
		case "shield":
			if p.buff.shield == 0 {
				t.Fatal(item)
			}
		case "emp":
			if q.buff.emp == 0 {
				t.Fatal(item)
			}
		case "battery":
			if p.Energy != 3 {
				t.Fatal(item)
			}
		case "portal":
			if p.buff.warp == 0 {
				t.Fatal(item)
			}
		case "cloak":
			if !p.immune() {
				t.Fatal(item)
			}
		case "magnet":
			if p.buff.magnet == 0 {
				t.Fatal(item)
			}
		}
	}
}
func TestTeamsAndSurvival(t *testing.T) {
	r := grid(teams)
	p, q := r.members[0], r.members[2]
	q.Energy = 0
	p.buff.share = true
	r.act(p, 1)
	if p.Energy != 2 || q.Energy != 1 {
		t.Fatal("transfer")
	}
	r.shockwave(p)
	if q.skill.shock != 0 || r.members[1].skill.shock == 0 {
		t.Fatal("friendly fire")
	}
	for i, m := range r.members {
		m.Finish = uint32(100 + i)
		m.Distance = finish
	}
	if !r.resolve(1) || p.Points+q.Points != 7 {
		t.Fatal("team score")
	}
	r = grid(endurance)
	p = r.members[0]
	p.Distance = finish + 5
	r.step(1)
	if r.resolve(1) || p.Finish > 0 {
		t.Fatal("survival stopped at lap 3")
	}
	for i := 0; i < 3; i++ {
		p.buff.hit = 0
		p.crash(i * hz)
	}
	if !r.resolve(200) {
		t.Fatal("no survival result")
	}
}
func TestCutAndPacketSize(t *testing.T) {
	r := grid(knockout)
	r.phase = "race"
	if len(r.members) != 8 {
		t.Fatal("grid size")
	}
	for i, p := range r.members {
		p.Name = "零一二三四五六七八九十百"
		p.Id = fmt.Sprintf("%024d", i)
	}
	for tick := 1; tick <= 7*hz*tuning.CutSeconds; tick++ {
		r.step(tick)
		if tick%2 == 0 {
			s := &pb.S2CRace{Phase: "race", Room: "123456", Host: r.members[0].Id, Id: r.members[0].Id, Riders: r.standings()}
			r.extras(s, r.members[0], tick)
			for _, w := range r.wakes {
				s.Wakes = append(s.Wakes, w.Wake)
			}
			if proto.Size(s) > 4000 {
				t.Fatal("oversize packet", proto.Size(s))
			}
		}
		if r.resolve(tick) != (tick == 7*hz*tuning.CutSeconds) {
			t.Fatal(tick)
		}
	}
	for i, p := range r.standings() {
		if i > 0 && p.Out != uint32(i+1) {
			t.Fatal(i, p)
		}
	}
}
func TestGhostRecording(t *testing.T) {
	for i := uint32(0); i < 5; i++ {
		g := guide(i)
		if g.Time == 0 || g.sample(0).Distance != 0 || g.sample(6000).Finish != g.Time {
			t.Fatal(i)
		}
		for j := 1; j < len(g.Frames); j++ {
			if g.Frames[j].D < g.Frames[j-1].D {
				t.Fatal("reverse playback")
			}
		}
	}
}
func TestHostPair(t *testing.T) {
	g := game{rooms: map[string]*room{}, sessions: map[uint32]*player{}, store: &storage{}, send: func(uint32, *pb.S2CRace) {}}
	r := g.create("private")
	r.kind = teams
	for i := uint32(1); i <= 2; i++ {
		p := &player{Rider: &pb.Rider{Id: fmt.Sprint(i), Online: true}, sid: i}
		g.sessions[i] = p
		g.join(p, r)
	}
	g.command(2, &pb.C2SRace{Op: "ready"})
	g.command(1, &pb.C2SRace{Op: "mate", Rival: "2"})
	if g.sessions[2].Ready || !allied(g.sessions[1], g.sessions[2]) {
		t.Fatal("pair not updated")
	}
	r.countdown(0)
	if r.members[1].Team != 1 || r.members[2].Team != 2 || r.members[3].Team != 2 {
		t.Fatal("unbalanced pair")
	}
}
func TestModeQueues(t *testing.T) {
	g := game{rooms: map[string]*room{}, sessions: map[uint32]*player{}}
	for i, k := range []string{items, standard, knockout, teams, items} {
		s := uint32(i + 1)
		g.sessions[s] = &player{sid: s, Rider: &pb.Rider{Id: fmt.Sprint(i)}}
		g.command(s, &pb.C2SRace{Op: "quick", Kind: k})
	}
	if len(g.rooms) != 4 || g.sessions[1].room != g.sessions[5].room {
		t.Fatal("mixed queues")
	}
}
