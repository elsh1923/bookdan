package api

import (
	"testing"
	"time"
)

// pricedRoom builds one room type whose nights cost different amounts (weekend, season or day prices): prices[i] is night i, every
// night free and sellable.
func pricedRoom(capacity int, prices ...int64) roomStock {
	days := make([]dayStock, len(prices))
	for i, p := range prices {
		days[i] = dayStock{free: 1, price: p, cur: "ETB", ok: true}
	}
	return roomStock{capacity: capacity, days: days}
}

func TestWindowPriceIsTheAverageNightWhenRatesVary(t *testing.T) {
	// Thursday 2,000, Friday and Saturday 3,000 (weekend price), Sunday 2,000.
	h := hotel(pricedRoom(2, 2000, 3000, 3000, 2000))
	cases := []struct {
		name     string
		from, to int
		want     int64
	}{
		{"one night is that night's price", 1, 2, 3000},
		{"every night the same is that price", 1, 3, 3000},
		{"a weekend night and a weekday night", 0, 2, 2500},
		// (2000 + 3000 + 3000) / 3 = 2666.67: rounded, not the first night's price and not the dearest night's.
		{"three nights with a weekend", 0, 3, 2667},
		{"the whole stay", 0, 4, 2500},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			got, cur, ok := h.windowPrice(c.from, c.to, 2, 1)
			if !ok || got != c.want || cur != "ETB" {
				t.Fatalf("windowPrice(%d, %d) = %d %q %v, want %d ETB", c.from, c.to, got, cur, ok, c.want)
			}
		})
	}
}

func TestWindowPriceRoundsHalfUpLikeTheSearch(t *testing.T) {
	// A season price that ends mid-stay: 1,000 then 1,001 is 1,000.5 a night, shown as 1,001 (as averageNight does for the room card).
	h := hotel(pricedRoom(2, 1000, 1001))
	if got, _, _ := h.windowPrice(0, 2, 2, 1); got != 1001 || got != averageNight(2001, 2) {
		t.Fatalf("got %d, want 1001", got)
	}
	// Just below half rounds down: (1000 + 1000 + 1001) / 3 = 1000.33.
	h = hotel(pricedRoom(2, 1000, 1000, 1001))
	if got, _, _ := h.windowPrice(0, 3, 2, 1); got != 1000 {
		t.Fatalf("got %d, want 1000", got)
	}
}

func TestWindowPriceComparesRoomsByTheirAverageNotTheirFirstNight(t *testing.T) {
	// The first room is cheap on the first night but has a day-price override after it; the second costs the same every night.
	h := hotel(
		pricedRoom(2, 1000, 5000, 5000), // average 3,667
		pricedRoom(2, 2500, 2500, 2500), // average 2,500
	)
	if got, _, _ := h.windowPrice(0, 3, 2, 1); got != 2500 {
		t.Fatalf("the cheapest room over the whole window sets the price: got %d, want 2500", got)
	}
	// On the first night alone the first room is the cheaper one.
	if got, _, _ := h.windowPrice(0, 1, 2, 1); got != 1000 {
		t.Fatalf("got %d, want 1000", got)
	}
}

func TestWindowPriceOnlyCountsRoomsThatFitAndCanBeSold(t *testing.T) {
	small := pricedRoom(2, 1000, 1000)
	family := pricedRoom(4, 2000, 4000)
	if got, _, ok := hotel(small, family).windowPrice(0, 2, 3, 1); !ok || got != 3000 {
		t.Fatalf("three guests only fit the family room (average 3,000): got %d %v", got, ok)
	}
	noRate := pricedRoom(4, 2000, 4000)
	noRate.days[1].ok = false
	if _, _, ok := hotel(small, noRate).windowPrice(0, 2, 3, 1); ok {
		t.Fatalf("a night without a rate cannot be sold, whatever the other nights cost")
	}
	if _, _, ok := hotel(family).windowPrice(0, 3, 2, 1); ok {
		t.Fatalf("a window past the known nights cannot be priced")
	}
	if _, _, ok := hotel(family).windowPrice(1, 1, 2, 1); ok {
		t.Fatalf("an empty window cannot be priced")
	}
}

func TestOtherDatesShowTheAverageNightWhenRatesVary(t *testing.T) {
	// Days 0..6, the requested stay is days 2..4 (two nights) and day 3 is sold out, so only other windows can be offered.
	// Weekend prices on days 0 and 4, so the two-night stays a day or two away mix a weekend night and a weekday night.
	r := pricedRoom(2, 3000, 2000, 2000, 2000, 3000, 2000, 2000)
	r.days[3].free = 0
	got := findWindows(hotel(r), 2, 2, 0, 2, 1)
	if len(got) == 0 {
		t.Fatal("expected suggestions")
	}
	mixed := 0
	for _, w := range got {
		from := int(parseDay(t, w.CheckIn).Sub(testBase).Hours() / 24)
		var nights []int64
		for i := from; i < from+w.Nights; i++ {
			nights = append(nights, r.days[i].price)
		}
		if ratesVary(nights) {
			mixed++
		}
		if want := averageNight(sumOf(nights), w.Nights); w.FromPrice != want {
			t.Fatalf("%s→%s: from_price %d, want the average night %d", w.CheckIn, w.CheckOut, w.FromPrice, want)
		}
	}
	if mixed == 0 {
		t.Fatalf("expected a suggestion whose nights cost different amounts: %v", dates(got))
	}
}

func parseDay(t *testing.T, s string) time.Time {
	t.Helper()
	d, err := time.Parse(time.DateOnly, s)
	if err != nil {
		t.Fatal(err)
	}
	return d
}
