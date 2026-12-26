package api

import (
	"os"
	"strings"
	"testing"
)

func TestNeighbourhoodIsTheKnownPlaceNamedInTheHotelsAreaText(t *testing.T) {
	for area, want := range map[string]string{
		"Bole":                  "Bole",
		"  bole  ":              "Bole",
		"Bole Medhanialem":      "Bole",
		"Near Bole, behind KFC": "Bole",
		"ቦሌ ሩዋንዳ":               "Bole",
		"Piazza":                "Piassa",
		"Around arat kilo":      "Arat Kilo",
		"CMC, off Bole road":    "CMC",      // the one named first
		"Boleyard":              "Boleyard", // only whole words count
		"Lake Tana shore":       "Lake Tana shore",
		"Kirkos":                "Kirkos",
	} {
		if got := neighbourhood(area); got != want {
			t.Errorf("neighbourhood(%q) = %q, want %q", area, got, want)
		}
	}
}

func TestEveryLaunchCityHasACentre(t *testing.T) {
	for _, city := range []string{"Addis Ababa", "addis abeba", "Hawassa", "Awassa", "Bahir Dar", "Adama", "Gondar", "Lalibela", "Bishoftu"} {
		if _, _, ok := cityCentre(city); !ok {
			t.Errorf("no centre for %q", city)
		}
	}
	if _, _, ok := cityCentre("Nowhere"); ok {
		t.Error("a city we do not know has no centre")
	}
}

// Hotels type their area freely; the three forms that ask for it offer the names the neighbourhood filter gathers hotels under.
func TestHotelFormsSuggestTheNeighbourhoodNames(t *testing.T) {
	var quoted []string
	for _, group := range areaAliases {
		quoted = append(quoted, "'"+group[0]+"'")
	}
	list := "var AREAS = [" + strings.Join(quoted, ", ") + "];"
	for _, file := range []string{"hotelui/app.js", "adminui/app.js"} {
		src, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, want := range []string{list, "list: 'area-names'", "id: 'area-names'"} {
			if !strings.Contains(string(src), want) {
				t.Errorf("%s: missing %q", file, want)
			}
		}
	}
	page, err := os.ReadFile("applyui/index.html")
	if err != nil {
		t.Fatal(err)
	}
	for _, group := range areaAliases {
		if want := `<option value="` + group[0] + `">`; !strings.Contains(string(page), want) {
			t.Errorf("applyui/index.html: missing %q", want)
		}
	}
	if !strings.Contains(string(page), `list="area-names"`) || !strings.Contains(string(page), `<datalist id="area-names">`) {
		t.Error("applyui/index.html: the area field offers no list")
	}
}
