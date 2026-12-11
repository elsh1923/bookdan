package api_test

import (
	"fmt"
	"strings"
	"testing"
	"time"
)

// Limits count letters, not bytes: an Amharic letter is three bytes, so a 50-letter Amharic name (150 bytes) is well inside 120 letters.
func TestAmharicNamesAndRequestsAreCountedInLetters(t *testing.T) {
	g := newClient(t, "guest")
	g.signIn("email", uniqueEmail("amharic"))

	name := strings.Repeat("ሀ", 50) // 150 bytes
	if r := g.do("PUT", "/me/profile", map[string]string{"full_name": name, "id_type": "national_id", "id_number": "4829 1730 5561", "nationality": strings.Repeat("ኢ", 40)}); r.status != 200 {
		t.Fatalf("50 Amharic letters and a 40-letter nationality fit: %d %s", r.status, r.raw)
	}
	for what, body := range map[string]map[string]string{
		"121-letter name":       {"full_name": strings.Repeat("ሀ", 121), "nationality": "ኢትዮጵያዊ"},
		"61-letter nationality": {"full_name": "ሀና ተስፋዬ", "nationality": strings.Repeat("ኢ", 61)},
		"one-letter name":       {"full_name": "ሀ", "nationality": "ኢትዮጵያዊ"},
	} {
		body["id_type"], body["id_number"] = "national_id", "4829 1730 5561"
		if r := g.do("PUT", "/me/profile", body); r.status != 400 {
			t.Errorf("%s: %d %s", what, r.status, r.raw)
		}
	}
	// Two-letter Amharic names are fine (6 bytes, 2 letters).
	if r := g.do("PUT", "/me/profile", map[string]string{"full_name": "ሀና", "id_type": "national_id", "id_number": "4829 1730 5561", "nationality": "ኢት"}); r.status != 200 {
		t.Fatalf("two letters: %d %s", r.status, r.raw)
	}

	q := quote(g, meskel, standard, 390, 391, 1, 1)
	if q.status != 200 {
		t.Fatalf("quote: %d %s", q.status, q.raw)
	}
	book := func(guestName, requests string) resp {
		return g.do("POST", "/bookings", map[string]string{"quote_id": q.str("id"), "guest_name": guestName, "special_requests": requests,
			"idempotency_key": fmt.Sprintf("amharic-%d", time.Now().UnixNano())})
	}
	if r := book(strings.Repeat("ሀ", 121), ""); r.status != 400 {
		t.Fatalf("a 121-letter guest name: %d %s", r.status, r.raw)
	}
	if r := book("ሀና ተስፋዬ", strings.Repeat("ጥ", 401)); r.status != 400 {
		t.Fatalf("401 letters of requests: %d %s", r.status, r.raw)
	}
	// 300 Amharic letters (900 bytes, over 400 bytes) of requests and a 100-letter name are within the limits.
	if r := book(strings.Repeat("ሀ", 100), strings.Repeat("ጥ", 300)); r.status != 201 && r.status != 200 {
		t.Fatalf("300 letters of requests: %d %s", r.status, r.raw)
	}
}
