package race

import (
	"fmt"
	"math"
)

const (
	ember = iota
	kestrel
	pulse
	bastion
	nova
)

type ability struct {
	cooldown, active, shock, streak int
	request                         bool
	x, y                            float32
}

func (p *player) capacity() uint32 {
	if p.Character == kestrel {
		return rules.Kestrel.Charges
	}
	return 1
}
func (p *player) recharge(n int) {
	a := &p.skill
	if a.cooldown == 0 {
		return
	}
	a.cooldown = max(0, a.cooldown-n)
	if a.cooldown == 0 {
		p.Charges++
		if p.Charges < p.capacity() {
			a.cooldown, _ = rules.timing(p.Character)
		}
	}
}
func (p *player) using(id uint32) bool { return p.Character == id && p.skill.active > 0 }
func (p *player) botCast(elapsed int) bool {
	if elapsed < hz*(2+int(p.Slot)) {
		return false
	}
	switch p.Character {
	case ember:
		return !p.Boost || p.Energy < .7
	case kestrel:
		return p.Distance > finish-70 || elapsed%hz == 0
	case pulse:
		return p.Energy <= 2
	}
	return true
}
func (p *player) beginSkill(elapsed int) bool {
	a := &p.skill
	p.recharge(1)
	want := a.request
	a.request = false
	if p.Bot {
		want = p.botCast(elapsed)
	}
	if !want || p.Charges == 0 || a.active > 0 {
		return false
	}
	cd, duration := rules.timing(p.Character)
	p.Charges--
	p.Casts++
	if a.cooldown == 0 {
		a.cooldown = cd
	}
	a.active = duration
	switch p.Character {
	case kestrel:
		if p.Bot {
			a.x = p.control.X
			a.y = p.control.Y
		}
		norm := max(1, math.Hypot(float64(a.x), float64(a.y)))
		a.x *= rules.Kestrel.Side / float32(norm) / 13.9
		a.y *= rules.Kestrel.Side / float32(norm) / 11.4
	case pulse:
		p.Energy = min(3, p.Energy+rules.Pulse.Energy)
	case nova:
		a.shock = 0
		p.slow = 0
	}
	return true
}

// Calculate shock from the same pre-move positions, after all immunity activations.
func (r *room) shockwave(source *player) {
	for _, p := range r.members {
		if p == source || allied(p, source) || p.Out != 0 || p.Finish != 0 || p.immune() {
			continue
		}
		if sq(p.Distance-source.Distance)+sq((p.X-source.X)*flightX)+sq((p.Y-source.Y)*flightY) <= sq(rules.Bastion.Radius) {
			if !p.guard() {
				p.skill.shock = ticks(rules.Bastion.SlowSeconds)
			}
		}
	}
}
func (p *player) flightModifiers() (float32, float32, float32, float32) {
	a := &p.skill
	_, duration := rules.timing(p.Character)
	agility, inertia := float32(1), float32(0)
	var sx, sy float32
	p.Passive = false
	switch p.Character {
	case ember:
		if a.active > 0 {
			p.Speed = rules.Ember.Speed
		} else if p.Boost && p.charge-14 > ticks(rules.Ember.SustainAfter) && p.charge-14 <= ticks(rules.Ember.SustainAfter+rules.Ember.BonusSeconds) {
			p.Speed *= 1 + rules.Ember.Bonus
			p.Passive = true
		}
	case kestrel:
		agility += rules.Kestrel.Agility
		inertia = rules.Kestrel.InertiaCut
		if a.active > 0 {
			p.Speed += rules.Kestrel.Forward * hz / float32(duration)
			sx = a.x / float32(duration)
			sy = a.y / float32(duration)
		}
	case bastion:
		if a.active > 0 {
			p.Speed += rules.Bastion.Forward * hz / float32(duration)
		}
	case nova:
		if a.active > 0 {
			p.Speed += rules.Nova.Forward * hz / float32(duration)
		}
	}
	if a.shock > 0 {
		p.Speed *= 1 - rules.Bastion.Slow
	}
	if p.slow > 0 {
		loss := rules.Gates.MissSlow
		if p.Character == bastion {
			loss *= 1 - rules.Bastion.Resistance
			p.Passive = true
		}
		p.Speed *= 1 - loss
		p.slow--
	}
	return agility, inertia, sx, sy
}
func (p *player) syncAbility() {
	a := &p.skill
	p.CooldownMs = uint32(a.cooldown * 1000 / hz)
	p.ActiveMs = uint32(a.active * 1000 / hz)
	p.ShockMs = uint32(a.shock * 1000 / hz)
	a.active = max(0, a.active-1)
	a.shock = max(0, a.shock-1)
}
func (p *player) gate(t int, reward gateReward, perfect bool) {
	amount := reward.Energy
	label := "穿环"
	if perfect {
		p.earn(3)
		p.Combo++
		p.PerfectCount++
		amount = reward.Perfect
		p.recharge(ticks(reward.Refund))
		label = fmt.Sprintf("PERFECT ×%d", p.Combo)
	} else {
		p.Combo = 0
	}
	p.earn(3)
	p.skill.streak++
	if p.Character == pulse && p.skill.streak%rules.Pulse.Every == 0 {
		amount += rules.Pulse.Reward
		label += " · 充能"
	}
	p.Energy = min(3, p.Energy+amount)
	p.effect(fmt.Sprintf("%s +%g", label, amount), t)
}
func (p *player) miss(t int) {
	p.Combo = 0
	p.skill.streak = 0
	if p.immune() {
		p.effect("跃迁 · 免疫", t)
		return
	}
	p.slow = ticks(rules.Gates.MissSeconds)
	p.effect("漏环 · 减速", t)
}
