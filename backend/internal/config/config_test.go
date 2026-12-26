package config

import (
	"strings"
	"testing"
)

// A production configuration with every integration real, for the "safe" case.
func safeProduction() Config {
	return Config{
		Env: "production", DatabaseURL: "postgres://x", PublicURL: "https://api.example.com",
		JWTSecret: "0123456789abcdef0123456789abcdef", IDKey: "k", VoucherSeedB64: "s", PaymentWebhookSecret: "w",
		OTPProvider: "africastalking", ATUsername: "bookdan", ATAPIKey: "atsk_live", PaymentProvider: "telebirr", PushProvider: "fcm", FCMServiceAccountB64: "key",
		EmailProvider: "smtp", SMTPUser: "u@x.com", SMTPPassword: "p", EmailFrom: "BOOKADDIS <u@x.com>",
	}
}

// Production with Chapa and no webhook secret must say so by name: otherwise the first sign is payments that never settle.
func TestValidateNamesAMissingChapaWebhookSecret(t *testing.T) {
	c := safeProduction()
	c.PaymentProvider, c.ChapaSecretKey = "chapa", "CHASECK-live-1"
	err := c.Validate()
	if err == nil || !strings.Contains(err.Error(), "CHAPA_WEBHOOK_SECRET") {
		t.Fatalf("want an error naming CHAPA_WEBHOOK_SECRET, got %v", err)
	}
	if strings.Contains(err.Error(), "CHASECK-live-1") {
		t.Fatalf("the error must not print the secret key: %v", err)
	}
	c.ChapaWebhookSecret = "whsec-1"
	if err := c.Validate(); err != nil {
		t.Fatalf("with the webhook secret set it should start: %v", err)
	}
}

func TestValidate(t *testing.T) {
	demo := safeProduction()
	demo.DemoMode = true
	noDB := safeProduction()
	noDB.DatabaseURL = ""
	shortSecret := safeProduction()
	shortSecret.JWTSecret = "short"
	httpURL := safeProduction()
	httpURL.PublicURL = "http://api.example.com"
	fakeGateway := safeProduction()
	fakeGateway.PaymentProvider = "dev"
	logOTP := safeProduction()
	logOTP.OTPProvider = "log"
	logPush := safeProduction()
	logPush.PushProvider = "log"
	noKey := safeProduction()
	noKey.IDKey = ""
	noFCMKey := safeProduction()
	noFCMKey.FCMServiceAccountB64 = ""
	logEmail := safeProduction()
	logEmail.EmailProvider = "log"
	noSMTPPass := safeProduction()
	noSMTPPass.SMTPPassword = ""
	brevoOK := safeProduction()
	brevoOK.EmailProvider, brevoOK.BrevoAPIKey = "brevo", "xkeysib-1"
	brevoNoKey := safeProduction()
	brevoNoKey.EmailProvider = "brevo"

	smsOff := safeProduction()
	smsOff.OTPProvider = "off"
	smsUnknown := safeProduction()
	smsUnknown.OTPProvider = "sms"
	atNoKey := safeProduction()
	atNoKey.ATAPIKey = ""
	atSandbox := safeProduction()
	atSandbox.ATSandbox = true
	atSandboxUser := safeProduction()
	atSandboxUser.ATUsername = "sandbox"
	twilioOK := safeProduction()
	twilioOK.OTPProvider, twilioOK.TwilioSID, twilioOK.TwilioToken, twilioOK.SMSFrom = "twilio", "AC1", "tok", "+15005550006"
	twilioNoFrom := twilioOK
	twilioNoFrom.SMSFrom = ""
	minGuestNoLink := safeProduction()
	minGuestNoLink.MinAppVersionGuest = "0.3.0"
	minGuestHTTP := minGuestNoLink
	minGuestHTTP.GuestAppURL = "http://play.google.com/store/apps/details?id=et.bookdan.guest"
	minGuestOK := minGuestNoLink
	minGuestOK.GuestAppURL = "https://play.google.com/store/apps/details?id=et.bookdan.guest"
	minPartnerNoLink := safeProduction()
	minPartnerNoLink.MinAppVersionPartner = "0.3.0"
	minPartnerBadLink := minPartnerNoLink
	minPartnerBadLink.PartnerAppURL = "play store"
	minPartnerOK := minPartnerNoLink
	minPartnerOK.PartnerAppURL = "https://play.google.com/store/apps/details?id=et.bookdan.partner"

	chapaOK := safeProduction()
	chapaOK.PaymentProvider, chapaOK.ChapaSecretKey, chapaOK.ChapaWebhookSecret = "chapa", "CHASECK-live-1", "whsec-1"
	chapaNoKey := chapaOK
	chapaNoKey.ChapaSecretKey = ""
	chapaTestKey := chapaOK
	chapaTestKey.ChapaSecretKey = "CHASECK_TEST-abc"
	chapaNoWebhook := chapaOK
	chapaNoWebhook.ChapaWebhookSecret = ""
	chapaNoWebhookDev := Config{Env: "development", PaymentProvider: "chapa", ChapaSecretKey: "CHASECK_TEST-abc"}

	cases := []struct {
		name    string
		cfg     Config
		wantErr bool
	}{
		{"development without anything is allowed", Config{Env: "development"}, false},
		{"development with demo mode is allowed", Config{Env: "development", DemoMode: true}, false},
		{"production, everything real", safeProduction(), false},
		{"production without a database is refused", noDB, true},
		{"production with demo mode is refused", demo, true},
		{"production with a short signing secret is refused", shortSecret, true},
		{"production over plain http is refused", httpURL, true},
		{"production with the fake payment gateway is refused", fakeGateway, true},
		{"production that only logs OTPs is refused", logOTP, true},
		{"production that only logs push alerts is refused", logPush, true},
		{"production without the ID encryption key is refused", noKey, true},
		{"production with fcm but no Firebase key is refused", noFCMKey, true},
		{"production that only logs emailed codes is refused", logEmail, true},
		{"production with smtp but no password is refused", noSMTPPass, true},
		{"production with brevo and its key is allowed", brevoOK, false},
		{"production with brevo but no key is refused", brevoNoKey, true},
		{"production with phone sign-in switched off is allowed", smsOff, false},
		{"production with an unknown phone provider is refused", smsUnknown, true},
		{"production with Africas Talking but no key is refused", atNoKey, true},
		{"production on the Africas Talking sandbox is refused", atSandbox, true},
		{"production with the sandbox username is refused", atSandboxUser, true},
		{"production with Twilio and its credentials is allowed", twilioOK, false},
		{"production with Twilio but no sender is refused", twilioNoFrom, true},
		{"production with a guest minimum version but no download link is refused", minGuestNoLink, true},
		{"production with a guest minimum version and an http link is refused", minGuestHTTP, true},
		{"production with a guest minimum version and an https link is allowed", minGuestOK, false},
		{"production with a partner minimum version but no download link is refused", minPartnerNoLink, true},
		{"production with a partner minimum version and a link that is not a URL is refused", minPartnerBadLink, true},
		{"production with a partner minimum version and an https link is allowed", minPartnerOK, false},
		{"development with a minimum version and no link is allowed", Config{Env: "development", MinAppVersionGuest: "0.3.0"}, false},
		{"production with Chapa, its live key and its webhook secret is allowed", chapaOK, false},
		{"production with Chapa but no secret key is refused", chapaNoKey, true},
		{"production with Chapa on a test key is refused", chapaTestKey, true},
		{"production with Chapa but no webhook secret is refused", chapaNoWebhook, true},
		{"development with Chapa and no webhook secret is allowed", chapaNoWebhookDev, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if err := c.cfg.Validate(); (err != nil) != c.wantErr {
				t.Fatalf("err=%v, wantErr=%v", err, c.wantErr)
			}
		})
	}
}
