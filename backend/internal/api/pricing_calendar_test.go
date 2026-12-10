package api_test

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"
)

// Calendar pricing: open-ended base prices, weekend prices, seasons and single-date prices (pricing_calendar.go, migration 00046).

const calBase = int64(200000) // 2,000 ETB, the base price of the test room

// pricingHotel makes a published hotel whose owner is the demo owner, with one room type (5 rooms, sleeps 2) at calBase a night,
// breakfast at 300 ETB and a 10% non-refundable discount. It is hidden again when the test ends so other tests' searches do not see it.
func pricingHotel(t *testing.T, admin *client, name string) (hotel, room string) {
	t.Helper()
	h := admin.do("POST", "/admin/hotels", newHotelBody(fmt.Sprintf("%s %d", name, time.Now().UnixNano()%1_000_000)))
	hotel = h.str("id")
	if h.status != 200 || hotel == "" {
		t.Fatalf("create hotel: %d %s", h.status, h.raw)
	}
	rm := admin.do("POST", "/admin/hotels/"+hotel+"/rooms", map[string]any{"name": "Calendar Double", "capacity": 2, "total_rooms": 5, "amenities": []string{"TV"},
		"breakfast_santim": 30000, "nonrefundable_bps": 1000})
	room = rm.str("id")
	if rm.status != 200 || room == "" {
		t.Fatalf("create room: %d %s", rm.status, rm.raw)
	}
	if r := admin.do("PUT", "/admin/hotels/"+hotel+"/rooms/"+room+"/price", map[string]any{"price_santim": calBase}); r.status != 200 {
		t.Fatalf("set price: %d %s", r.status, r.raw)
	}
	if r := admin.do("POST", "/admin/hotels/"+hotel+"/staff", map[string]any{"contact": "owner@bookdan.test", "role": "owner"}); r.status != 200 {
		t.Fatalf("add owner: %d %s", r.status, r.raw)
	}
	ctx := context.Background()
	if _, err := pool.Exec(ctx, `UPDATE properties SET status = 'active' WHERE id = $1`, hotel); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Exec(context.Background(), `UPDATE properties SET status = 'hidden' WHERE id = $1`, hotel)
	})
	return hotel, room
}

// offsetOn returns the first day offset from `from` on whose Addis Ababa date falls on the weekday wd.
func offsetOn(from int, wd time.Weekday) int {
	for o := from; ; o++ {
		d, _ := time.Parse("2006-01-02", day(o))
		if d.Weekday() == wd {
			return o
		}
	}
}

type pricingCfg struct{ service, vat int64 }

func loadPricing(t *testing.T) pricingCfg {
	t.Helper()
	var c pricingCfg
	if err := pool.QueryRow(context.Background(), `SELECT service_bps, vat_bps FROM pricing_config WHERE id = 1`).Scan(&c.service, &c.vat); err != nil {
		t.Fatal(err)
	}
	return c
}

// totals is what priceStay charges for room charges `list` with no discount: whole santim, rounded half up.
func (c pricingCfg) totals(list int64) (subtotal, vat, total int64) {
	service := (list*c.service + 5000) / 10000
	vat = ((list+service)*c.vat + 5000) / 10000
	return list + service, vat, list + service + vat
}

func boosted(rate int64, bp int64) int64 { return (rate*(10000+bp) + 5000) / 10000 }

func sum(xs []int64) int64 {
	var s int64
	for _, x := range xs {
		s += x
	}
	return s
}

func roomOf(r resp, room string) map[string]any {
	rts, _ := r.body["room_types"].([]any)
	for _, x := range rts {
		if m := x.(map[string]any); m["id"] == room {
			return m
		}
	}
	return nil
}

func optionOf(room map[string]any, meal string, refundable bool) map[string]any {
	opts, _ := room["options"].([]any)
	for _, x := range opts {
		if m := x.(map[string]any); m["meal"] == meal && m["refundable"] == refundable {
			return m
		}
	}
	return nil
}

func searchHit(r resp, hotel string) map[string]any {
	items, _ := r.body["items"].([]any)
	for _, x := range items {
		if m := x.(map[string]any); m["id"] == hotel {
			return m
		}
	}
	return nil
}

func hotelName(t *testing.T, hotel string) string {
	var n string
	if err := pool.QueryRow(context.Background(), `SELECT name FROM properties WHERE id = $1`, hotel).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func auditCount(t *testing.T, action, hotel string) int {
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*)::int FROM audit_log WHERE action = $1 AND details->>'property_id' = $2`, action, hotel).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

// A base price no longer runs out: a price set 800 days ago (two years used to be the limit) still sells in search, on the hotel page
// and at checkout, also for a stay more than 730 days ahead.
func TestAnOpenEndedBasePriceNeverRunsOut(t *testing.T) {
	admin := adminClient(t)
	hotel, room := pricingHotel(t, admin, "Forever Lodge")
	ctx := context.Background()

	var until string
	if err := pool.QueryRow(ctx, `SELECT valid_to::text FROM rate_plans WHERE room_type_id = $1`, room).Scan(&until); err != nil || until != "2099-12-31" {
		t.Fatalf("the base price is saved with no end: %q %v", until, err)
	}
	// As if the price had been set 800 days ago.
	if _, err := pool.Exec(ctx, `UPDATE rate_plans SET valid_from = valid_from - 800 WHERE room_type_id = $1`, room); err != nil {
		t.Fatal(err)
	}

	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("forever"))
	s := guest.do("GET", "/search?check_in="+day(300)+"&check_out="+day(302)+"&q="+strings.ReplaceAll(hotelName(t, hotel), " ", "+"), nil)
	hit := searchHit(s, hotel)
	if s.status != 200 || hit == nil || hit["available"] != true || int64(hit["from_price_santim"].(float64)) != calBase {
		t.Fatalf("search still sells the room: %d %s", s.status, s.raw)
	}

	cfg := loadPricing(t)
	for _, in := range []int{60, 800} {
		p := guest.do("GET", "/properties/"+hotel+"?check_in="+day(in)+"&check_out="+day(in+3), nil)
		rm := roomOf(p, room)
		if p.status != 200 || rm == nil || int64(rm["price_santim"].(float64)) != calBase {
			t.Fatalf("the hotel page has the room %d days ahead: %d %s", in, p.status, p.raw)
		}
		if o := optionOf(rm, "room_only", true); o == nil || int64(o["stay_santim"].(float64)) != 3*calBase {
			t.Fatalf("the stay price is three nights: %v", rm)
		}
		q := quote(guest, hotel, room, in, in+3, 2, 1)
		_, _, total := cfg.totals(3 * calBase)
		if q.status != 200 || int64(q.num("total_santim")) != total || int64(q.num("nightly_santim")) != calBase || q.body["rates_vary"] != false {
			t.Fatalf("a quote %d days ahead: %d %s", in, q.status, q.raw)
		}
	}
}

// Each night takes the first of: the price for that date, the season, the weekend price, the base price. Holiday boosts, the room
// options, the service charge and VAT apply on top. A quote and a booking over nights of every kind add up to the santim, and what was
// sold stays frozen when the prices change later.
func TestCalendarPricesTakeOverrideThenSeasonThenWeekendThenBase(t *testing.T) {
	admin := adminClient(t)
	hotel, room := pricingHotel(t, admin, "Calendar Lodge")
	owner := hotelFor(t) // the demo owner, owner of the new hotel, in the partner app (the /hotel portal's API)
	ctx := context.Background()
	o := offsetOn(60, time.Wednesday) // nights: Wed o, Thu o+1, Fri o+2, Sat o+3, Sun o+4, Mon o+5
	path := "/partner/hotels/" + hotel + "/rooms/" + room

	if r := owner.do("PUT", path+"/weekend-rate", map[string]any{"price_santim": 260000}); r.status != 200 { // Friday and Saturday by default
		t.Fatalf("weekend price: %d %s", r.status, r.raw)
	}
	season := admin.do("POST", "/admin/hotels/"+hotel+"/rooms/"+room+"/seasons", map[string]any{"label": "Timkat", "price_santim": 350000, "starts_on": day(o + 3), "ends_on": day(o + 4)})
	if season.status != 200 || season.str("id") == "" {
		t.Fatalf("season: %d %s", season.status, season.raw)
	}
	for _, d := range []struct {
		off   int
		price int64
	}{{o + 4, 410000}, {o + 5, 150000}} {
		if r := owner.do("PUT", path+"/overrides/"+day(d.off), map[string]any{"price_santim": d.price}); r.status != 200 {
			t.Fatalf("day price: %d %s", r.status, r.raw)
		}
	}
	// A holiday boost (+10%) on Thursday still applies on top of the calendar.
	if _, err := pool.Exec(ctx, `INSERT INTO rate_boosts (property_id, starts_on, ends_on, percent_bp, label) VALUES ($1, $2::date, $2::date, 1000, 'test boost')`, hotel, day(o+1)); err != nil {
		t.Fatal(err)
	}

	// The calendar shows each night's own price (without boosts) and where it comes from.
	cal := owner.do("GET", path+"/pricing-calendar?from="+day(o)+"&days=30", nil)
	if cal.status != 200 {
		t.Fatalf("calendar: %d %s", cal.status, cal.raw)
	}
	nights := cal.body["nights"].([]any)
	if len(nights) != 30 {
		t.Fatalf("30 nights: %d", len(nights))
	}
	want := []struct {
		price  int64
		source string
	}{{calBase, "base"}, {calBase, "base"}, {260000, "weekend"}, {350000, "season"}, {410000, "override"}, {150000, "override"}, {calBase, "base"},
		{calBase, "base"}, {calBase, "base"}, {260000, "weekend"}, {260000, "weekend"}}
	for i, w := range want {
		n := nights[i].(map[string]any)
		if n["date"] != day(o+i) || int64(n["price_santim"].(float64)) != w.price || n["source"] != w.source {
			t.Errorf("night %d (%s): want %d %s, got %v", i, day(o+i), w.price, w.source, n)
		}
	}
	if n := nights[3].(map[string]any); n["season_label"] != "Timkat" || n["weekday"].(float64) != 6 {
		t.Errorf("Saturday in the season names it: %v", n)
	}
	if n := nights[4].(map[string]any); n["override_santim"].(float64) != 410000 || n["season_label"] != "Timkat" {
		t.Errorf("an override inside a season shows both: %v", n)
	}
	if ss := cal.body["seasons"].([]any); len(ss) != 1 || cal.body["weekend_price_santim"].(float64) != 260000 || int64(cal.body["base_price_santim"].(float64)) != calBase {
		t.Errorf("calendar metadata: %s", cal.raw)
	}
	if r := owner.do("GET", path+"/pricing-calendar?from="+day(o)+"&days=10", nil); r.status != 400 {
		t.Errorf("days is 30 to 60: %d", r.status)
	}

	// Per room and night: base, base + 10% boost, weekend, season over weekend, override over season, override over base.
	perNight := []int64{calBase, boosted(calBase, 1000), 260000, 350000, 410000, 150000}
	sources := []string{"base", "base", "weekend", "season", "override", "override"}
	cfg := loadPricing(t)

	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("calendar"))
	withProfile(guest)

	// Search and the hotel page price the stay the same way: the average night, and the exact stay total per option.
	avg := (sum(perNight) + 3) / 6
	s := guest.do("GET", "/search?check_in="+day(o)+"&check_out="+day(o+6)+"&q="+strings.ReplaceAll(hotelName(t, hotel), " ", "+"), nil)
	if hit := searchHit(s, hotel); hit == nil || int64(hit["from_price_santim"].(float64)) != avg {
		t.Fatalf("search price is the average night %d: %s", avg, s.raw)
	}
	pmax := fmt.Sprint(avg)
	if hit := searchHit(guest.do("GET", "/search?check_in="+day(o)+"&check_out="+day(o+6)+"&max_price="+pmax+"&q="+strings.ReplaceAll(hotelName(t, hotel), " ", "+"), nil), hotel); hit == nil {
		t.Errorf("a price filter at the average keeps the hotel")
	}
	if hit := searchHit(guest.do("GET", "/search?check_in="+day(o)+"&check_out="+day(o+6)+"&max_price="+fmt.Sprint(avg-100)+"&q="+strings.ReplaceAll(hotelName(t, hotel), " ", "+"), nil), hotel); hit != nil {
		t.Errorf("a price filter below the average drops the hotel")
	}
	prop := guest.do("GET", "/properties/"+hotel+"?check_in="+day(o)+"&check_out="+day(o+6), nil)
	rm := roomOf(prop, room)
	if rm == nil || int64(rm["price_santim"].(float64)) != avg || int64(optionOf(rm, "room_only", true)["stay_santim"].(float64)) != sum(perNight) {
		t.Fatalf("hotel page: %s", prop.raw)
	}

	// Two rooms, room only: the quote lists every night and adds up exactly.
	q := quote(guest, hotel, room, o, o+6, 2, 2)
	if q.status != 200 {
		t.Fatalf("quote: %d %s", q.status, q.raw)
	}
	list := sum(perNight) * 2
	subtotal, vat, total := cfg.totals(list)
	if int64(q.num("subtotal_santim")) != subtotal || int64(q.num("vat_santim")) != vat || int64(q.num("total_santim")) != total || int64(q.num("nightly_santim")) != perNight[0] || q.body["rates_vary"] != true {
		t.Fatalf("quote totals: want %d/%d/%d: %s", subtotal, vat, total, q.raw)
	}
	np := q.body["night_prices"].([]any)
	if len(np) != 6 {
		t.Fatalf("six nights: %s", q.raw)
	}
	var lines int64
	for i, x := range np {
		n := x.(map[string]any)
		if n["night"] != day(o+i) || int64(n["price_santim"].(float64)) != perNight[i] || n["source"] != sources[i] {
			t.Errorf("night %d: %v, want %d %s", i, n, perNight[i], sources[i])
		}
		lines += int64(n["price_santim"].(float64))
	}
	if lines*2 != list {
		t.Errorf("the night lines times the rooms are the room charge")
	}

	// Non-refundable with breakfast: the discount comes off each night first, then breakfast is added.
	qb := guest.do("POST", "/quotes", map[string]any{"property_id": hotel, "room_type_id": room, "check_in": day(o), "check_out": day(o + 6), "guests": 1, "rooms": 1, "meal": "breakfast", "refundable": false})
	var bList int64
	for i, p := range perNight {
		n := (p*9000+5000)/10000 + 30000
		bList += n
		if got := int64(qb.body["night_prices"].([]any)[i].(map[string]any)["price_santim"].(float64)); got != n {
			t.Errorf("breakfast night %d: %d, want %d", i, got, n)
		}
	}
	if _, _, bTotal := cfg.totals(bList); qb.status != 200 || int64(qb.num("total_santim")) != bTotal {
		t.Fatalf("breakfast quote: want %d: %d %s", bTotal, qb.status, qb.raw)
	}
	if o := optionOf(rm, "breakfast", false); o == nil || int64(o["stay_santim"].(float64)) != bList {
		t.Errorf("the hotel page's stay price for breakfast without refund matches the quote: %v", o)
	}

	// The booking keeps the quote's price, and the snapshot records every night and its source.
	b := hold(guest, q.str("id"), fmt.Sprintf("cal-%d", time.Now().UnixNano()))
	if b.status != 200 || int64(b.num("total_santim")) != total {
		t.Fatalf("hold: %d %s", b.status, b.raw)
	}
	var snap []byte
	if err := pool.QueryRow(ctx, `SELECT price_snapshot FROM quotes WHERE id = $1`, q.str("id")).Scan(&snap); err != nil {
		t.Fatal(err)
	}
	var frozen []struct {
		Night  string `json:"night"`
		Rate   int64  `json:"rate_santim"`
		Boost  int64  `json:"boost_bp"`
		Price  int64  `json:"price_santim"`
		Source string `json:"source"`
	}
	if err := json.Unmarshal(snap, &frozen); err != nil || len(frozen) != 6 || frozen[1].Boost != 1000 || frozen[1].Rate != calBase || frozen[4].Source != "override" || frozen[3].Price != 350000 {
		t.Fatalf("snapshot: %s %v", snap, err)
	}

	// Later changes to the calendar do not touch what was sold.
	if r := owner.do("DELETE", path+"/seasons/"+season.str("id"), nil); r.status != 200 {
		t.Fatalf("delete season: %d %s", r.status, r.raw)
	}
	if r := owner.do("DELETE", path+"/overrides/"+day(o+4), nil); r.status != 200 {
		t.Fatalf("clear day price: %d %s", r.status, r.raw)
	}
	if r := owner.do("DELETE", path+"/overrides/"+day(o+4), nil); r.status != 404 {
		t.Errorf("clearing a date with no price: %d", r.status)
	}
	if r := owner.do("PUT", path+"/weekend-rate", map[string]any{"price_santim": nil}); r.status != 200 {
		t.Fatalf("clear weekend: %d %s", r.status, r.raw)
	}
	var again []byte
	pool.QueryRow(ctx, `SELECT price_snapshot FROM quotes WHERE id = $1`, q.str("id")).Scan(&again)
	if string(again) != string(snap) {
		t.Errorf("the quote's snapshot never changes")
	}
	if g := guest.do("GET", "/bookings/"+b.str("id"), nil); int64(g.num("total_santim")) != total {
		t.Errorf("the booking keeps its price: %s", g.raw)
	}
	after := owner.do("GET", path+"/pricing-calendar?from="+day(o)+"&days=30", nil).body["nights"].([]any)
	if n := after[3].(map[string]any); n["source"] != "base" || int64(n["price_santim"].(float64)) != calBase {
		t.Errorf("with the season and the weekend price gone, Saturday is back to base: %v", n)
	}
	if n := after[5].(map[string]any); n["source"] != "override" {
		t.Errorf("the other day price stays: %v", n)
	}

	// Every change was written to the audit log.
	for action, n := range map[string]int{"admin_weekend_rate_set": 2, "admin_season_added": 1, "admin_season_removed": 1, "admin_day_price_set": 2, "admin_day_price_cleared": 1, "admin_price_set": 1} {
		if got := auditCount(t, action, hotel); got != n {
			t.Errorf("audit %s: %d, want %d", action, got, n)
		}
	}
	var byOwner int
	pool.QueryRow(ctx, `SELECT count(*)::int FROM audit_log WHERE action = 'admin_day_price_set' AND details->>'property_id' = $1 AND details->>'by' <> 'admin'`, hotel).Scan(&byOwner)
	if byOwner != 2 {
		t.Errorf("the owner's changes are recorded as the hotel's: %d", byOwner)
	}
}

// Seasons of one room may not overlap: the API answers 409 and names the clash, and the database refuses it too.
func TestOverlappingSeasonsAreRefused(t *testing.T) {
	admin := adminClient(t)
	hotel, room := pricingHotel(t, admin, "Season Lodge")
	path := "/admin/hotels/" + hotel + "/rooms/" + room + "/seasons"
	add := func(label string, from, to int, price int64) resp {
		return admin.do("POST", path, map[string]any{"label": label, "price_santim": price, "starts_on": day(from), "ends_on": day(to)})
	}
	if r := add("Meskel", 40, 45, 300000); r.status != 200 {
		t.Fatalf("first season: %d %s", r.status, r.raw)
	}
	r := add("Genna", 45, 50, 320000)
	if r.status != 409 || r.str("error", "code") != "SEASON_OVERLAP" || !strings.Contains(r.str("error", "message"), "Meskel") {
		t.Fatalf("an overlap is a 409 that names the other season: %d %s", r.status, r.raw)
	}
	if r := add("Inside", 41, 42, 320000); r.status != 409 {
		t.Fatalf("a season inside another overlaps: %d %s", r.status, r.raw)
	}
	if r := add("Genna", 46, 50, 320000); r.status != 200 {
		t.Fatalf("the next day is free: %d %s", r.status, r.raw)
	}
	// The same dates are fine for another room type.
	other := admin.do("POST", "/admin/hotels/"+hotel+"/rooms", map[string]any{"name": "Other Room", "capacity": 2, "total_rooms": 1, "amenities": []string{}})
	if r := admin.do("POST", "/admin/hotels/"+hotel+"/rooms/"+other.str("id")+"/seasons", map[string]any{"label": "Meskel", "price_santim": 300000, "starts_on": day(40), "ends_on": day(45)}); r.status != 200 {
		t.Fatalf("another room's seasons are separate: %d %s", r.status, r.raw)
	}
	for name, body := range map[string]map[string]any{
		"ends before it starts": {"label": "X", "price_santim": 300000, "starts_on": day(80), "ends_on": day(79)},
		"not whole birr":        {"label": "X", "price_santim": 300050, "starts_on": day(80), "ends_on": day(81)},
		"too cheap":             {"label": "X", "price_santim": 9900, "starts_on": day(80), "ends_on": day(81)},
		"no name":               {"label": "  ", "price_santim": 300000, "starts_on": day(80), "ends_on": day(81)},
		"already over":          {"label": "X", "price_santim": 300000, "starts_on": day(-5), "ends_on": day(-1)},
		"bad date":              {"label": "X", "price_santim": 300000, "starts_on": "soon", "ends_on": day(81)},
	} {
		if r := admin.do("POST", path, body); r.status != 400 {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	list := admin.do("GET", path, nil)
	if items := list.body["items"].([]any); len(items) != 2 {
		t.Errorf("two seasons: %s", list.raw)
	}
	// The database guards it as well.
	_, err := pool.Exec(context.Background(), `INSERT INTO seasonal_rates (room_type_id, label, nightly_price_santim, starts_on, ends_on) VALUES ($1, 'Direct', 300000, $2::date, $3::date)`, room, day(44), day(47))
	if err == nil || !strings.Contains(err.Error(), "seasonal_rates_no_overlap") {
		t.Errorf("the exclusion constraint refuses an overlap: %v", err)
	}
	if r := admin.do("PUT", "/admin/hotels/"+hotel+"/rooms/"+room+"/weekend-rate", map[string]any{"price_santim": 250000, "days": []int{7}}); r.status != 400 {
		t.Errorf("weekend days are 0 to 6: %d", r.status)
	}
	if r := admin.do("PUT", "/admin/hotels/"+hotel+"/rooms/"+room+"/overrides/"+day(-1), map[string]any{"price_santim": 250000}); r.status != 400 {
		t.Errorf("a past date cannot be priced: %d", r.status)
	}
}

// Moving a booking reprices it from the calendar: from a quiet weekday into the peak season, and from weekdays to a weekend.
func TestADateChangeIsRepricedFromTheCalendar(t *testing.T) {
	admin := adminClient(t)
	hotel, room := pricingHotel(t, admin, "Peak Lodge")
	owner := hotelFor(t)
	o := offsetOn(70, time.Monday) // Mon o, Tue o+1: two weekday nights at base
	path := "/partner/hotels/" + hotel + "/rooms/" + room
	if r := owner.do("PUT", path+"/weekend-rate", map[string]any{"price_santim": 280000, "days": []int{5, 6}}); r.status != 200 {
		t.Fatalf("weekend: %d %s", r.status, r.raw)
	}
	if r := owner.do("POST", path+"/seasons", map[string]any{"label": "Peak", "price_santim": 500000, "starts_on": day(o + 14), "ends_on": day(o + 20)}); r.status != 200 {
		t.Fatalf("season: %d %s", r.status, r.raw)
	}
	cfg := loadPricing(t)
	g, _ := realGuest(t, "calmove")
	id := hold(g, quote(g, hotel, room, o, o+2, 1, 1).str("id"), fmt.Sprintf("calmove-%d", time.Now().UnixNano())).str("id")
	payOnline(t, g, id, "succeeded")
	if r := owner.do("POST", "/partner/bookings/"+id+"/accept", nil); r.status != 200 {
		t.Fatalf("accept: %d %s", r.status, r.raw)
	}
	_, _, oldTotal := cfg.totals(2 * calBase)
	if b := g.do("GET", "/bookings/"+id, nil); int64(b.num("total_santim")) != oldTotal {
		t.Fatalf("booked at base: %s", b.raw)
	}

	// Weekday to weekend: Friday and Saturday night (o+4 is Friday).
	_, _, weekendTotal := cfg.totals(2 * 280000)
	if q := quoteChange(g, id, o+4, o+6); q.status != 200 || int64(q.num("new_total_santim")) != weekendTotal || int64(q.num("old_total_santim")) != oldTotal {
		t.Fatalf("weekday to weekend: want %d: %d %s", weekendTotal, q.status, q.raw)
	}
	// Low to peak season: two nights in the season.
	_, _, peakTotal := cfg.totals(2 * 500000)
	q := quoteChange(g, id, o+14, o+16)
	if q.status != 200 || int64(q.num("new_total_santim")) != peakTotal || q.str("kind") != "pay" || int64(q.num("pay_now_santim")) != peakTotal-oldTotal {
		t.Fatalf("low to peak: want %d: %d %s", peakTotal, q.status, q.raw)
	}
	r := confirmChange(g, id, o+14, o+16, float64(peakTotal))
	pend := pendingOf(r)
	if r.status != 200 || pend == nil {
		t.Fatalf("request the move: %d %s", r.status, r.raw)
	}
	completeAt(t, pend["payment"].(map[string]any)["payment_url"].(string), "succeeded")
	if b := g.do("GET", "/bookings/"+id, nil); b.str("check_in") != day(o+14) || int64(b.num("total_santim")) != peakTotal {
		t.Fatalf("moved and repriced: %s", b.raw)
	}
}

// Only a platform admin with the super role and the hotel's own owners may see or change a room's calendar.
func TestOnlyOwnersAndSuperAdminsManageCalendarPrices(t *testing.T) {
	admin := adminClient(t)
	hotel, room := pricingHotel(t, admin, "Guarded Lodge")
	// A hotel the demo owner has nothing to do with.
	other := admin.do("POST", "/admin/hotels", newHotelBody(fmt.Sprintf("Stranger Lodge %d", time.Now().UnixNano()%1_000_000)))
	theirs := other.str("id")
	theirRoom := admin.do("POST", "/admin/hotels/"+theirs+"/rooms", map[string]any{"name": "Their Room", "capacity": 2, "total_rooms": 1, "amenities": []string{}}).str("id")
	if theirs == "" || theirRoom == "" {
		t.Fatalf("setup: %s", other.raw)
	}

	type call struct {
		method, suffix string
		body           any
	}
	calls := []call{
		{"PUT", "/weekend-rate", map[string]any{"price_santim": 250000}},
		{"GET", "/seasons", nil},
		{"POST", "/seasons", map[string]any{"label": "X", "price_santim": 300000, "starts_on": day(90), "ends_on": day(91)}},
		{"DELETE", "/seasons/00000000-0000-0000-0000-000000000000", nil},
		{"PUT", "/overrides/" + day(90), map[string]any{"price_santim": 300000}},
		{"DELETE", "/overrides/" + day(90), nil},
		{"GET", "/pricing-calendar", nil},
	}
	owner := hotelFor(t)
	rec := receptionist(t, admin, "calrec") // a receptionist of Meskel Square, in the partner app
	support, _, _ := newAdmin(t, admin, "support")
	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("calguest"))
	for _, c := range calls {
		// The owner cannot reach another hotel's room, nor another hotel's room through their own hotel.
		if r := owner.do(c.method, "/partner/hotels/"+theirs+"/rooms/"+theirRoom+c.suffix, c.body); r.status != 404 {
			t.Errorf("owner, other hotel, %s %s: %d", c.method, c.suffix, r.status)
		}
		if r := owner.do(c.method, "/partner/hotels/"+hotel+"/rooms/"+theirRoom+c.suffix, c.body); r.status != 404 {
			t.Errorf("owner, other hotel's room under own hotel, %s %s: %d", c.method, c.suffix, r.status)
		}
		if r := rec.do(c.method, "/partner/hotels/"+meskel+"/rooms/"+standard+c.suffix, c.body); r.status != 404 && r.status != 403 {
			t.Errorf("receptionist, %s %s: %d", c.method, c.suffix, r.status)
		}
		if r := support.do(c.method, "/admin/hotels/"+hotel+"/rooms/"+room+c.suffix, c.body); r.status != 403 {
			t.Errorf("support admin, %s %s: %d", c.method, c.suffix, r.status)
		}
		if r := guest.do(c.method, "/partner/hotels/"+hotel+"/rooms/"+room+c.suffix, c.body); r.status != 401 && r.status != 403 {
			t.Errorf("guest, %s %s: %d", c.method, c.suffix, r.status)
		}
	}
	var calendarRows int
	pool.QueryRow(context.Background(), `SELECT (SELECT count(*) FROM seasonal_rates WHERE room_type_id = ANY($1::uuid[])) + (SELECT count(*) FROM day_rate_overrides WHERE room_type_id = ANY($1::uuid[]))
		+ (SELECT count(*) FROM room_types WHERE id = ANY($1::uuid[]) AND weekend_price_santim IS NOT NULL)`, []string{room, theirRoom, standard}).Scan(&calendarRows)
	if calendarRows != 0 {
		t.Fatalf("nothing was changed by anyone without the right: %d rows", calendarRows)
	}

	// The owner manages their own hotel through the partner API, and a super admin through the admin API.
	if r := owner.do("PUT", "/partner/hotels/"+hotel+"/rooms/"+room+"/overrides/"+day(90), map[string]any{"price_santim": 300000}); r.status != 200 {
		t.Fatalf("owner sets a day price: %d %s", r.status, r.raw)
	}
	if r := admin.do("PUT", "/admin/hotels/"+hotel+"/rooms/"+room+"/overrides/"+day(91), map[string]any{"price_santim": 300000}); r.status != 200 {
		t.Fatalf("super admin sets a day price: %d %s", r.status, r.raw)
	}
	if got := auditCount(t, "admin_day_price_set", hotel); got != 2 {
		t.Errorf("both changes are in the audit log: %d", got)
	}
	log := admin.do("GET", "/admin/activity?property_id="+hotel, nil)
	if !strings.Contains(string(log.raw), "set a price for one date") {
		t.Errorf("the activity page describes the change: %s", log.raw)
	}
}
