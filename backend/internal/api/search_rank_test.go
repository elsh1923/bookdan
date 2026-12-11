package api

import (
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"strings"
	"testing"
)

// Landmarks of the demo seed (coordinates as in db/seed/dev_seed.sql).
var testMarks = []landmark{
	{"Meskel Square", "መስቀል አደባባይ", 9.0108, 38.7613},
	{"Bole Airport", "ቦሌ አየር ማረፊያ", 8.9779, 38.7993},
	{"Piassa", "ፒያሳ", 9.0346, 38.7469},
	{"Lake Tana", "ጣና ሐይቅ", 11.6, 37.39},
}

func names(items []searchItem) string {
	var out []string
	for _, it := range items {
		out = append(out, it.Name)
	}
	return strings.Join(out, ", ")
}

func TestLandmarksAreMatchedInEnglishAmharicAndOtherSpellings(t *testing.T) {
	cases := []struct {
		typed string
		want  []string
	}{
		{"meskel", []string{"Meskel Square"}},
		{"መስቀል", []string{"Meskel Square"}},
		{"bole", []string{"Bole Airport"}},
		{"ቦሌ", []string{"Bole Airport"}},
		{"piazza", []string{"Piassa"}}, // another spelling of Piassa
		{"ፒያሳ", []string{"Piassa"}},
		{"lake", []string{"Lake Tana"}},
		{"airport hotel", nil},
	}
	for _, c := range cases {
		var got []string
		for _, l := range matchingLandmarks(testMarks, searchTerms(c.typed)) {
			got = append(got, l.name)
		}
		if !reflect.DeepEqual(got, c.want) {
			t.Errorf("%q matched %v, want %v", c.typed, got, c.want)
		}
	}
	if got := matchingLandmarks(testMarks, []string{""}); got != nil {
		t.Errorf("no words match no landmark: %v", got)
	}
}

func TestNearestMIsTheClosestNamedLandmark(t *testing.T) {
	if nearestM(nil, 9, 38) != nil {
		t.Fatal("no landmark named: no distance")
	}
	// The Piassa Heritage Inn is on Piassa and about 3.1 km from Meskel Square.
	d := nearestM(testMarks[:1], 9.0346, 38.7469)
	if d == nil || *d < 3000 || *d > 3200 {
		t.Fatalf("Piassa to Meskel Square: %v", d)
	}
	if d := nearestM(testMarks[:3], 9.0346, 38.7469); d == nil || *d != 0 {
		t.Fatalf("the closest of several landmarks counts: %v", d)
	}
}

// hotelAt is a search result at a point, with a rating; nearMatchM is filled in as the search does.
func hotelAt(name string, lat, lng, rating float64, matched bool, named []landmark) searchItem {
	return searchItem{Name: name, Lat: lat, Lng: lng, Rating: &rating, Available: true, matched: matched, nearMatchM: nearestM(named, lat, lng)}
}

func TestRecommendedListsHotelsNearANamedLandmarkClosestFirst(t *testing.T) {
	named := matchingLandmarks(testMarks, searchTerms("meskel square"))
	items := []searchItem{
		hotelAt("Far, best rated", 9.040, 38.760, 5.0, false, named),     // ~3.2 km
		hotelAt("Near, worst rated", 9.012, 38.762, 3.0, false, named),   // ~0.2 km
		hotelAt("Middle", 9.020, 38.765, 4.0, false, named),              // ~1.1 km
		hotelAt("Named by the words", 9.030, 38.700, 4.0, true, named),   // its name or area is "Meskel Square"
		hotelAt("Middle twin, better", 9.020, 38.765, 4.5, false, named), // same distance as Middle: rating decides
	}
	searchPlan{sort: "recommended"}.order(items)
	if got, want := names(items), "Named by the words, Near, worst rated, Middle twin, better, Middle, Far, best rated"; got != want {
		t.Fatalf("got %s\nwant %s", got, want)
	}

	// A hotel with no room for the stay still goes last.
	items[1].Available = false
	searchPlan{sort: "recommended"}.order(items)
	if items[len(items)-1].Name != "Near, worst rated" {
		t.Fatalf("sold out goes last: %s", names(items))
	}
}

func TestRecommendedWithoutALandmarkIsUnchanged(t *testing.T) {
	// "addis" names no landmark: the hotels the words name first, then by rating.
	named := matchingLandmarks(testMarks, searchTerms("addis"))
	if named != nil {
		t.Fatalf("addis names no landmark: %v", named)
	}
	items := []searchItem{
		hotelAt("B 4.0", 9.012, 38.762, 4.0, true, named),
		hotelAt("A 4.0", 9.040, 38.760, 4.0, true, named),
		hotelAt("C 4.8", 9.020, 38.765, 4.8, true, named),
	}
	searchPlan{sort: "recommended"}.order(items)
	if got := names(items); got != "C 4.8, A 4.0, B 4.0" {
		t.Fatalf("got %s", got)
	}
}

func TestExplicitSortsIgnoreTheLandmarkDistance(t *testing.T) {
	named := matchingLandmarks(testMarks, searchTerms("meskel"))
	mk := func() []searchItem {
		near := hotelAt("Near", 9.012, 38.762, 3.0, false, named)
		far := hotelAt("Far", 9.040, 38.760, 5.0, false, named)
		near.FromPrice, far.FromPrice = 300000, 100000
		dn, df := 50, 10 // distance from the guest's own point, not the landmark
		near.DistanceM, far.DistanceM = &dn, &df
		return []searchItem{near, far}
	}
	for sort, first := range map[string]string{"price_asc": "Far", "price_desc": "Near", "rating": "Far", "distance": "Far"} {
		items := mk()
		searchPlan{sort: sort}.order(items)
		if items[0].Name != first {
			t.Errorf("%s: got %s first, want %s", sort, items[0].Name, first)
		}
	}
}

func TestTheLandmarkRadiusIsFiveKilometres(t *testing.T) {
	if landmarkSearchRadiusM != 5000 {
		t.Fatalf("landmark search radius %d m: the docs and test plans say 5 km", landmarkSearchRadiusM)
	}
}

func TestSearchTermsAddEveryOtherSpellingOfTheNamedPlaces(t *testing.T) {
	cases := map[string]string{
		"አዲስ አበባ": "addis ababa", "ቦሌ": "bole", "ፒያሳ": "piassa", "ካዛንቺስ": "kazanchis", "ሀዋሳ": "hawassa",
		"ባህር ዳር": "bahir dar", "አዳማ": "adama", "ጎንደር": "gondar", "ቢሾፍቱ": "bishoftu", "መቀሌ": "mekelle",
		"awassa": "hawassa", "piazza": "piassa", "nazret": "adama", "debre zeit": "bishoftu", "bole": "ቦሌ", "addis": "አዲስ አበባ",
		"አዲስ": "addis ababa", // part of a word, as the guest types
	}
	for typed, want := range cases {
		terms := searchTerms(typed)
		if terms[0] != typed {
			t.Errorf("%q: the words come first: %v", typed, terms)
		}
		found, seen := false, map[string]bool{}
		for _, x := range terms {
			found = found || x == want
			if seen[x] {
				t.Errorf("%q: %q repeated", typed, x)
			}
			seen[x] = true
		}
		if !found {
			t.Errorf("%q must also search %q: %v", typed, want, terms)
		}
	}
	for _, typed := range []string{"", "b", "ቦ", "meskel", "hotel"} {
		if got := searchTerms(typed); len(got) != 1 || got[0] != typed {
			t.Errorf("%q adds no aliases: %v", typed, got)
		}
	}
}

func TestLikePatternsEscapeWildcards(t *testing.T) {
	if got := likePatterns([]string{"50%_off", "ቦሌ"}, true); !reflect.DeepEqual(got, []string{`%50\%\_off%`, "%ቦሌ%"}) {
		t.Fatalf("contains: %v", got)
	}
	if got := likePatterns([]string{"bole"}, false); !reflect.DeepEqual(got, []string{"bole%"}) {
		t.Fatalf("starts with: %v", got)
	}
}

func TestEachPlaceHasOneKeyAndAnAmharicName(t *testing.T) {
	for _, same := range [][]string{{"ፒያሳ", "Piassa", " piazza "}, {"Bahir Dar", "ባሕር ዳር", "bahirdar"}, {"Mekelle", "መቐለ", "Mekele"}} {
		for _, n := range same[1:] {
			if aliasKey(n) != aliasKey(same[0]) {
				t.Errorf("%q and %q are the same place", n, same[0])
			}
		}
	}
	if aliasKey("Bole") == aliasKey("Piassa") || aliasKey("Meskel Square") != "meskel square" {
		t.Error("different places, or a name not in the table, keep their own key")
	}
	for name, want := range map[string]string{"Bahir Dar": "ባህር ዳር", "awassa": "ሀዋሳ", "Kazanchis": "ካዛንቺስ", "Meskel Square": ""} {
		if got := amharicName(name); got != want {
			t.Errorf("amharicName(%q) = %q, want %q", name, got, want)
		}
	}
}

func TestTheAliasTableNeverGivesOneSpellingTwoPlaces(t *testing.T) {
	seen := map[string]string{}
	for _, g := range placeAliases {
		if amharicName(g[0]) == "" {
			t.Errorf("%s has no Amharic spelling", g[0])
		}
		for _, a := range g {
			k := strings.ToLower(a)
			if other, dup := seen[k]; dup {
				t.Errorf("%q is in %s and %s", a, other, g[0])
			}
			seen[k] = g[0]
		}
	}
}

// The apps' demo mode mirrors the search with its own copy of the table: the two must list the same places and spellings.
func TestTheAppsAliasTableMatchesTheServers(t *testing.T) {
	path := filepath.Join("..", "..", "..", "frontend", "packages", "domain", "src", "placeAliases.ts")
	src, err := os.ReadFile(path)
	if err != nil {
		t.Skipf("the apps' copy is not in this checkout: %v", err)
	}
	body := string(src)
	start := strings.Index(body, "PLACE_ALIASES")
	end := strings.Index(body[start:], "];")
	if start < 0 || end < 0 {
		t.Fatal("PLACE_ALIASES not found")
	}
	row := regexp.MustCompile(`(?m)^\s*\[('.*')\],?\s*$`)
	str := regexp.MustCompile(`'([^']*)'`)
	var apps [][]string
	for _, m := range row.FindAllStringSubmatch(body[start:start+end], -1) {
		var g []string
		for _, s := range str.FindAllStringSubmatch(m[1], -1) {
			g = append(g, s[1])
		}
		apps = append(apps, g)
	}
	if !reflect.DeepEqual(apps, placeAliases) {
		t.Fatalf("frontend/packages/domain/src/placeAliases.ts differs from aliases.go:\napps   %v\nserver %v", apps, placeAliases)
	}
}

func TestRatesVary(t *testing.T) {
	for _, c := range []struct {
		nights []int64
		want   bool
	}{
		{nil, false},
		{[]int64{200000}, false},
		{[]int64{200000, 200000, 200000}, false},
		{[]int64{200000, 260000}, true},         // a weekend night
		{[]int64{200000, 200000, 200001}, true}, // any difference counts
		{[]int64{260000, 200000, 200000}, true}, // the first night differs
		{[]int64{200000, 260000, 200000}, true}, // a night in the middle
	} {
		if got := ratesVary(c.nights); got != c.want {
			t.Errorf("ratesVary(%v) = %v, want %v", c.nights, got, c.want)
		}
	}
}
