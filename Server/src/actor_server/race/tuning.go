package race

import (
	"encoding/json"
	"mixture/src/common/tools"
	"os"
)

type formatRules struct {
	CutSeconds, Shields                                          int
	LaunchMin, LaunchMax, LaunchBonus, LaunchSeconds             float32
	GrazeMeters, GrazeEnergy, SafeFactor, FastFactor, SafeEnergy float32
	SurvivalAcceleration, SurvivalExtraCap                       float32
	UltimateSeconds                                              []float32
}

var tuning formatRules

func loadFormats() {
	file, err := tools.ResolveFilePath("settings/formats.json")
	if err != nil {
		panic(err)
	}
	data, err := os.ReadFile(file)
	if err != nil {
		panic(err)
	}
	var x formatRules
	if err = json.Unmarshal(data, &x); err != nil {
		panic(err)
	}
	if x.CutSeconds < 6 || x.CutSeconds > 180 || x.Shields < 1 || x.Shields > 9 ||
		x.LaunchMin <= 0 || x.LaunchMax <= x.LaunchMin || x.LaunchMax >= 3 || x.LaunchBonus < 0 || x.LaunchBonus > 150 ||
		x.LaunchSeconds <= 0 || x.LaunchSeconds > 5 || x.GrazeMeters <= 0 || x.GrazeMeters > 4 ||
		x.GrazeEnergy < 0 || x.GrazeEnergy > 3 || x.SafeFactor < .7 || x.SafeFactor > 1 || x.FastFactor < 1 || x.FastFactor > 1.5 ||
		x.SafeEnergy < 0 || x.SafeEnergy > 3 || x.SurvivalAcceleration <= 0 || x.SurvivalAcceleration > 10 ||
		x.SurvivalExtraCap < 0 || x.SurvivalExtraCap > 240 || len(x.UltimateSeconds) != 5 {
		panic("invalid settings/formats.json")
	}
	for i, v := range x.UltimateSeconds {
		if v < .5 || v > 12 {
			panic("invalid ultimate duration")
		}
		ultimateTicks[i] = ticks(v)
	}
	tuning = x
}
