package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/bookdan/backend/internal/config"
)

func homeGet(t *testing.T, cfg config.Config, method string) *httptest.ResponseRecorder {
	t.Helper()
	rec := httptest.NewRecorder()
	New(cfg, nil, nil).ServeHTTP(rec, httptest.NewRequest(method, "/", nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("%s /: status %d", method, rec.Code)
	}
	return rec
}

// What Google's app check (and a store reviewer) looks for: it answers without a sign-in, names the app, says what it is for and links to the policies.
func TestTheHomePageExplainsBOOKADDISAndLinksToThePolicies(t *testing.T) {
	rec := homeGet(t, config.Config{SupportEmail: "help@example.com"}, "GET")
	body := rec.Body.String()
	for _, want := range []string{"<h1>BOOKADDIS</h1>", "hotel booking app for Ethiopia", `href="/privacy"`, `href="/terms"`, `href="/delete-account"`, "help@example.com"} {
		if !strings.Contains(body, want) {
			t.Errorf("the home page lacks %q", want)
		}
	}
	if strings.Contains(strings.ToLower(body), "bookaddis partner") == false {
		t.Errorf("the home page should mention the hotel app")
	}
	if got := rec.Header().Get("Content-Type"); !strings.HasPrefix(got, "text/html") {
		t.Errorf("Content-Type = %q", got)
	}
}

func TestTheHomePageHasTheSameHardeningAsTheLegalPages(t *testing.T) {
	rec := homeGet(t, config.Config{}, "GET")
	if got := rec.Header().Get("Content-Security-Policy"); got != legalCSP {
		t.Errorf("Content-Security-Policy = %q", got)
	}
	if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Errorf("X-Frame-Options = %q", got)
	}
	body := strings.ToLower(rec.Body.String())
	for _, banned := range []string{"<style", "<script", " style=", " onclick=", " onload=", "<form", "<iframe"} {
		if strings.Contains(body, banned) {
			t.Errorf("the home page contains %q, which its Content-Security-Policy would block", banned)
		}
	}
	if head := homeGet(t, config.Config{}, "HEAD"); head.Body.Len() != 0 {
		t.Errorf("HEAD answers without a body, got %d bytes", head.Body.Len())
	}
}

func TestTheHomePageCarriesOnlyAValidSearchConsoleToken(t *testing.T) {
	const token = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1"
	if body := homeGet(t, config.Config{GoogleSiteVerification: token}, "GET").Body.String(); !strings.Contains(body, `<meta name="google-site-verification" content="`+token+`">`) {
		t.Errorf("the token is missing from the page")
	}
	for _, bad := range []string{`"><script>alert(1)</script>`, `<meta name="google-site-verification" content="abc">`, "short"} {
		if body := homeGet(t, config.Config{GoogleSiteVerification: bad}, "GET").Body.String(); strings.Contains(body, "google-site-verification") {
			t.Errorf("a token like %q must never be copied into the page", bad)
		}
	}
	if body := homeGet(t, config.Config{}, "GET").Body.String(); strings.Contains(body, "google-site-verification") {
		t.Errorf("with no token set the page has no verification tag")
	}
}

func TestTheHomePageLinksToTheAppOnlyWithAnHTTPSAddress(t *testing.T) {
	if body := homeGet(t, config.Config{GuestAppURL: "https://example.test/guest.apk"}, "GET").Body.String(); !strings.Contains(body, `href="https://example.test/guest.apk"`) {
		t.Errorf("the download link is missing")
	}
	if body := homeGet(t, config.Config{GuestAppURL: "javascript:alert(1)"}, "GET").Body.String(); strings.Contains(body, "javascript:") {
		t.Errorf("only an https address may be linked")
	}
}
