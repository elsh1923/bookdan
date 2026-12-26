// Package config reads runtime settings from the environment and refuses unsafe combinations.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"regexp"
	"strconv"
	"strings"

	"github.com/joho/godotenv"
)

type Config struct {
	Env         string
	HTTPAddr    string
	DatabaseURL string
	// DemoMode shows the OTP instead of sending an SMS. Must be off in production.
	DemoMode bool

	// Secrets. In development a built-in value is used when these are empty (see api.NewKeys); production requires them.
	JWTSecret      string // signs access tokens
	IDKey          string // base64, 32 bytes: encrypts national ID numbers and derives voucher PINs
	VoucherSeedB64 string // base64, 32 bytes: Ed25519 seed that signs vouchers

	// PublicURL is how phones reach this server (used in payment page links).
	PublicURL string

	// Providers. Each names an integration. "dev"/"log" are development stand-ins; production refuses them until the real
	// integration has been written (see internal/api/providers.go).
	OTPProvider string // phone sign-in codes: log (prints the code) | africastalking | twilio | off (phone sign-in switched off; email only)
	// SMSFrom is the sender: an approved sender id (Africa's Talking, optional) or a Twilio number, alphanumeric id or Messaging Service id (MG...).
	SMSFrom string
	// Africa's Talking: username and API key from its dashboard. ATSandbox uses its test environment (username "sandbox"); never in production.
	ATUsername string
	ATAPIKey   string
	ATSandbox  bool
	// Twilio: Account SID and Auth Token from its console.
	TwilioSID   string
	TwilioToken string
	// EmailProvider sends sign-in codes by email: log (prints them) or smtp (Gmail with an app password, Brevo, Mailgun, SES...).
	EmailProvider string // log | smtp | brevo (a web API: works where the mail ports are blocked)
	BrevoAPIKey   string
	SMTPHost      string
	SMTPPort      string
	SMTPUser      string
	SMTPPassword  string
	EmailFrom     string // for example: BOOKADDIS <you@example.com> (Gmail only sends as the signed-in address)
	// DemoAccountDomains are email domains with no real inbox (the demo hotel owner, test addresses). When DEMO_MODE is on they keep
	// the fixed code 123456 and nothing is emailed to them. Every other address gets a real random code.
	DemoAccountDomains []string
	PaymentProvider    string // dev | chapa
	PushProvider       string // log | fcm
	// FCMServiceAccountB64 is the Firebase service-account key (JSON file) in base64. Required when PUSH_PROVIDER=fcm.
	FCMServiceAccountB64 string
	// The admin web page (/admin). It is off unless ADMIN_PASSWORD is set. Platform admins are the emails in ADMIN_EMAILS and sign in
	// with that password. Hotel owners may also use it for their own hotels, signing in with a code, but only when ADMIN_OWNERS=true:
	// turn that on only when sign-in codes are real (a fixed demo code would let anyone in).
	AdminEmails []string
	// AlertWebhookURL and AlertEmails are where BOOKADDIS tells its operators about a panic, a burst of server errors or a refund that cannot be paid
	// (see internal/ops). The webhook is a Slack, Discord or Teams incoming-webhook URL. With no ALERT_EMAIL the admins (ADMIN_EMAILS) are emailed.
	AlertWebhookURL string
	AlertEmails     []string
	// SupportEmail is where payment problems (and later guest tickets) are also sent, besides the admins. Optional.
	SupportEmail  string
	AdminPassword string
	AdminOwners   bool
	// PartnerAppURL is where hotel staff download the BOOKADDIS Partner app (a link to the APK today, the Play Store later). It goes in invitation emails.
	PartnerAppURL string
	// MinAppVersionGuest and MinAppVersionPartner are the oldest app versions (like 0.3.0) the server still serves. A build older than this is told to update (426,
	// UPGRADE_REQUIRED) and the app shows an update screen. Empty = every version is served. Builds that do not send their version are never refused.
	// GuestAppURL is where guests download the new build (PartnerAppURL is the hotel app's link).
	// AdminRequireMFA makes every admin set up the authenticator app: until they do, the admin page lets them do nothing else, and the shared
	// ADMIN_PASSWORD only creates accounts until a super admin has the app. On in production unless ADMIN_REQUIRE_MFA=false, off elsewhere.
	AdminRequireMFA      bool
	MinAppVersionGuest   string
	MinAppVersionPartner string
	GuestAppURL          string
	// GoogleSiteVerification is the token Google Search Console gives for the "HTML tag" way of proving you own the website; the home page carries it.
	GoogleSiteVerification string
	// GoogleClientIDs are the OAuth client IDs (web, Android, iOS) whose Google ID tokens "Continue with Google" accepts: a token's audience must
	// be one of them. Empty = Google sign-in is off (the endpoint answers that it is not available); never required, also not in production.
	GoogleClientIDs []string
	// IDRetentionDays is how many days after check-out a hotel keeps the full ID number of a guest before it is erased (the type and the last
	// four characters stay). 0 = never erased. How long the law requires is the owner's decision (docs/design.md, DECISION 5).
	IDRetentionDays int
	// RateReadPerMin and RateWritePerMin limit requests per client address per minute: reading hotels, and taking rooms or money. 0 = off in
	// development and tests; production uses 600 and 60 when these are unset.
	RateReadPerMin int
	// OTPMaxPerIP is how many sign-in codes one client address may ask for in 10 minutes, over all addresses and numbers (on top of the limit per address).
	// Mobile networks put many people behind one address, so it is generous. 0 = off (tests).
	OTPMaxPerIP int
	// FXFeedURL is a public exchange-rate feed (JSON with a "rates" map of currency per one birr) used to fill the display exchange rates (see fxrates.go).
	// Empty turns the feed off (tests); the default is open.er-api.com.
	FXFeedURL       string
	RateWritePerMin int
	// PaymentWebhookSecret signs payment-gateway callbacks (HMAC-SHA256 of the body).
	PaymentWebhookSecret string
	// ChapaSecretKey is the secret key from the Chapa dashboard (Settings, API). Required when PAYMENT_PROVIDER=chapa. ChapaWebhookSecret is the secret
	// hash set for webhooks there; Chapa signs with it. Required in production with Chapa (a webhook with no secret configured is always rejected).
	ChapaSecretKey     string
	ChapaWebhookSecret string
}

// Load reads backend/.env when it exists (development convenience; real environment variables win),
// then the process environment.
func Load() Config {
	_ = godotenv.Load() // a missing .env is normal in production

	return Config{
		Env:                    get("APP_ENV", "development"),
		HTTPAddr:               httpAddr(),
		DatabaseURL:            get("DATABASE_URL", ""),
		DemoMode:               get("DEMO_MODE", "false") == "true",
		JWTSecret:              get("JWT_SECRET", ""),
		IDKey:                  get("ID_ENCRYPTION_KEY", ""),
		VoucherSeedB64:         get("VOUCHER_SIGNING_SEED", ""),
		PublicURL:              strings.TrimRight(get("PUBLIC_URL", "http://localhost:8080"), "/"),
		OTPProvider:            get("OTP_PROVIDER", "log"),
		SMSFrom:                get("SMS_FROM", ""),
		ATUsername:             get("AT_USERNAME", ""),
		ATAPIKey:               get("AT_API_KEY", ""),
		ATSandbox:              get("AT_SANDBOX", "false") == "true",
		TwilioSID:              get("TWILIO_ACCOUNT_SID", ""),
		TwilioToken:            get("TWILIO_AUTH_TOKEN", ""),
		EmailProvider:          get("EMAIL_PROVIDER", "log"),
		BrevoAPIKey:            get("BREVO_API_KEY", ""),
		SMTPHost:               get("SMTP_HOST", "smtp.gmail.com"),
		SMTPPort:               get("SMTP_PORT", "587"),
		SMTPUser:               get("SMTP_USER", ""),
		SMTPPassword:           get("SMTP_PASSWORD", ""),
		EmailFrom:              get("EMAIL_FROM", ""),
		DemoAccountDomains:     splitListDefault(get("DEMO_ACCOUNT_DOMAINS", ""), []string{"bookdan.test", "example.com", "example.org"}),
		PaymentProvider:        get("PAYMENT_PROVIDER", "dev"),
		PushProvider:           get("PUSH_PROVIDER", "log"),
		FCMServiceAccountB64:   get("FCM_SERVICE_ACCOUNT_B64", ""),
		AdminEmails:            splitList(get("ADMIN_EMAILS", "")),
		SupportEmail:           get("SUPPORT_EMAIL", ""),
		AlertWebhookURL:        get("ALERT_WEBHOOK_URL", ""),
		AlertEmails:            splitList(get("ALERT_EMAIL", "")),
		AdminPassword:          get("ADMIN_PASSWORD", ""),
		AdminOwners:            get("ADMIN_OWNERS", "false") == "true",
		PartnerAppURL:          get("PARTNER_APP_URL", ""),
		AdminRequireMFA:        get("ADMIN_REQUIRE_MFA", strconv.FormatBool(get("APP_ENV", "development") == "production")) == "true",
		MinAppVersionGuest:     get("MIN_APP_VERSION_GUEST", ""),
		MinAppVersionPartner:   get("MIN_APP_VERSION_PARTNER", ""),
		GuestAppURL:            get("GUEST_APP_URL", ""),
		GoogleSiteVerification: get("GOOGLE_SITE_VERIFICATION", ""),
		GoogleClientIDs:        splitKeepCase(get("GOOGLE_CLIENT_IDS", "")),
		IDRetentionDays:        atoi(get("ID_RETENTION_DAYS", "0")),
		RateReadPerMin:         atoi(get("RATE_LIMIT_READ_PER_MIN", "0")),
		OTPMaxPerIP:            atoi(get("OTP_MAX_PER_IP", "30")),
		FXFeedURL:              get("FX_FEED_URL", "https://open.er-api.com/v6/latest/ETB"),
		RateWritePerMin:        atoi(get("RATE_LIMIT_WRITE_PER_MIN", "0")),
		PaymentWebhookSecret:   get("PAYMENT_WEBHOOK_SECRET", ""),
		ChapaSecretKey:         get("CHAPA_SECRET_KEY", ""),
		ChapaWebhookSecret:     get("CHAPA_WEBHOOK_SECRET", ""),
	}
}

func atoi(v string) int {
	n, err := strconv.Atoi(strings.TrimSpace(v))
	if err != nil || n < 0 {
		return 0
	}
	return n
}

func (c Config) IsProduction() bool { return c.Env == "production" }

// Validate rejects configurations that must never run, so a misconfigured deploy fails at startup.
func (c Config) Validate() error {
	if !c.IsProduction() {
		return nil
	}
	var problems []string
	if c.DemoMode {
		problems = append(problems, "DEMO_MODE must be off when APP_ENV=production")
	}
	if c.DatabaseURL == "" {
		problems = append(problems, "DATABASE_URL is required when APP_ENV=production")
	}
	for name, v := range map[string]string{
		"JWT_SECRET": c.JWTSecret, "ID_ENCRYPTION_KEY": c.IDKey, "VOUCHER_SIGNING_SEED": c.VoucherSeedB64,
	} {
		if v == "" {
			problems = append(problems, name+" is required when APP_ENV=production")
		}
	}
	// Chapa signs its own callbacks (and every result is confirmed with Chapa), so only the other gateways need the shared webhook secret.
	if c.PaymentProvider != "chapa" && c.PaymentWebhookSecret == "" {
		problems = append(problems, "PAYMENT_WEBHOOK_SECRET is required when APP_ENV=production")
	}
	if c.PaymentProvider == "chapa" && c.ChapaSecretKey == "" {
		problems = append(problems, "CHAPA_SECRET_KEY is required when PAYMENT_PROVIDER=chapa")
	}
	// The webhook is the only way a payment is settled when the guest never comes back to the app: with no secret every webhook is refused (401),
	// so a production server without it would start fine and then never see a payment confirmed by Chapa.
	if c.PaymentProvider == "chapa" && c.ChapaWebhookSecret == "" {
		problems = append(problems, "CHAPA_WEBHOOK_SECRET is required when PAYMENT_PROVIDER=chapa: without it every Chapa webhook is rejected (set the same secret in the Chapa dashboard, Webhooks)")
	}
	if c.PaymentProvider == "chapa" && strings.Contains(strings.ToUpper(c.ChapaSecretKey), "TEST") {
		problems = append(problems, "CHAPA_SECRET_KEY is a test key: a production server needs the live key (its name has no TEST in it)")
	}
	if len(c.JWTSecret) > 0 && len(c.JWTSecret) < 32 {
		problems = append(problems, "JWT_SECRET must be at least 32 characters")
	}
	if !strings.HasPrefix(c.PublicURL, "https://") {
		problems = append(problems, "PUBLIC_URL must be an https URL when APP_ENV=production")
	}
	// These integrations have not been built yet: a production deploy must not silently use the stand-ins.
	switch c.OTPProvider {
	case "off":
	case "africastalking":
		if c.ATUsername == "" || c.ATAPIKey == "" {
			problems = append(problems, "AT_USERNAME and AT_API_KEY are required when OTP_PROVIDER=africastalking")
		}
		if c.ATSandbox || c.ATUsername == "sandbox" {
			problems = append(problems, "Africa's Talking is set to its sandbox: a production server needs the live username and key and AT_SANDBOX off")
		}
	case "twilio":
		if c.TwilioSID == "" || c.TwilioToken == "" || c.SMSFrom == "" {
			problems = append(problems, "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and SMS_FROM are required when OTP_PROVIDER=twilio")
		}
	default:
		problems = append(problems, "OTP_PROVIDER must be africastalking, twilio or off in production (log only prints phone codes)")
	}
	switch c.EmailProvider {
	case "smtp":
		if c.SMTPUser == "" || c.SMTPPassword == "" || c.EmailFrom == "" {
			problems = append(problems, "SMTP_USER, SMTP_PASSWORD and EMAIL_FROM are required when EMAIL_PROVIDER=smtp")
		}
	case "brevo":
		if c.BrevoAPIKey == "" || c.EmailFrom == "" {
			problems = append(problems, "BREVO_API_KEY and EMAIL_FROM are required when EMAIL_PROVIDER=brevo")
		}
	default:
		problems = append(problems, "EMAIL_PROVIDER must be smtp or brevo in production")
	}
	if c.PaymentProvider == "dev" {
		problems = append(problems, "PAYMENT_PROVIDER=dev is a fake gateway; build the Telebirr/Chapa integration (internal/api/providers.go)")
	}
	if c.PushProvider == "log" {
		problems = append(problems, "PUSH_PROVIDER=log only logs alerts; set PUSH_PROVIDER=fcm and FCM_SERVICE_ACCOUNT_B64")
	}
	if c.AdminPassword != "" && len(c.AdminPassword) < 16 {
		problems = append(problems, "ADMIN_PASSWORD must be at least 16 characters")
	}
	if c.AdminPassword != "" && len(c.AdminEmails) == 0 {
		problems = append(problems, "ADMIN_EMAILS is required when ADMIN_PASSWORD is set")
	}
	if c.AdminOwners && c.DemoMode {
		problems = append(problems, "ADMIN_OWNERS needs real sign-in codes (DEMO_MODE off)")
	}
	if c.PushProvider == "fcm" && c.FCMServiceAccountB64 == "" {
		problems = append(problems, "FCM_SERVICE_ACCOUNT_B64 is required when PUSH_PROVIDER=fcm")
	}
	if t := strings.TrimSpace(c.GoogleSiteVerification); t != "" && !regexp.MustCompile(`^[A-Za-z0-9_-]{16,128}$`).MatchString(t) {
		problems = append(problems, "GOOGLE_SITE_VERIFICATION must be only the token from Google Search Console (letters, digits, - and _), not the whole tag")
	}
	// A minimum app version blocks older builds behind an update screen, so it needs a working download link, or people are locked out with nowhere to go.
	if c.MinAppVersionGuest != "" && !isHTTPSURL(c.GuestAppURL) {
		problems = append(problems, "GUEST_APP_URL must be an https download link (the Play Store page) when MIN_APP_VERSION_GUEST is set")
	}
	if c.MinAppVersionPartner != "" && !isHTTPSURL(c.PartnerAppURL) {
		problems = append(problems, "PARTNER_APP_URL must be an https download link (the Play Store page) when MIN_APP_VERSION_PARTNER is set")
	}
	// A client ID that is not a Google one is a pasting mistake (a secret, a project number): Google sign-in would silently never work.
	for _, id := range c.GoogleClientIDs {
		if !strings.HasSuffix(id, ".apps.googleusercontent.com") {
			problems = append(problems, "GOOGLE_CLIENT_IDS must be OAuth client IDs ending in .apps.googleusercontent.com")
			break
		}
	}
	if len(problems) == 0 {
		return nil
	}
	return errors.New(fmt.Sprint("invalid production configuration: ", strings.Join(problems, "; ")))
}

// isHTTPSURL reports whether s is an absolute https URL with a host.
func isHTTPSURL(s string) bool {
	u, err := url.Parse(strings.TrimSpace(s))
	return err == nil && u.Scheme == "https" && u.Host != ""
}

func get(key, fallback string) string {
	if v, ok := os.LookupEnv(key); ok && v != "" {
		return v
	}
	return fallback
}

// httpAddr is HTTP_ADDR, or ":" plus PORT (what hosting platforms such as Render and Railway provide), or :8080.
func httpAddr() string {
	if v := get("HTTP_ADDR", ""); v != "" {
		return v
	}
	if p := get("PORT", ""); p != "" {
		return ":" + p
	}
	return ":8080"
}

func splitList(v string) []string {
	var out []string
	for _, p := range strings.Split(v, ",") {
		if p = strings.ToLower(strings.TrimSpace(p)); p != "" {
			out = append(out, p)
		}
	}
	return out
}

// splitKeepCase is splitList without lower-casing (for IDs that are matched exactly).
func splitKeepCase(v string) []string {
	var out []string
	for _, p := range strings.Split(v, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func splitListDefault(v string, fallback []string) []string {
	if l := splitList(v); len(l) > 0 {
		return l
	}
	return fallback
}
