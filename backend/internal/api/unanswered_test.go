package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// A guest is told when a request was declined because the hotel did not answer, and the hotel app is told how many hotels a person works at.
func TestAnUnansweredRequestSaysSo(t *testing.T) {
	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("silent"))
	withProfile(guest)
	b := hold(guest, quote(guest, bole, boleSingle, 331, 332, 1, 1).str("id"), fmt.Sprintf("silent-%d", time.Now().UnixNano()))
	id := b.str("id")
	if r := guest.do("POST", "/bookings/"+id+"/pay", map[string]string{"method": "pay_at_hotel"}); r.status != 200 {
		t.Fatalf("pay at hotel: %d %s", r.status, r.raw)
	}
	if r := guest.do("GET", "/bookings/"+id, nil); !strings.Contains(string(r.raw), `"hotel_did_not_answer":false`) {
		t.Fatalf("a waiting request has not been left unanswered: %s", r.raw)
	}
	if _, err := pool.Exec(context.Background(), `UPDATE bookings SET hotel_deadline_at = now() - interval '1 minute' WHERE id = $1`, id); err != nil {
		t.Fatal(err)
	}
	hotel := hotelFor(t)
	list := hotel.do("GET", "/partner/bookings", nil) // the sweeper declines what nobody answered
	if !strings.Contains(string(list.raw), `"hotel_count":`) || strings.Contains(string(list.raw), `"hotel_count":0`) {
		t.Fatalf("the number of hotels is given: %s", list.raw)
	}
	r := guest.do("GET", "/bookings/"+id, nil)
	if r.str("status") != "DECLINED_REFUNDED" || !strings.Contains(string(r.raw), `"hotel_did_not_answer":true`) {
		t.Fatalf("the guest is told the hotel did not answer: %s", r.raw)
	}
}
