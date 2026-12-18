package race

import (
	"fmt"
	"math"
	"mixture/proto/mutual_pb/pb"
	"sort"
)

const hz = 30
const lap = 2400
const finish = 3 * lap
const interval = 200

type player struct {
	*pb.Rider
	sid                        uint32
	room                       *room
	lost, lastInput, effectEnd int
	input, control             *pb.C2SRace
	charge, slow               int
	skill                      ability
}
type wake struct {
	*pb.Wake
	end   int
	taken map[string]bool
}
type room struct {
	track                   uint32
	code, mode, phase, next string
	start                   int
	members                 []*player
	wakes                   []*wake
	results                 []*pb.Rider
}

func clamp(v float32) float32            { return min(float32(1), max(float32(-1), v)) }
func sq(x float32) float32               { return x * x }
func (p *player) effect(s string, t int) { p.Effect = s; p.effectEnd = t + 21 }

func (r *room) step(t int) {
	elapsed := t - r.start
	live := r.wakes[:0]
	for _, w := range r.wakes {
		if w.end > t {
			live = append(live, w)
		}
	}
	r.wakes = live
	var waves []*player
	for _, p := range r.members {
		if p.Finish != 0 {
			continue
		}
		if t >= p.effectEnd {
			p.Effect = ""
		}
		i := int(p.Distance)/interval + 1
		wide, y, small := r.center(i)
		c := p.input
		if p.Bot {
			target, aimY := wide, y
			if (i+int(p.Slot))%3 == 0 {
				target = small
				aimY = -y
			}
			c = &pb.C2SRace{X: clamp((target - p.X) * 3), Y: clamp((aimY - p.Y) * 3), Fire: p.Energy > .05 && (elapsed+int(p.Slot)*23)%126 < 85}
		} else if c == nil || t-p.lastInput > 12 {
			c = &pb.C2SRace{}
		}
		p.control = c
		p.Seq = c.Seq
		cast := p.beginSkill(elapsed)
		if cast && p.Character == bastion {
			waves = append(waves, p)
		}
		if p.using(ember) {
			p.charge = 15
		} else if c.Fire && p.Energy > 0 {
			p.charge++
		} else {
			p.charge = 0
		}
		p.Boost = p.charge > 14
		if p.charge == 15 && (!p.using(ember) || cast) {
			r.wakes = append(r.wakes, &wake{&pb.Wake{X: p.X, Y: p.Y, Distance: p.Distance, Owner: p.Id}, t + 24, map[string]bool{}})
		}
	}
	for _, source := range waves {
		r.shockwave(source)
	}
	// Spawn every wake before moving anyone, independent of slot order.
	for _, p := range r.members {
		if p.Finish != 0 {
			continue
		}
		i := int(p.Distance)/interval + 1
		wide, y, small := r.center(i)
		c := p.control
		if p.using(ember) {
			p.Thrust = 1
		} else if p.Boost {
			// Ease out over the last 0.65 s. Limit the rise if a gate
			// replenishes energy while the engine is already winding down.
			u := min(float32(1), p.Energy/.65)
			p.Thrust = min(p.Thrust+.25, u*u*(3-2*u))
			cost := float32(1.0 / hz)
			if p.using(pulse) {
				cost *= 1 - rules.Pulse.Saving
			}
			p.Energy = max(0, p.Energy-cost)
			if p.Energy < .0001 {
				p.Energy = 0
			}
		} else {
			// Releasing stops fuel use immediately. Momentum decays separately.
			p.Thrust = max(0, p.Thrust-1.0/12)
		}
		p.Speed = 86 + (rules.BoostSpeed[p.Character]-86)*p.Thrust
		factor := 1 + .15*p.Thrust
		agility, response, sx, sy := p.flightModifiers()
		p.Dx += (clamp(c.X)*1.28*factor*agility - p.Dx) * response
		p.Dy += (clamp(c.Y)*1.22*factor*agility - p.Dy) * response
		oldX, oldY, old := p.X, p.Y, p.Distance
		p.X = clamp(p.X + p.Dx/hz + sx)
		p.Y = clamp(p.Y + p.Dy/hz + sy)
		p.Distance += p.Speed / hz
		// Interpolate lateral coordinates at the crossing to avoid frame-dependent hits.
		hit := func(d, x, y, radius float32) bool {
			f := (d - old) / (p.Distance - old)
			return sq((oldX+(p.X-oldX)*f-x)*13.9)+sq((oldY+(p.Y-oldY)*f-y)*11.4) <= sq(radius)
		}
		for _, w := range r.wakes {
			if w.Owner != p.Id && !w.taken[p.Id] && old <= w.Distance && p.Distance >= w.Distance && hit(w.Distance, w.X, w.Y, 4) {
				w.taken[p.Id] = true
				gain := rules.Gates.Wake
				if p.Character == nova {
					gain = rules.Nova.Wake
				}
				p.Energy = min(3, p.Energy+gain)
				p.effect(fmt.Sprintf("尾流 +%g", gain), t)
			}
		}
		if p.Distance >= finish {
			p.Finish = uint32(math.Round((float64(elapsed-1) + float64((finish-old)/(p.Distance-old))) * 1000 / hz))
			p.Distance = finish
			p.Speed = 0
			p.Thrust = 0
			p.Boost = false
		} else if d := float32(i * interval); p.Distance >= d {
			switch {
			case hit(d, small, -y, 3):
				p.gate(t, rules.Gates.Small, hit(d, small, -y, 3*rules.Gates.PerfectRadiusRatio))
			case hit(d, wide, y, 5.1):
				p.gate(t, rules.Gates.Wide, hit(d, wide, y, 5.1*rules.Gates.PerfectRadiusRatio))
			default:
				p.miss(t)
			}
		}
		if p.Finish != 0 {
			p.skill = ability{}
			p.Passive = false
		}
		p.syncAbility()
	}
}
func (r *room) standings() []*pb.Rider {
	list := make([]*pb.Rider, 0, 4)
	for _, p := range r.members {
		list = append(list, p.Rider)
	}
	sort.SliceStable(list, func(i, j int) bool {
		a, b := list[i], list[j]
		if a.Distance == b.Distance {
			return a.Finish < b.Finish
		}
		return a.Distance > b.Distance
	})
	return list
}
