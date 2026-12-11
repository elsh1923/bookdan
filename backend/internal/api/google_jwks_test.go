package api

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"encoding/base64"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"
)

func jwk(kid string, k *rsa.PublicKey) string {
	return fmt.Sprintf(`{"kid":%q,"kty":"RSA","alg":"RS256","use":"sig","n":%q,"e":%q}`, kid,
		base64.RawURLEncoding.EncodeToString(k.N.Bytes()), base64.RawURLEncoding.EncodeToString(big.NewInt(int64(k.E)).Bytes()))
}

func TestGoogleKeysAreFetchedCachedAndRefreshedForANewKey(t *testing.T) {
	k1, _ := rsa.GenerateKey(rand.Reader, 2048)
	k2, _ := rsa.GenerateKey(rand.Reader, 2048)
	var calls atomic.Int32
	published := jwk("one", &k1.PublicKey)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		calls.Add(1)
		w.Header().Set("Cache-Control", "public, max-age=21600, must-revalidate")
		fmt.Fprintf(w, `{"keys":[%s]}`, published)
	}))
	defer srv.Close()
	g := newGoogleJWKS(srv.URL)
	ctx := context.Background()
	if k, err := g.Key(ctx, "one"); err != nil || k.N.Cmp(k1.N) != 0 {
		t.Fatalf("first key: %v", err)
	}
	if _, err := g.Key(ctx, "one"); err != nil || calls.Load() != 1 {
		t.Fatalf("a known key is served from the cache: %d calls, %v", calls.Load(), err)
	}
	// An unknown key: fetched again only once a minute (so forged kids cannot hammer Google).
	if _, err := g.Key(ctx, "two"); !errors.Is(err, ErrUnknownGoogleKey) || calls.Load() != 1 {
		t.Fatalf("unknown key within a minute of the last fetch: %d calls, %v", calls.Load(), err)
	}
	// Google rotated its keys: after a minute, a new kid triggers a fetch.
	published = jwk("one", &k1.PublicKey) + "," + jwk("two", &k2.PublicKey)
	g.fetched = g.fetched.Add(-2 * time.Minute)
	if k, err := g.Key(ctx, "two"); err != nil || k.N.Cmp(k2.N) != 0 || calls.Load() != 2 {
		t.Fatalf("rotated key: %d calls, %v", calls.Load(), err)
	}
	// After the cache time Google gave, everything is fetched again.
	g.expires = time.Now().Add(-time.Second)
	if _, err := g.Key(ctx, "one"); err != nil || calls.Load() != 3 {
		t.Fatalf("expired cache: %d calls, %v", calls.Load(), err)
	}
}

func TestGoogleKeysFailuresAndBadKeys(t *testing.T) {
	down := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { http.Error(w, "down", 500) }))
	defer down.Close()
	if _, err := newGoogleJWKS(down.URL).Key(context.Background(), "one"); err == nil || errors.Is(err, ErrUnknownGoogleKey) {
		t.Fatalf("Google unreachable is not 'unknown key': %v", err)
	}
	weak, _ := rsa.GenerateKey(rand.Reader, 1024)
	onlyWeak := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprintf(w, `{"keys":[%s,{"kid":"ec","kty":"EC","alg":"ES256"}]}`, jwk("weak", &weak.PublicKey))
	}))
	defer onlyWeak.Close()
	if _, err := newGoogleJWKS(onlyWeak.URL).Key(context.Background(), "weak"); err == nil {
		t.Fatal("a 1024-bit RSA key or a non-RSA key is never used")
	}
	for h, want := range map[string]time.Duration{
		"public, max-age=21600": 6 * time.Hour, "max-age=10": 5 * time.Minute, "max-age=999999": 24 * time.Hour, "": time.Hour, "no-cache": time.Hour,
	} {
		if got := cacheFor(h); got != want {
			t.Errorf("cacheFor(%q) = %v, want %v", h, got, want)
		}
	}
}
