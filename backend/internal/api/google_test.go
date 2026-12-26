package api_test

import (
	"context"
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/go-chi/chi/v5"

	"github.com/bookdan/backend/internal/api"
	"github.com/bookdan/backend/internal/config"
	"github.com/bookdan/backend/internal/server"
)

// The tests sign their own "Google" ID tokens with a key the test server trusts in place of Google's published keys. Everything else is
// the real check: signature, issuer, audience, expiry, email_verified.

const (
	testGoogleClient = "1234-guest.apps.googleusercontent.com"
	testGoogleKID    = "test-kid-1"
)

var (
	googleKey, _   = rsa.GenerateKey(rand.Reader, 2048)
	strangerKey, _ = rsa.GenerateKey(rand.Reader, 2048) // a key Google never published
)

type testGoogleKeys struct{}

func (testGoogleKeys) Key(_ context.Context, kid string) (*rsa.PublicKey, error) {
	if kid == testGoogleKID {
		return &googleKey.PublicKey, nil
	}
	return nil, api.ErrUnknownGoogleKey
}

// withGoogle points the test client at a second server on the same database that accepts Google sign-in, until the returned function runs.
func withGoogle(t *testing.T) (restore func()) {
	t.Helper()
	cfg := config.Config{Env: "test", DemoMode: true, IDRetentionDays: 30, PublicURL: "http://example.test", PaymentProvider: "dev", PaymentWebhookSecret: "whsec",
		DemoAccountDomains: []string{"bookdan.test", "example.com", "example.org"}, GoogleClientIDs: []string{"other.apps.googleusercontent.com", testGoogleClient}}
	p := api.DevProviders(cfg)
	p.Push, p.Mail = push, mails
	p.OTP, p.EmailReal = api.RoutedSender(mailer, mailer), true
	p.GoogleKeys = testGoogleKeys{}
	app2, err := api.New(context.Background(), cfg, pool, keys, p)
	if err != nil {
		t.Fatal(err)
	}
	srv2 := httptest.NewServer(server.New(cfg, pool, func(r chi.Router) { app2.Routes(r) }, app2.AdminPage))
	main := srv
	srv = srv2
	return func() { srv = main; srv2.Close() }
}

// googleToken makes an ID token like Google's; change edits the claims before signing.
func googleToken(sub, email string, change ...func(h, c map[string]any)) string {
	return googleTokenWith(googleKey, sub, email, change...)
}

func googleTokenWith(key *rsa.PrivateKey, sub, email string, change ...func(h, c map[string]any)) string {
	now := time.Now()
	h := map[string]any{"alg": "RS256", "kid": testGoogleKID, "typ": "JWT"}
	c := map[string]any{"iss": "https://accounts.google.com", "aud": testGoogleClient, "azp": testGoogleClient, "sub": sub, "email": email,
		"email_verified": true, "iat": now.Unix(), "exp": now.Add(time.Hour).Unix(), "name": "Test Person"}
	for _, f := range change {
		f(h, c)
	}
	enc := func(v any) string { b, _ := json.Marshal(v); return base64.RawURLEncoding.EncodeToString(b) }
	signed := enc(h) + "." + enc(c)
	sum := sha256.Sum256([]byte(signed))
	sig, _ := rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, sum[:])
	return signed + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func googleSignIn(c *client, token string) resp {
	c.t.Helper()
	return c.do("POST", "/auth/google", map[string]string{"id_token": token}, "X-Platform", "android")
}

// tokenSub is the user id inside an access token.
func tokenSub(t *testing.T, token string) string {
	t.Helper()
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		t.Fatalf("not a token: %q", token)
	}
	b, _ := base64.RawURLEncoding.DecodeString(parts[1])
	var c struct {
		Sub string `json:"sub"`
	}
	_ = json.Unmarshal(b, &c)
	return c.Sub
}

func uniqueSub() string { return fmt.Sprintf("10%d", time.Now().UnixNano()) }

func TestGoogleSignInIsOffWithoutClientIDs(t *testing.T) {
	r := newClient(t, "guest").do("POST", "/auth/google", map[string]string{"id_token": googleToken(uniqueSub(), uniqueEmail("g"))})
	if r.status != 503 || r.str("error", "code") != "GOOGLE_SIGNIN_OFF" {
		t.Fatalf("no GOOGLE_CLIENT_IDS: Google sign-in is off, never accepting unchecked tokens: %d %s", r.status, r.raw)
	}
}

func TestGoogleSignInCreatesAGuestAndFindsItAgain(t *testing.T) {
	defer withGoogle(t)()
	sub, email := uniqueSub(), uniqueEmail("google")
	c := newClient(t, "guest")
	r := googleSignIn(c, googleToken(sub, strings.ToUpper(email)))
	if r.status != 200 || r.str("token") == "" || r.str("refresh_token") == "" {
		t.Fatalf("sign-in: %d %s", r.status, r.raw)
	}
	if r.str("identity", "type") != "email" || r.str("identity", "value") != email || r.body["google_linked"] != true || r.body["has_password"] != false {
		t.Fatalf("the answer names the (lower-cased) email and the sign-in methods: %s", r.raw)
	}
	first := tokenSub(t, r.str("token"))
	c.token = r.str("token")
	if me := c.do("GET", "/me/identities", nil); me.status != 200 || me.str("email") != email || me.body["google_linked"] != true || me.body["google_available"] != true {
		t.Fatalf("identities: %d %s", me.status, me.raw)
	}
	// The session works like any other: refresh it.
	if rf := c.do("POST", "/auth/refresh", map[string]string{"refresh_token": r.str("refresh_token")}); rf.status != 200 {
		t.Fatalf("refresh: %d %s", rf.status, rf.raw)
	}
	// The same Google account later (even if its email changed at Google) opens the same BOOKADDIS account.
	again := googleSignIn(newClient(t, "guest"), googleToken(sub, uniqueEmail("renamed")))
	if again.status != 200 || tokenSub(t, again.str("token")) != first {
		t.Fatalf("same Google account, same BOOKADDIS account: %d %s", again.status, again.raw)
	}
}

func TestGoogleSignInJoinsTheAccountWithThatEmail(t *testing.T) {
	defer withGoogle(t)()
	email := uniqueEmail("hasemail")
	c := newClient(t, "guest")
	c.signIn("email", email)
	before := tokenSub(t, c.token)
	r := googleSignIn(newClient(t, "guest"), googleToken(uniqueSub(), email))
	if r.status != 200 || tokenSub(t, r.str("token")) != before {
		t.Fatalf("Google verified the email: it opens the account that already has it: %d %s", r.status, r.raw)
	}
	if me := c.do("GET", "/me/identities", nil); me.body["google_linked"] != true {
		t.Fatalf("the Google account is remembered on it: %s", me.raw)
	}
	// A different Google account claiming the same email (the address moved at Google) does not take the account over.
	if r := googleSignIn(newClient(t, "guest"), googleToken(uniqueSub(), email)); r.status != 409 || r.str("error", "code") != "IDENTITY_IN_USE" {
		t.Fatalf("a second Google account with the email: %d %s", r.status, r.raw)
	}
}

func TestGoogleTokensAreCheckedNotTrusted(t *testing.T) {
	defer withGoogle(t)()
	sub, email := uniqueSub(), uniqueEmail("forged")
	bad := map[string]string{
		"signed by another key": googleTokenWith(strangerKey, sub, email),
		"unknown key id":        googleToken(sub, email, func(h, _ map[string]any) { h["kid"] = "nope" }),
		"alg none":              googleToken(sub, email, func(h, _ map[string]any) { h["alg"] = "none" }),
		"alg HS256":             googleToken(sub, email, func(h, _ map[string]any) { h["alg"] = "HS256" }),
		"another issuer":        googleToken(sub, email, func(_, c map[string]any) { c["iss"] = "https://evil.example.com" }),
		"another app":           googleToken(sub, email, func(_, c map[string]any) { c["aud"] = "999-someone-else.apps.googleusercontent.com" }),
		"expired":               googleToken(sub, email, func(_, c map[string]any) { c["exp"] = time.Now().Add(-10 * time.Minute).Unix() }),
		"issued in the future":  googleToken(sub, email, func(_, c map[string]any) { c["iat"] = time.Now().Add(time.Hour).Unix() }),
		"not yet valid":         googleToken(sub, email, func(_, c map[string]any) { c["nbf"] = time.Now().Add(time.Hour).Unix() }),
		"no subject":            googleToken("", email),
		"no email":              googleToken(sub, ""),
		"not a token":           "abc.def",
		"empty":                 "",
	}
	// The claims changed after signing: the signature no longer matches.
	good := googleToken(sub, email)
	parts := strings.Split(good, ".")
	forged, _ := json.Marshal(map[string]any{"iss": "https://accounts.google.com", "aud": testGoogleClient, "sub": "admin", "email": "owner@bookdan.test",
		"email_verified": true, "iat": time.Now().Unix(), "exp": time.Now().Add(time.Hour).Unix()})
	bad["claims changed after signing"] = parts[0] + "." + base64.RawURLEncoding.EncodeToString(forged) + "." + parts[2]
	for name, token := range bad {
		if r := googleSignIn(newClient(t, "guest"), token); r.status != 401 || r.str("error", "code") != "INVALID_GOOGLE_TOKEN" {
			t.Errorf("%s: want 401 INVALID_GOOGLE_TOKEN, got %d %s", name, r.status, r.raw)
		}
	}
	// Accepted: an audience list holding one of our apps, the issuer without https, a token a few seconds past expiry (clock skew).
	for name, token := range map[string]string{
		"audience list":   googleToken(uniqueSub(), uniqueEmail("aud"), func(_, c map[string]any) { c["aud"] = []string{"x", testGoogleClient} }),
		"short issuer":    googleToken(uniqueSub(), uniqueEmail("iss"), func(_, c map[string]any) { c["iss"] = "accounts.google.com" }),
		"clock skew":      googleToken(uniqueSub(), uniqueEmail("skew"), func(_, c map[string]any) { c["exp"] = time.Now().Add(-20 * time.Second).Unix() }),
		"verified string": googleToken(uniqueSub(), uniqueEmail("str"), func(_, c map[string]any) { c["email_verified"] = "true" }),
	} {
		if r := googleSignIn(newClient(t, "guest"), token); r.status != 200 {
			t.Errorf("%s: want 200, got %d %s", name, r.status, r.raw)
		}
	}
}

func TestGoogleSignInNeedsAVerifiedEmail(t *testing.T) {
	defer withGoogle(t)()
	email := uniqueEmail("unverified")
	for name, v := range map[string]any{"false": false, "missing": nil, "string false": "false"} {
		token := googleToken(uniqueSub(), email, func(_, c map[string]any) {
			if v == nil {
				delete(c, "email_verified")
			} else {
				c["email_verified"] = v
			}
		})
		if r := googleSignIn(newClient(t, "guest"), token); r.status != 403 || r.str("error", "code") != "GOOGLE_EMAIL_UNVERIFIED" {
			t.Errorf("email_verified %s: %d %s", name, r.status, r.raw)
		}
	}
	var n int
	if err := pool.QueryRow(context.Background(), `SELECT count(*) FROM users WHERE email = $1`, email).Scan(&n); err != nil || n != 0 {
		t.Fatalf("no account is made for an unverified email: %d %v", n, err)
	}
}

func TestTheHotelAppNeverMakesAnAccountFromGoogle(t *testing.T) {
	defer withGoogle(t)()
	ctx := context.Background()
	stranger := uniqueEmail("not-staff")
	r := googleSignIn(newClient(t, "partner"), googleToken(uniqueSub(), stranger))
	if r.status != 403 || r.str("error", "code") != "NOT_STAFF" {
		t.Fatalf("a stranger in the hotel app: %d %s", r.status, r.raw)
	}
	var n int
	if err := pool.QueryRow(ctx, `SELECT count(*) FROM users WHERE email = $1`, stranger).Scan(&n); err != nil || n != 0 {
		t.Fatalf("the hotel app made an account: %d %v", n, err)
	}
	// A guest (an account, but no hotel) is refused too, and its Google account is not attached by the refused attempt.
	guest := newClient(t, "guest")
	guestEmail := uniqueEmail("just-guest")
	guest.signIn("email", guestEmail)
	if r := googleSignIn(newClient(t, "partner"), googleToken(uniqueSub(), guestEmail)); r.status != 403 || r.str("error", "code") != "NOT_STAFF" {
		t.Fatalf("a guest in the hotel app: %d %s", r.status, r.raw)
	}
	if me := guest.do("GET", "/me/identities", nil); me.body["google_linked"] != false {
		t.Fatalf("a refused sign-in links nothing: %s", me.raw)
	}

	// Hotel staff get in with their Google account.
	staffEmail := uniqueEmail("staff")
	var uid string
	if err := pool.QueryRow(ctx, `INSERT INTO users (email, role) VALUES ($1, 'receptionist') RETURNING id`, staffEmail).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO property_staff (property_id, user_id, role) VALUES ($1, $2, 'receptionist')`, meskel, uid); err != nil {
		t.Fatal(err)
	}
	sub := uniqueSub()
	if r := googleSignIn(newClient(t, "partner"), googleToken(sub, staffEmail)); r.status != 200 || tokenSub(t, r.str("token")) != uid {
		t.Fatalf("staff sign in with Google: %d %s", r.status, r.raw)
	}
	// A suspended staff member does not.
	if _, err := pool.Exec(ctx, `UPDATE users SET status = 'suspended' WHERE id = $1`, uid); err != nil {
		t.Fatal(err)
	}
	if r := googleSignIn(newClient(t, "partner"), googleToken(sub, staffEmail)); r.status != 403 {
		t.Fatalf("suspended staff: %d %s", r.status, r.raw)
	}
}

func TestASignedInGuestCanLinkGoogle(t *testing.T) {
	defer withGoogle(t)()
	c := newClient(t, "guest")
	c.signIn("phone", fmt.Sprintf("+2519%08d", time.Now().UnixNano()%100000000))
	sub, email := uniqueSub(), uniqueEmail("linked")
	r := c.do("POST", "/me/identities/google", map[string]string{"id_token": googleToken(sub, email)})
	if r.status != 200 || r.body["google_linked"] != true || r.str("email") != email {
		t.Fatalf("link: a phone-only account takes the Google account and its email: %d %s", r.status, r.raw)
	}
	if again := c.do("POST", "/me/identities/google", map[string]string{"id_token": googleToken(sub, email)}); again.status != 200 {
		t.Fatalf("linking the same Google account again is fine: %d %s", again.status, again.raw)
	}
	if other := c.do("POST", "/me/identities/google", map[string]string{"id_token": googleToken(uniqueSub(), uniqueEmail("x"))}); other.status != 409 || other.str("error", "code") != "ALREADY_HAS_IDENTITY" {
		t.Fatalf("a second Google account: %d %s", other.status, other.raw)
	}
	// Continue with Google now opens this account.
	if s := googleSignIn(newClient(t, "guest"), googleToken(sub, email)); s.status != 200 || tokenSub(t, s.str("token")) != tokenSub(t, c.token) {
		t.Fatalf("Google opens the linked account: %d %s", s.status, s.raw)
	}
	// A Google account that already signs in to someone else is not moved.
	d := newClient(t, "guest")
	d.signIn("email", uniqueEmail("someone"))
	if r := d.do("POST", "/me/identities/google", map[string]string{"id_token": googleToken(sub, email)}); r.status != 409 || r.str("error", "code") != "IDENTITY_IN_USE" {
		t.Fatalf("someone else's Google account: %d %s", r.status, r.raw)
	}
	// A forged token links nothing.
	if r := d.do("POST", "/me/identities/google", map[string]string{"id_token": googleTokenWith(strangerKey, uniqueSub(), uniqueEmail("f"))}); r.status != 401 {
		t.Fatalf("forged token: %d %s", r.status, r.raw)
	}
}

func TestADeletedAccountsGoogleAccountStartsAfresh(t *testing.T) {
	defer withGoogle(t)()
	sub, email := uniqueSub(), uniqueEmail("leaving")
	c := newClient(t, "guest")
	r := googleSignIn(c, googleToken(sub, email))
	if r.status != 200 {
		t.Fatalf("sign-in: %d %s", r.status, r.raw)
	}
	c.token = r.str("token")
	if d := c.do("DELETE", "/me/account", map[string]string{"confirm": "DELETE"}); d.status != 200 {
		t.Fatalf("delete: %d %s", d.status, d.raw)
	}
	again := googleSignIn(newClient(t, "guest"), googleToken(sub, email))
	if again.status != 200 || tokenSub(t, again.str("token")) == tokenSub(t, r.str("token")) {
		t.Fatalf("the deleted account cannot be opened with Google again; a new one is made: %d %s", again.status, again.raw)
	}
}

func TestMergingAccountsKeepsTheGoogleSignIn(t *testing.T) {
	defer withGoogle(t)()
	sub, email := uniqueSub(), uniqueEmail("merge-google")
	if r := googleSignIn(newClient(t, "guest"), googleToken(sub, email)); r.status != 200 {
		t.Fatalf("google account: %d %s", r.status, r.raw)
	}
	keep := newClient(t, "guest")
	keep.signIn("phone", fmt.Sprintf("+2517%08d", time.Now().UnixNano()%100000000))
	if r := keep.do("POST", "/me/identities/code", map[string]string{"type": "email", "value": email}); r.status != 200 {
		t.Fatalf("code: %d %s", r.status, r.raw)
	}
	if r := keep.do("POST", "/me/identities/confirm", map[string]any{"type": "email", "value": email, "code": "123456", "merge": true}); r.status != 200 || r.body["merged"] != true || r.body["google_linked"] != true {
		t.Fatalf("merge: %d %s", r.status, r.raw)
	}
	if r := googleSignIn(newClient(t, "guest"), googleToken(sub, email)); r.status != 200 || tokenSub(t, r.str("token")) != tokenSub(t, keep.token) {
		t.Fatalf("after the merge Google opens the kept account: %d %s", r.status, r.raw)
	}
}
