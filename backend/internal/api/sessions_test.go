package api_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

func TestSigningOutOfAllOtherDevicesKeepsOnlyThisOne(t *testing.T) {
	ctx := context.Background()
	email := uniqueEmail("devices")
	here, phone, laptop := newClient(t, "guest"), newClient(t, "guest"), newClient(t, "guest")
	for i, c := range []*client{here, phone, laptop} {
		c.signIn("email", email)
		if r := registerToken(c, "/me/devices/push-token", fmt.Sprintf("tok-%d-%d", i, time.Now().UnixNano())); r.status != 200 {
			t.Fatalf("push token: %d %s", r.status, r.raw)
		}
	}
	// Someone else's account is not touched.
	stranger := newClient(t, "guest")
	stranger.signIn("email", uniqueEmail("stranger"))

	r := here.do("POST", "/me/sessions/revoke-others", nil)
	if r.status != 200 || r.body["revoked"] != float64(2) {
		t.Fatalf("revoke others: %d %s", r.status, r.raw)
	}
	for name, c := range map[string]*client{"phone": phone, "laptop": laptop} {
		if g := c.do("GET", "/me/profile", nil); g.status != 401 {
			t.Errorf("%s: its access token stops at once: %d %s", name, g.status, g.raw)
		}
		if g := c.do("POST", "/auth/refresh", map[string]string{"refresh_token": c.refresh}); g.status != 401 {
			t.Errorf("%s: its refresh token is revoked: %d %s", name, g.status, g.raw)
		}
	}
	// This device carries on: its token works and it refreshes.
	if g := here.do("GET", "/me/identities", nil); g.status != 200 {
		t.Fatalf("this device keeps working: %d %s", g.status, g.raw)
	}
	if g := here.do("POST", "/auth/refresh", map[string]string{"refresh_token": here.refresh}); g.status != 200 {
		t.Fatalf("this device still refreshes: %d %s", g.status, g.raw)
	}
	if g := stranger.do("GET", "/me/identities", nil); g.status != 200 {
		t.Fatalf("another account is untouched: %d %s", g.status, g.raw)
	}
	// Only this device can still be sent notifications.
	var withToken []string
	rows, err := pool.Query(ctx, `SELECT device_id FROM devices d JOIN users u ON u.id = d.user_id WHERE u.email = $1 AND d.push_token IS NOT NULL`, email)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var d string
		_ = rows.Scan(&d)
		withToken = append(withToken, d)
	}
	rows.Close()
	if len(withToken) != 1 || withToken[0] != here.deviceID {
		t.Fatalf("push tokens left: %v", withToken)
	}
	// A signed-out device can sign in again as usual; asking twice is harmless.
	phone.signIn("email", email)
	if g := phone.do("GET", "/me/identities", nil); g.status != 200 {
		t.Fatalf("signing in again: %d %s", g.status, g.raw)
	}
	if r := here.do("POST", "/me/sessions/revoke-others", nil); r.status != 200 || r.body["revoked"] != float64(1) {
		t.Fatalf("again: %d %s", r.status, r.raw)
	}
	if r := newClient(t, "guest").do("POST", "/me/sessions/revoke-others", nil); r.status != 401 {
		t.Fatalf("signed out: %d %s", r.status, r.raw)
	}
}

func TestHotelStaffSignOutTheirOtherDevicesToo(t *testing.T) {
	a, b := newClient(t, "partner"), newClient(t, "partner")
	a.signIn("email", "owner@bookdan.test")
	b.signIn("email", "owner@bookdan.test")
	if r := a.do("POST", "/partner/sessions/revoke-others", nil); r.status != 200 {
		t.Fatalf("revoke: %d %s", r.status, r.raw)
	}
	if r := b.do("GET", "/partner/bookings", nil); r.status != 401 {
		t.Fatalf("the other hotel device is signed out: %d %s", r.status, r.raw)
	}
	if r := a.do("GET", "/partner/bookings", nil); r.status != 200 {
		t.Fatalf("this one is not: %d %s", r.status, r.raw)
	}
}
