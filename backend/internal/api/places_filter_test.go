package api_test

import (
	"strings"
	"testing"
)

func TestSearchFiltersByNeighbourhoodAndDistanceFromTheCentre(t *testing.T) {
	c := newClient(t, "guest")
	search := func(extra string) resp {
		r := c.do("GET", searchPath("&q=Addis"+extra), nil)
		if r.status != 200 {
			t.Fatalf("search %q: %d %s", extra, r.status, r.raw)
		}
		return r
	}
	names := func(r resp) string {
		var out []string
		for _, it := range itemsOf(r) {
			out = append(out, it["name"].(string))
		}
		return strings.Join(out, "|")
	}
	counts := func(r resp, key string) map[string]any {
		m, ok := r.body["facets"].(map[string]any)[key].(map[string]any)
		if !ok {
			t.Fatalf("facets have no %q: %v", key, r.body["facets"])
		}
		return m
	}

	all := search("")
	areas, centre := counts(all, "areas"), counts(all, "center")
	if areas["Bole"] == nil || areas["Piassa"] == nil {
		t.Fatalf("facets should count neighbourhoods: %v", areas)
	}

	bole := search("&area=Bole")
	if !strings.Contains(names(bole), "Bole Garden Guesthouse") || strings.Contains(names(bole), "Piassa Heritage Inn") {
		t.Fatalf("area=Bole listed %s", names(bole))
	}
	if bole.num("total") != areas["Bole"].(float64) {
		t.Fatalf("the Bole count (%v) should be what ticking it shows (%v)", areas["Bole"], bole.num("total"))
	}
	// The counts stay put while the guest ticks boxes.
	if counts(bole, "areas")["Piassa"] != areas["Piassa"] {
		t.Fatalf("counts changed after filtering: %v", counts(bole, "areas"))
	}
	both := search("&area=bole&area=PIASSA")
	if both.num("total") != areas["Bole"].(float64)+areas["Piassa"].(float64) {
		t.Fatalf("two neighbourhoods should show both: %s", names(both))
	}

	near := search("&max_center_km=1")
	if !strings.Contains(names(near), "Meskel Square Palace Hotel") || strings.Contains(names(near), "Bole Garden Guesthouse") {
		t.Fatalf("within 1 km of the centre listed %s", names(near))
	}
	for _, km := range []string{"1", "3", "5"} {
		if got := search("&max_center_km=" + km).num("total"); centre[km].(float64) != got {
			t.Fatalf("the %s km count (%v) should be what ticking it shows (%v)", km, centre[km], got)
		}
	}
	if !strings.Contains(names(search("&max_center_km=5")), "Bole Garden Guesthouse") {
		t.Fatalf("Bole is within 5 km of the centre")
	}

	for _, bad := range []string{"abc", "-1", "0", "NaN", "1000"} {
		if r := c.do("GET", searchPath("&max_center_km="+bad), nil); r.status != 400 {
			t.Errorf("max_center_km=%s should be refused, got %d", bad, r.status)
		}
	}
}
