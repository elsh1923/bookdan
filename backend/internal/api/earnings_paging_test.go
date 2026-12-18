package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// earningsOf reads one hotel's block of the owner's Earnings, asking for that hotel only, with the given paging query ("" for none).
func earningsOf(t *testing.T, owner *client, propertyID, query string) map[string]any {
	t.Helper()
	path := "/partner/earnings?property_id=" + propertyID
	if query != "" {
		path += "&" + query
	}
	r := owner.do("GET", path, nil)
	if r.status != 200 {
		t.Fatalf("earnings %q: %d %s", query, r.status, r.raw)
	}
	hotels := r.body["hotels"].([]any)
	if len(hotels) != 1 {
		t.Fatalf("earnings for one hotel returned %d hotels: %s", len(hotels), r.raw)
	}
	return hotels[0].(map[string]any)
}

// ids lists the value of key in each element of a JSON array.
func ids(list any, key string) []string {
	out := []string{}
	for _, it := range list.([]any) {
		out = append(out, it.(map[string]any)[key].(string))
	}
	return out
}

// payoutAt writes down a tiny payout for a hotel directly in the ledger (it is the paging that is tested here, not the money), paid the given time ago.
func payoutAt(t *testing.T, propertyID, reference string, ago time.Duration) {
	t.Helper()
	ctx := context.Background()
	tx, err := pool.Begin(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer tx.Rollback(ctx)
	var txID string
	if err := tx.QueryRow(ctx, `INSERT INTO ledger_transactions (property_id, kind, memo) VALUES ($1, 'payout', $2) RETURNING id`, propertyID, "payout to the hotel: "+reference).Scan(&txID); err != nil {
		t.Fatal(err)
	}
	for _, e := range []struct {
		account string
		santim  int
	}{{"property_payable", 1}, {"gateway_clearing", -1}} {
		if _, err := tx.Exec(ctx, `INSERT INTO ledger_entries (transaction_id, account_code, amount_santim, currency) VALUES ($1, $2, $3, 'ETB')`, txID, e.account, e.santim); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := tx.Exec(ctx, `INSERT INTO hotel_payouts (property_id, amount_santim, method, reference, paid_at, ledger_transaction_id) VALUES ($1, 1, 'bank_transfer', $2, now() - $3::interval, $4)`,
		propertyID, reference, fmt.Sprintf("%d seconds", int(ago.Seconds())), txID); err != nil {
		t.Fatal(err)
	}
	if err := tx.Commit(ctx); err != nil {
		t.Fatal(err)
	}
}

// B1: the owner's Earnings used to cut off at the latest 60 bookings and 20 payouts, with no way to know there was more or to reach it.
func TestEarningsPageThroughBookingsAndPayoutsAndSayWhenThereIsMore(t *testing.T) {
	n := time.Now().UnixNano()
	pool.Exec(context.Background(), `UPDATE pricing_config SET commission_bps = 1500`)
	owner := hotelFor(t)
	// A guest with a coupon waiting cannot pay at the hotel, so each stay has its own guest.
	ga, _ := supportGuest(t, "epagea")
	gb, _ := supportGuest(t, "epageb")
	payAtHotelStay(t, ga, owner, 108, 3, fmt.Sprintf("epage-a-%d", n))
	payAtHotelStay(t, gb, owner, 110, 4, fmt.Sprintf("epage-b-%d", n))
	for i := 0; i < 3; i++ {
		payoutAt(t, bole, fmt.Sprintf("EPAGE-%d-%d", n, i), time.Duration(10+i)*time.Minute)
	}

	// Without parameters the answer is what it always was, with the new flags (this hotel has far fewer than a full page).
	whole := earningsOf(t, owner, bole, "")
	for _, k := range []string{"items_has_more", "payouts_has_more"} {
		if v, ok := whole[k].(bool); !ok || v {
			t.Errorf("%s should be present and false for a short list: %v", k, whole[k])
		}
	}
	allItems, allPayouts := ids(whole["items"], "booking_id"), ids(whole["payouts"], "id")
	if len(allItems) < 2 || len(allPayouts) < 3 {
		t.Fatalf("the hotel should have at least 2 bookings and 3 payouts: %d, %d", len(allItems), len(allPayouts))
	}

	// Bookings, one at a time: each page has one line and says whether more follow; the pages put together are the whole list, in the same order.
	var walked []string
	for offset := 0; ; offset++ {
		page := earningsOf(t, owner, bole, fmt.Sprintf("items_limit=1&items_offset=%d", offset))
		got := ids(page["items"], "booking_id")
		if len(got) > 1 {
			t.Fatalf("a page of 1 returned %d lines", len(got))
		}
		walked = append(walked, got...)
		// The page does not change the hotel's position: the totals are the whole hotel's.
		for _, k := range []string{"ready_santim", "upcoming_santim", "held_santim", "paid_santim", "to_pay_santim", "received_santim", "owes_santim"} {
			if page[k] != whole[k] {
				t.Errorf("%s changed with the page: %v vs %v", k, page[k], whole[k])
			}
		}
		if page["items_has_more"] == false {
			break
		}
		if offset > len(allItems) {
			t.Fatalf("paging never ended")
		}
	}
	if strings.Join(walked, ",") != strings.Join(allItems, ",") {
		t.Errorf("the pages together must be the whole list in order:\n pages %v\n whole %v", walked, allItems)
	}
	if first := earningsOf(t, owner, bole, "items_limit=1"); first["items_has_more"] != true {
		t.Errorf("a first page of 1 out of %d should say there is more", len(allItems))
	}
	if beyond := earningsOf(t, owner, bole, fmt.Sprintf("items_offset=%d", len(allItems))); len(beyond["items"].([]any)) != 0 || beyond["items_has_more"] != false {
		t.Errorf("past the end there is nothing and no more: %v", beyond["items"])
	}

	// Payouts: two, then the rest; no payout is shown twice or skipped.
	p1 := earningsOf(t, owner, bole, "payouts_limit=2")
	if len(p1["payouts"].([]any)) != 2 || p1["payouts_has_more"] != true {
		t.Fatalf("a first page of 2 payouts with more behind it: %v", p1["payouts"])
	}
	p2 := earningsOf(t, owner, bole, "payouts_limit=2&payouts_offset=2")
	joined := append(ids(p1["payouts"], "id"), ids(p2["payouts"], "id")...)
	if len(joined) < 3 || strings.Join(joined, ",") != strings.Join(allPayouts[:len(joined)], ",") {
		t.Errorf("payout pages must continue where the last ended: %v vs %v", joined, allPayouts)
	}
	// The items are not affected by paging the payouts, and the other way round.
	if strings.Join(ids(p1["items"], "booking_id"), ",") != strings.Join(allItems, ",") {
		t.Errorf("paging payouts must not change the bookings")
	}

	// Anything that is not a sensible window is refused, not taken for the first page.
	for _, q := range []string{"items_limit=0", "items_limit=201", "items_limit=abc", "items_offset=-1", "payouts_limit=101", "payouts_limit=0", "payouts_offset=x"} {
		if r := owner.do("GET", "/partner/earnings?property_id="+bole+"&"+q, nil); r.status != 400 {
			t.Errorf("%s should be refused: %d", q, r.status)
		}
	}
	// The limits at their edges are accepted.
	for _, q := range []string{"items_limit=200", "items_limit=1", "payouts_limit=100", "payouts_limit=1&payouts_offset=0"} {
		if r := owner.do("GET", "/partner/earnings?property_id="+bole+"&"+q, nil); r.status != 200 {
			t.Errorf("%s should be accepted: %d %s", q, r.status, r.raw)
		}
	}
}

// Asking for one hotel only works for the owner's own hotels; and without it every hotel of the owner is answered, as before.
func TestEarningsForOneHotelNeedsThatHotelToBeTheOwners(t *testing.T) {
	owner := hotelFor(t)
	for name, id := range map[string]string{
		"a hotel that is not theirs": "00000000-0000-0000-0000-00000000dead",
		"not a hotel id":             "x",
	} {
		if r := owner.do("GET", "/partner/earnings?property_id="+id, nil); r.status != 404 {
			t.Errorf("%s must be not found: %d %s", name, r.status, r.raw)
		}
	}
	all := owner.do("GET", "/partner/earnings", nil)
	if all.status != 200 || len(all.body["hotels"].([]any)) < 2 {
		t.Fatalf("without property_id every hotel of the owner is answered: %d %s", all.status, all.raw)
	}
	// A guest's token is not a hotel's.
	g, _ := supportGuest(t, "epagebad")
	if r := g.do("GET", "/partner/earnings?property_id="+bole, nil); r.status != 401 && r.status != 403 {
		t.Errorf("a guest must not read earnings: %d", r.status)
	}
}
