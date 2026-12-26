package api

import (
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// placeAliases are the same city or area written in English and in Amharic (and other common spellings), so a guest who types
// "ቦሌ" finds the hotels a partner listed under "Bole", and "Awassa" finds Hawassa. The first spelling is the usual English one,
// the first Amharic spelling is the one shown to Amharic readers. Keep in step with PLACE_ALIASES in the apps
// (frontend/packages/domain/src/placeAliases.ts).
var placeAliases = slices.Concat(cityAliases, areaAliases)

var cityAliases = [][]string{
	{"Addis Ababa", "Addis Abeba", "አዲስ አበባ"},
	{"Hawassa", "Awassa", "Awasa", "ሀዋሳ", "ሐዋሳ", "ሃዋሳ", "አዋሳ"},
	{"Bahir Dar", "Bahirdar", "Bahar Dar", "ባህር ዳር", "ባሕር ዳር", "ባህርዳር", "ባሕርዳር"},
	{"Adama", "Nazret", "Nazareth", "አዳማ", "ናዝሬት"},
	{"Gondar", "Gonder", "ጎንደር"},
	{"Bishoftu", "Debre Zeit", "Debre Zeyit", "ቢሾፍቱ", "ደብረ ዘይት"},
	{"Mekelle", "Mekele", "Makelle", "መቀሌ", "መቐለ"},
	{"Lalibela", "ላሊበላ"},
	{"Dire Dawa", "ድሬ ዳዋ", "ድሬዳዋ"},
	{"Arba Minch", "አርባ ምንጭ"},
	{"Jimma", "ጅማ"},
	{"Axum", "Aksum", "አክሱም"},
	{"Harar", "ሐረር", "ሀረር"},
	{"Dessie", "Dese", "ደሴ"},
}

// Areas of Addis Ababa. They are also the names the neighbourhood filter gathers hotels under (places.go).
var areaAliases = [][]string{
	{"Bole", "ቦሌ"},
	{"Piassa", "Piazza", "Piasa", "ፒያሳ", "ፒያሣ"},
	{"Kazanchis", "Kasanchis", "ካዛንቺስ"},
	{"Sarbet", "ሳርቤት"},
	{"Megenagna", "መገናኛ"},
	{"Arat Kilo", "አራት ኪሎ"},
	{"Merkato", "Mercato", "መርካቶ"},
	{"CMC", "ሲኤምሲ"},
	{"Gerji", "ገርጂ"},
}

// minAliasRunes: a single letter would pull in half the table, so the words must be at least this long before aliases are added.
const minAliasRunes = 2

// searchTerms is what the guest's words (lower case) are matched against: the words themselves and, for every place whose spelling
// contains them, that place's other spellings. Lower case, without repeats, the words first.
func searchTerms(needle string) []string {
	out := []string{needle}
	if needle == "" || utf8.RuneCountInString(needle) < minAliasRunes {
		return out
	}
	seen := map[string]bool{needle: true}
	for _, group := range placeAliases {
		hit := false
		for _, a := range group {
			hit = hit || strings.Contains(strings.ToLower(a), needle)
		}
		if !hit {
			continue
		}
		for _, a := range group {
			if a = strings.ToLower(a); !seen[a] {
				seen[a] = true
				out = append(out, a)
			}
		}
	}
	return out
}

// likePatterns turns search terms into LIKE patterns: '%term%' (contains) or 'term%' (starts with), special characters escaped.
func likePatterns(terms []string, contains bool) []string {
	out := make([]string, len(terms))
	for i, t := range terms {
		out[i] = likeEscape(t) + "%"
		if contains {
			out[i] = "%" + out[i]
		}
	}
	return out
}

// aliasGroup is the place a name is a spelling of (nil when it is none).
func aliasGroup(name string) []string {
	name = strings.ToLower(strings.TrimSpace(name))
	for _, group := range placeAliases {
		for _, a := range group {
			if strings.ToLower(a) == name {
				return group
			}
		}
	}
	return nil
}

// aliasKey is the same for every spelling of a place, so a suggestion list shows each place once.
func aliasKey(name string) string {
	if g := aliasGroup(name); g != nil {
		return strings.ToLower(g[0])
	}
	return strings.ToLower(strings.TrimSpace(name))
}

// amharicName is the Amharic spelling of a place written in English ("" when it has none).
func amharicName(name string) string {
	for _, a := range aliasGroup(name) {
		if isEthiopic(a) {
			return a
		}
	}
	return ""
}

func isEthiopic(s string) bool {
	for _, r := range s {
		if unicode.Is(unicode.Ethiopic, r) {
			return true
		}
	}
	return false
}
