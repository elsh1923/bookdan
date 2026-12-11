package api_test

import (
	"context"
	"net/url"
	"testing"

	"github.com/bookdan/backend/internal/dbtest"
)

// Seed hotels used here (db/seed/dev_seed.sql).
const (
	seedPiassa  = "a0000000-0000-0000-0000-000000000003" // Piassa Heritage Inn, area Piassa, about 3.1 km from Meskel Square
	seedTana    = "a0000000-0000-0000-0000-000000000004" // Lake Tana View Lodge, Bahir Dar
	seedGondar  = "a0000000-0000-0000-0000-000000000006" // Fasil Castle View Hotel, Gondar
	seedHawassa = "a0000000-0000-0000-0000-000000000007" // Hawassa Lakeside Resort
	seedAdama   = "a0000000-0000-0000-0000-000000000008" // Adama Crossroads Hotel
)

// searchIDs searches without dates (every hotel counts as available, so only the words and the order matter) and returns the ids in order.
func searchIDs(t *testing.T, q string) []string {
	t.Helper()
	r := newClient(t, "guest").do("GET", "/search?q="+url.QueryEscape(q), nil)
	if r.status != 200 {
		t.Fatalf("search %q: %d %s", q, r.status, r.raw)
	}
	var ids []string
	items, _ := r.body["items"].([]any)
	for _, it := range items {
		ids = append(ids, it.(map[string]any)["id"].(string))
	}
	return ids
}

func indexOf(ids []string, id string) int {
	for i, x := range ids {
		if x == id {
			return i
		}
	}
	return -1
}

type sugg struct{ kind, text, textAm string }

func suggestFor(t *testing.T, q string) []sugg {
	t.Helper()
	r := newClient(t, "guest").do("GET", "/suggest?q="+url.QueryEscape(q), nil)
	if r.status != 200 {
		t.Fatalf("suggest %q: %d %s", q, r.status, r.raw)
	}
	var out []sugg
	items, _ := r.body["items"].([]any)
	for _, it := range items {
		m := it.(map[string]any)
		am, _ := m["text_am"].(string)
		out = append(out, sugg{m["kind"].(string), m["text"].(string), am})
	}
	return out
}

func requireUTF8(t *testing.T) {
	t.Helper()
	var enc string
	if err := pool.QueryRow(context.Background(), `SELECT pg_encoding_to_char(encoding) FROM pg_database WHERE datname = current_database()`).Scan(&enc); err != nil {
		t.Fatal(err)
	}
	if enc != "UTF8" {
		t.Skipf("Amharic text needs a UTF8 database; this test database is %s (production is UTF8): set TEST_DATABASE_URL to check", enc)
	}
}

// Other English spellings work on any database.
func TestSearchFindsOtherSpellingsOfACityOrArea(t *testing.T) {
	for q, want := range map[string]string{"Awassa": seedHawassa, "awasa": seedHawassa, "piazza": seedPiassa, "Nazret": seedAdama, "Gonder": seedGondar, "Bahirdar": seedTana} {
		if ids := searchIDs(t, q); !has(ids, want) {
			t.Errorf("searching %q must find %s: %v", q, want, ids)
		}
	}
	// A spelling of one place does not pull in another.
	if ids := searchIDs(t, "Awassa"); has(ids, seedTana) || has(ids, bole) {
		t.Errorf("Awassa found hotels elsewhere: %v", ids)
	}
	// LIKE wildcards the guest types are plain characters, not "match anything".
	if ids := searchIDs(t, "%"); len(ids) != 0 {
		t.Errorf("searching %% must not list every hotel: %v", ids)
	}
}

func TestSuggestListsEachPlaceOnceWhateverTheSpelling(t *testing.T) {
	got := suggestFor(t, "piazza")
	n := 0
	for _, s := range got {
		if s.kind != "hotel" && (s.text == "Piassa" || s.text == "Piazza") {
			n++
		}
	}
	if n != 1 {
		t.Fatalf("Piassa must be suggested once (the landmark), not again as an area: %v", got)
	}
	// An English area or city name gets its Amharic spelling.
	found := false
	for _, s := range suggestFor(t, "awassa") {
		if s.kind == "city" && s.text == "Hawassa" {
			found = true
			if s.textAm != "ሀዋሳ" {
				t.Errorf("the Hawassa suggestion carries its Amharic name: %+v", s)
			}
		}
	}
	if !found {
		t.Errorf("awassa must suggest the city Hawassa")
	}
}

func TestSearchAndSuggestInAmharic(t *testing.T) {
	requireUTF8(t)
	for q, want := range map[string][]string{
		"አዲስ አበባ": {meskel, bole, seedPiassa},
		"አዲስ":     {meskel, bole, seedPiassa},
		"ቦሌ":      {bole},
		"ፒያሳ":     {seedPiassa},
		"ሀዋሳ":     {seedHawassa},
		"ሐዋሳ":     {seedHawassa},
		"ባህር ዳር":  {seedTana},
		"ባሕር ዳር":  {seedTana},
		"አዳማ":     {seedAdama},
		"ጎንደር":    {seedGondar},
	} {
		ids := searchIDs(t, q)
		for _, id := range want {
			if !has(ids, id) {
				t.Errorf("searching %q must find %s: %v", q, id, ids)
			}
		}
		if q == "ቦሌ" && has(ids, seedHawassa) {
			t.Errorf("ቦሌ found a hotel in Hawassa: %v", ids)
		}
	}
	// No demo hotel is in these cities: the words still work, and find nothing rather than everything.
	for _, q := range []string{"ካዛንቺስ", "ቢሾፍቱ", "መቀሌ"} {
		if ids := searchIDs(t, q); len(ids) > 0 && has(ids, seedHawassa) {
			t.Errorf("%q must not find unrelated hotels: %v", q, ids)
		}
	}

	// Suggestions: Amharic finds the English-listed area, shown once, with its Amharic name.
	areas := 0
	for _, s := range suggestFor(t, "ቦሌ") {
		if s.kind == "area" && s.text == "Bole" {
			areas++
			if s.textAm != "ቦሌ" {
				t.Errorf("the Bole area carries its Amharic name: %+v", s)
			}
		}
	}
	if areas != 1 {
		t.Errorf("ቦሌ must suggest the Bole area once: %v", suggestFor(t, "ቦሌ"))
	}
	pi := 0
	for _, s := range suggestFor(t, "ፒያሳ") {
		if s.kind != "hotel" && s.text == "Piassa" {
			pi++
		}
	}
	if pi != 1 {
		t.Errorf("ፒያሳ must suggest Piassa once (the landmark): %v", suggestFor(t, "ፒያሳ"))
	}
	// A long Amharic query is cut by letters, never in the middle of one.
	long := ""
	for i := 0; i < 70; i++ {
		long += "ቦ"
	}
	if r := newClient(t, "guest").do("GET", "/suggest?q="+url.QueryEscape(long), nil); r.status != 200 {
		t.Errorf("a long Amharic query: %d %s", r.status, r.raw)
	}
}

// Landmark search needs PostGIS (the embedded test database has none: then this is a pre-launch check, D2).
func TestLandmarkSearchListsTheClosestHotelsFirst(t *testing.T) {
	if !dbtest.HasPostGIS {
		t.Skip("landmark search needs PostGIS; the embedded test database has none: set TEST_DATABASE_URL to a PostGIS database to check")
	}
	ids := searchIDs(t, "Meskel Square")
	// The hotel the words name (its area is Meskel Square) first; then by distance from the square: Piassa Heritage Inn (~3.1 km,
	// outside the old 3 km circle) before Bole Garden (~3.4 km).
	im, ip, ib := indexOf(ids, meskel), indexOf(ids, seedPiassa), indexOf(ids, bole)
	if im != 0 || ip < 0 || ib < 0 || ip > ib {
		t.Fatalf("want Meskel Square Palace, then Piassa before Bole: %v", ids)
	}
	if amh := searchIDs(t, "መስቀል አደባባይ"); indexOf(amh, seedPiassa) < 0 || indexOf(amh, seedPiassa) > indexOf(amh, bole) {
		t.Fatalf("the Amharic name ranks the same way: %v", amh)
	}
	if far := searchIDs(t, "Meskel Square"); has(far, seedTana) {
		t.Fatalf("a hotel in another city is not near the square: %v", far)
	}
}
