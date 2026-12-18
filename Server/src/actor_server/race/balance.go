package race

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"math"
	"mixture/src/common/tools"
	"os"
)

type gateReward struct{ Energy, Perfect, Refund float32 }
type balance struct {
	BoostSpeed []float32
	Ember      struct{ Cooldown, Duration, Speed, SustainAfter, Bonus, BonusSeconds float32 }
	Kestrel    struct {
		Cooldown, Duration, Forward, Side, Agility, InertiaCut float32
		Charges                                                uint32
	}
	Pulse struct {
		Cooldown, Duration, Energy, Saving, Reward float32
		Every                                      int
	}
	Bastion struct{ Cooldown, Duration, Forward, Radius, Slow, SlowSeconds, Resistance float32 }
	Nova    struct{ Cooldown, Duration, Forward, Wake float32 }
	Gates   struct {
		PerfectRadiusRatio, MissSlow, MissSeconds, Wake float32
		Wide, Small                                     gateReward
	}
}

func ticks(seconds float32) int { return int(math.Round(float64(seconds) * hz)) }
func (b balance) timing(id uint32) (int, int) {
	switch id {
	case 0:
		return ticks(b.Ember.Cooldown), ticks(b.Ember.Duration)
	case 1:
		return ticks(b.Kestrel.Cooldown), ticks(b.Kestrel.Duration)
	case 2:
		return ticks(b.Pulse.Cooldown), ticks(b.Pulse.Duration)
	case 3:
		return ticks(b.Bastion.Cooldown), ticks(b.Bastion.Duration)
	default:
		return ticks(b.Nova.Cooldown), ticks(b.Nova.Duration)
	}
}
func parseBalance(data []byte) (balance, error) {
	var b balance
	d := json.NewDecoder(bytes.NewReader(bytes.TrimPrefix(data, []byte{239, 187, 191})))
	d.DisallowUnknownFields()
	if err := d.Decode(&b); err != nil {
		return b, err
	}
	if d.Decode(new(any)) != io.EOF {
		return b, fmt.Errorf("unexpected data after skills config")
	}
	if b.Gates.MissSlow >= 1 || b.Bastion.Slow >= 1 || b.Gates.MissSeconds > 60 || b.Bastion.SlowSeconds > 60 {
		return b, fmt.Errorf("invalid slowdown strength or duration")
	}
	if len(b.BoostSpeed) != characterCount {
		return b, fmt.Errorf("expected five boost speeds")
	}
	for i := uint32(0); i < characterCount; i++ {
		if b.BoostSpeed[i] <= 86 || b.BoostSpeed[i] >= b.Ember.Speed {
			return b, fmt.Errorf("invalid boost speed for pilot %d", i)
		}
		cd, duration := b.timing(i)
		if cd < duration || duration < 1 || cd > 600*hz {
			return b, fmt.Errorf("character %d: invalid cooldown or duration", i)
		}
	}
	k, p, h, g := b.Kestrel, b.Pulse, b.Bastion, b.Gates
	if k.Charges < 1 || k.Charges > 8 || p.Every < 1 || b.Ember.Speed < 123 || b.Ember.Speed > 300 || b.Ember.SustainAfter < 0 || ticks(b.Ember.BonusSeconds) < 1 || h.Radius <= 0 || ticks(h.SlowSeconds) < 1 || ticks(g.MissSeconds) < 1 || g.PerfectRadiusRatio <= 0 {
		return b, fmt.Errorf("invalid skill timing, charge count, speed or radius")
	}
	for _, v := range []float32{k.Agility, k.InertiaCut, p.Saving, h.Resistance, h.Slow, g.MissSlow, g.PerfectRadiusRatio, b.Ember.Bonus} {
		if v < 0 || v > 1 {
			return b, fmt.Errorf("skill fractions must be in [0,1]")
		}
	}
	for _, v := range []float32{k.Forward, k.Side, h.Forward, b.Nova.Forward} {
		if v < 0 || v > 150 {
			return b, fmt.Errorf("dash distance must be in [0,150]")
		}
	}
	for _, v := range []float32{p.Energy, p.Reward, b.Nova.Wake, g.Wake, g.Wide.Energy, g.Small.Energy, g.Wide.Perfect, g.Small.Perfect, g.Small.Refund, g.Wide.Refund} {
		if v < 0 || v > 60 {
			return b, fmt.Errorf("invalid energy or cooldown reward")
		}
	}
	return b, nil
}

var rules balance

func loadRules() balance {
	path, err := tools.ResolveFilePath("settings/skills.json")
	if err != nil {
		panic(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		panic(err)
	}
	b, err := parseBalance(data)
	if err != nil {
		panic(fmt.Errorf("%s: %w", path, err))
	}
	return b
}
