package race

import (
	"fmt"
	"math"
	"math/rand"
	"mixture/proto/mutual_pb/pb"
	"testing"
)

func init() { rules = loadRules(); loadTracks(); loadFormats() }

func solo(id uint32) (*room, *player) {
	p := &player{Rider: &pb.Rider{Id: "a", Character: id, Online: true}, sid: 1}
	r := &room{mode: "practice", members: []*player{p}}
	p.room = r
	r.countdown(-90)
	r.phase = "race"
	return r, p
}
func TestAbilities(t *testing.T) {
	for id := uint32(0); id < characterCount; id++ {
		r, p := solo(id)
		g := game{sessions: map[uint32]*player{1: p}}
		p.Energy = 3
		p.Distance = 0
		p.X = -.41
		if id == pulse {
			p.Energy = 1
		}
		cast := func() { g.command(1, &pb.C2SRace{Op: "skill", X: 1}) }
		cast()
		cast()
		r.step(1)
		if p.Casts != 1 || p.ActiveMs == 0 || p.CooldownMs == 0 {
			t.Fatal(p.Rider)
		}
		cd, dur := rules.timing(id)
		for i := 2; i <= dur; i++ {
			if p.Distance >= 200 {
				p.X = .41
			}
			cast()
			r.step(i)
		}
		if p.Casts != 1 {
			t.Fatal("duplicate cast", id)
		}
		want := float32(dur) * 86 / hz
		switch id {
		case ember:
			want = rules.Ember.Speed * float32(dur) / hz
			if p.Energy != 3 {
				t.Fatal("free boost consumed energy")
			}
		case kestrel:
			want += rules.Kestrel.Forward
			if p.X <= -.41 || p.Charges != 1 {
				t.Fatal(p.Rider)
			}
		case pulse:
			if p.Energy < 2 {
				t.Fatal("no refill")
			}
		case bastion:
			want += rules.Bastion.Forward
		case nova:
			want += rules.Nova.Forward
		}
		if math.Abs(float64(want-p.Distance)) > .03 {
			t.Fatal(id, want, p.Distance)
		}
		for i := dur + 1; i <= cd+1; i++ {
			r.step(i)
		}
		if p.Charges != p.capacity() || p.CooldownMs != 0 {
			t.Fatal("recharge", id)
		}
	}
}
func TestGateDuringSkill(t *testing.T) {
	for _, id := range []uint32{kestrel, bastion, nova} {
		r, p := solo(id)
		p.Distance = 199
		p.X = .64
		p.Energy = 0
		p.skill.request = true
		r.step(1)
		if p.PerfectCount != 1 || p.Energy != rules.Gates.Small.Perfect {
			t.Fatal(id, p.Rider)
		}
		cd, _ := rules.timing(id)
		if p.skill.cooldown != cd-ticks(rules.Gates.Small.Refund) {
			t.Fatal("refund", id)
		}
	}
}
func TestShockAndImmunity(t *testing.T) {
	r, p := solo(bastion)
	_, q := solo(nova)
	_, v := solo(ember)
	_, far := solo(pulse)
	far.Distance = 100
	r.members = []*player{q, v, far, p}
	p.skill.request = true
	q.skill.request = true
	q.slow = 10
	r.step(1)
	if v.ShockMs == 0 || v.Speed >= 86 || q.ShockMs != 0 || q.slow != 0 || far.ShockMs != 0 {
		t.Fatal("shock range or immunity")
	}
	q.miss(1)
	if q.slow != 0 {
		t.Fatal("nova miss")
	}
}
func TestPassive(t *testing.T) {
	r, p := solo(ember)
	p.charge = 14 + ticks(rules.Ember.SustainAfter)
	p.input = &pb.C2SRace{Fire: true}
	p.Thrust = 1
	r.step(1)
	if !p.Passive || p.Speed <= 123 {
		t.Fatal(p.Rider)
	}
	r, p = solo(kestrel)
	p.input = &pb.C2SRace{X: 1}
	r.step(1)
	if p.Dx <= 1.28*.27 {
		t.Fatal("agility")
	}
	r, p = solo(pulse)
	p.Energy = 0
	for i := 0; i < rules.Pulse.Every; i++ {
		p.gate(i, rules.Gates.Wide, false)
	}
	if p.Energy != 2 {
		t.Fatal(p.Rider)
	}
	p.input = &pb.C2SRace{Fire: true}
	p.skill.active = 50
	p.charge = 14
	r.step(1)
	if p.Energy < 1.979 {
		t.Fatal("saving")
	}
	r, p = solo(bastion)
	p.miss(1)
	r.step(2)
	if p.Speed != 86*.8 {
		t.Fatal(p.Speed)
	}
	r, p = solo(nova)
	p.Energy = 0
	r.wakes = []*wake{{Wake: &pb.Wake{Distance: 1, Owner: "b"}, end: 10, taken: map[string]bool{}}}
	r.step(1)
	if p.Energy != rules.Nova.Wake {
		t.Fatal(p.Energy)
	}
}

// Identical target choices, reaction intervals and boost policy for all pilots.
func TestBalance(t *testing.T) {
	for _, period := range []int{4, 12, 21} {
		for id := uint32(0); id < characterCount; id++ {
			var total, uses, perfect int
			const trials = 60
			for seed := 0; seed < trials; seed++ {
				rng := rand.New(rand.NewSource(int64(seed)))
				r, p := solo(id)
				var targets [37]bool
				for i := 1; i < 36; i++ {
					targets[i] = rng.Float32() < .5
				}
				for i := 1; i < 3600 && p.Finish == 0; i++ {
					if (i-1)%period == 0 {
						j := int(p.Distance)/interval + 1
						x, y, s := r.center(j)
						if targets[j] {
							x = s
							y = -y
						}
						p.input = &pb.C2SRace{X: clamp((x - p.X) * 2.35), Y: clamp((y - p.Y) * 2.35), Fire: true}
					}
					p.lastInput = i
					if i > hz*3 && p.Charges > 0 && p.skill.active == 0 && (id != pulse || p.Energy <= 2) && (id != ember || !p.Boost || p.Energy < .6) {
						p.skill.request = true
					}
					r.step(i)
				}
				if p.Finish == 0 {
					t.Fatal("timeout")
				}
				total += int(p.Finish)
				uses += int(p.Casts)
				perfect += int(p.PerfectCount)
			}
			t.Logf("period=%d pilot=%d mean=%.2fs casts=%.1f perfect=%.1f", period, id, float64(total)/trials/1000, float64(uses)/trials, float64(perfect)/trials)
		}
	}
}

// Rotate the starting grid and omitted character. All four follow the same
// target sequence with independent reaction delays; wakes and shock are live.
func TestGridBalance(t *testing.T) {
	var total, wins, runs, casts [characterCount]int
	for seed := 180; seed < 380; seed++ {
		rng := rand.New(rand.NewSource(int64(seed)))
		var small [37]bool
		for i := 1; i < 36; i++ {
			small[i] = rng.Float32() < .50
		}
		for offset := 0; offset < characterCount; offset++ {
			r := &room{mode: "private"}
			for slot := 0; slot < 4; slot++ {
				id := uint32((offset + slot) % characterCount)
				r.members = append(r.members, &player{Rider: &pb.Rider{Id: fmt.Sprint(id), Character: id, Online: true}})
			}
			r.countdown(-90)
			for i := 1; i <= 3600; i++ {
				done := true
				for j, p := range r.members {
					if p.Finish != 0 {
						continue
					}
					done = false
					if (i-1)%(9+2*((seed+j)%4)) == 0 {
						gate := int(p.Distance)/interval + 1
						x, y, narrow := r.center(gate)
						if small[gate] {
							x = narrow
							y = -y
						}
						p.input = &pb.C2SRace{X: clamp((x - p.X) * 2.35), Y: clamp((y - p.Y) * 2.35), Fire: true}
					}
					p.lastInput = i
					if i > hz*3 && p.Charges > 0 && p.skill.active == 0 && (p.Character != pulse || p.Energy <= 2) && (p.Character != ember || !p.Boost || p.Energy < .6) {
						p.skill.request = true
					}
				}
				if done {
					break
				}
				r.step(i)
			}
			for rank, p := range r.standings() {
				if p.Finish == 0 {
					t.Fatal("timeout")
				}
				id := p.Character
				runs[id]++
				total[id] += int(p.Finish)
				casts[id] += int(p.Casts)
				if rank == 0 {
					wins[id]++
				}
			}
		}
	}
	for i := range runs {
		t.Logf("pilot=%d mean=%.2fs wins=%d/%d casts=%.1f", i, float64(total[i])/float64(runs[i])/1000, wins[i], runs[i], float64(casts[i])/float64(runs[i]))
	}
}

func TestKestrelChargesAndReset(t *testing.T) {
	r, p := solo(kestrel)
	cd, duration := rules.timing(kestrel)
	p.skill.request = true
	for tick := 1; tick <= duration; tick++ {
		r.step(tick)
	}
	p.skill.request = true
	r.step(duration + 1)
	if p.Casts != 2 || p.Charges != 0 || p.skill.cooldown != cd-duration {
		t.Fatal("second cast restarted recharge", p.Rider)
	}
	for tick := duration + 2; tick <= cd+1; tick++ {
		r.step(tick)
	}
	if p.Charges != 1 || p.skill.cooldown != cd {
		t.Fatal("missing first charge", p.Rider)
	}
	r.countdown(0)
	if p.Charges != 2 || p.Casts != 0 || p.ActiveMs != 0 || p.CooldownMs != 0 {
		t.Fatal("state leaked into rematch")
	}
}
func TestComboBreak(t *testing.T) {
	_, p := solo(pulse)
	p.gate(1, rules.Gates.Wide, true)
	p.gate(2, rules.Gates.Wide, true)
	if p.Combo != 2 {
		t.Fatal(p.Combo)
	}
	p.gate(3, rules.Gates.Wide, false)
	if p.Combo != 0 || p.skill.streak != 3 {
		t.Fatal("normal gate should only break perfect combo")
	}
	p.miss(4)
	if p.skill.streak != 0 {
		t.Fatal("miss should break streak")
	}
}
