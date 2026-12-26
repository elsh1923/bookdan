package api_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// B3: signing a hotel account out of its other phones and browsers reports how many it ended, touches nobody else's, and works only for a hotel's token.
func TestHotelStaffSignOutOfOtherDevicesCountsThemAndTouchesNoOneElse(t *testing.T) {
	admin := adminClient(t)
	mail := realAddress("hrevoke")
	if r := admin.do("POST", "/admin/hotels/"+meskel+"/staff", map[string]string{"contact": mail, "role": "receptionist"}); r.status != 200 {
		t.Fatalf("add staff: %d %s", r.status, r.raw)
	}
	t.Cleanup(func() {
		pool.Exec(context.Background(), `DELETE FROM property_staff WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, mail)
	})
	signIn := func() *client {
		c := newClient(t, "partner")
		c.token = signInWithEmailedCode(c, "/auth/otp/request", "/auth/otp/verify", mail).str("token")
		return c
	}
	here, phone, laptop := signIn(), signIn(), signIn()
	// Another hotel account is not touched.
	other := hotelFor(t)

	r := here.do("POST", "/partner/sessions/revoke-others", nil)
	if r.status != 200 || r.body["revoked"] != float64(2) {
		t.Fatalf("two other sessions should end: %d %s", r.status, r.raw)
	}
	for name, c := range map[string]*client{"phone": phone, "laptop": laptop} {
		if g := c.do("GET", "/partner/bookings", nil); g.status != 401 {
			t.Errorf("%s: its access stops at once: %d %s", name, g.status, g.raw)
		}
	}
	if g := here.do("GET", "/partner/bookings", nil); g.status != 200 {
		t.Errorf("this session stays: %d %s", g.status, g.raw)
	}
	if g := other.do("GET", "/partner/bookings", nil); g.status != 200 {
		t.Errorf("another account's session is not touched: %d %s", g.status, g.raw)
	}
	// Asking again ends nothing more; a signed-out caller and a guest's token are refused (the guest's own route is a different one).
	if r := here.do("POST", "/partner/sessions/revoke-others", nil); r.status != 200 || r.body["revoked"] != float64(0) {
		t.Errorf("nothing left to end: %d %s", r.status, r.raw)
	}
	if r := newClient(t, "partner").do("POST", "/partner/sessions/revoke-others", nil); r.status != 401 {
		t.Errorf("signed out: %d", r.status)
	}
	g, _ := supportGuest(t, "hrevokeg")
	if r := g.do("POST", "/partner/sessions/revoke-others", nil); r.status != 401 {
		t.Errorf("a guest's token is not a hotel's: %d", r.status)
	}
	// And it can sign in again as usual.
	again := signIn()
	if g := again.do("GET", "/partner/bookings", nil); g.status != 200 {
		t.Errorf("signing in again: %d", g.status)
	}
}

// B3: what a hotel has paid BOOKADDIS back (the commission on stays paid at the hotel) shows in the owner's Earnings, and what it still owes goes down.
func TestEarningsShowWhatTheHotelPaidBackAndWhatItStillOwes(t *testing.T) {
	ctx := context.Background()
	n := time.Now().UnixNano()
	pool.Exec(ctx, `UPDATE pricing_config SET commission_bps = 1500`)
	owner := hotelFor(t)
	admin := adminClient(t)
	g, _ := supportGuest(t, "erecv")
	payAtHotelStay(t, g, owner, 114, 3, fmt.Sprintf("erecv-%d", n))
	owes0, _ := owesOf(t, admin, bole)
	if owes0 <= 0 {
		t.Skip("setup: the hotel owes nothing (its online earnings cover the commission): receipts need a debt")
	}
	before := earningsOf(t, owner, bole, "")
	if int64(before["owes_santim"].(float64)) != owes0 {
		t.Fatalf("the owner sees what the admin sees: owes %v vs %d", before["owes_santim"], owes0)
	}
	part := owes0 / 2
	if part == 0 {
		part = owes0
	}
	if r := admin.do("POST", "/admin/hotels/"+bole+"/receipts", map[string]any{"amount_santim": part, "reference": fmt.Sprintf("ERECV-%d", n)}); r.status != 200 {
		t.Fatalf("receipt: %d %s", r.status, r.raw)
	}
	after := earningsOf(t, owner, bole, "items_limit=1&payouts_limit=1") // a small page: the totals do not depend on it
	if got := int64(after["received_santim"].(float64)) - int64(before["received_santim"].(float64)); got != part {
		t.Errorf("received goes up by what the hotel paid back: +%d, paid %d", got, part)
	}
	if got := int64(before["owes_santim"].(float64)) - int64(after["owes_santim"].(float64)); got != part {
		t.Errorf("what the hotel owes goes down by it: -%d, paid %d", got, part)
	}
	// The same position in the all-hotels answer.
	all := owner.do("GET", "/partner/earnings", nil)
	for _, h := range all.body["hotels"].([]any) {
		if hm := h.(map[string]any); hm["id"] == bole && (hm["received_santim"] != after["received_santim"] || hm["owes_santim"] != after["owes_santim"]) {
			t.Errorf("the all-hotels answer must agree: %v vs %v", hm["received_santim"], after["received_santim"])
		}
	}
}
