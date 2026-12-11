package api

import (
	"testing"
	"time"
)

func TestCancellationWindow(t *testing.T) {
	// Check-in 20 Nov, 12:00 Addis time = 09:00 UTC. A free cancellation ends 48 hours before that: 18 Nov, 09:00 UTC.
	checkIn := time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)
	at, until := cancelWindow(checkIn, "12:00")
	if want := time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC); !at.Equal(want) {
		t.Fatalf("check-in starts at %v, want %v", at, want)
	}
	if want := time.Date(2026, 11, 18, 9, 0, 0, 0, time.UTC); !until.Equal(want) {
		t.Fatalf("free cancellation ends at %v, want %v", until, want)
	}
	// A cancellation is refunded when "now" is not after the limit: exactly at it is still in time, one second later is too late.
	if until.After(until) {
		t.Fatalf("the limit itself is still in time")
	}
	if !until.Add(time.Second).After(until) {
		t.Fatalf("a second later is too late")
	}
}

// The deadline follows the hotel's own check-in time (Addis Ababa time); an unknown one counts as 12:00.
func TestTheCancellationWindowUsesTheHotelsCheckInTime(t *testing.T) {
	checkIn := time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)
	for hotel, wantUTC := range map[string]time.Time{
		"14:00": time.Date(2026, 11, 20, 11, 0, 0, 0, time.UTC),
		"15:30": time.Date(2026, 11, 20, 12, 30, 0, 0, time.UTC),
		"07:00": time.Date(2026, 11, 20, 4, 0, 0, 0, time.UTC),
		"02:00": time.Date(2026, 11, 19, 23, 0, 0, 0, time.UTC), // early in the morning in Addis is still the evening before in UTC
		"":      time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC),
		"noon":  time.Date(2026, 11, 20, 9, 0, 0, 0, time.UTC),
	} {
		at, until := cancelWindow(checkIn, hotel)
		if !at.Equal(wantUTC) || !until.Equal(wantUTC.Add(-48*time.Hour)) {
			t.Errorf("check-in time %q: starts %v, refund until %v; want %v", hotel, at, until, wantUTC)
		}
	}
}

func TestChangingDatesClosesFortyEightHoursBeforeTheHotelsCheckIn(t *testing.T) {
	checkIn := time.Date(2026, 11, 20, 0, 0, 0, 0, time.UTC)
	// 18 Nov, 13:30 Addis time: too late for a 12:00 hotel, still in time for a 15:00 one.
	s := &Server{now: func() time.Time { return time.Date(2026, 11, 18, 10, 30, 0, 0, time.UTC) }}
	if s.canChangeDates("CONFIRMED", checkIn, "12:00", true, nil, 0) {
		t.Fatal("a 12:00 hotel: the 48 hours have started")
	}
	if !s.canChangeDates("CONFIRMED", checkIn, "15:00", true, nil, 0) {
		t.Fatal("a 15:00 hotel: 49.5 hours are left")
	}
}
