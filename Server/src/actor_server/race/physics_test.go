package race

import (
	"mixture/proto/mutual_pb/pb"
	"testing"
)

func TestBoostRecovery(t *testing.T) {
	for _, release := range []bool{false, true} {
		p := &player{Rider: &pb.Rider{Energy: 1}, input: &pb.C2SRace{Fire: true}, charge: 14}
		r := room{members: []*player{p}}
		for i := 1; i <= 10; i++ {
			p.lastInput = i
			r.step(i)
		}
		if p.Speed != 123 {
			t.Fatal("expected full thrust", p.Speed)
		}
		fuel := p.Energy
		p.input.Fire = !release
		for i := 11; i <= 32; i++ {
			prev := p.Speed
			p.lastInput = i
			r.step(i)
			if prev < p.Speed || prev-p.Speed > 3.2 {
				t.Fatal("abrupt transition", i, prev, p.Speed)
			}
		}
		if p.Speed != 86 || p.Thrust != 0 || release && p.Energy != fuel || !release && p.Energy != 0 {
			t.Fatal(p.Rider)
		}
	}
}

func TestFullRace(t *testing.T) {
	r := &room{members: []*player{{Rider: &pb.Rider{Id: "a"}}, {Rider: &pb.Rider{Id: "b"}}}}
	r.countdown(-90)
	for tick := 1; tick <= 90*hz; tick++ {
		for _, p := range r.members[:2] {
			p.input = &pb.C2SRace{Fire: true}
			p.lastInput = tick
		}
		r.step(tick)
		for _, p := range r.members {
			if p.Energy < 0 || p.Energy > 3 {
				t.Fatal("invalid energy")
			}
		}
	}
	var prev uint32
	for _, p := range r.standings() {
		if p.Finish < 60000 || p.Finish > 90000 || p.Finish < prev || p.Distance != finish {
			t.Fatal(p)
		}
		prev = p.Finish
	}
}
func TestWake(t *testing.T) {
	a := &player{Rider: &pb.Rider{Id: "a", Distance: 50, Energy: 1}, input: &pb.C2SRace{Fire: true}}
	b := &player{Rider: &pb.Rider{Id: "b", Distance: 44}}
	r := room{members: []*player{a, b}}
	for i := 1; i <= 14; i++ {
		a.lastInput = i
		r.step(i)
	}
	if a.Boost || len(r.wakes) > 0 {
		t.Fatal("early boost")
	}
	r.step(15)
	if !a.Boost || len(r.wakes) != 1 || a.Energy >= 1 {
		t.Fatal("missing wake")
	}
	a.input = nil
	r.step(16)
	r.step(17)
	if b.Energy != .5 || !r.wakes[0].taken["b"] || a.Boost {
		t.Fatal("wake or release failed")
	}
	for i := 18; i <= 39; i++ {
		r.step(i)
	}
	if len(r.wakes) != 0 || b.Energy != .5 {
		t.Fatal("wake expiry")
	}
}
func TestGates(t *testing.T) {
	for _, tc := range []struct {
		x, energy float32
		slow      int
	}{{-.41, .75, 0}, {.64, 1.75, 0}, {-.21, .5, 0}, {.77, 1.5, 0}, {0, 0, 24}} {
		p := &player{Rider: &pb.Rider{Distance: 199, X: tc.x}}
		r := room{members: []*player{p}}
		r.step(1)
		if p.Energy != tc.energy || p.slow != tc.slow {
			t.Fatal(tc, p)
		}
	}
}

func TestGateRim(t *testing.T) {
	r := room{}
	wide, height, small := r.center(1)
	for _, tc := range []struct {
		name               string
		x, y, radius, gain float32
	}{
		{"wide", wide, height, wideRadius, rules.Gates.Wide.Energy},
		{"small", small, -height, smallRadius, rules.Gates.Small.Energy},
	} {
		t.Run(tc.name, func(t *testing.T) {
			for _, offset := range []float32{gateMargin - .05, gateMargin + .05} {
				p := &player{Rider: &pb.Rider{Distance: interval - 1, X: tc.x, Y: tc.y + (tc.radius+offset)/flightY}}
				r.members = []*player{p}
				r.step(1)
				if offset < gateMargin {
					if p.Energy != tc.gain || p.PerfectCount != 0 || p.slow != 0 {
						t.Fatalf("rim contact should earn a normal hit: %v", p.Rider)
					}
				} else if p.Energy != 0 || p.slow == 0 {
					t.Fatalf("flight outside the outer rim should miss: %v", p.Rider)
				}
			}
		})
	}
}

func TestSteeringStopsAndReverses(t *testing.T) {
	for _, speed := range []float32{lateralSpeed, verticalSpeed} {
		position, velocity := steerAxis(0, speed, -speed, 0)
		if position >= 0 || velocity >= 0 {
			t.Fatal("reversing should change direction on the next tick", position, velocity)
		}
		position, velocity = 0, speed
		for range 5 {
			position, velocity = steerAxis(position, velocity, 0, 0)
		}
		if velocity > .01 || position > .03 {
			t.Fatal("neutral input should stop without visible drift", position, velocity)
		}
		position, velocity = steerAxis(.99, speed, speed, 0)
		if position != 1 || velocity != 0 {
			t.Fatal("outward velocity should clear at the flight limit", position, velocity)
		}
	}
}

func TestQuick(t *testing.T) {
	g := game{rooms: map[string]*room{}, sessions: map[uint32]*player{}, store: &storage{}, send: func(uint32, *pb.S2CRace) {}}
	for i := uint32(1); i <= 5; i++ {
		g.sessions[i] = &player{sid: i, Rider: &pb.Rider{Online: true}}
		g.command(i, &pb.C2SRace{Op: "quick"})
	}
	full, solo := g.sessions[1].room, g.sessions[5].room
	if full == solo || full.phase != "countdown" || solo.phase != "matching" {
		t.Fatal("incorrect matchmaking")
	}
	for i := 0; i < 10*hz-1; i++ {
		g.advance()
	}
	if len(solo.members) != 1 {
		t.Fatal("early fill")
	}
	g.advance()
	if len(solo.members) != 4 || !solo.members[3].Bot || solo.phase != "countdown" {
		t.Fatal("missing bots")
	}
}
