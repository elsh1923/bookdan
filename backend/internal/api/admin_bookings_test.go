package api_test

import (
	"context"
	"strings"
	"testing"
)

// GET /v1/admin/bookings is a read-only lookup for support, finance and super admins. It finds a booking by reference, guest name or phone, can be limited
// to one hotel, and never shows more of a guest's ID than its last characters.
func TestAdminBookingLookup(t *testing.T) {
	boot := adminClient(t)
	support, _, _ := newAdmin(t, boot, "support")
	finance, _, _ := newAdmin(t, boot, "finance")
	super, _, _ := newAdmin(t, boot, "super")
	hotel := hotelFor(t)

	guest, _ := supportGuest(t, "lookup")
	id, ref, _, _ := confirmedBooking(t, guest, hotel, 70, 72, "lookup-key-1")
	other, _ := supportGuest(t, "lookup2")
	id2 := payAtHotelStay(t, other, hotel, 80, 0, "lookup-key-2")
	_ = id2

	find := func(c *client, query string) resp {
		t.Helper()
		return c.do("GET", "/admin/bookings"+query, nil)
	}
	items := func(r resp) []map[string]any {
		t.Helper()
		if r.status != 200 {
			t.Fatalf("lookup: %d %s", r.status, r.raw)
		}
		list, _ := r.body["items"].([]any)
		out := []map[string]any{}
		for _, it := range list {
			out = append(out, it.(map[string]any))
		}
		return out
	}

	// Every platform role may look; each sees the same booking.
	for role, c := range map[string]*client{"support": support, "finance": finance, "super": super} {
		got := items(find(c, "?q="+ref))
		if len(got) != 1 || got[0]["id"] != id || got[0]["reference"] != ref {
			t.Fatalf("%s: searching %s: %v", role, ref, got)
		}
	}
	b := items(find(super, "?q="+ref))[0]
	if b["property_id"] != meskel || b["status"] != "CONFIRMED" || b["check_in"] != day(70) || b["check_out"] != day(72) || b["nights"] != float64(2) || b["total_santim"] == float64(0) {
		t.Errorf("the booking's facts: %v", b)
	}

	// The reference matches in lower case and in part; the guest by name; a booking that does not exist by nothing.
	if got := items(find(super, "?q="+strings.ToLower(ref))); len(got) != 1 || got[0]["id"] != id {
		t.Errorf("lower-case reference: %v", got)
	}
	if got := items(find(super, "?q="+ref[len(ref)-5:])); len(got) < 1 {
		t.Errorf("part of a reference: %v", got)
	}
	if got := items(find(super, "?q=Hanna")); len(got) < 2 {
		t.Errorf("by guest name: %d found", len(got))
	}
	if got := items(find(super, "?q=BD-NOSUCH-0000")); len(got) != 0 {
		t.Errorf("nothing should match: %v", got)
	}
	// A search with LIKE characters is a literal search, not a pattern.
	if got := items(find(super, "?q=%25")); len(got) != 0 {
		t.Errorf("a percent sign matched %d bookings", len(got))
	}

	// One hotel only: the Meskel booking is not found among Bole's bookings, and the Bole stay is.
	if got := items(find(super, "?q="+ref+"&property_id="+bole)); len(got) != 0 {
		t.Errorf("filtered to another hotel: %v", got)
	}
	if got := items(find(super, "?q="+ref+"&property_id="+meskel)); len(got) != 1 {
		t.Errorf("filtered to its own hotel: %v", got)
	}
	for _, it := range items(find(super, "?property_id="+bole)) {
		if it["property_id"] != bole {
			t.Errorf("a booking of another hotel in the list: %v", it)
		}
	}

	// A guest's ID is shown only by its last characters: the whole answer holds no full ID number, with or without the spaces.
	for _, raw := range []string{string(find(super, "?q="+ref).raw), string(find(super, "?q=Hanna&limit=100").raw)} {
		if strings.Contains(raw, "482917305561") || strings.Contains(raw, "4829 1730 5561") {
			t.Errorf("a full ID number leaked: %s", raw)
		}
		if strings.Contains(raw, "id_number") {
			t.Errorf("the answer has an id_number field: %s", raw)
		}
	}
	if b["id_last4"] != "5561" || b["id_type"] != "national_id" {
		t.Errorf("the masked ID: %v", b)
	}

	// Paging: one at a time, newest first, with a cursor; a cursor that is not ours is refused.
	first := find(super, "?q=Hanna&limit=1")
	if got := items(first); len(got) != 1 || first.body["next_cursor"] == nil {
		t.Fatalf("page one: %s", first.raw)
	}
	second := find(super, "?q=Hanna&limit=1&cursor="+first.str("next_cursor"))
	if got := items(second); len(got) != 1 || got[0]["id"] == items(first)[0]["id"] {
		t.Errorf("page two repeats page one: %s", second.raw)
	}
	for _, bad := range []string{"?limit=0", "?limit=101", "?limit=abc", "?property_id=not-a-uuid", "?cursor=@@@", "?q=" + strings.Repeat("a", 101)} {
		if r := find(super, bad); r.status != 400 {
			t.Errorf("%s should be a 400: %d %s", bad, r.status, r.raw)
		}
	}

	// Read-only: no other method exists on the route.
	for _, m := range []string{"POST", "PUT", "DELETE"} {
		if r := super.do(m, "/admin/bookings", map[string]string{}); r.status != 404 && r.status != 405 {
			t.Errorf("%s on the lookup: %d", m, r.status)
		}
	}

	// Not signed in, a guest and a hotel's own account (the partner app) are all turned away.
	if r := newClient(t, "admin").do("GET", "/admin/bookings", nil); r.status != 401 {
		t.Errorf("signed out: %d", r.status)
	}
	if r := guest.do("GET", "/admin/bookings?q="+ref, nil); r.status != 401 && r.status != 403 {
		t.Errorf("a guest: %d %s", r.status, r.raw)
	}
	if r := hotel.do("GET", "/admin/bookings?q="+ref, nil); r.status != 401 && r.status != 403 {
		t.Errorf("a hotel owner: %d %s", r.status, r.raw)
	}
}

// A hotel owner who signs in to the /admin portal (when owners are allowed there) is not a platform admin: the role check lets owners through for their
// own hotel's pages, so the lookup refuses them itself.
func TestAdminBookingLookupRefusesAHotelOwnerOnTheAdminApp(t *testing.T) {
	admin := adminClient(t)
	mail := realAddress("lkpowner")
	if r := admin.do("POST", "/admin/hotels/"+meskel+"/staff", map[string]string{"contact": mail, "role": "owner"}); r.status != 200 {
		t.Fatalf("add owner: %d %s", r.status, r.raw)
	}
	t.Cleanup(func() {
		pool.Exec(context.Background(), `DELETE FROM property_staff WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, mail)
	})
	owner := ownerClient(t, mail)
	if r := owner.do("GET", "/admin/hotels", nil); r.status != 200 {
		t.Fatalf("the owner reaches their own hotel pages: %d %s", r.status, r.raw)
	}
	if r := owner.do("GET", "/admin/bookings", nil); r.status != 403 {
		t.Errorf("an owner on the admin app: %d %s", r.status, r.raw)
	}
}

// The admin's hotel list carries each hotel's area as well as its city, so the page can search by name, city or area.
func TestTheAdminHotelListSaysWhichAreaEachHotelIsIn(t *testing.T) {
	admin := adminClient(t)
	r := admin.do("GET", "/admin/hotels", nil)
	if r.status != 200 {
		t.Fatalf("hotel list: %d %s", r.status, r.raw)
	}
	var withArea int
	for _, x := range r.body["items"].([]any) {
		h := x.(map[string]any)
		if a, ok := h["area"].(string); !ok {
			t.Fatalf("a hotel in the list has no area field: %v", h)
		} else if a != "" {
			withArea++
		}
	}
	if withArea == 0 {
		t.Errorf("no hotel in the list has an area: %s", r.raw)
	}
}
