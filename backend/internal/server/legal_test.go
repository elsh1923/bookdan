package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/bookdan/backend/internal/config"
)

func legalGet(t *testing.T, path string) *httptest.ResponseRecorder {
	t.Helper()
	h := New(config.Config{SupportEmail: "help@example.com"}, nil, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("%s: status %d", path, rec.Code)
	}
	return rec
}

func legalBody(t *testing.T, path string) string {
	t.Helper()
	return legalGet(t, path).Body.String()
}

// The legal pages carry the same kind of hardening as /apply, /hotel and /admin: no script, no form, no framing, and styling only from this server.
func TestLegalPagesAreServedWithAStrictContentSecurityPolicy(t *testing.T) {
	const wantCSP = "default-src 'none'; script-src 'none'; style-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
	for _, path := range []string{"/privacy", "/terms", "/delete-account"} {
		rec := legalGet(t, path)
		if got := rec.Header().Get("Content-Security-Policy"); got != wantCSP {
			t.Errorf("%s: Content-Security-Policy = %q, want %q", path, got, wantCSP)
		}
		if got := rec.Header().Get("X-Frame-Options"); got != "DENY" {
			t.Errorf("%s: X-Frame-Options = %q, want DENY", path, got)
		}
		if got := rec.Header().Get("X-Content-Type-Options"); got != "nosniff" {
			t.Errorf("%s: X-Content-Type-Options = %q, want nosniff", path, got)
		}
		// Nothing the policy forbids may be in the page: no inline style or script, no handlers, no form.
		body := strings.ToLower(rec.Body.String())
		for _, banned := range []string{"<style", "<script", " style=", " onclick=", " onload=", "<form", "<iframe"} {
			if strings.Contains(body, banned) {
				t.Errorf("%s contains %q, which its Content-Security-Policy would block", path, banned)
			}
		}
		if !strings.Contains(body, `<link rel="stylesheet" href="/legal.css">`) {
			t.Errorf("%s does not load /legal.css", path)
		}
	}
}

func TestLegalStylesheetIsServedAsCSS(t *testing.T) {
	rec := legalGet(t, "/legal.css")
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/css") {
		t.Errorf("/legal.css Content-Type = %q", ct)
	}
	if body := rec.Body.String(); !strings.Contains(body, "#0B192C") || !strings.Contains(body, "#E05A47") {
		t.Errorf("/legal.css lost the BOOKADDIS colours: %s", body)
	}
}

func TestLegalPages(t *testing.T) {
	for path, want := range map[string]string{"/privacy": "Privacy Policy", "/terms": "Terms of Use", "/delete-account": "Delete your BOOKADDIS account"} {
		body := legalBody(t, path)
		if !strings.Contains(body, want) || !strings.Contains(body, "help@example.com") {
			t.Errorf("%s: missing %q or contact", path, want)
		}
	}
}

// The terms must say what the service really does: the refund ends 48 hours before the hotel's own check-in time, not at a fixed hour.
func TestTermsDescribeTheLiveCancellationPolicy(t *testing.T) {
	body := legalBody(t, "/terms")
	if !strings.Contains(body, "48 hours before the hotel&#39;s check-in time (Addis Ababa time)") && !strings.Contains(body, "48 hours before the hotel's check-in time (Addis Ababa time)") {
		t.Errorf("the terms should say the refund stops 48 hours before the hotel's check-in time: %s", body)
	}
	if strings.Contains(body, "12:00") {
		t.Errorf("the terms must not hardcode a check-in hour: the hotel sets it")
	}
}

// The privacy policy must name every way people sign in, and its date must have moved with the text.
func TestPrivacyPolicyNamesGoogleAndPasswordSignIn(t *testing.T) {
	body := legalBody(t, "/privacy")
	for _, want := range []string{"sign-in code", "Google", "password"} {
		if !strings.Contains(body, want) {
			t.Errorf("the privacy policy should mention %q", want)
		}
	}
	if !strings.Contains(body, "Last updated: 18 December 2026") {
		t.Errorf("the date should be the date of this text: %s", body[:400])
	}
	if strings.Contains(body, "18 November 2026") {
		t.Errorf("the old date is still there")
	}
}
