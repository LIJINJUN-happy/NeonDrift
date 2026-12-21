package race

import (
	"fmt"
	"mixture/proto/mutual_pb/pb"
)

func (r *room) resolve(t int) bool {
	elapsed := t - r.start
	if r.kind == endurance {
		p := r.members[0]
		if p.Armor == 0 {
			p.Finish = uint32(elapsed * 1000 / hz)
			p.Speed = 0
			r.verdict = fmt.Sprintf("飞行距离 %d 米", int(p.Distance))
			return true
		}
		return false
	}
	if r.kind == knockout {
		active := 0
		var tail *player
		for _, p := range r.members {
			if p.Out == 0 {
				active++
				if tail == nil || tail.Distance >= p.Distance {
					tail = p
				}
			}
		}
		if active > 1 && elapsed >= r.cutAt {
			tail.Out = uint32(active)
			tail.Speed = 0
			tail.Boost = false
			tail.effect("已淘汰", t)
			active--
			r.cutAt += tuning.CutSeconds * hz
		}
		if active <= 1 {
			for _, p := range r.members {
				if p.Out == 0 {
					p.Finish = uint32(elapsed * 1000 / hz)
					r.verdict = "胜者 · " + p.Name
				}
			}
			return true
		}
		return false
	}
	for _, p := range r.members {
		if p.Finish == 0 {
			return false
		}
	}
	if r.kind == teams {
		var scores [3]uint32
		order := r.standings()
		for i, p := range order {
			p.Points = []uint32{5, 3, 2, 1}[i]
			scores[p.Team] += p.Points
		}
		win := uint32(1)
		if scores[2] > scores[1] {
			win = 2
		}
		r.verdict = fmt.Sprintf("青队 %d ∶ %d 红队 · %s队胜", scores[1], scores[2], []string{"", "青", "红"}[win])
	}
	if r.kind == timeTrial && r.replay != nil {
		delta := (float64(r.members[0].Finish) - float64(r.replay.Time)) / 1000
		r.verdict = fmt.Sprintf("对比 %s · %+.3f 秒", r.replay.Name, delta)
	}
	return true
}
func (r *room) extras(out *pb.S2CRace, p *player, elapsed int) {
	out.Kind = r.kind
	out.Verdict = r.verdict
	if r.phase != "race" && r.phase != "countdown" {
		return
	}
	if r.phase == "countdown" {
		elapsed = 0
	}
	out.Tick = uint32(elapsed)
	if r.kind == knockout {
		out.NextCut = uint32(max(0, r.cutAt-elapsed) * 1000 / hz)
	}
	view := p
	if p.Out != 0 {
		for _, q := range r.members {
			if q.Out == 0 && (view.Out != 0 || q.Distance > view.Distance) {
				view = q
			}
		}
	}
	out.Features = r.features(view, elapsed)
	if r.replay != nil {
		out.Ghost = r.replay.sample(elapsed)
	}
}
func (r *room) finishGame(g *game) {
	if r.kind == endurance {
		p := r.members[0]
		g.store.saveSurvival(p.Id, p.Name, r.track, p.Distance)
	} else if r.kind == standard || r.kind == timeTrial {
		for _, p := range r.members {
			if !p.Bot && p.Online && len(p.trace) > 1 {
				g.store.saveReplay(replay{Player: p.Id, Name: p.Name, Track: r.track, Character: p.Character, Time: p.Finish, Frames: p.trace})
			}
		}
		if r.mode != "practice" {
			g.store.save(r.results, r.track)
		}
	}
}
