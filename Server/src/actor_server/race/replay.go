package race

import (
	"context"
	"fmt"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
	"math"
	"mixture/proto/mutual_pb/pb"
)

type sample struct {
	Tick            int
	D, X, Y, Thrust float32
	Lane            int32
}
type replay struct {
	Player, Name           string
	Track, Character, Time uint32
	Frames                 []sample
}

func (p *player) record(elapsed int) {
	p.trace = append(p.trace, sample{elapsed, p.Distance, p.X, p.Y, p.Thrust, p.Lane})
}
func (r *replay) sample(t int) *pb.Rider {
	i := min(t/3, len(r.Frames)-1)
	a, b := r.Frames[i], r.Frames[min(i+1, len(r.Frames)-1)]
	u := min(float32(1), float32(t-a.Tick)/float32(max(1, b.Tick-a.Tick)))
	p := &pb.Rider{Id: "ghost", Slot: 8, Name: r.Name, Character: r.Character, X: a.X + u*(b.X-a.X), Y: a.Y + u*(b.Y-a.Y), Distance: a.D + u*(b.D-a.D), Thrust: a.Thrust, Lane: a.Lane, Speed: (b.D - a.D) * hz / float32(max(1, b.Tick-a.Tick))}
	if p.Distance >= finish {
		p.Finish = r.Time
		p.Speed = 0
	}
	return p
}
func guide(track uint32) *replay {
	p := &player{Rider: &pb.Rider{Bot: true, Id: "guide", Character: 1}}
	r := room{track: track, mode: "practice", kind: standard, members: []*player{p}}
	r.countdown(-3 * hz)
	p.record(0)
	for i := 1; p.Finish == 0 && i < 6000; i++ {
		r.step(i)
		if i%3 == 0 || p.Finish != 0 {
			p.record(i)
		}
	}
	return &replay{Name: "领航员", Character: 1, Time: p.Finish, Track: track, Frames: p.trace}
}

type loadedReplay struct {
	sid   uint32
	rival string
	data  replay
	err   error
}

func (g *game) loadReplay(p *player, c *pb.C2SRace) {
	sid, id, track, rival := p.sid, p.Id, c.Track, c.Rival
	if rival == "" {
		rival = id
	}
	ok := g.store.enqueue(func(ctx context.Context, db *mongo.Database) error {
		var rec replay
		err := db.Collection("ghosts").FindOne(ctx, bson.M{"player": rival, "track": track}).Decode(&rec)
		g.loaded <- loadedReplay{sid, rival, rec, err}
		if err == mongo.ErrNoDocuments {
			return nil
		}
		return err
	})
	if !ok {
		p.loading = false
		g.fail(sid, "读取繁忙，请重试")
	}
}
func (g *game) acceptReplay(result loadedReplay) {
	p := g.sessions[result.sid]
	if p == nil || !p.loading {
		return
	}
	p.loading = false
	if p.room != nil {
		return
	}
	rec := result.data
	if result.err != nil || len(rec.Frames) < 2 || rec.Character >= characterCount || rec.Track >= trackCount {
		g.fail(p.sid, "未找到轨迹，请先跑完单人练习或选择领航员")
		return
	}
	r := g.create("practice")
	r.kind = timeTrial
	r.track = rec.Track
	r.rival = result.rival
	r.replay = &rec
	g.join(p, r)
	r.countdown(g.tick)
}
func key(track uint32, id string) string { return fmt.Sprintf("%d/%s", track, id) }
func (s *storage) saveReplay(rec replay) {
	s.enqueue(func(ctx context.Context, db *mongo.Database) error {
		col := db.Collection("ghosts")
		// Writes are serialized through the storage worker, with one best run per track.
		filter := bson.M{"_id": key(rec.Track, rec.Player)}
		var best struct{ Time uint32 }
		err := col.FindOne(ctx, filter, options.FindOne().SetProjection(bson.M{"time": 1})).Decode(&best)
		if err != nil && err != mongo.ErrNoDocuments {
			return err
		}
		if best.Time != 0 && best.Time <= rec.Time {
			return nil
		}
		_, err = col.ReplaceOne(ctx, filter, rec, options.Replace().SetUpsert(true))
		return err
	})
}
func (s *storage) saveSurvival(id, name string, track uint32, distance float32) {
	s.enqueue(func(ctx context.Context, db *mongo.Database) error {
		_, err := db.Collection("endurance").UpdateByID(ctx, id, bson.M{"$max": bson.M{"distance": math.Floor(float64(distance))}, "$set": bson.M{"player": id, "name": name}}, options.Update().SetUpsert(true))
		return err
	})
}
func (s *storage) specialBoard(sid uint32, op string, track uint32, name string) {
	s.enqueue(func(ctx context.Context, db *mongo.Database) error {
		col, filter, order := "ghosts", bson.M{"track": track}, bson.D{{Key: "time", Value: 1}}
		if name != "" && op == "ghostBoard" {
			filter["name"] = name
		}
		if op == "survivalBoard" {
			col = "endurance"
			filter = bson.M{}
			order = bson.D{{Key: "distance", Value: -1}}
		}
		cur, err := db.Collection(col).Find(ctx, filter, options.Find().SetProjection(bson.M{"frames": 0}).SetSort(order).SetLimit(10))
		var rows []struct {
			Player, Name string
			Time         uint32
			Distance     float32
		}
		if err == nil {
			err = cur.All(ctx, &rows)
		}
		if err != nil {
			send(sid, &pb.S2CRace{Error: "成绩服务不可用"})
			return err
		}
		msg := &pb.S2CRace{Phase: op, Track: track}
		for _, x := range rows {
			msg.Records = append(msg.Records, &pb.Rider{Id: x.Player, Name: x.Name, Finish: x.Time, Distance: x.Distance})
		}
		send(sid, msg)
		return nil
	})
}
