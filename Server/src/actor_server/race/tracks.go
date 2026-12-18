package race

import (
	"crypto/rand"
	"encoding/json"
	"math/big"
	"mixture/src/common/tools"
	"os"
)

type trackInfo struct {
	Name    string `json:"name"`
	Code    string `json:"code"`
	Accent  string `json:"accent"`
	Detail  string `json:"detail"`
	Gates   []int  `json:"gates"`
	Heights []int  `json:"heights"`
}

const trackCount = 5

var tracks []trackInfo

func loadTracks() {
	file, err := tools.ResolveFilePath("settings/tracks.json")
	if err != nil {
		panic(err)
	}
	data, err := os.ReadFile(file)
	if err != nil {
		panic(err)
	}
	if err = json.Unmarshal(data, &tracks); err != nil {
		panic(err)
	}
	if len(tracks) != trackCount {
		panic("expected five tracks")
	}
	for _, m := range tracks {
		if len(m.Gates) != lap/interval || len(m.Heights) != lap/interval {
			panic("invalid track length: " + m.Name)
		}
		for j, s := range m.Gates {
			if (s != 1 && s != -1) || m.Heights[j] < -1 || m.Heights[j] > 1 {
				panic("invalid gate: " + m.Name)
			}
		}
	}
}
func drawTrack() uint32 {
	n, err := rand.Int(rand.Reader, big.NewInt(trackCount))
	if err != nil {
		panic(err)
	}
	return uint32(n.Int64())
}
func (r *room) center(i int) (float32, float32, float32) {
	track := tracks[r.track]
	j := (i - 1) % len(track.Gates)
	sign := float32(track.Gates[j])
	return -.41 * sign, .32 * float32(track.Heights[j]), .64 * sign
}
