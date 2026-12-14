package api_test

import (
	"fmt"
	"testing"
	"time"
)

// Group bookings and long stays: up to 100 rooms, 500 guests and 365 nights, still limited by the rooms free on every night.

// groupHotel is a calendar test hotel with one room type big enough for a group.
func groupHotel(t *testing.T, admin *client, name string, rooms int) (hotel, room string) {
	t.Helper()
	hotel, _ = pricingHotel(t, admin, name)
	rm := admin.do("POST", "/admin/hotels/"+hotel+"/rooms", map[string]any{"name": "Group Double", "capacity": 2, "total_rooms": rooms, "amenities": []string{"TV"}})
	room = rm.str("id")
	if rm.status != 200 || room == "" {
		t.Fatalf("create room: %d %s", rm.status, rm.raw)
	}
	if r := admin.do("PUT", "/admin/hotels/"+hotel+"/rooms/"+room+"/price", map[string]any{"price_santim": calBase}); r.status != 200 {
		t.Fatalf("set price: %d %s", r.status, r.raw)
	}
	return hotel, room
}

func TestAGroupCanBookTwelveOrAHundredRooms(t *testing.T) {
	admin := adminClient(t)
	hotel, room := groupHotel(t, admin, "Conference Hotel", 120)
	cfg := loadPricing(t)
	g, _ := realGuest(t, "group")

	q := quote(g, hotel, room, 40, 42, 24, 12)
	_, _, want := cfg.totals(12 * 2 * calBase)
	if q.status != 200 || int(q.num("rooms")) != 12 || int(q.num("guests")) != 24 || int64(q.num("total_santim")) != want {
		t.Fatalf("12 rooms, 2 nights, want %d: %d %s", want, q.status, q.raw)
	}
	b := hold(g, q.str("id"), fmt.Sprintf("group-12-%d", time.Now().UnixNano()))
	if b.status != 200 || int(b.num("rooms")) != 12 || b.str("status") != "HELD" {
		t.Fatalf("hold 12 rooms: %d %s", b.status, b.raw)
	}
	for _, night := range []int{40, 41} {
		if n := bookedNight(t, room, night); n != 12 {
			t.Fatalf("night %d: 12 rooms taken, got %d", night, n)
		}
	}
	// 108 are left on those nights, so 100 can still be priced; on free nights 100 can be priced and held too.
	if q := quote(g, hotel, room, 40, 42, 200, 100); q.status != 200 || int(q.num("rooms_available")) != 108 {
		t.Fatalf("100 of the 108 left: %d %s", q.status, q.raw)
	}
	big := quote(g, hotel, room, 50, 51, 100, 100)
	if big.status != 200 {
		t.Fatalf("100 rooms: %d %s", big.status, big.raw)
	}
	if b := hold(g, big.str("id"), fmt.Sprintf("group-100-%d", time.Now().UnixNano())); b.status != 200 || int(b.num("rooms")) != 100 {
		t.Fatalf("hold 100 rooms: %d %s", b.status, b.raw)
	}
	// Only 20 are left there now.
	if q := quote(g, hotel, room, 50, 51, 21, 21); q.status != 409 || q.str("error", "code") != "SOLD_OUT" {
		t.Fatalf("21 of 20 rooms: %d %s", q.status, q.raw)
	}

	for name, bad := range map[string]struct{ guests, rooms, status int }{
		"101 rooms":               {101, 101, 400},
		"fewer guests than rooms": {11, 12, 400},
		"501 guests":              {501, 100, 400},
		"too many for the rooms":  {25, 12, 409},
	} {
		if r := quote(g, hotel, room, 60, 61, bad.guests, bad.rooms); r.status != bad.status {
			t.Errorf("%s: want %d, got %d %s", name, bad.status, r.status, r.raw)
		}
	}

	search := func(guests, rooms int) resp {
		return g.do("GET", fmt.Sprintf("/search?q=Conference+Hotel&check_in=%s&check_out=%s&guests=%d&rooms=%d", day(70), day(72), guests, rooms), nil)
	}
	if hit := searchHit(search(41, 21), hotel); hit == nil || hit["available"] != true {
		t.Errorf("a party of 41 in 21 rooms finds the hotel: %v", hit)
	}
	if r := search(500, 100); r.status != 200 {
		t.Errorf("500 guests in 100 rooms can be searched: %d %s", r.status, r.raw)
	}
	for _, bad := range [][2]int{{101, 101}, {501, 100}} {
		if r := search(bad[0], bad[1]); r.status != 400 {
			t.Errorf("search guests %d rooms %d must be refused: %d", bad[0], bad[1], r.status)
		}
	}
}

func TestAStayOfUpToAYearCanBeBooked(t *testing.T) {
	admin := adminClient(t)
	hotel, room := groupHotel(t, admin, "Long Stay Residence", 3)
	cfg := loadPricing(t)
	g, _ := realGuest(t, "longstay")

	q := quote(g, hotel, room, 1, 366, 1, 1)
	_, _, want := cfg.totals(365 * calBase)
	if q.status != 200 || int(q.num("nights")) != 365 || int64(q.num("total_santim")) != want {
		t.Fatalf("365 nights, want %d: %d %s", want, q.status, q.raw)
	}
	if b := hold(g, q.str("id"), fmt.Sprintf("year-%d", time.Now().UnixNano())); b.status != 200 || int(b.num("nights")) != 365 {
		t.Fatalf("hold a year: %d %s", b.status, b.raw)
	}
	for _, night := range []int{1, 200, 365} {
		if n := bookedNight(t, room, night); n != 1 {
			t.Fatalf("night %d of the year is taken: %d", night, n)
		}
	}
	if r := quote(g, hotel, room, 1, 367, 1, 1); r.status != 400 {
		t.Errorf("366 nights: want 400, got %d %s", r.status, r.raw)
	}
}

func TestANinetyNightStayFollowsTheCalendarAndCanBeMoved(t *testing.T) {
	admin := adminClient(t)
	hotel, room := groupHotel(t, admin, "Season House", 4)
	owner := hotelFor(t)
	cfg := loadPricing(t)
	const nights, start, weekend, season, override = 90, 80, 260000, 350000, 410000
	path := "/partner/hotels/" + hotel + "/rooms/" + room
	if r := owner.do("PUT", path+"/weekend-rate", map[string]any{"price_santim": weekend, "days": []int{5, 6}}); r.status != 200 {
		t.Fatalf("weekend: %d %s", r.status, r.raw)
	}
	if r := owner.do("POST", path+"/seasons", map[string]any{"label": "Long rains", "price_santim": season, "starts_on": day(start + 20), "ends_on": day(start + 49)}); r.status != 200 {
		t.Fatalf("season: %d %s", r.status, r.raw)
	}
	if r := owner.do("PUT", path+"/overrides/"+day(start+75), map[string]any{"price_santim": override}); r.status != 200 {
		t.Fatalf("day price: %d %s", r.status, r.raw)
	}
	// What the nights [from, from+90) cost for one room: the day price, else the season, else Friday and Saturday, else the base.
	price := func(from int) (sum int64) {
		for o := from; o < from+nights; o++ {
			d, _ := time.Parse("2006-01-02", day(o))
			switch {
			case o == start+75:
				sum += override
			case o >= start+20 && o <= start+49:
				sum += season
			case d.Weekday() == time.Friday || d.Weekday() == time.Saturday:
				sum += weekend
			default:
				sum += calBase
			}
		}
		return sum
	}

	g, _ := realGuest(t, "season90")
	q := quote(g, hotel, room, start, start+nights, 4, 2)
	_, _, want := cfg.totals(2 * price(start))
	if q.status != 200 || int(q.num("nights")) != nights || int64(q.num("total_santim")) != want {
		t.Fatalf("90 mixed nights in 2 rooms, want %d: %d %s", want, q.status, q.raw)
	}
	if ns := q.body["night_prices"].([]any); len(ns) != nights || q.body["rates_vary"] != true {
		t.Fatalf("every night is listed: %d", len(ns))
	}
	search := g.do("GET", fmt.Sprintf("/search?q=Season+House&check_in=%s&check_out=%s&guests=4&rooms=2", day(start), day(start+nights)), nil)
	if hit := searchHit(search, hotel); hit == nil || hit["available"] != true {
		t.Fatalf("search finds a 90-night stay: %s", search.raw)
	}
	id := hold(g, q.str("id"), fmt.Sprintf("season90-%d", time.Now().UnixNano())).str("id")
	payOnline(t, g, id, "succeeded")
	if r := owner.do("POST", "/partner/bookings/"+id+"/accept", nil); r.status != 200 {
		t.Fatalf("accept: %d %s", r.status, r.raw)
	}

	// Move 30 nights later: most nights overlap, the guest's own rooms are not counted twice.
	to := start + 30
	_, _, moved := cfg.totals(2 * price(to))
	cq := quoteChange(g, id, to, to+nights)
	if cq.status != 200 || int64(cq.num("new_total_santim")) != moved {
		t.Fatalf("quote the move, want %d: %d %s", moved, cq.status, cq.raw)
	}
	r := confirmChange(g, id, to, to+nights, float64(moved))
	if r.status != 200 {
		t.Fatalf("move: %d %s", r.status, r.raw)
	}
	if pend := pendingOf(r); pend != nil {
		completeAt(t, pend["payment"].(map[string]any)["payment_url"].(string), "succeeded")
	}
	b := g.do("GET", "/bookings/"+id, nil)
	if b.str("check_in") != day(to) || int(b.num("nights")) != nights || int64(b.num("total_santim")) != moved {
		t.Fatalf("moved and repriced: %s", b.raw)
	}
	for night, rooms := range map[int]int{start: 0, to - 1: 0, to: 2, start + nights - 1: 2, start + nights: 2, to + nights - 1: 2, to + nights: 0} {
		if n := bookedNight(t, room, night); n != rooms {
			t.Errorf("night %d after the move: want %d rooms, got %d", night, rooms, n)
		}
	}
}

func TestAHotelCanRecordAWalkInForMonths(t *testing.T) {
	admin := adminClient(t)
	hotel, room := groupHotel(t, admin, "Walk-in Lodge", 20)
	owner := hotelFor(t)
	block := func(nights, rooms int) resp {
		return owner.do("POST", "/partner/rooms/blocks", map[string]any{"property_id": hotel, "room_type_id": room, "check_in": day(0), "check_out": day(nights),
			"rooms": rooms, "kind": "walk_in", "guest_name": "Abebe Kebede"})
	}
	if r := block(90, 15); r.status != 200 {
		t.Fatalf("a 90-night walk-in for 15 rooms: %d %s", r.status, r.raw)
	}
	for night, taken := range map[int]int{0: 15, 89: 15, 90: 0} { // the rooms are free again on the check-out day
		if n := bookedNight(t, room, night); n != taken {
			t.Fatalf("night %d: want %d rooms taken, got %d", night, taken, n)
		}
	}
	if r := block(366, 1); r.status != 400 {
		t.Errorf("366 nights must be refused: %d %s", r.status, r.raw)
	}
}
