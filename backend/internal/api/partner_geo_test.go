package api_test

import (
	"context"
	"strings"
	"testing"

	"github.com/bookdan/backend/internal/api"
)

// POST /v1/partner/geo/resolve is the /hotel portal's copy of the admin link resolver: any signed-in hotel staff member may use it, nobody else, and it
// applies exactly the same host checks.
func TestPartnerGeoResolveIsForHotelStaffOnlyAndKeepsTheLinkChecks(t *testing.T) {
	var contacted []string
	restore := api.StubMapLinkNext(func(_ context.Context, u string) (string, string, error) {
		contacted = append(contacted, u)
		if u == "https://maps.app.goo.gl/abc" {
			return "https://www.google.com/maps/place/Bole/@9.0227,38.7468,17z/data=!3m1", "", nil
		}
		return "", "", nil
	})
	defer restore()

	owner := hotelFor(t)
	admin := adminClient(t)
	desk := receptionist(t, admin, "geo")

	for name, c := range map[string]*client{"owner": owner, "receptionist": desk} {
		contacted = nil
		if r := c.do("POST", "/partner/geo/resolve", map[string]string{"url": "https://maps.app.goo.gl/abc"}); r.status != 200 || r.num("lat") != 9.0227 || r.num("lng") != 38.7468 {
			t.Errorf("%s: short link: %d %s", name, r.status, r.raw)
		}
		if len(contacted) != 1 || contacted[0] != "https://maps.app.goo.gl/abc" {
			t.Errorf("%s: should have followed only the Google link: %v", name, contacted)
		}
		// A long link needs no network at all.
		if r := c.do("POST", "/partner/geo/resolve", map[string]string{"url": "https://www.google.com/maps?q=9.01,38.76"}); r.status != 200 || r.num("lat") != 9.01 {
			t.Errorf("%s: long link: %d %s", name, r.status, r.raw)
		}
	}

	// The same host rules as the admin page: https and Google hosts only, and nothing else is ever contacted.
	contacted = nil
	for _, bad := range []string{"http://maps.app.goo.gl/abc", "https://evil.example.com/maps/x", "https://169.254.169.254/latest", "https://maps.app.goo.gl.evil.com/x", "ftp://maps.app.goo.gl/x", "file:///etc/passwd"} {
		if r := owner.do("POST", "/partner/geo/resolve", map[string]string{"url": bad}); r.status != 400 {
			t.Errorf("%s should be refused with 400: %d %s", bad, r.status, r.raw)
		}
	}
	if r := owner.do("POST", "/partner/geo/resolve", map[string]string{"url": "https://www.google.com/maps/" + strings.Repeat("a", 2100)}); r.status != 422 {
		t.Errorf("an over-long link: %d", r.status)
	}
	if len(contacted) != 0 {
		t.Errorf("contacted hosts it should not have: %v", contacted)
	}

	// Not signed in, a guest, and an admin's token (a different app) are all turned away before any link is read.
	contacted = nil
	body := map[string]string{"url": "https://maps.app.goo.gl/abc"}
	if r := newClient(t, "partner").do("POST", "/partner/geo/resolve", body); r.status != 401 {
		t.Errorf("signed out: %d", r.status)
	}
	guest, _ := supportGuest(t, "geoguest")
	if r := guest.do("POST", "/partner/geo/resolve", body); r.status != 401 && r.status != 403 {
		t.Errorf("a guest: %d", r.status)
	}
	if r := admin.do("POST", "/partner/geo/resolve", body); r.status != 401 && r.status != 403 {
		t.Errorf("an admin token: %d", r.status)
	}

	// A partner session that no longer works for any hotel (taken off the team after signing in) is refused too.
	mail := realAddress("geogone")
	if r := admin.do("POST", "/admin/hotels/"+meskel+"/staff", map[string]string{"contact": mail, "role": "receptionist"}); r.status != 200 {
		t.Fatalf("add receptionist: %d %s", r.status, r.raw)
	}
	t.Cleanup(func() {
		pool.Exec(context.Background(), `DELETE FROM property_staff WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, mail)
	})
	gone := newClient(t, "partner")
	gone.token = signInWithEmailedCode(gone, "/auth/otp/request", "/auth/otp/verify", mail).str("token")
	if r := gone.do("POST", "/partner/geo/resolve", map[string]string{"url": "https://www.google.com/maps?q=9.01,38.76"}); r.status != 200 {
		t.Fatalf("on the team: %d %s", r.status, r.raw)
	}
	pool.Exec(context.Background(), `DELETE FROM property_staff WHERE user_id IN (SELECT id FROM users WHERE email = $1)`, mail)
	if r := gone.do("POST", "/partner/geo/resolve", map[string]string{"url": "https://www.google.com/maps?q=9.01,38.76"}); r.status != 403 || r.str("error", "code") != "NOT_STAFF" {
		t.Errorf("off the team: %d %s", r.status, r.raw)
	}
	if len(contacted) != 0 {
		t.Errorf("the refused callers must not cause any request to Google: %v", contacted)
	}
}
