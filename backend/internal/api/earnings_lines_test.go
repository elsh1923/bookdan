package api_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// earningsLine finds one booking's line in the hotel's Earnings, and the hotel's totals.
func earningsLine(t *testing.T, hotel *client, propertyID, bookingID string) (line, totals map[string]any) {
	t.Helper()
	e := hotel.do("GET", "/partner/earnings", nil)
	if e.status != 200 {
		t.Fatalf("earnings: %d %s", e.status, e.raw)
	}
	for _, h := range e.body["hotels"].([]any) {
		hm := h.(map[string]any)
		if hm["id"] != propertyID {
			continue
		}
		totals = hm
		for _, it := range hm["items"].([]any) {
			if m := it.(map[string]any); m["booking_id"] == bookingID {
				line = m
			}
		}
	}
	return line, totals
}

// Day 9: a stay paid at the hotel was listed like an online booking (price 0, "You receive -297.56"), and bookings waiting for a new hotel
// counted as money still to come.
func TestEarningsLinesSayHowTheGuestPaidAndHoldRelocations(t *testing.T) {
	ctx := context.Background()
	n := time.Now().UnixNano()
	pool.Exec(ctx, `UPDATE pricing_config SET commission_bps = 1500`)
	hotel := hotelFor(t)

	// 1. Paid at the hotel: the line says so, with what the guest paid there; the share is what the hotel owes (negative).
	g, _ := supportGuest(t, "earnpah")
	pah := payAtHotelStay(t, g, hotel, 102, 3, fmt.Sprintf("earnpah-%d", n))
	var total int64
	pool.QueryRow(ctx, `SELECT total_santim FROM bookings WHERE id = $1`, pah).Scan(&total)
	line, _ := earningsLine(t, hotel, bole, pah)
	if line == nil {
		t.Fatalf("the pay-at-hotel stay should be listed")
	}
	if line["method"] != "pay_at_hotel" || int64(line["collected_santim"].(float64)) != total || line["net_santim"].(float64) >= 0 || line["held"] != false {
		t.Errorf("a pay-at-hotel line: method, collected %d, a negative share: %v", total, line)
	}

	// 2. Online: method online, nothing collected.
	g2, _ := supportGuest(t, "earnrel")
	id, _, _, _ := confirmedBooking(t, g2, hotel, 104, 106, fmt.Sprintf("earnrel-%d", n))
	line, before := earningsLine(t, hotel, meskel, id)
	if line == nil || line["method"] != "online" || line["collected_santim"].(float64) != 0 || line["held"] != false {
		t.Fatalf("an online line: %v", line)
	}
	net := line["net_santim"].(float64)
	up0, held0 := before["upcoming_santim"].(float64), before["held_santim"].(float64)

	// 3. The hotel cannot host the guest: the money moves from "after check-in" to "on hold".
	if r := hotel.do("POST", "/partner/bookings/"+id+"/relocate", map[string]string{"reason": "other", "note": "Water pipe burst on the second floor"}); r.status != 200 {
		t.Fatalf("relocate: %d %s", r.status, r.raw)
	}
	line, after := earningsLine(t, hotel, meskel, id)
	if line == nil || line["held"] != true || line["ready"] != false {
		t.Errorf("a booking waiting for a new hotel is on hold: %v", line)
	}
	if after["upcoming_santim"].(float64) != up0-net || after["held_santim"].(float64) != held0+net {
		t.Errorf("upcoming %v -> %v, held %v -> %v (share %v)", up0, after["upcoming_santim"], held0, after["held_santim"], net)
	}

	// The relocation request waits for support (open), and the hotel's own words are kept for support.
	var status string
	pool.QueryRow(ctx, `SELECT status FROM support_tickets WHERE booking_id = $1 AND kind = 'relocation'`, id).Scan(&status)
	if status != "open" {
		t.Errorf("the relocation request should wait for support: %q", status)
	}
	long := make([]byte, 301)
	for i := range long {
		long[i] = 'x'
	}
	g3, _ := supportGuest(t, "earnrel3")
	id3, _, _, _ := confirmedBooking(t, g3, hotel, 108, 110, fmt.Sprintf("earnrel3-%d", n))
	if r := hotel.do("POST", "/partner/bookings/"+id3+"/relocate", map[string]string{"reason": "other", "note": string(long)}); r.status != 400 {
		t.Errorf("an explanation over 300 characters is refused: %d", r.status)
	}
}
