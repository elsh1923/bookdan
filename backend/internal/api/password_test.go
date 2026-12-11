package api_test

import (
	"context"
	"strings"
	"testing"
)

func passwordLogin(c *client, typ, value, password string) resp {
	c.t.Helper()
	return c.do("POST", "/auth/password/login", map[string]string{"type": typ, "value": value, "password": password})
}

func askCode(c *client, typ, value string) {
	c.t.Helper()
	if r := c.do("POST", "/auth/otp/request", map[string]string{"type": typ, "value": value}); r.status != 200 {
		c.t.Fatalf("code request: %d %s", r.status, r.raw)
	}
}

// signUp makes an account with a password, by code (the fixed demo code: example.com addresses have no inbox).
func signUp(c *client, email, password string) resp {
	c.t.Helper()
	askCode(c, "email", email)
	return c.do("POST", "/auth/password/register", map[string]string{"type": "email", "value": email, "code": "123456", "password": password})
}

func TestASecondCodeWaitsThirtySeconds(t *testing.T) {
	c := newClient(t, "guest")
	c.cooldown = true
	email := uniqueEmail("cooldown")
	askCode(c, "email", email)
	r := c.do("POST", "/auth/otp/request", map[string]string{"type": "email", "value": email})
	if r.status != 429 || r.str("error", "code") != "TOO_MANY_REQUESTS" || !strings.Contains(r.str("error", "message"), "Wait") {
		t.Fatalf("a second code at once: %d %s", r.status, r.raw)
	}
	if left, _ := r.body["error"].(map[string]any)["details"].(map[string]any)["retry_after_seconds"].(float64); left < 1 || left > 30 {
		t.Fatalf("the answer says how long to wait: %s", r.raw)
	}
	// The same address written differently is the same address.
	if r := c.do("POST", "/auth/otp/request", map[string]string{"type": "email", "value": " " + strings.ToUpper(email)}); r.status != 429 {
		t.Fatalf("upper case: %d %s", r.status, r.raw)
	}
	// Another address is not held up, and after 30 seconds the first gets its code.
	askCode(c, "email", uniqueEmail("other"))
	pastCooldown(t, email)
	askCode(c, "email", email)

	// Adding a sign-in method to an account waits too.
	g := newClient(t, "guest")
	g.signIn("email", uniqueEmail("adder"))
	g.cooldown = true
	phone := newPhone()
	if r := g.do("POST", "/me/identities/code", map[string]string{"type": "phone", "value": phone}); r.status != 200 {
		t.Fatalf("first code: %d %s", r.status, r.raw)
	}
	if r := g.do("POST", "/me/identities/code", map[string]string{"type": "phone", "value": phone}); r.status != 429 {
		t.Fatalf("second code for a new sign-in method: %d %s", r.status, r.raw)
	}
}

func TestSigningUpWithAPasswordNeedsTheCode(t *testing.T) {
	ctx := context.Background()
	email := uniqueEmail("signup")
	c := newClient(t, "guest")
	// No code asked for, or a wrong one: nobody can put a password on someone else's address.
	if r := c.do("POST", "/auth/password/register", map[string]string{"type": "email", "value": email, "code": "123456", "password": "a good password"}); r.status != 401 || r.str("error", "code") != "INVALID_OTP" {
		t.Fatalf("no code: %d %s", r.status, r.raw)
	}
	askCode(c, "email", email)
	if r := c.do("POST", "/auth/password/register", map[string]string{"type": "email", "value": email, "code": "000000", "password": "a good password"}); r.status != 401 {
		t.Fatalf("wrong code: %d %s", r.status, r.raw)
	}
	for name, pw := range map[string]string{
		"7 characters": "short12", "only spaces": "          ", "73 bytes": strings.Repeat("a", 73),
		"25 Amharic letters (75 bytes)": strings.Repeat("ሀ", 25), "empty": "",
	} {
		if r := c.do("POST", "/auth/password/register", map[string]string{"type": "email", "value": email, "code": "123456", "password": pw}); r.status != 400 || r.str("error", "code") != "WEAK_PASSWORD" {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM users WHERE email = $1`, email).Scan(&n); err != nil || n != 0 {
		t.Fatalf("no account before a good sign-up: %d %v", n, err)
	}

	amharic := strings.Repeat("ሰላም", 3) // 9 letters, 27 bytes
	r := c.do("POST", "/auth/password/register", map[string]string{"type": "email", "value": email, "code": "123456", "password": amharic})
	if r.status != 200 || r.str("token") == "" || r.body["has_password"] != true || r.body["google_linked"] != false {
		t.Fatalf("sign up: %d %s", r.status, r.raw)
	}
	var hash string
	if err := pool.QueryRow(ctx, `SELECT password_hash FROM users WHERE email = $1`, email).Scan(&hash); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(hash, "$2a$12$") || strings.Contains(hash, amharic) {
		t.Fatalf("stored as bcrypt with cost 12, never the password: %q", hash[:7])
	}
	if l := passwordLogin(newClient(t, "guest"), "email", strings.ToUpper(email), amharic); l.status != 200 || tokenSub(t, l.str("token")) != tokenSub(t, r.str("token")) {
		t.Fatalf("the password signs in: %d %s", l.status, l.raw)
	}
	// Signing up again for an account with a password: sign in or reset instead.
	if again := signUp(newClient(t, "guest"), email, "another password"); again.status != 409 || again.str("error", "code") != "PASSWORD_EXISTS" {
		t.Fatalf("second sign-up: %d %s", again.status, again.raw)
	}
	// The hotel app makes no account this way either.
	p := newClient(t, "partner")
	stranger := uniqueEmail("hotel-signup")
	if r := signUp(p, stranger, "a good password"); r.status != 403 || r.str("error", "code") != "NOT_STAFF" {
		t.Fatalf("hotel app sign-up: %d %s", r.status, r.raw)
	}
}

func TestAWrongPasswordSaysNothingAboutTheAccountAndLocksIt(t *testing.T) {
	email := uniqueEmail("lock")
	if r := signUp(newClient(t, "guest"), email, "right password"); r.status != 200 {
		t.Fatalf("sign up: %d %s", r.status, r.raw)
	}
	noPassword := uniqueEmail("nopw")
	newClient(t, "guest").signIn("email", noPassword)

	// Unknown address, an account without a password, a wrong password, a malformed address: one answer.
	var first string
	for name, try := range map[string][2]string{
		"unknown": {uniqueEmail("nobody"), "right password"}, "no password": {noPassword, "right password"},
		"wrong": {email, "wrong password"}, "malformed": {"not-an-email", "x"},
	} {
		r := passwordLogin(newClient(t, "guest"), "email", try[0], try[1])
		if r.status != 401 || r.str("error", "code") != "INVALID_CREDENTIALS" {
			t.Fatalf("%s: %d %s", name, r.status, r.raw)
		}
		if first == "" {
			first = r.str("error", "message")
		} else if r.str("error", "message") != first {
			t.Fatalf("%s: a different message tells something: %q vs %q", name, r.str("error", "message"), first)
		}
	}
	// Four more wrong passwords (five in all): now even the right one waits.
	for i := 0; i < 4; i++ {
		passwordLogin(newClient(t, "guest"), "email", email, "wrong password")
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "right password"); r.status != 429 || r.str("error", "code") != "TOO_MANY_REQUESTS" {
		t.Fatalf("locked: %d %s", r.status, r.raw)
	}
	// An address no account uses locks the same way, so the lock gives nothing away.
	nobody := uniqueEmail("nobody")
	for i := 0; i < 5; i++ {
		passwordLogin(newClient(t, "guest"), "email", nobody, "guess")
	}
	if r := passwordLogin(newClient(t, "guest"), "email", nobody, "guess"); r.status != 429 {
		t.Fatalf("unknown address locks too: %d %s", r.status, r.raw)
	}

	// Forgot password: a code sets a new one, ends the lock and every session.
	g := newClient(t, "guest") // a session from before the reset (codes still work while the password is locked)
	g.signIn("email", email)
	c := newClient(t, "guest")
	if r := c.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": email, "code": "123456", "new_password": "brand new password"}); r.status != 401 {
		t.Fatalf("reset without asking for a code: %d %s", r.status, r.raw)
	}
	askCode(c, "email", email)
	if r := c.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": email, "code": "123456", "new_password": "short"}); r.status != 400 {
		t.Fatalf("weak new password: %d %s", r.status, r.raw)
	}
	if r := c.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": email, "code": "123456", "new_password": "brand new password"}); r.status != 200 {
		t.Fatalf("reset: %d %s", r.status, r.raw)
	}
	if r := c.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": email, "code": "123456", "new_password": "again new password"}); r.status != 401 {
		t.Fatalf("the code is spent: %d %s", r.status, r.raw)
	}
	if r := g.do("POST", "/auth/refresh", map[string]string{"refresh_token": g.refresh}); r.status != 401 {
		t.Fatalf("sessions from before the reset end: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "right password"); r.status != 401 {
		t.Fatalf("the old password: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "brand new password"); r.status != 200 || r.body["has_password"] != true {
		t.Fatalf("the new password: %d %s", r.status, r.raw)
	}
	// Reset for an address with no account.
	other := uniqueEmail("noacct")
	askCode(c, "email", other)
	if r := c.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": other, "code": "123456", "new_password": "brand new password"}); r.status != 404 || r.str("error", "code") != "NO_ACCOUNT" {
		t.Fatalf("no account: %d %s", r.status, r.raw)
	}
}

func TestTooManyWrongPasswordsFromOneConnectionStopIt(t *testing.T) {
	ctx := context.Background()
	t.Cleanup(func() { _, _ = pool.Exec(ctx, `DELETE FROM password_attempts WHERE identifier = 'ip-flood'`) })
	if _, err := pool.Exec(ctx, `INSERT INTO password_attempts (ip, identifier, ok) SELECT ip::inet, 'ip-flood', false FROM unnest(ARRAY['127.0.0.1', '::1']) ip, generate_series(1, 30)`); err != nil {
		t.Fatal(err)
	}
	email := uniqueEmail("ipflood")
	if r := signUp(newClient(t, "guest"), email, "right password"); r.status != 200 {
		t.Fatalf("sign up: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "right password"); r.status != 429 || !strings.Contains(r.str("error", "message"), "connection") {
		t.Fatalf("connection stopped: %d %s", r.status, r.raw)
	}
}

func TestHotelStaffSignInWithAPasswordAndGuestsDoNot(t *testing.T) {
	ctx := context.Background()
	staff := uniqueEmail("pwstaff")
	var uid string
	if err := pool.QueryRow(ctx, `INSERT INTO users (email, role) VALUES ($1, 'receptionist') RETURNING id`, staff).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO property_staff (property_id, user_id, role) VALUES ($1, $2, 'receptionist')`, meskel, uid); err != nil {
		t.Fatal(err)
	}
	// Staff set a password with a code ("forgot password" works for a first one too, since their account exists).
	p := newClient(t, "partner")
	askCode(p, "email", staff)
	if r := p.do("POST", "/auth/password/reset", map[string]string{"type": "email", "value": staff, "code": "123456", "new_password": "staff password"}); r.status != 200 {
		t.Fatalf("staff password: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "partner"), "email", staff, "staff password"); r.status != 200 || tokenSub(t, r.str("token")) != uid {
		t.Fatalf("staff sign in: %d %s", r.status, r.raw)
	}
	// A guest with a password gets no further than the password in the hotel app.
	guest := uniqueEmail("pwguest")
	if r := signUp(newClient(t, "guest"), guest, "guest password"); r.status != 200 {
		t.Fatalf("sign up: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "partner"), "email", guest, "wrong password"); r.status != 401 {
		t.Fatalf("wrong password, hotel app: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "partner"), "email", guest, "guest password"); r.status != 403 || r.str("error", "code") != "NOT_STAFF" {
		t.Fatalf("a guest in the hotel app: %d %s", r.status, r.raw)
	}
	// Suspended: the right password does not open it.
	if _, err := pool.Exec(ctx, `UPDATE users SET status = 'suspended' WHERE id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if r := passwordLogin(newClient(t, "partner"), "email", staff, "staff password"); r.status != 403 {
		t.Fatalf("suspended: %d %s", r.status, r.raw)
	}
}

func TestASignedInGuestSetsAndChangesTheirPassword(t *testing.T) {
	email := uniqueEmail("setpw")
	c := newClient(t, "guest")
	c.signIn("email", email)
	if me := c.do("GET", "/me/identities", nil); me.body["has_password"] != false {
		t.Fatalf("no password yet: %s", me.raw)
	}
	if r := c.do("PUT", "/me/password", map[string]string{"new_password": "short"}); r.status != 400 || r.str("error", "code") != "WEAK_PASSWORD" {
		t.Fatalf("weak: %d %s", r.status, r.raw)
	}
	// The first password needs no current one: being signed in proves the account is theirs.
	if r := c.do("PUT", "/me/password", map[string]string{"new_password": "first password"}); r.status != 200 || r.body["has_password"] != true {
		t.Fatalf("set: %d %s", r.status, r.raw)
	}
	// Changing it does.
	if r := c.do("PUT", "/me/password", map[string]string{"new_password": "second password"}); r.status != 403 || r.str("error", "code") != "WRONG_PASSWORD" {
		t.Fatalf("change without the current one: %d %s", r.status, r.raw)
	}
	if r := c.do("PUT", "/me/password", map[string]string{"current_password": "not it", "new_password": "second password"}); r.status != 403 {
		t.Fatalf("change with a wrong current one: %d %s", r.status, r.raw)
	}
	if r := c.do("PUT", "/me/password", map[string]string{"current_password": "first password", "new_password": "second password"}); r.status != 200 {
		t.Fatalf("change: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "first password"); r.status != 401 {
		t.Fatalf("the old password: %d %s", r.status, r.raw)
	}
	if r := passwordLogin(newClient(t, "guest"), "email", email, "second password"); r.status != 200 {
		t.Fatalf("the new password: %d %s", r.status, r.raw)
	}
	// Code sign-in still works for an account with a password.
	newClient(t, "guest").signIn("email", email)
	// Wrong current passwords count: five lock the change for a while.
	for i := 0; i < 5; i++ {
		c.do("PUT", "/me/password", map[string]string{"current_password": "guess", "new_password": "third password"})
	}
	if r := c.do("PUT", "/me/password", map[string]string{"current_password": "second password", "new_password": "third password"}); r.status != 429 {
		t.Fatalf("locked after five wrong current passwords: %d %s", r.status, r.raw)
	}
}
