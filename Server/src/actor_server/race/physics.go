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

const (
	flightX         = 13.9
	flightY         = 11.4
	lateralSpeed    = 1.52
	verticalSpeed   = 1.39
	boostSteering   = .15
	steerResponse   = .44
	brakeResponse   = .65
	reverseResponse = .68
	wideRadius      = 5.1
	smallRadius     = 3.0
	gateMargin      = .55
)

type player struct {
	buff    powers
	trace   []sample
	loading bool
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
	kind, verdict, rival, mate string
	replay                     *replay
	cutAt                      int
	mines                      []bomb
	missiles                   []seeker
	track                      uint32
	code, mode, phase, next    string
	start                      int
	members                    []*player
	wakes                      []*wake
	results                    []*pb.Rider
}

func clamp(v float32) float32            { return min(float32(1), max(float32(-1), v)) }
func sq(x float32) float32               { return x * x }
func (p *player) effect(s string, t int) { p.Effect = s; p.effectEnd = t + 21 }

func steerAxis(position, velocity, target, inertia float32) (float32, float32) {
	response := float32(steerResponse)
	if target == 0 {
		response = brakeResponse
	} else if velocity*target < 0 {
		response = reverseResponse
	}
	if inertia != 0 {
		response = 1 - float32(math.Pow(float64(1-response), 1/float64(max(.01, 1-inertia))))
	}
	velocity += (target - velocity) * response
	position = clamp(position + velocity/hz)
	if position*velocity > 0 && (position == -1 || position == 1) {
		velocity = 0
	}
	return position, velocity
}

func (r *room) step(t int) {
	elapsed := t - r.start
	live := r.wakes[:0]
	for _, w := range r.wakes {
		if w.end > t {
			live = append(live, w)
		}
	}
	r.wakes = live
	if r.kind != "" {
		for _, p := range r.members {
			if p.Finish == 0 && p.Out == 0 {
				r.startPowers(p, t)
			}
		}
		for _, p := range r.members {
			if p.Finish == 0 && p.Out == 0 {
				r.act(p, t)
			}
		}
	}
	r.incoming(t)
	var waves []*player
	for _, p := range r.members {
		if p.Finish != 0 || p.Out != 0 {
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
			if r.kind == items && p.Item == "" && int(p.Distance)%interval < 48 {
				target = r.box(i-1).X / flightX
				aimY = 0
			}
			c = &pb.C2SRace{X: clamp((target - p.X) * 3), Y: clamp((aimY - p.Y) * 3), Fire: p.Energy > .05 && (elapsed+int(p.Slot)*23)%126 < 85}
		} else if c == nil || t-p.lastInput > 12 {
			c = &pb.C2SRace{}
		}
		p.control = c
		wasBoosting := p.Boost
		p.Seq = c.Seq
		cast := p.beginSkill(elapsed)
		if cast && p.Team != 0 {
			for _, q := range r.members {
				if q == p || !allied(q, p) || q.Finish != 0 {
					continue
				}
				switch p.Character {
				case pulse:
					q.Energy = min(3, q.Energy+.5)
					q.effect("队友脉冲 +0.5", t)
				case bastion:
					q.buff.shield = max(q.buff.shield, 2*hz)
					q.effect("队友护盾", t)
				}
			}
		}
		if cast && p.Character == bastion {
			waves = append(waves, p)
		}
		if p.buff.emp > 0 {
			p.charge = 0
		} else if p.using(ember) || p.buff.ultimate > 0 && p.Character == pulse {
			p.charge = 15
		} else if c.Fire && p.Energy > 0 {
			p.charge++
		} else {
			p.charge = 0
		}
		p.Boost = p.charge > 14
		if p.Boost && (!wasBoosting || cast && p.Character == ember) {
			r.wakes = append(r.wakes, &wake{&pb.Wake{X: p.X, Y: p.Y, Distance: p.Distance, Owner: p.Id, Lane: p.Lane}, t + 24, map[string]bool{}})
		}
	}
	for _, source := range waves {
		r.shockwave(source)
	}
	// Spawn every wake before moving anyone, independent of slot order.
	for _, p := range r.members {
		if p.Finish != 0 || p.Out != 0 {
			continue
		}
		i := int(p.Distance)/interval + 1
		wide, y, small := r.center(i)
		c := p.control
		if p.using(ember) || p.buff.ultimate > 0 && p.Character == pulse {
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
		agility, inertia, sx, sy := p.flightModifiers()
		if r.kind != "" {
			r.speed(p, t)
		}
		factor := (1 + boostSteering*p.Thrust) * agility
		oldX, oldY, old := p.X, p.Y, p.Distance
		p.X, p.Dx = steerAxis(p.X, p.Dx, clamp(c.X)*lateralSpeed*factor, inertia)
		p.Y, p.Dy = steerAxis(p.Y, p.Dy, clamp(c.Y)*verticalSpeed*factor, inertia)
		p.X = clamp(p.X + sx)
		p.Y = clamp(p.Y + sy)
		p.Distance += p.Speed / hz
		if r.kind != "" {
			r.crossings(p, t, old, oldX, oldY)
		}
		// Interpolate lateral coordinates at the crossing to avoid frame-dependent hits.
		hit := func(d, x, y, radius float32) bool {
			f := (d - old) / (p.Distance - old)
			return sq((oldX+(p.X-oldX)*f-x)*flightX)+sq((oldY+(p.Y-oldY)*f-y)*flightY) <= sq(radius)
		}
		for _, w := range r.wakes {
			if w.Lane == p.Lane && w.Owner != p.Id && !w.taken[p.Id] && old <= w.Distance && p.Distance >= w.Distance && hit(w.Distance, w.X, w.Y, 4) {
				w.taken[p.Id] = true
				gain := rules.Gates.Wake
				if p.Character == nova {
					gain = rules.Nova.Wake
				}
				for _, q := range r.members {
					if q.Id == w.Owner && allied(q, p) {
						gain *= 2
					}
				}
				p.earn(5)
				p.Energy = min(3, p.Energy+gain)
				p.effect(fmt.Sprintf("尾流 +%g", gain), t)
			}
		}
		if !r.endless() && p.Distance >= finish {
			p.Finish = uint32(math.Round((float64(elapsed-1) + float64((finish-old)/(p.Distance-old))) * 1000 / hz))
			p.Distance = finish
			p.Speed = 0
			p.Thrust = 0
			p.Boost = false
		} else if d := float32(i * interval); p.Distance >= d {
			switch {
			case hit(d, small, -y, smallRadius+gateMargin):
				p.gate(t, rules.Gates.Small, hit(d, small, -y, smallRadius*rules.Gates.PerfectRadiusRatio))
			case hit(d, wide, y, wideRadius+gateMargin):
				p.gate(t, rules.Gates.Wide, hit(d, wide, y, wideRadius*rules.Gates.PerfectRadiusRatio))
			default:
				p.miss(t)
			}
		}
		if p.Finish != 0 {
			p.skill = ability{}
			p.Passive = false
		}
		p.syncAbility()
		p.updatePowers()
		if !p.Bot && (r.kind == standard || r.kind == timeTrial) && (elapsed%3 == 0 || p.Finish != 0) {
			p.record(elapsed)
		}
	}
}
func (r *room) standings() []*pb.Rider {
	list := make([]*pb.Rider, 0, 4)
	for _, p := range r.members {
		list = append(list, p.Rider)
	}
	sort.SliceStable(list, func(i, j int) bool {
		a, b := list[i], list[j]
		if a.Out != b.Out {
			return a.Out < b.Out
		}
		if a.Distance == b.Distance {
			return a.Finish < b.Finish
		}
		return a.Distance > b.Distance
	})
	return list
}
