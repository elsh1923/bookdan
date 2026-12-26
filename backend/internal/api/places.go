package api

import (
	"strings"
	"unicode"
)

// cityCentres is the point "distance from the centre" is measured from, for each city we expect hotels in, keyed by aliasKey.
// Approximate: check a city's point before launching hotels there. A hotel in a city not listed here has no centre distance,
// so the distance filter leaves it out.
var cityCentres = map[string][2]float64{
	"addis ababa": {9.0108, 38.7613}, // Meskel Square
	"adama":       {8.5414, 39.2689},
	"arba minch":  {6.0333, 37.5500},
	"axum":        {14.1210, 38.7234},
	"bahir dar":   {11.5936, 37.3906},
	"bishoftu":    {8.7523, 38.9785},
	"dessie":      {11.1333, 39.6333},
	"dire dawa":   {9.5931, 41.8661},
	"gondar":      {12.6030, 37.4667},
	"harar":       {9.3120, 42.1180},
	"hawassa":     {7.0504, 38.4763},
	"jimma":       {7.6739, 36.8344},
	"lalibela":    {12.0319, 39.0473},
	"mekelle":     {13.4967, 39.4767},
}

func cityCentre(city string) (lat, lng float64, ok bool) {
	p, ok := cityCentres[aliasKey(city)]
	return p[0], p[1], ok
}

// words is a name as lower-case words between single spaces, with a space at each end, so whole words can be looked for.
func words(s string) string {
	f := strings.FieldsFunc(strings.ToLower(s), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && !unicode.IsMark(r) })
	return " " + strings.Join(f, " ") + " "
}

// neighbourhood is the place a hotel's area text names ("Bole Medhanialem" is Bole; the first one named wins). Hotels type their
// area freely, so this keeps one neighbourhood from showing up as several filters. An area naming no known place stands as written.
func neighbourhood(area string) string {
	text := words(area)
	name, at := strings.Join(strings.Fields(area), " "), len(text)
	for _, group := range areaAliases {
		for _, a := range group {
			if i := strings.Index(text, words(a)); i >= 0 && i < at {
				name, at = group[0], i
			}
		}
	}
	return name
}
