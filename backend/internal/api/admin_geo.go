package api

import (
	"context"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/bookdan/backend/internal/httpx"
)

// Short Google Maps links (maps.app.goo.gl/...) that phones share carry no position: they redirect to a long address that does.
// The admin and hotel portals cannot follow that redirect themselves (their content policy allows no outside requests), so the
// server follows it for them. It only ever contacts Google Maps hosts over https, never a host the caller chose.

var mapLinkHosts = map[string]bool{
	"maps.app.goo.gl": true, "goo.gl": true, "www.google.com": true, "google.com": true, "maps.google.com": true,
}

var mapLinkCoords = []*regexp.Regexp{
	regexp.MustCompile(`!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)`),
	regexp.MustCompile(`[?&](?:q|ll|query|destination)=(-?\d+\.\d+)(?:,|%2C)\s*(-?\d+\.\d+)`),
	regexp.MustCompile(`/place/(-?\d+\.\d+),\s*(-?\d+\.\d+)`),
	// The @ numbers are only where the map was centred when the link was made, so they come last, after the place's own pin (!3d!4d).
	regexp.MustCompile(`@(-?\d+\.\d+),\s*(-?\d+\.\d+)`),
}

// coordsIn finds a latitude and longitude in an address, or reports false.
func coordsIn(s string) (lat, lng float64, ok bool) {
	if u, err := url.QueryUnescape(s); err == nil {
		s = u
	}
	for _, re := range mapLinkCoords {
		if m := re.FindStringSubmatch(s); m != nil {
			la, _ := strconv.ParseFloat(m[1], 64)
			ln, _ := strconv.ParseFloat(m[2], 64)
			if la >= -90 && la <= 90 && ln >= -180 && ln <= 180 {
				return la, ln, true
			}
		}
	}
	return 0, 0, false
}

// mapLinkNext asks one address where it redirects to, without following it, and also returns the start of the page when it does not
// redirect (a position is sometimes written inside the page). Replaced in tests.
var mapLinkNext = func(ctx context.Context, u string) (string, string, error) {
	ctx, cancel := context.WithTimeout(ctx, 6*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
	if err != nil {
		return "", "", err
	}
	req.Header.Set("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36")
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return "", "", err
	}
	defer res.Body.Close()
	if loc := res.Header.Get("Location"); loc != "" {
		return loc, "", nil
	}
	body, _ := io.ReadAll(io.LimitReader(res.Body, 512<<10))
	return "", string(body), nil
}

// adminResolveMapLink turns a pasted Google Maps link (short or long) into a position.
func (s *Server) adminResolveMapLink(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		URL string `json:"url"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	cur := strings.TrimSpace(in.URL)
	notFound := fail(http.StatusUnprocessableEntity, httpx.CodeInvalidRequest, "Could not find a position in that link. Tap the map instead.")
	if len(cur) > 2000 {
		return notFound
	}
	for hop := 0; hop < 6; hop++ {
		if lat, lng, ok := coordsIn(cur); ok {
			respond(w, http.StatusOK, map[string]float64{"lat": lat, "lng": lng})
			return nil
		}
		u, err := url.Parse(cur)
		if err != nil || u.Scheme != "https" || !mapLinkHosts[strings.ToLower(u.Hostname())] {
			return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Paste a Google Maps link (it starts with https://maps.app.goo.gl or https://www.google.com/maps).")
		}
		next, page, err := mapLinkNext(r.Context(), cur)
		if err != nil {
			return fail(http.StatusBadGateway, httpx.CodeInvalidRequest, "Could not open that link from our server. Tap the map instead, or paste the longer address from your browser bar.")
		}
		if next == "" {
			if lat, lng, ok := coordsIn(page); ok {
				respond(w, http.StatusOK, map[string]float64{"lat": lat, "lng": lng})
				return nil
			}
			return notFound
		}
		if ref, err := u.Parse(next); err == nil {
			next = ref.String()
		}
		cur = next
	}
	return notFound
}

// partnerResolveMapLink is the same link resolver for the hotel portal: POST /v1/partner/geo/resolve. It is open to any hotel staff member or owner
// (a signed-in partner account that works for at least one hotel) and nobody else, then runs adminResolveMapLink itself, so the allowed hosts, https only,
// the hop limit and the size limits are the same code, not a copy.
func (s *Server) partnerResolveMapLink(w http.ResponseWriter, r *http.Request) error {
	if _, _, err := s.staffHotels(r.Context(), claimsFrom(r).Sub); err != nil {
		return err
	}
	return s.adminResolveMapLink(w, r)
}
