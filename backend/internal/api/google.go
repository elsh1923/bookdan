package api

import (
	"context"
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// Continue with Google. The app gets an ID token from Google (a JWT Google signs) and sends it here. The server checks it itself: Google's
// signature with Google's published keys, that Google issued it, that it was made for one of our apps (GOOGLE_CLIENT_IDS), that it has not
// expired, and that Google has verified the email. Only then are its claims used. Nothing the app says about the person is trusted.

const (
	codeGoogleOff        = "GOOGLE_SIGNIN_OFF"
	codeGoogleToken      = "INVALID_GOOGLE_TOKEN"
	codeGoogleUnverified = "GOOGLE_EMAIL_UNVERIFIED"
	codeGoogleDown       = "GOOGLE_UNAVAILABLE"

	googleCertsURL = "https://www.googleapis.com/oauth2/v3/certs"
	googleSkew     = time.Minute // clocks differ a little: a token that expired a few seconds ago is still accepted
)

// GoogleKeys gives the public key Google signed a token with, by its key id (kid).
type GoogleKeys interface {
	Key(ctx context.Context, kid string) (*rsa.PublicKey, error)
}

// ErrUnknownGoogleKey is what a GoogleKeys source returns for a key id it does not have (the token is refused, not "Google is down").
var ErrUnknownGoogleKey = errors.New("unknown Google signing key")

// googleJWKS fetches Google's published keys and keeps them as long as Google says they stay valid (Cache-Control max-age, between 5
// minutes and a day). A token signed with a key it does not know makes it fetch again, at most once a minute (Google rotates its keys).
type googleJWKS struct {
	url    string
	client *http.Client

	mu      sync.Mutex
	keys    map[string]*rsa.PublicKey
	expires time.Time
	fetched time.Time
}

func newGoogleJWKS(url string) *googleJWKS {
	return &googleJWKS{url: url, client: &http.Client{Timeout: 10 * time.Second}}
}

func (g *googleJWKS) Key(ctx context.Context, kid string) (*rsa.PublicKey, error) {
	g.mu.Lock()
	defer g.mu.Unlock()
	now := time.Now()
	if k, ok := g.keys[kid]; ok && now.Before(g.expires) {
		return k, nil
	}
	if g.keys == nil || now.After(g.expires) || now.Sub(g.fetched) > time.Minute {
		if err := g.fetch(ctx, now); err != nil {
			return nil, err
		}
	}
	if k, ok := g.keys[kid]; ok {
		return k, nil
	}
	return nil, ErrUnknownGoogleKey
}

func (g *googleJWKS) fetch(ctx context.Context, now time.Time) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, g.url, nil)
	if err != nil {
		return err
	}
	res, err := g.client.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("google keys: %s", res.Status)
	}
	var body struct {
		Keys []struct {
			Kid, Kty, Alg, Use, N, E string
		} `json:"keys"`
	}
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return err
	}
	keys := map[string]*rsa.PublicKey{}
	for _, k := range body.Keys {
		if k.Kty != "RSA" || (k.Alg != "" && k.Alg != "RS256") || (k.Use != "" && k.Use != "sig") {
			continue
		}
		pub, err := rsaKey(k.N, k.E)
		if err != nil {
			continue
		}
		keys[k.Kid] = pub
	}
	if len(keys) == 0 {
		return errors.New("google keys: none usable")
	}
	g.keys, g.fetched, g.expires = keys, now, now.Add(cacheFor(res.Header.Get("Cache-Control")))
	return nil
}

// cacheFor reads max-age from a Cache-Control header, kept between 5 minutes and a day (an hour when missing).
func cacheFor(h string) time.Duration {
	d := time.Hour
	for _, part := range strings.Split(h, ",") {
		if v, ok := strings.CutPrefix(strings.TrimSpace(part), "max-age="); ok {
			if n, err := strconv.Atoi(v); err == nil {
				d = time.Duration(n) * time.Second
			}
		}
	}
	return min(max(d, 5*time.Minute), 24*time.Hour)
}

func rsaKey(n64, e64 string) (*rsa.PublicKey, error) {
	nb, err := base64.RawURLEncoding.DecodeString(n64)
	if err != nil {
		return nil, err
	}
	eb, err := base64.RawURLEncoding.DecodeString(e64)
	if err != nil {
		return nil, err
	}
	e := new(big.Int).SetBytes(eb)
	if len(nb) < 256 || !e.IsInt64() || e.Int64() < 3 || e.Int64() > 1<<31-1 {
		return nil, errors.New("weak or malformed RSA key") // Google's keys are 2048-bit
	}
	return &rsa.PublicKey{N: new(big.Int).SetBytes(nb), E: int(e.Int64())}, nil
}

// googleClaims are the facts taken from a verified ID token.
type googleClaims struct {
	Sub, Email string
}

// verifyGoogleToken checks an ID token and returns who it is. Every failure is the same "could not be confirmed" to the app, except an email
// Google has not verified (the person can fix that) and Google's keys being unreachable (try again later).
func (s *Server) verifyGoogleToken(ctx context.Context, token string) (googleClaims, error) {
	var out googleClaims
	bad := fail(http.StatusUnauthorized, codeGoogleToken, "Google sign-in could not be confirmed. Try again.")
	parts := strings.Split(strings.TrimSpace(token), ".")
	if len(parts) != 3 || len(token) > 8192 {
		return out, bad
	}
	var header struct {
		Alg, Kid, Typ string
	}
	if err := decodeSegment(parts[0], &header); err != nil || header.Alg != "RS256" || header.Kid == "" {
		return out, bad // "none", HS256 and the like are never accepted
	}
	pub, err := s.p.GoogleKeys.Key(ctx, header.Kid)
	if errors.Is(err, ErrUnknownGoogleKey) {
		return out, bad
	}
	if err != nil {
		return out, fail(http.StatusServiceUnavailable, codeGoogleDown, "Google sign-in is not reachable right now. Try again in a minute, or use a code.")
	}
	sig, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return out, bad
	}
	sum := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if rsa.VerifyPKCS1v15(pub, crypto.SHA256, sum[:], sig) != nil {
		return out, bad
	}
	var c struct {
		Iss           string          `json:"iss"`
		Aud           json.RawMessage `json:"aud"`
		Sub           string          `json:"sub"`
		Email         string          `json:"email"`
		EmailVerified json.RawMessage `json:"email_verified"`
		Exp           json.Number     `json:"exp"`
		Iat           json.Number     `json:"iat"`
		Nbf           json.Number     `json:"nbf"`
	}
	if err := decodeSegment(parts[1], &c); err != nil {
		return out, bad
	}
	if c.Iss != "https://accounts.google.com" && c.Iss != "accounts.google.com" {
		return out, bad
	}
	if !s.googleAudience(c.Aud) {
		return out, bad
	}
	now := s.now()
	exp, err := c.Exp.Int64()
	if err != nil || now.After(time.Unix(exp, 0).Add(googleSkew)) {
		return out, bad
	}
	if iat, err := c.Iat.Int64(); err == nil && time.Unix(iat, 0).After(now.Add(googleSkew)) {
		return out, bad // issued in the future
	}
	if c.Nbf != "" {
		if nbf, err := c.Nbf.Int64(); err != nil || time.Unix(nbf, 0).After(now.Add(googleSkew)) {
			return out, bad
		}
	}
	if c.Sub == "" || len(c.Sub) > 255 {
		return out, bad
	}
	// email_verified is true (Google sends a JSON boolean; some older tokens a string). Anything else: not verified.
	if v := strings.Trim(string(c.EmailVerified), `"`); v != "true" {
		return out, fail(http.StatusForbidden, codeGoogleUnverified, "Your Google account's email is not verified. Verify it with Google, or sign in with a code.")
	}
	email, _, err := identity{Type: "email", Value: c.Email}.clean()
	if err != nil {
		return out, bad
	}
	return googleClaims{Sub: c.Sub, Email: email.Value}, nil
}

func decodeSegment(seg string, v any) error {
	b, err := base64.RawURLEncoding.DecodeString(seg)
	if err != nil {
		return err
	}
	d := json.NewDecoder(strings.NewReader(string(b)))
	d.UseNumber()
	return d.Decode(v)
}

// googleAudience reports whether the token was made for one of our apps (aud is a string, or a list in some tokens).
func (s *Server) googleAudience(raw json.RawMessage) bool {
	var auds []string
	var one string
	if err := json.Unmarshal(raw, &one); err == nil {
		auds = []string{one}
	} else if err := json.Unmarshal(raw, &auds); err != nil {
		return false
	}
	for _, a := range auds {
		for _, ok := range s.cfg.GoogleClientIDs {
			if a == ok {
				return true
			}
		}
	}
	return false
}

func (s *Server) googleOn() error {
	if len(s.cfg.GoogleClientIDs) == 0 || s.p.GoogleKeys == nil {
		return fail(http.StatusServiceUnavailable, codeGoogleOff, "Google sign-in is not available. Sign in with a code sent to your email or phone.")
	}
	return nil
}

// googleSignIn: POST /v1/auth/google {id_token}. Same headers and the same session as signing in with a code.
func (s *Server) googleSignIn(w http.ResponseWriter, r *http.Request) error {
	if err := s.googleOn(); err != nil {
		return err
	}
	var in struct {
		IDToken string `json:"id_token"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	dev, err := sessionHeaders(r)
	if err != nil {
		return err
	}
	ctx := r.Context()
	g, err := s.verifyGoogleToken(ctx, in.IDToken)
	if err != nil {
		return err
	}
	var out tokensOut
	err = s.tx(ctx, func(tx pgx.Tx) error {
		userID, role, err := s.userForGoogle(ctx, tx, g, dev.app)
		if err != nil {
			return err
		}
		if out, err = s.startSession(ctx, tx, userID, role, dev); err != nil {
			return err
		}
		out.Identity = &identity{"email", g.Email}
		return nil
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// userForGoogle finds the account for a verified Google identity: by the Google account first, then by its email (and remembers the Google
// account on it: Google has verified that the person owns the email). A new guest account is made only for the guest app. The hotel app
// never makes an account: only active hotel staff get in.
func (s *Server) userForGoogle(ctx context.Context, tx pgx.Tx, g googleClaims, app string) (userID, role string, err error) {
	notStaff := fail(http.StatusForbidden, codeNotStaff, "This Google account is not registered with a hotel")
	var status string
	var sub *string
	err = tx.QueryRow(ctx, `SELECT id, role, status, google_sub FROM users WHERE google_sub = $1 FOR UPDATE`, g.Sub).Scan(&userID, &role, &status, &sub)
	if err == pgx.ErrNoRows {
		err = tx.QueryRow(ctx, `SELECT id, role, status, google_sub FROM users WHERE email = $1 FOR UPDATE`, g.Email).Scan(&userID, &role, &status, &sub)
	}
	if err == pgx.ErrNoRows {
		if app == "partner" {
			return "", "", notStaff
		}
		err = tx.QueryRow(ctx, `INSERT INTO users (email, google_sub) VALUES ($1, $2) RETURNING id, role`, g.Email, g.Sub).Scan(&userID, &role)
		return userID, role, err
	}
	if err != nil {
		return "", "", err
	}
	if sub != nil && *sub != g.Sub {
		// The email belongs to an account already tied to a different Google account (the address was moved between Google accounts).
		return "", "", fail(http.StatusConflict, codeIdentityInUse, "This email is linked to a different Google account. Sign in with a code sent to your email.")
	}
	if status != "active" {
		return "", "", fail(http.StatusForbidden, codeForbidden, "This account is suspended")
	}
	if app == "partner" {
		var staff bool
		if err := tx.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM property_staff WHERE user_id = $1)`, userID).Scan(&staff); err != nil {
			return "", "", err
		}
		if !staff {
			return "", "", notStaff
		}
	}
	if sub == nil {
		if _, err := tx.Exec(ctx, `UPDATE users SET google_sub = $2 WHERE id = $1`, userID, g.Sub); err != nil {
			return "", "", err
		}
	}
	return userID, role, nil
}

// linkGoogle: POST /v1/me/identities/google {id_token}. A signed-in guest adds their Google account, so "Continue with Google" opens this
// account from then on. A Google account already used by another BOOKADDIS account is not moved (IDENTITY_IN_USE).
func (s *Server) linkGoogle(w http.ResponseWriter, r *http.Request) error {
	if err := s.googleOn(); err != nil {
		return err
	}
	var in struct {
		IDToken string `json:"id_token"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	ctx, uid := r.Context(), claimsFrom(r).Sub
	g, err := s.verifyGoogleToken(ctx, in.IDToken)
	if err != nil {
		return err
	}
	err = s.tx(ctx, func(tx pgx.Tx) error {
		var role string
		var email, sub *string
		if err := tx.QueryRow(ctx, `SELECT role, email, google_sub FROM users WHERE id = $1 FOR UPDATE`, uid).Scan(&role, &email, &sub); err != nil {
			return err
		}
		if role != "guest" {
			return fail(http.StatusForbidden, codeForbidden, "Only guest accounts can add a sign-in method")
		}
		if sub != nil {
			if *sub == g.Sub {
				return nil // already linked: nothing to do
			}
			return fail(http.StatusConflict, codeAlreadyHas, "Your account already has a Google account linked")
		}
		var other string
		if err := tx.QueryRow(ctx, `SELECT coalesce((SELECT id::text FROM users WHERE google_sub = $1), '')`, g.Sub).Scan(&other); err != nil {
			return err
		}
		if other != "" {
			return fail(http.StatusConflict, codeIdentityInUse, "That Google account already signs in to another BOOKADDIS account")
		}
		if _, err := tx.Exec(ctx, `UPDATE users SET google_sub = $2 WHERE id = $1`, uid, g.Sub); err != nil {
			return err
		}
		// An account with no email takes the Google one, when no other account has it.
		if email == nil {
			if _, err := tx.Exec(ctx, `UPDATE users SET email = $2 WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM users WHERE email = $2)`, uid, g.Email); err != nil {
				return err
			}
		}
		return s.audit(r, tx, "identity_linked", map[string]any{"type": "google"})
	})
	if err != nil {
		return err
	}
	out, err := s.identitiesOf(ctx, uid)
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// sessionDevice is what every sign-in (code, Google, password) needs to know about the app and phone it starts a session on.
type sessionDevice struct {
	app, deviceID, platform string
}

func sessionHeaders(r *http.Request) (sessionDevice, error) {
	d := sessionDevice{app: r.Header.Get("X-App"), deviceID: r.Header.Get("X-Device-Id"), platform: r.Header.Get("X-Platform")}
	if d.app != "guest" && d.app != "partner" {
		return d, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "X-App header must be guest or partner")
	}
	if len(d.deviceID) < 8 || len(d.deviceID) > 100 {
		return d, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "X-Device-Id header is required")
	}
	if d.platform != "android" && d.platform != "ios" {
		d.platform = "web"
	}
	return d, nil
}

// startSession registers the device and issues an access token and a new refresh token family, as every sign-in does. Invited hotel staff
// signing in for the first time have joined.
func (s *Server) startSession(ctx context.Context, tx pgx.Tx, userID, role string, d sessionDevice) (tokensOut, error) {
	if d.app == "partner" {
		if _, err := tx.Exec(ctx, `UPDATE property_staff SET joined_at = now() WHERE user_id = $1 AND joined_at IS NULL`, userID); err != nil {
			return tokensOut{}, err
		}
	}
	var devPK string
	if err := tx.QueryRow(ctx, `INSERT INTO devices (user_id, device_id, app, platform, last_seen_at) VALUES ($1, $2, $3, $4, now())
		ON CONFLICT (user_id, device_id, app) DO UPDATE SET last_seen_at = now(), revoked_at = NULL, platform = EXCLUDED.platform
		RETURNING id`, userID, d.deviceID, d.app, d.platform).Scan(&devPK); err != nil {
		return tokensOut{}, err
	}
	access, refresh, err := s.issue(ctx, tx, userID, role, d.app, devPK, newUUID())
	if err != nil {
		return tokensOut{}, err
	}
	var hasPassword, googleLinked bool
	if err := tx.QueryRow(ctx, `SELECT password_hash IS NOT NULL, google_sub IS NOT NULL FROM users WHERE id = $1`, userID).Scan(&hasPassword, &googleLinked); err != nil {
		return tokensOut{}, err
	}
	return tokensOut{Meta: httpx.NowMeta(), Token: access, RefreshToken: refresh, HasPassword: &hasPassword, GoogleLinked: &googleLinked}, nil
}
