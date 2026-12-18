package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/bookdan/backend/internal/config"
)

func legalBody(t *testing.T, path string) string {
	t.Helper()
	h := New(config.Config{SupportEmail: "help@example.com"}, nil, nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest("GET", path, nil))
	if rec.Code != http.StatusOK {
		t.Fatalf("%s: status %d", path, rec.Code)
	}
	return rec.Body.String()
}

func TestLegalPages(t *testing.T) {
	for path, want := range map[string]string{"/privacy": "Privacy Policy", "/terms": "Terms of Use", "/delete-account": "Delete your BookDan account"} {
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
