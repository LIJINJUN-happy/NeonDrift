package race

import (
	"mixture/proto/mutual_pb/pb"
	"testing"
)

func TestCharacterSelection(t *testing.T) {
	p := &player{sid: 1, Rider: &pb.Rider{Id: "pilot", Online: true}}
	var last *pb.S2CRace
	g := game{sessions: map[uint32]*player{1: p}, store: &storage{}, send: func(_ uint32, s *pb.S2CRace) { last = s }}
	choose := func(id uint32) { g.command(1, &pb.C2SRace{Op: "select", Character: id}) }
	choose(characterCount)
	if last.Error == "" || p.Character != 0 {
		t.Fatal("invalid character accepted")
	}
	// Seed an equipped player and verify the race lifecycle independently of MongoDB.
	p.Character = 2
	p.room = &room{members: []*player{p}, mode: "private", phase: "waiting"}
	choose(1)
	if last.Error == "" || p.Character != 2 {
		t.Fatal("changed character inside room")
	}
	p.room.countdown(0)
	g.snapshot(p)
	if last.Character != 2 || last.Riders[0].Character != 2 {
		t.Fatal("lost selected character")
	}
	seen := map[uint32]bool{}
	for _, r := range last.Riders {
		if seen[r.Character] || r.Character >= characterCount {
			t.Fatal("invalid AI selection")
		}
		seen[r.Character] = true
	}
}
