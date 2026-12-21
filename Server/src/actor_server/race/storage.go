package race

import (
	"context"
	"go.mongodb.org/mongo-driver/bson"
	"go.mongodb.org/mongo-driver/mongo"
	"go.mongodb.org/mongo-driver/mongo/options"
	"log"
	"mixture/proto/mutual_pb/pb"
	"os"
	"sync/atomic"
	"time"
)

type storage struct {
	online atomic.Bool
	jobs   chan func(context.Context, *mongo.Database) error
}
type record struct {
	Id     string
	Name   string
	Finish uint32
	Rank   uint32
	At     time.Time
	Track  uint32
}

func startStore() *storage {
	uri := os.Getenv("NEON_MONGO")
	if uri == "" {
		uri = "mongodb://127.0.0.1:27018"
	}
	client, err := mongo.Connect(context.Background(), options.Client().ApplyURI(uri).SetServerSelectionTimeout(2*time.Second))
	if err != nil {
		log.Fatal(err)
	}
	s := &storage{jobs: make(chan func(context.Context, *mongo.Database) error, 1024)}
	dbName := os.Getenv("NEON_DB")
	if dbName == "" {
		dbName = "neon_drift_live"
	}
	db := client.Database(dbName)
	go func() {
		timer := time.NewTicker(10 * time.Second)
		ping := func(ctx context.Context, _ *mongo.Database) error { return client.Ping(ctx, nil) }
		job := ping
		for {
			ctx, cancel := context.WithTimeout(context.Background(), 4*time.Second)
			err := job(ctx, db)
			cancel()
			s.online.Store(err == nil)
			if err != nil {
				log.Println("MongoDB:", err)
			}
			select {
			case job = <-s.jobs:
			case <-timer.C:
				job = ping
			}
		}
	}()
	return s
}
func (s *storage) enqueue(job func(context.Context, *mongo.Database) error) bool {
	select {
	case s.jobs <- job:
		return true
	default:
		s.online.Store(false)
		log.Print("MongoDB queue full")
		return false
	}
}
func (s *storage) profile(id, name string, character uint32) {
	s.enqueue(func(ctx context.Context, db *mongo.Database) error {
		_, err := db.Collection("players").UpdateByID(ctx, id, bson.M{"$set": bson.M{"name": name, "character": character, "seen": time.Now()}}, options.Update().SetUpsert(true))
		return err
	})
}
func (s *storage) save(list []*pb.Rider, track uint32) {
	for i, p := range list {
		if p.Bot || !p.Online {
			continue
		}
		rec := record{p.Id, p.Name, p.Finish, uint32(i + 1), time.Now(), track}
		s.enqueue(func(ctx context.Context, db *mongo.Database) error {
			if _, err := db.Collection("history").InsertOne(ctx, rec); err != nil {
				return err
			}
			_, err := db.Collection("players").UpdateByID(ctx, rec.Id, bson.M{"$min": bson.M{"finish": rec.Finish}, "$set": bson.M{"id": rec.Id, "name": rec.Name}}, options.Update().SetUpsert(true))
			return err
		})
	}
}
func (s *storage) query(sid uint32, id, op string) {
	s.enqueue(func(ctx context.Context, db *mongo.Database) error {
		col, filter, order := "players", bson.M{"finish": bson.M{"$gt": 0}}, bson.D{{Key: "finish", Value: 1}}
		if op == "history" {
			col = "history"
			filter = bson.M{"id": id}
			order = bson.D{{Key: "at", Value: -1}}
		}
		cur, err := db.Collection(col).Find(ctx, filter, options.Find().SetSort(order).SetLimit(10))
		var records []record
		if err == nil {
			err = cur.All(ctx, &records)
		}
		if err != nil {
			send(sid, &pb.S2CRace{Error: "MongoDB 暂不可用"})
			return err
		}
		msg := &pb.S2CRace{Phase: op}
		for _, row := range records {
			msg.Records = append(msg.Records, &pb.Rider{Id: row.Id, Name: row.Name, Finish: row.Finish, Slot: row.Rank, Track: row.Track})
		}
		send(sid, msg)
		return nil
	})
}
