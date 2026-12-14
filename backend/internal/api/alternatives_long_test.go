package api

import (
	"fmt"
	"math/rand"
	"reflect"
	"sort"
	"testing"
)

// everyWindow is the plain way of finding the suggestions: list every candidate stay, sort them by preference, then keep the first few.
// findWindows must give the same answer without doing all that work.
func everyWindow(h hotelStock, req, length, todayIdx, guests, rooms int) []string {
	type c struct{ from, to, dist int }
	var all []c
	for n := length - 1; n >= 1; n-- {
		for st := req; st+n <= req+length; st++ {
			all = append(all, c{st, st + n, abs(st - req)})
		}
	}
	for d := -altShiftDays; d <= altShiftDays; d++ {
		if d != 0 {
			all = append(all, c{req + d, req + d + length, abs(d)})
		}
	}
	sort.SliceStable(all, func(i, j int) bool {
		a, b := all[i], all[j]
		if la, lb := a.to-a.from, b.to-b.from; la != lb {
			return la > lb
		}
		if a.dist != b.dist {
			return a.dist < b.dist
		}
		return a.from < b.from
	})
	var kept []windowCand
	var out []string
	for _, w := range all {
		price, _, ok := h.windowPrice(w.from, w.to, guests, rooms)
		if !ok || w.from < max(todayIdx, 0) || len(kept) == altPerHotel || containedInAny(w.from, w.to, kept) {
			continue
		}
		kept = append(kept, windowCand{from: w.from, to: w.to})
		out = append(out, fmt.Sprintf("%s %s %d", dayAt(w.from, h.base), dayAt(w.to, h.base), price))
	}
	return out
}

func found(ws []altWindow) []string {
	var out []string
	for _, w := range ws {
		out = append(out, fmt.Sprintf("%s %s %d", w.CheckIn, w.CheckOut, w.FromPrice))
	}
	return out
}

func randomHotel(r *rand.Rand, days int, soldOut float64) hotelStock {
	h := hotelStock{base: testBase}
	for range 1 + r.Intn(3) {
		rt := roomStock{capacity: 1 + r.Intn(4), days: make([]dayStock, days)}
		for i := range rt.days {
			free := 1 + r.Intn(4)
			if r.Float64() < soldOut {
				free = 0
			}
			rt.days[i] = dayStock{free: free, price: int64(100 * (1 + r.Intn(50))), cur: "ETB", ok: r.Float64() > soldOut/4}
		}
		h.rooms = append(h.rooms, rt)
	}
	return h
}

func TestSuggestionsAreTheSameAsListingEveryStay(t *testing.T) {
	r := rand.New(rand.NewSource(1))
	for i := range 2000 {
		length := 1 + r.Intn(12)
		h := randomHotel(r, length+2*altShiftDays, []float64{0.02, 0.15, 0.5}[r.Intn(3)])
		today, guests, rooms := r.Intn(6)-2, 1+r.Intn(8), 1+r.Intn(3)
		want := everyWindow(h, altShiftDays, length, today, guests, rooms)
		if got := found(findWindows(h, altShiftDays, length, today, guests, rooms)); !reflect.DeepEqual(got, want) {
			t.Fatalf("case %d (length %d, today %d, %d guests, %d rooms):\n got %v\nwant %v", i, length, today, guests, rooms, got, want)
		}
	}
}

// A year-long request against a hotel with scattered sold-out nights: 66,000 possible shorter stays per hotel, 40 hotels per search.
func TestSuggestionsForAYearLongStayAreQuick(t *testing.T) {
	r := rand.New(rand.NewSource(2))
	h := randomHotel(r, 365+2*altShiftDays, 0.3)
	for range 40 {
		ws := findWindows(h, altShiftDays, 365, 0, 2, 1)
		for _, w := range ws {
			if w.Nights < 1 || w.Nights > 365 {
				t.Fatalf("nights: %+v", w)
			}
		}
	}
}
