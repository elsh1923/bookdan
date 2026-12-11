package api_test

import (
	"context"
	"testing"
	"time"
)

// The booking screen's "free cancellation until" is 48 hours before the hotel's own check-in time, not a fixed noon.
func TestTheRefundDeadlineFollowsTheHotelsCheckInTime(t *testing.T) {
	ctx := context.Background()
	var before string
	if err := pool.QueryRow(ctx, `SELECT to_char(check_in_time, 'HH24:MI') FROM properties WHERE id = $1`, meskel).Scan(&before); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `UPDATE properties SET check_in_time = $2::time WHERE id = $1`, meskel, before)
	})
	if _, err := pool.Exec(ctx, `UPDATE properties SET check_in_time = '15:30' WHERE id = $1`, meskel); err != nil {
		t.Fatal(err)
	}

	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("ci-time"))
	withProfile(guest)
	hotel := hotelFor(t)
	id := paid(t, guest, meskel, standard, 330, 331, "key-ci-time")
	if r := hotel.do("POST", "/partner/bookings/"+id+"/accept", nil); r.status != 200 {
		t.Fatalf("accept: %d %s", r.status, r.raw)
	}
	b := guest.do("GET", "/bookings/"+id, nil)
	if b.str("check_in_time") != "15:30" {
		t.Fatalf("the booking shows the hotel's time: %s", b.raw)
	}
	checkIn, _ := time.Parse("2006-01-02", b.str("check_in"))
	want := time.Date(checkIn.Year(), checkIn.Month(), checkIn.Day(), 12, 30, 0, 0, time.UTC).Add(-48 * time.Hour) // 15:30 Addis = 12:30 UTC
	got, err := time.Parse(time.RFC3339, b.str("full_refund_until"))
	if err != nil || !got.Equal(want) {
		t.Fatalf("full refund until %q, want %v", b.str("full_refund_until"), want)
	}
	// Far ahead, the whole amount comes back.
	if r := guest.do("POST", "/bookings/"+id+"/cancel", nil); r.status != 200 || r.num("refund_santim") <= 0 {
		t.Fatalf("cancel: %d %s", r.status, r.raw)
	}
}
