package race

import (
	"fmt"
	"math"
	"math/rand/v2"
	"mixture/proto/mutual_pb/pb"
)

const (
	standard  = "classic"
	items     = "items"
	teams     = "teams"
	knockout  = "cut"
	endurance = "survival"
	timeTrial = "ghost"
)

func validKind(s string) bool { return s == standard || s == items || s == teams || s == knockout }
func (r *room) capacity() int {
	if r.mode == "practice" {
		return 1
	}
	if r.kind == knockout {
		return 8
	}
	return 4
}
func (r *room) endless() bool { return r.kind == endurance || r.kind == knockout }
func (r *room) team(i int) uint32 {
	if r.kind == teams {
		if r.mate != "" {
			if i == 0 || (i < len(r.members) && r.members[i].Id == r.mate) {
				return 1
			}
			return 2
		}
		return uint32(i%2) + 1
	}
	return 0
}
func allied(a, b *player) bool { return a.Team != 0 && a.Team == b.Team }
func (p *player) immune() bool {
	return p.using(nova) || p.buff.phase > 0 || p.buff.ultimate > 0 && (p.Character == bastion || p.Character == nova)
}
func (p *player) guard() bool {
	if p.immune() {
		return true
	}
	if p.buff.shield > 0 {
		p.buff.shield = 0
		return true
	}
	return false
}
func (p *player) earn(n uint32) {
	if !p.Spent {
		p.Meter = min(100, p.Meter+n)
	}
}

type powers struct {
	shield, phase, launch, ultimate, magnet, hit, emp, warp, wind int
	use, ult, share, held                                         bool
	press, drift, lastContact                                     int
}
type seeker struct {
	target  *player
	expires int
}
type bomb struct {
	f       *pb.Feature
	expires int
}

var loot = []string{"missile", "shield", "emp", "portal", "mine", "battery", "magnet", "cloak"}
var ultimateTicks = [5]int{90, 33, 150, 105, 45}

func (r *room) commands(p *player, c *pb.C2SRace, t int) bool {
	a := &p.buff
	if c.Op == "input" && r.phase == "countdown" {
		if c.Fire && !a.held && a.press == 0 {
			a.press = r.start - t
		}
		a.held = c.Fire
		return true
	}
	if r.phase != "race" || p.Finish != 0 || p.Out != 0 {
		return false
	}
	switch c.Op {
	case "use":
		a.use = true
	case "ultimate":
		a.ult = true
	case "give":
		a.share = true
	default:
		return false
	}
	return true
}
func (r *room) launch(t int) {
	for _, p := range r.members {
		a := &p.buff
		if p.Bot {
			a.held = true
			a.press = 6 + (int(p.Slot)*7+int(r.track))%17
		}
		if a.press > ticks(tuning.LaunchMax) {
			p.slow = 24
			p.effect("引擎过热", t)
		} else if a.press >= ticks(tuning.LaunchMin) && a.held {
			a.launch = ticks(tuning.LaunchSeconds)
			p.earn(10)
			p.effect("PERFECT START", t)
		}
	}
}
func (r *room) startPowers(p *player, t int) {
	a := &p.buff
	if p.Bot {
		a.ult = p.Meter >= 100
		a.use = p.Item != "" && t%21 == 0
		a.share = p.Energy > 2.2 && t%120 == 0
	}
	if a.ult && p.Meter >= 100 && !p.Spent {
		p.Meter = 0
		p.Spent = true
		a.ultimate = ultimateTicks[p.Character]
		if p.immune() {
			p.slow = 0
			p.skill.shock = 0
			a.emp = 0
		}
		p.effect([]string{"日冕爆发", "极寒幻翼", "无限脉冲", "泰坦降临", "时空折叠"}[p.Character], t)
	}
	a.ult = false
	if a.use && p.Item == "shield" {
		a.shield = hz * 6
		p.Item = ""
	}
	if a.use && p.Item == "cloak" {
		a.phase = hz * 3
		p.Item = ""
		p.slow = 0
		p.skill.shock = 0
		a.emp = 0
	}
}
func (r *room) act(p *player, t int) {
	a := &p.buff
	if p.Character == bastion && a.ultimate > 0 {
		for _, q := range r.members {
			if q != p && !allied(p, q) && q.Out == 0 && q.Finish == 0 && abs(q.Distance-p.Distance) < 28 && !q.immune() && q.buff.shield == 0 {
				q.skill.shock = max(q.skill.shock, 8)
			}
		}
	}
	if a.share && p.Team != 0 && !p.Bot {
		p.effect("自己需有 1 格，队友需有空位", t)
	}
	if a.share && p.Team != 0 && p.Energy >= 1 {
		for _, q := range r.members {
			if q != p && allied(p, q) && q.Finish == 0 && q.Energy <= 2 && (!p.Bot || q.Energy < .7) {
				p.Energy--
				q.Energy++
				p.effect("输送能量 −1", t)
				q.effect("队友供能 +1", t)
				break
			}
		}
	}
	a.share = false
	if !a.use {
		return
	}
	a.use = false
	if r.kind != items || p.Item == "" {
		return
	}
	switch p.Item {
	case "battery":
		p.Energy = 3
	case "magnet":
		a.magnet = hz * 6
	case "portal":
		a.warp = 15
	case "mine":
		r.mines = append(r.mines, bomb{&pb.Feature{Type: "mine", X: p.X * flightX, Y: p.Y * flightY, Distance: p.Distance, Owner: p.Id, Lane: p.Lane, Width: 3, Height: 3}, t + hz*9})
	case "emp":
		for _, q := range r.members {
			if q != p && q.Finish == 0 && q.buff.phase == 0 && abs(q.Distance-p.Distance) < 55 && !q.guard() {
				q.buff.emp = 45
				q.effect("电磁干扰", t)
			}
		}
	case "missile":
		var target *player
		for _, q := range r.members {
			if q.Finish == 0 && q.buff.phase == 0 && q.Distance > p.Distance && (target == nil || q.Distance < target.Distance) {
				target = q
			}
		}
		if target == nil {
			p.effect("前方无目标", t)
			return
		}
		r.missiles = append(r.missiles, seeker{target, t + hz})
		target.effect("导弹锁定 · 开盾", t)
		p.effect("追踪 "+target.Name, t)
	}
	p.Item = ""
}
func (r *room) incoming(t int) {
	live := r.missiles[:0]
	for _, m := range r.missiles {
		q := m.target
		if q.room != r || q.Finish != 0 || q.buff.phase > 0 {
			continue
		}
		if m.expires > t {
			live = append(live, m)
			continue
		}
		if q.guard() {
			q.effect("导弹拦截", t)
			continue
		}
		q.skill.shock = 48
		q.effect("导弹命中", t)
		q.buff.hit = 13
	}
	r.missiles = live
}
func abs(x float32) float32 {
	if x < 0 {
		return -x
	}
	return x
}
func (r *room) speed(p *player, t int) {
	a := &p.buff
	if a.launch > 0 {
		p.Speed += tuning.LaunchBonus
	}
	if a.warp > 0 {
		p.Speed += 116
	}
	if a.wind > 0 {
		p.Speed += 27
	}
	if a.emp > 0 {
		p.Speed = min(p.Speed, 86)
	}
	if a.ultimate > 0 {
		switch p.Character {
		case ember:
			p.Speed = max(p.Speed, 166)
		case kestrel:
			if (a.ultimate-1)*33/ultimateTicks[kestrel]%11 < 6 {
				p.Speed += 185
			}
		case pulse:
			p.Speed = max(p.Speed, 137)
		case bastion:
			p.Speed += 19

		case nova:
			p.Speed += 100
		}
	}
	if r.kind == endurance {
		p.Speed += min(tuning.SurvivalExtraCap, float32(t-r.start)/hz*tuning.SurvivalAcceleration)
	}
	if p.Lane == -1 {
		p.Speed *= tuning.SafeFactor
	}
	if p.Lane == 1 {
		p.Speed *= tuning.FastFactor
	}
}
func (p *player) updatePowers() {
	a := &p.buff
	for _, v := range []*int{&a.shield, &a.phase, &a.launch, &a.ultimate, &a.magnet, &a.hit, &a.emp, &a.warp, &a.wind} {
		*v = max(0, *v-1)
	}
	p.UltMs = uint32(a.ultimate * 1000 / hz)
	p.ShieldMs = uint32(a.shield * 1000 / hz)
	p.HitMs = uint32(a.hit * 1000 / hz)
	p.Buff = ""
	switch {
	case a.phase > 0:
		p.Buff = "cloak"
	case a.emp > 0:
		p.Buff = "emp"
	case a.warp > 0:
		p.Buff = "portal"
	case a.magnet > 0:
		p.Buff = "magnet"
	case a.launch > 0:
		p.Buff = "launch"
	case a.wind > 0:
		p.Buff = "wind"
	}
}

// One coordinate system for the warning markers and swept contact checks.
// The three corridors diverge at 260 m and merge again at 560 m every 1200 m.
func (r *room) feature(i, elapsed int, lane int32) *pb.Feature {
	d := float32(i*interval + 100)
	f := &pb.Feature{Distance: d, Lane: lane}
	phase := float64(elapsed)/hz + float64(i*7)
	side := float32(1)
	if (i+int(r.track))%2 == 1 {
		side = -1
	}
	if lane < 0 {
		return nil
	}
	if lane > 0 {
		f.Type = "bar"
		f.Width = 7
		f.Height = 4
		f.X = side * 3
		f.Y = 3 * float32(math.Sin(phase))
		return f
	}
	f.Width = 4
	f.Height = 4
	switch r.track {
	case 0:
		f.Type = "turbo"
		f.X = side * 5
		f.Y = 3 * float32(math.Sin(phase*.65))
	case 1:
		if i%2 == 0 {
			f.Type = "train"
			f.Width = 7
			f.Height = 3
			f.X = 10 * float32(math.Sin(phase*.94))
		} else {
			f.Type = "laser"
			f.Width = 15
			f.Height = 1.45
			f.Y = 7 * float32(math.Sin(phase*.83))
		}
	case 2:
		if i%5 == 4 {
			f.Type = "avalanche"
			f.Width = 15
			f.Height = 6
			f.Y = 8 + 5*float32(math.Sin(phase))
		} else if i%2 == 0 {
			f.Type = "ice"
			f.Width = 4
			f.Height = 5
			f.Y = 8 * float32(math.Cos(phase*1.2))
			f.X = side * 3
		} else {
			f.Type = "lift"
			f.X = 6
			f.Y = -4
		}
	case 3:
		f.X = side * 4
		if i%2 == 0 {
			f.Type = "lava"
			f.Height = 7 + 4*float32(math.Sin(phase*1.3))
			f.Y = f.Height - 12
		} else {
			f.Type = "rock"
			f.X = 9 * float32(math.Cos(phase*1.13))
		}
	case 4:
		if i%2 == 0 {
			f.Type = "wave"
			f.Width = 9
			f.Y = -6 + 2*float32(math.Sin(phase))
		} else {
			f.Type = "vortex"
			if i%5 == 3 {
				f.Type = "cyclone"
			}
			f.X = 6 * float32(math.Sin(phase*.85))
			f.Height = 7
		}
	}
	if r.kind == endurance && i%3 == 2 {
		f.Type = "bar"
		f.Width = 4 + min(6, float32(i)/12)
		f.Height = 12
		f.X = 3 * float32(math.Sin(phase))
		f.Y = 0
	}
	return f
}
func bonus(kind string) bool { return kind == "lift" || kind == "turbo" || kind == "wave" }
func (r *room) features(p *player, elapsed int) []*pb.Feature {
	first := int(p.Distance) / interval
	list := make([]*pb.Feature, 0, 8)
	for i := first; i <= first+2; i++ {
		if !r.endless() && i >= finish/interval {
			break
		}
		lane := int32(0)
		if i%6 == 1 || i%6 == 2 {
			lane = p.Lane
		}
		if f := r.feature(i, elapsed, lane); f != nil && f.Distance > p.Distance {
			list = append(list, f)
		}
		if r.kind == items {
			if box := r.box(i); box.Distance > p.Distance {
				list = append(list, box)
			}
		}
		if r.kind == endurance && i > 6 {
			if f := r.extra(i, elapsed); f.Distance > p.Distance {
				list = append(list, f)
			}
		}
	}
	for _, missile := range r.missiles {
		if missile.target == p {
			list = append(list, &pb.Feature{Type: "missile", Distance: p.Distance + float32(missile.expires-r.start-elapsed)*2, X: p.X * flightX, Y: p.Y*flightY + 2, Width: 1, Height: 1, Lane: p.Lane})
		}
	}
	for _, m := range r.mines {
		if m.f.Owner != p.Id && m.f.Distance > p.Distance && m.f.Distance-p.Distance < 310 {
			list = append(list, m.f)
		}
	}
	return list
}
func (r *room) extra(i, t int) *pb.Feature {
	return &pb.Feature{Type: "bar", Distance: float32(i*interval + 160), X: 8 * float32(math.Sin(float64(t)/hz+float64(i))), Width: 3, Height: 8}
}
func (r *room) box(i int) *pb.Feature {
	return &pb.Feature{Type: "box", Distance: float32(i*interval + 48), X: float32((i+1)%3-1) * 6, Width: 4, Height: 6}
}
func (p *player) crash(t int) {
	if p.guard() {
		p.effect("防护抵挡", t)
		return
	}
	if p.buff.hit > 0 {
		return
	}
	p.buff.hit = 19
	p.Streak = 0
	p.slow = max(p.slow, 32)
	if p.Armor > 0 {
		p.Armor--
	}
	p.effect("碰撞 · 减速", t)
}
func (p *player) graze(t int) {
	p.Streak++
	p.Near++
	p.earn(6)
	p.Energy = min(3, p.Energy+tuning.GrazeEnergy)
	p.effect(fmt.Sprintf("NEAR MISS ×%d", p.Streak), t)
	if p.Streak%3 == 0 {
		p.buff.wind = 25
	}
}
func (r *room) crossings(p *player, t int, old, ox, oy float32) {
	if p.Distance <= old {
		return
	}
	a := &p.buff
	at := func(d float32) (float32, float32) {
		u := (d - old) / (p.Distance - old)
		return (ox + u*(p.X-ox)) * flightX, (oy + u*(p.Y-oy)) * flightY
	}
	i := int(old) / interval
	start := float32(i * interval)
	cross := func(d float32) bool { return old < d && p.Distance >= d }
	if i%6 == 1 && cross(start+60) {
		x, _ := at(start + 60)
		if (i/6)%2 == 1 {
			x = -x
		}
		p.Lane = 0
		if x < -4.6 {
			p.Lane = -1
			p.Energy = min(3, p.Energy+tuning.SafeEnergy)
			p.effect("安全线 · 补能", t)
		}
		if x > 4.6 {
			p.Lane = 1
			p.effect("极限线 · 抄近道", t)
		}
	}
	if i%6 == 2 && cross(start+160) {
		p.Lane = 0
	}
	if r.kind == items && p.Item == "" && cross(start+48) {
		box := r.box(i)
		x, y := at(box.Distance)
		if abs(x-box.X) <= box.Width && abs(y) <= box.Height || a.magnet > 0 {
			p.Item = loot[rand.IntN(len(loot))]
			p.effect("获得道具", t)
		}
	}
	contact := func(f *pb.Feature) {
		if f == nil || !cross(f.Distance) {
			return
		}
		x, y := at(f.Distance)
		dx, dy := abs(x-f.X)-f.Width, abs(y-f.Y)-f.Height
		gap := float32(math.Hypot(float64(max(dx, 0)), float64(max(dy, 0))))
		if bonus(f.Type) {
			if gap == 0 {
				a.wind = 32
				p.earn(4)
				p.effect("气流加速", t)
				if f.Type == "lift" || f.Type == "wave" {
					p.Dy = 3.5
				}
			}
		} else if gap == 0 {
			p.crash(t)
			if !p.immune() && a.hit == 19 {
				if f.Type == "vortex" {
					p.Dy = -3
				}
				if f.Type == "cyclone" {
					p.Dx = 3
				}
			}
		} else if gap <= tuning.GrazeMeters {
			p.graze(t)
		}
	}
	contact(r.feature(i, t-r.start, p.Lane))
	if r.kind == endurance && i > 6 {
		contact(r.extra(i, t-r.start))
	}
	// Side walls and low water generate one reward per continuous close pass.
	edge := abs(p.X) * flightX
	if edge >= 13.65 && t-a.lastContact > hz {
		p.crash(t)
		a.lastContact = t
	}
	close := edge >= 13.65-tuning.GrazeMeters && edge < 13.65 || (r.track == 4 && p.Y < -.83)
	if close {
		a.drift++
		if a.drift == 14 {
			p.graze(t)
		}
		if a.drift%45 == 0 && r.track == 4 && p.Y < -.83 {
			p.Energy = min(3, p.Energy+.25)
		}
	} else {
		a.drift = 0
	}
	if r.kind == items {
		mines := r.mines[:0]
		for _, m := range r.mines {
			if t >= m.expires {
				continue
			}
			if m.f.Owner != p.Id && m.f.Lane == p.Lane && cross(m.f.Distance) {
				x, y := at(m.f.Distance)
				if sq(x-m.f.X)+sq(y-m.f.Y) <= 9 {
					p.crash(t)
					continue
				}
			}
			mines = append(mines, m)
		}
		r.mines = mines
	}
	p.earn(uint32(p.Distance/110) - uint32(old/110))
	if a.magnet > 0 && cross(start+150) {
		p.Energy = min(3, p.Energy+.5)
	}
}
