package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// ---- the price-drop notice for hearted hotels (pricealerts.go)

// pricedHotel is a published hotel of its own, so changing its price disturbs no other test. It is hidden again afterwards.
type pricedHotel struct {
	admin          *client
	id, room, name string
}

func newPricedHotel(t *testing.T) pricedHotel {
	t.Helper()
	h := pricedHotel{admin: adminClient(t), name: fmt.Sprintf("Price Watch Lodge %d", time.Now().UnixNano())}
	ok := func(r resp) resp {
		if r.status != 200 {
			t.Fatalf("set up hotel: %d %s", r.status, r.raw)
		}
		return r
	}
	h.id = ok(h.admin.do("POST", "/admin/hotels", newHotelBody(h.name))).str("id")
	h.room = ok(h.admin.do("POST", "/admin/hotels/"+h.id+"/rooms", map[string]any{"name": "Standard", "capacity": 2, "total_rooms": 2, "amenities": []string{}})).str("id")
	h.price(t, 200000)
	ok(h.admin.do("PUT", "/admin/hotels/"+h.id+"/business", businessBody("")))
	body := newHotelBody(h.name)
	body["status"] = "active"
	ok(h.admin.do("PUT", "/admin/hotels/"+h.id, body))
	t.Cleanup(func() {
		if _, err := pool.Exec(context.Background(), `UPDATE properties SET status = 'draft' WHERE id = $1`, h.id); err != nil {
			t.Error(err)
		}
	})
	return h
}

func (h pricedHotel) price(t *testing.T, santim int) {
	t.Helper()
	if r := h.admin.do("PUT", "/admin/hotels/"+h.id+"/rooms/"+h.room+"/price", map[string]any{"price_santim": santim}); r.status != 200 {
		t.Fatalf("price: %d %s", r.status, r.raw)
	}
}

type watcher struct {
	guest *client
	phone string
}

func newWatcher(t *testing.T, withPhone bool) watcher {
	t.Helper()
	w := watcher{guest: newClient(t, "guest"), phone: fmt.Sprintf("watch-phone-%d", time.Now().UnixNano())}
	w.guest.signIn("email", uniqueEmail("watch"))
	if withPhone {
		w.addPhone(t)
	}
	return w
}

func (w watcher) addPhone(t *testing.T) {
	t.Helper()
	if r := registerToken(w.guest, "/me/devices/push-token", w.phone); r.status != 200 {
		t.Fatalf("phone: %d %s", r.status, r.raw)
	}
}

func (w watcher) heart(t *testing.T, hotel string) {
	t.Helper()
	if r := w.guest.do("PUT", "/me/saved/"+hotel, nil); r.status != 200 {
		t.Fatalf("save: %d %s", r.status, r.raw)
	}
}

func (w watcher) notices() (out []message) {
	for _, m := range push.to(w.phone) {
		if m.data["type"] == "price_drop" {
			out = append(out, m)
		}
	}
	return out
}

// check runs the daily job as at midday in Addis Ababa, the given number of days from now.
func check(t *testing.T, daysLater int) {
	t.Helper()
	app.SendPriceAlerts(context.Background(), addisAt(t, 12).AddDate(0, 0, daysLater))
}

func TestAGuestIsToldWhenAHeartedHotelGetsCheaper(t *testing.T) {
	h, w := newPricedHotel(t), newWatcher(t, true)
	w.heart(t, h.id)
	check(t, 0)
	if n := w.notices(); len(n) != 0 {
		t.Fatalf("nothing has changed yet: %v", n)
	}

	h.price(t, 190000) // 5% off is not worth a message
	check(t, 0)
	if n := w.notices(); len(n) != 0 {
		t.Fatalf("a 5%% drop: %v", n)
	}

	h.price(t, 180000) // 10% below what it was when hearted
	app.SendPriceAlerts(context.Background(), addisAt(t, 22))
	if n := w.notices(); len(n) != 0 {
		t.Fatalf("no notices at night: %v", n)
	}
	check(t, 0)
	n := w.notices()
	if len(n) != 1 || n[0].data["property_id"] != h.id || n[0].data["channel"] != "price_alerts" || !strings.Contains(n[0].body, h.name) || !strings.Contains(n[0].body, "1,800") {
		t.Fatalf("the notice: %v", n)
	}
	check(t, 0)
	if len(w.notices()) != 1 {
		t.Fatalf("the same price is not news twice")
	}

	h.price(t, 150000)
	check(t, 3)
	if len(w.notices()) != 1 {
		t.Fatalf("at most one notice a week for a hotel")
	}
	check(t, 8)
	if len(w.notices()) != 2 {
		t.Fatalf("a week later the further drop is told: %v", w.notices())
	}
}

func TestAFullNightIsNotAPriceDrop(t *testing.T) {
	h, w := newPricedHotel(t), newWatcher(t, true)
	w.heart(t, h.id)
	check(t, 0)

	// One night at half price, but with no room left.
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `INSERT INTO rate_boosts (property_id, starts_on, ends_on, percent_bp) VALUES ($1, $2::date, $2::date, -5000)`, h.id, day(10)); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO inventory (room_type_id, night, capacity, held, booked) VALUES ($1, $2::date, 2, 0, 2)`, h.room, day(10)); err != nil {
		t.Fatal(err)
	}
	check(t, 0)
	if n := w.notices(); len(n) != 0 {
		t.Fatalf("a night nobody can book: %v", n)
	}
	if _, err := pool.Exec(ctx, `UPDATE inventory SET booked = 1 WHERE room_type_id = $1 AND night = $2::date`, h.room, day(10)); err != nil {
		t.Fatal(err)
	}
	check(t, 0)
	if len(w.notices()) != 1 {
		t.Fatalf("once a room is free the cheap night counts: %v", w.notices())
	}
}

func TestPriceNoticesCanBeSwitchedOffAndNeedAPhone(t *testing.T) {
	h := newPricedHotel(t)
	off, later := newWatcher(t, true), newWatcher(t, false)
	if r := off.guest.do("GET", "/me/price-alerts", nil); r.status != 200 || r.body["enabled"] != true {
		t.Fatalf("on until switched off: %d %s", r.status, r.raw)
	}
	if r := off.guest.do("PUT", "/me/price-alerts", map[string]any{}); r.status != 400 {
		t.Fatalf("no choice given: %d", r.status)
	}
	if r := off.guest.do("PUT", "/me/price-alerts", map[string]any{"enabled": false}); r.status != 200 || r.body["enabled"] != false {
		t.Fatalf("switch off: %d %s", r.status, r.raw)
	}
	if r := newClient(t, "guest").do("PUT", "/me/price-alerts", map[string]any{"enabled": false}); r.status != 401 {
		t.Fatalf("signed out: %d", r.status)
	}

	off.heart(t, h.id)
	later.heart(t, h.id)
	check(t, 0)
	h.price(t, 100000)
	check(t, 0)
	if n := off.notices(); len(n) != 0 {
		t.Fatalf("switched off: %v", n)
	}

	// A guest whose phone could not get messages yet hears about it once it can.
	later.addPhone(t)
	check(t, 0)
	if len(later.notices()) != 1 {
		t.Fatalf("told once the phone is there: %v", later.notices())
	}
}
