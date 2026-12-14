package api_test

import (
	"context"
	"fmt"
	"sync"
	"testing"
	"time"
)

func holdKey(prefix string, i int) string {
	return fmt.Sprintf("%s-%d-%d", prefix, i, time.Now().UnixNano())
}

func release(g *client, id string) resp {
	return g.do("POST", "/bookings/"+id+"/release", nil)
}

// held takes a one-room hold of the given room for one night and returns the answer.
func held(g *client, hotel, room string, night, rooms int) resp {
	q := quote(g, hotel, room, night, night+1, rooms, rooms)
	return hold(g, q.str("id"), holdKey("held", night))
}

func TestAGuestCanHaveOnlyTwoUnpaidHolds(t *testing.T) {
	hotel, room := groupHotel(t, adminClient(t), "Hold Limit", 20)
	g, _ := realGuest(t, "limit")

	first := held(g, hotel, room, 30, 1)
	q := quote(g, hotel, room, 31, 32, 1, 1)
	key := holdKey("second", 31)
	second := hold(g, q.str("id"), key)
	if first.status != 200 || second.status != 200 {
		t.Fatalf("two holds are allowed: %d %s / %d %s", first.status, first.raw, second.status, second.raw)
	}
	third := held(g, hotel, room, 32, 3)
	if third.status != 409 || third.str("error", "code") != "HOLD_LIMIT" {
		t.Fatalf("the third hold is refused: %d %s", third.status, third.raw)
	}
	if n := bookedNight(t, room, 32); n != 0 {
		t.Fatalf("a refused hold takes no rooms: %d", n)
	}
	// A retry of a hold already placed is not a new hold.
	if r := hold(g, q.str("id"), key); r.status != 200 || r.str("id") != second.str("id") {
		t.Fatalf("a retry returns the same hold: %d %s", r.status, r.raw)
	}
	other, _ := realGuest(t, "limit-other")
	if r := held(other, hotel, room, 32, 1); r.status != 200 {
		t.Fatalf("the limit is per account: %d %s", r.status, r.raw)
	}

	// Releasing one makes room for another.
	if r := release(g, first.str("id")); r.status != 200 {
		t.Fatalf("release: %d %s", r.status, r.raw)
	}
	third = held(g, hotel, room, 33, 1)
	if third.status != 200 {
		t.Fatalf("after a release: %d %s", third.status, third.raw)
	}
	// So does paying for one.
	payOnline(t, g, second.str("id"), "succeeded")
	fourth := held(g, hotel, room, 34, 1)
	if fourth.status != 200 {
		t.Fatalf("after paying: %d %s", fourth.status, fourth.raw)
	}
	// And a hold whose time is up, even before the sweeper has closed it.
	if _, err := pool.Exec(context.Background(), `UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1`, third.str("id")); err != nil {
		t.Fatal(err)
	}
	if r := held(g, hotel, room, 35, 1); r.status != 200 {
		t.Fatalf("an expired hold does not count: %d %s", r.status, r.raw)
	}
}

func TestHoldsAskedForAtTheSameMomentStillStopAtTwo(t *testing.T) {
	hotel, room := groupHotel(t, adminClient(t), "Hold Race", 20)
	g, _ := realGuest(t, "race")
	var quotes []string
	for i := 0; i < 6; i++ {
		quotes = append(quotes, quote(g, hotel, room, 40+i, 41+i, 1, 1).str("id"))
	}
	var wg sync.WaitGroup
	results := make([]resp, len(quotes))
	start := make(chan struct{})
	for i, id := range quotes {
		wg.Add(1)
		go func(i int, id string) {
			defer wg.Done()
			<-start
			results[i] = hold(g, id, holdKey("race", i))
		}(i, id)
	}
	close(start)
	wg.Wait()
	ok, refused := 0, 0
	for _, r := range results {
		switch {
		case r.status == 200:
			ok++
		case r.status == 409 && r.str("error", "code") == "HOLD_LIMIT":
			refused++
		default:
			t.Errorf("unexpected answer: %d %s", r.status, r.raw)
		}
	}
	if ok != 2 || refused != 4 {
		t.Fatalf("two of six holds get through: %d held, %d refused", ok, refused)
	}
}

func TestReleasingAHoldGivesTheRoomsBackAtOnce(t *testing.T) {
	admin := adminClient(t)
	hotel, room := groupHotel(t, admin, "Release", 12)
	g, _ := realGuest(t, "release")
	other, _ := realGuest(t, "release-other")

	h := held(g, hotel, room, 50, 12)
	if h.status != 200 {
		t.Fatalf("hold every room: %d %s", h.status, h.raw)
	}
	id := h.str("id")
	if r := quote(other, hotel, room, 50, 51, 1, 1); r.status != 409 {
		t.Fatalf("while held, the rooms are taken: %d %s", r.status, r.raw)
	}
	if r := release(other, id); r.status != 404 {
		t.Fatalf("another guest cannot release it: %d %s", r.status, r.raw)
	}
	before := analyticsOf(t, admin, 1)

	r := release(g, id)
	if r.status != 200 || r.str("status") != "EXPIRED" || r.body["released"] != true {
		t.Fatalf("release: %d %s", r.status, r.raw)
	}
	if n := bookedNight(t, room, 50); n != 0 {
		t.Fatalf("the rooms are free again: %d", n)
	}
	if r := release(g, id); r.status != 200 || bookedNight(t, room, 50) != 0 {
		t.Fatalf("releasing twice is harmless: %d %s (%d)", r.status, r.raw, bookedNight(t, room, 50))
	}
	if r := g.do("POST", "/bookings/"+id+"/pay", map[string]string{"method": "telebirr"}); r.status != 409 || r.str("error", "code") != "HOLD_EXPIRED" {
		t.Fatalf("a released hold cannot be paid: %d %s", r.status, r.raw)
	}
	if after := analyticsOf(t, admin, 1); num(after, "cancelled_by_guest") != num(before, "cancelled_by_guest") {
		t.Fatalf("giving up a hold is not a cancellation: %v then %v", before["cancelled_by_guest"], after["cancelled_by_guest"])
	}
	if h := held(other, hotel, room, 50, 12); h.status != 200 {
		t.Fatalf("someone else can take the rooms straight away: %d %s", h.status, h.raw)
	}

	// A hold that had already run out just expired: it is not shown as released.
	late := held(g, hotel, room, 51, 1)
	if _, err := pool.Exec(context.Background(), `UPDATE bookings SET hold_expires_at = now() - interval '1 second' WHERE id = $1`, late.str("id")); err != nil {
		t.Fatal(err)
	}
	if r := release(g, late.str("id")); r.status != 200 || r.str("status") != "EXPIRED" || r.body["released"] != false || bookedNight(t, room, 51) != 0 {
		t.Fatalf("release after time ran out: %d %s", r.status, r.raw)
	}

	// A paid booking is not a hold: it is cancelled, with its refund rules, not released.
	paid := held(g, hotel, room, 52, 1).str("id")
	payOnline(t, g, paid, "succeeded")
	if r := release(g, paid); r.status != 409 || r.str("error", "code") != "INVALID_STATE" || bookedNight(t, room, 52) != 1 {
		t.Fatalf("release a paid booking: %d %s", r.status, r.raw)
	}
}

func TestAPaymentArrivingForAReleasedHoldIsRefunded(t *testing.T) {
	hotel, room := groupHotel(t, adminClient(t), "Release Refund", 12)
	g, _ := realGuest(t, "release-pay")
	id := held(g, hotel, room, 55, 2).str("id")
	// The guest opened the payment page, then released the hold, and the page was completed anyway.
	pay := g.do("POST", "/bookings/"+id+"/pay", map[string]string{"method": "telebirr"})
	if pay.status != 200 {
		t.Fatalf("pay: %d %s", pay.status, pay.raw)
	}
	if r := release(g, id); r.status != 200 || r.body["released"] != true {
		t.Fatalf("release with a payment waiting: %d %s", r.status, r.raw)
	}
	completeAt(t, pay.str("session", "payment_url"), "succeeded")
	b := g.do("GET", "/bookings/"+id, nil)
	if b.str("status") != "EXPIRED" || b.num("late_refund_santim") <= 0 {
		t.Fatalf("the money goes back: %s", b.raw)
	}
	if n := bookedNight(t, room, 55); n != 0 {
		t.Fatalf("the rooms stay free: %d", n)
	}
}
