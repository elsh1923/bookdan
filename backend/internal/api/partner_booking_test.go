package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// staffOfBole signs in a hotel account that works for Bole Garden only, never for Meskel.
func staffOfBole(t *testing.T) *client {
	t.Helper()
	email := uniqueEmail("bole-staff")
	var uid string
	if err := pool.QueryRow(context.Background(), `INSERT INTO users (email, role) VALUES ($1, 'owner') RETURNING id`, email).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(context.Background(), `INSERT INTO property_staff (property_id, user_id, role) VALUES ($1, $2, 'owner')`, bole, uid); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		pool.Exec(context.Background(), `DELETE FROM devices WHERE user_id = $1`, uid)
		pool.Exec(context.Background(), `DELETE FROM property_staff WHERE user_id = $1`, uid)
	})
	c := newClient(t, "partner")
	c.signIn("email", email)
	return c
}

func inboxIDs(hotel *client) map[string]bool {
	ids := map[string]bool{}
	for _, it := range hotel.do("GET", "/partner/bookings", nil).body["items"].([]any) {
		ids[it.(map[string]any)["id"].(string)] = true
	}
	return ids
}

func TestAHotelOpensOneBookingByItsIdEvenAfterTheInboxWindow(t *testing.T) {
	ctx := context.Background()
	n := time.Now().UnixNano()
	g, _ := supportGuest(t, "one")
	hotel := hotelFor(t)

	// Happy path: a confirmed booking comes back with the fields of an inbox row.
	id, ref, _, _ := confirmedBooking(t, g, hotel, 395, 397, fmt.Sprintf("one-c-%d", n))
	r := hotel.do("GET", "/partner/bookings/"+id, nil)
	if r.status != 200 || r.str("id") != id || r.str("reference") != ref || r.str("status") != "CONFIRMED" || r.str("room_name") == "" || r.str("guest", "id_last4") == "" {
		t.Fatalf("one booking: %d %s", r.status, r.raw)
	}
	if r.str("no_show_from") == "" {
		t.Fatalf("a confirmed booking says from when a no-show may be marked: %s", r.raw)
	}
	var fromList string
	for _, it := range hotel.do("GET", "/partner/bookings", nil).body["items"].([]any) {
		if m := it.(map[string]any); m["id"] == id {
			fromList = fmt.Sprint(m["reference"], m["guest_name"], m["total_santim"], m["no_show_from"])
		}
	}
	if want := fmt.Sprint(r.str("reference"), r.str("guest_name"), r.body["total_santim"], r.str("no_show_from")); fromList != want {
		t.Fatalf("the same fields as the inbox row: %q vs %q", fromList, want)
	}

	// A disputed stay that ended more than 14 days ago is gone from the inbox but still opens by its id.
	old := completedStay(t, g, hotel, 398, 3, fmt.Sprintf("one-d-%d", n))
	if d := dispute(g, old, "not_as_described", "The room had no window and the photos showed a balcony."); d.status != 200 {
		t.Fatalf("dispute: %d %s", d.status, d.raw)
	}
	if !inboxIDs(hotel)[old] {
		t.Fatalf("a stay that ended 3 days ago is in the inbox")
	}
	pool.Exec(ctx, `UPDATE bookings SET check_in = `+addisToday+` - 24, check_out = `+addisToday+` - 22 WHERE id = $1`, old)
	if inboxIDs(hotel)[old] {
		t.Fatalf("a stay that ended 22 days ago is outside the inbox's two weeks")
	}
	o := hotel.do("GET", "/partner/bookings/"+old, nil)
	if o.status != 200 || o.str("status") != "DISPUTED" || o.body["no_show_from"] != nil {
		t.Fatalf("the old disputed stay opens, and only a confirmed booking has no_show_from: %d %s", o.status, o.raw)
	}

	// A booking that is only held is not the hotel's yet.
	held := hold(g, quote(g, meskel, standard, 400, 401, 1, 1).str("id"), fmt.Sprintf("one-h-%d", n))
	if h := hotel.do("GET", "/partner/bookings/"+held.str("id"), nil); h.status != 404 {
		t.Fatalf("a held booking: %d %s", h.status, h.raw)
	}

	// Another hotel's staff, an unknown id and a malformed id all look the same: not found.
	other := staffOfBole(t)
	for name, path := range map[string]string{
		"another hotel's booking": "/partner/bookings/" + id,
		"another hotel's dispute": "/partner/bookings/" + old,
	} {
		if x := other.do("GET", path, nil); x.status != 404 || x.str("error", "code") != "NOT_FOUND" {
			t.Errorf("%s: %d %s", name, x.status, x.raw)
		}
	}
	for name, id := range map[string]string{"unknown": "00000000-0000-0000-0000-000000000000", "malformed": "not-a-uuid"} {
		if x := hotel.do("GET", "/partner/bookings/"+id, nil); x.status != 404 {
			t.Errorf("%s id: %d %s", name, x.status, x.raw)
		}
	}
	// A guest is not hotel staff at all.
	if x := g.do("GET", "/partner/bookings/"+id, nil); x.status != 401 && x.status != 403 {
		t.Errorf("a guest account: %d", x.status)
	}
}

func TestANoShowIsRefusedBeforeTheCutoffOnTheCheckInDayAndAllowedAfter(t *testing.T) {
	ctx := context.Background()
	n := time.Now().UnixNano()
	g, _ := supportGuest(t, "cutoff")
	hotel := hotelFor(t)
	var before string
	pool.QueryRow(ctx, `SELECT to_char(check_in_time, 'HH24:MI') FROM properties WHERE id = $1`, meskel).Scan(&before)
	defer pool.Exec(ctx, `UPDATE properties SET check_in_time = $2::time WHERE id = $1`, meskel, before)

	markToday := func(id string) resp {
		pool.Exec(ctx, `UPDATE bookings SET check_in = `+addisToday+`, check_out = `+addisToday+` + 1 WHERE id = $1`, id)
		return hotel.do("POST", "/partner/bookings/"+id+"/no-show", nil)
	}

	// A late check-in time puts the cutoff at the very end of the day, which no time of day can have passed: always too early.
	pool.Exec(ctx, `UPDATE properties SET check_in_time = '23:00' WHERE id = $1`, meskel)
	late, _, _, _ := confirmedBooking(t, g, hotel, 402, 403, fmt.Sprintf("cutoff-l-%d", n))
	r := markToday(late)
	if r.status != 409 || r.str("error", "code") != "INVALID_STATE" || !strings.Contains(r.str("error", "message"), "Too early") {
		t.Fatalf("before the cutoff: %d %s", r.status, r.raw)
	}
	var status string
	pool.QueryRow(ctx, `SELECT status FROM bookings WHERE id = $1`, late).Scan(&status)
	if status != "CONFIRMED" {
		t.Fatalf("a refused no-show changes nothing: %s", status)
	}
	// The booking tells the app the same moment: the end of today in Addis Ababa, which is 21:00 UTC today.
	var endOfDay time.Time
	pool.QueryRow(ctx, `SELECT (`+addisToday+` + 1)::timestamp AT TIME ZONE 'Africa/Addis_Ababa'`).Scan(&endOfDay)
	got, err := time.Parse(time.RFC3339, hotel.do("GET", "/partner/bookings/"+late, nil).str("no_show_from"))
	if err != nil || !got.Equal(endOfDay) {
		t.Fatalf("no_show_from should be the end of the check-in day %v, got %v (%v)", endOfDay, got, err)
	}

	// With the usual 14:00 check-in the cutoff is 18:00 Addis time: refused before it, allowed from it, whatever time the test runs.
	pool.Exec(ctx, `UPDATE properties SET check_in_time = '14:00' WHERE id = $1`, meskel)
	usual, _, _, _ := confirmedBooking(t, g, hotel, 404, 405, fmt.Sprintf("cutoff-u-%d", n))
	addisNow := time.Now().UTC().Add(3 * time.Hour)
	pastCutoff := addisNow.Hour() >= 18
	if x := markToday(usual); pastCutoff && x.status != 200 || !pastCutoff && x.status != 409 {
		t.Fatalf("a 14:00 hotel at %s Addis time (cutoff 18:00): %d %s", addisNow.Format("15:04"), x.status, x.raw)
	}

	// Any later day is always allowed, even for the 23:00 hotel.
	pool.Exec(ctx, `UPDATE properties SET check_in_time = '23:00' WHERE id = $1`, meskel)
	earlier, _, _, _ := confirmedBooking(t, g, hotel, 406, 407, fmt.Sprintf("cutoff-e-%d", n))
	pool.Exec(ctx, `UPDATE bookings SET check_in = `+addisToday+` - 1, check_out = `+addisToday+` + 1 WHERE id = $1`, earlier)
	if x := hotel.do("POST", "/partner/bookings/"+earlier+"/no-show", nil); x.status != 200 || x.str("status") != "NO_SHOW" {
		t.Fatalf("yesterday's guest: %d %s", x.status, x.raw)
	}
}
