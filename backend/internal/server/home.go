package server

import (
	"html"
	"net/http"
	"regexp"
	"strings"

	"github.com/go-chi/chi/v5"

	"github.com/bookdan/backend/internal/config"
)

// The public home page at /: what BOOKADDIS is, who it is for, and links to the privacy policy and terms. It needs no sign-in and shows no
// script or form, so a store reviewer or Google's app check can read it. It carries the same hardening as the legal pages (see legal.go).

// siteTokenRE is what a Google Search Console "HTML tag" token looks like. Anything else is left out of the page rather than copied into it.
var siteTokenRE = regexp.MustCompile(`^[A-Za-z0-9_-]{16,128}$`)

func mountHome(r chi.Router, cfg config.Config) {
	contact := "the Help section of the BOOKADDIS app"
	if e := strings.TrimSpace(cfg.SupportEmail); e != "" {
		contact = "<a href=\"mailto:" + html.EscapeString(e) + "\">" + html.EscapeString(e) + "</a>"
	}
	// Proof of ownership for Google Search Console: the token it gives for the HTML tag method, set as GOOGLE_SITE_VERIFICATION.
	verify := ""
	if t := strings.TrimSpace(cfg.GoogleSiteVerification); siteTokenRE.MatchString(t) {
		verify = "<meta name=\"google-site-verification\" content=\"" + t + "\">"
	}
	getApp := ""
	if u := strings.TrimSpace(cfg.GuestAppURL); strings.HasPrefix(u, "https://") {
		getApp = "<h2>Get the app</h2><p><a href=\"" + html.EscapeString(u) + "\">Download the BOOKADDIS app for Android</a>.</p>"
	}

	body := `<h1>BOOKADDIS</h1>
<p><b>BOOKADDIS is a hotel booking app for Ethiopia.</b> Guests use it to find, compare and book verified hotels, guesthouses and lodges. Hotels use a companion app, BOOKADDIS Partner, to receive and answer booking requests.</p>
<h2>For guests</h2>
<ul>
<li>Search by place or landmark and by your dates, and see the full price in Ethiopian birr before you book.</li>
<li>Book one room, or many rooms for a group, for a night or for months.</li>
<li>Pay online with Telebirr, CBE Birr, M-Pesa, a bank or a card, or pay at the hotel where the hotel offers it.</li>
<li>The hotel confirms your booking. If it cannot host you, you get your money back.</li>
<li>Available in English and Amharic.</li>
</ul>
<h2>For hotels</h2>
<p>Hotels and guesthouses receive verified booking requests with the guest's details, answer within minutes, manage rooms and prices, and check guests in with a voucher.</p>` + getApp + `
<h2>Your data</h2>
<p>Read how we handle your details in our <a href="/privacy">Privacy Policy</a> and our <a href="/terms">Terms of Use</a>. You can delete your account at any time: see <a href="/delete-account">how to delete your account</a>.</p>
<h2>Contact</h2>
<p>Questions or help: ` + contact + `.</p>`

	page := "<!doctype html><html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
		"<title>BOOKADDIS | Hotel booking in Ethiopia</title>" +
		"<meta name=\"description\" content=\"BOOKADDIS is a hotel booking app for Ethiopia: find, compare and book verified hotels, guesthouses and lodges.\">" +
		verify + "<link rel=\"stylesheet\" href=\"/legal.css\"></head><body>" + body + "</body></html>"

	serve := func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		h.Set("Cache-Control", "public, max-age=3600")
		h.Set("Content-Security-Policy", legalCSP)
		h.Set("X-Frame-Options", "DENY")
		if r.Method != http.MethodHead {
			_, _ = w.Write([]byte(page))
		}
	}
	r.Get("/", serve)
	r.Head("/", serve)
}
