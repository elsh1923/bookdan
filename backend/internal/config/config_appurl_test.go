package config

import (
	"strings"
	"testing"
)

// A minimum app version shows older builds an "update now" screen whose button opens the download link, so a production server
// must refuse to start without a real https link: otherwise people are locked out with nowhere to go.

func TestMinimumVersionNeedsAnHTTPSDownloadLink(t *testing.T) {
	links := []struct {
		link string
		ok   bool
	}{
		{"https://play.google.com/store/apps/details?id=et.bookdan.guest", true},
		{"  https://play.google.com/store/apps/details?id=et.bookdan.guest  ", true}, // spaces around a pasted link are ignored
		{"HTTPS://play.google.com/store/apps/details?id=et.bookdan.guest", true},     // the scheme is not case-sensitive
		{"", false},
		{"   ", false},
		{"https://", false}, // no host
		{"https:///store/apps", false},
		{"http://play.google.com/store/apps/details?id=et.bookdan.guest", false},
		{"ftp://play.google.com/bookdan.apk", false},
		{"market://details?id=et.bookdan.guest", false},
		{"play.google.com/store/apps/details?id=et.bookdan.guest", false}, // no scheme
		{"play store", false},
	}
	for _, app := range []struct {
		env string
		set func(c *Config, version, link string)
	}{
		{"GUEST_APP_URL", func(c *Config, v, l string) { c.MinAppVersionGuest, c.GuestAppURL = v, l }},
		{"PARTNER_APP_URL", func(c *Config, v, l string) { c.MinAppVersionPartner, c.PartnerAppURL = v, l }},
	} {
		for _, l := range links {
			t.Run(app.env+" "+l.link, func(t *testing.T) {
				cfg := safeProduction()
				app.set(&cfg, "0.3.0", l.link)
				err := cfg.Validate()
				if l.ok && err != nil {
					t.Fatalf("a good link is refused: %v", err)
				}
				if !l.ok && (err == nil || !strings.Contains(err.Error(), app.env)) {
					t.Fatalf("want a refusal naming %s, got %v", app.env, err)
				}
			})
		}
	}
}

func TestEachAppsMinimumVersionChecksItsOwnLink(t *testing.T) {
	cfg := safeProduction()
	cfg.MinAppVersionGuest, cfg.GuestAppURL = "0.3.0", "https://play.google.com/store/apps/details?id=et.bookdan.guest"
	cfg.MinAppVersionPartner = "0.3.0" // partner link missing
	err := cfg.Validate()
	if err == nil || !strings.Contains(err.Error(), "PARTNER_APP_URL") || strings.Contains(err.Error(), "GUEST_APP_URL") {
		t.Fatalf("want only the partner link reported, got %v", err)
	}
	// A link without a minimum version is fine (nothing is blocked), and so is neither.
	cfg = safeProduction()
	cfg.GuestAppURL = "not a link"
	if err := cfg.Validate(); err != nil {
		t.Fatalf("a link with no minimum version blocks nothing: %v", err)
	}
}

// The real start-up path: cmd/api reads the environment with Load and stops when Validate fails. Only made-up values are used.
func TestProductionStartUpFromTheEnvironmentRefusesAMinimumVersionWithoutALink(t *testing.T) {
	setProductionEnv := func(t *testing.T) {
		for k, v := range map[string]string{
			"APP_ENV": "production", "DEMO_MODE": "false", "DATABASE_URL": "postgres://test@localhost/none",
			"PUBLIC_URL": "https://api.example.com", "JWT_SECRET": "0123456789abcdef0123456789abcdef",
			"ID_ENCRYPTION_KEY": "k", "VOUCHER_SIGNING_SEED": "s", "PAYMENT_WEBHOOK_SECRET": "w", "PAYMENT_PROVIDER": "telebirr",
			"OTP_PROVIDER": "africastalking", "AT_USERNAME": "bookdan", "AT_API_KEY": "atsk_test_value", "AT_SANDBOX": "false",
			"PUSH_PROVIDER": "fcm", "FCM_SERVICE_ACCOUNT_B64": "key",
			"EMAIL_PROVIDER": "smtp", "SMTP_USER": "u@example.com", "SMTP_PASSWORD": "p", "EMAIL_FROM": "BOOKADDIS <u@example.com>",
			"ADMIN_PASSWORD": "", "ADMIN_OWNERS": "false", "CHAPA_SECRET_KEY": "",
			"MIN_APP_VERSION_GUEST": "", "MIN_APP_VERSION_PARTNER": "", "GUEST_APP_URL": "", "PARTNER_APP_URL": "",
		} {
			t.Setenv(k, v)
		}
	}
	cases := []struct {
		name    string
		env     map[string]string
		refused string // the variable the error must name; "" when start-up is allowed
	}{
		{"no minimum versions", nil, ""},
		{"guest minimum without a link", map[string]string{"MIN_APP_VERSION_GUEST": "0.3.0"}, "GUEST_APP_URL"},
		{"guest minimum with an http link", map[string]string{"MIN_APP_VERSION_GUEST": "0.3.0", "GUEST_APP_URL": "http://play.google.com/x"}, "GUEST_APP_URL"},
		{"guest minimum with an https link", map[string]string{"MIN_APP_VERSION_GUEST": "0.3.0", "GUEST_APP_URL": "https://play.google.com/x"}, ""},
		{"partner minimum without a link", map[string]string{"MIN_APP_VERSION_PARTNER": "0.3.0"}, "PARTNER_APP_URL"},
		{"partner minimum with a link that is not a URL", map[string]string{"MIN_APP_VERSION_PARTNER": "0.3.0", "PARTNER_APP_URL": "play store"}, "PARTNER_APP_URL"},
		{"partner minimum with an https link", map[string]string{"MIN_APP_VERSION_PARTNER": "0.3.0", "PARTNER_APP_URL": "https://play.google.com/y"}, ""},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			setProductionEnv(t)
			for k, v := range c.env {
				t.Setenv(k, v)
			}
			cfg := Load()
			if !cfg.IsProduction() {
				t.Fatal("expected a production configuration")
			}
			err := cfg.Validate()
			if c.refused == "" && err != nil {
				t.Fatalf("start-up should be allowed: %v", err)
			}
			if c.refused != "" && (err == nil || !strings.Contains(err.Error(), c.refused)) {
				t.Fatalf("start-up should be refused naming %s, got %v", c.refused, err)
			}
		})
	}
}

func TestGoogleClientIDsAreOptionalButMustBeGoogleOnes(t *testing.T) {
	ok := safeProduction()
	ok.GoogleClientIDs = []string{"123-web.apps.googleusercontent.com", "123-android.apps.googleusercontent.com"}
	bad := safeProduction()
	bad.GoogleClientIDs = []string{"123-web.apps.googleusercontent.com", "GOCSPX-not-a-client-id"}
	for name, c := range map[string]struct {
		cfg     Config
		wantErr bool
	}{
		"production without Google sign-in": {safeProduction(), false},
		"production with Google client IDs": {ok, false},
		"production with a secret pasted":   {bad, true},
		"development with anything":         {Config{Env: "development", GoogleClientIDs: []string{"x"}}, false},
	} {
		if err := c.cfg.Validate(); (err != nil) != c.wantErr || (err != nil && !strings.Contains(err.Error(), "GOOGLE_CLIENT_IDS")) {
			t.Errorf("%s: err=%v, wantErr=%v", name, err, c.wantErr)
		}
	}
	t.Setenv("GOOGLE_CLIENT_IDS", " 1-a.apps.googleusercontent.com, ,2-B.apps.googleusercontent.com ")
	if got := Load().GoogleClientIDs; len(got) != 2 || got[0] != "1-a.apps.googleusercontent.com" || got[1] != "2-B.apps.googleusercontent.com" {
		t.Errorf("GOOGLE_CLIENT_IDS is split on commas, trimmed, case kept: %q", got)
	}
}

// The Search Console token is optional, but a pasted whole tag (or anything else) is a mistake that would silently never verify the site.
func TestGoogleSiteVerificationIsOptionalButMustBeOnlyTheToken(t *testing.T) {
	good := safeProduction()
	good.GoogleSiteVerification = "abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1"
	if err := good.Validate(); err != nil {
		t.Fatalf("a token should start: %v", err)
	}
	if err := safeProduction().Validate(); err != nil {
		t.Fatalf("no token is fine: %v", err)
	}
	for _, bad := range []string{`<meta name="google-site-verification" content="abcDEF123_-abcDEF123_-abcDEF123_-abcDEF1">`, "short", "has spaces in it abcDEF123_-abcDEF123"} {
		c := safeProduction()
		c.GoogleSiteVerification = bad
		if err := c.Validate(); err == nil || !strings.Contains(err.Error(), "GOOGLE_SITE_VERIFICATION") {
			t.Errorf("%q should be refused by name, got %v", bad, err)
		}
	}
}
