package api

import (
	"testing"
	"time"
)

func TestNoShowOpensFourHoursAfterCheckInTimeButNotBefore1800AndAtTheLatestWhenTheDayEnds(t *testing.T) {
	// Addis Ababa is UTC+3 all year, so Addis 18:00 on the 10th is 15:00 UTC on the 10th.
	addis := func(day int, hhmm string) time.Time {
		at, err := time.Parse("2006-01-02 15:04", "2027-03-"+map[int]string{10: "10", 11: "11"}[day]+" "+hhmm)
		if err != nil {
			t.Fatal(err)
		}
		return at.Add(-3 * time.Hour)
	}
	for _, c := range []struct {
		name, checkInTime string
		want              time.Time
	}{
		{"the usual 14:00 is the 18:00 floor", "14:00", addis(10, "18:00")},
		{"a 12:00 check-in is lifted to the floor", "12:00", addis(10, "18:00")},
		{"an early check-in is lifted to the floor", "06:00", addis(10, "18:00")},
		{"15:30 opens at 19:30", "15:30", addis(10, "19:30")},
		{"20:00 opens at 24:00, the end of the day", "20:00", addis(11, "00:00")},
		{"22:00 is capped at the end of the day", "22:00", addis(11, "00:00")},
		{"an unreadable time is read as 14:00", "nonsense", addis(10, "18:00")},
		{"an empty time is read as 14:00", "", addis(10, "18:00")},
	} {
		if got := noShowOpensAt("2027-03-10", c.checkInTime); !got.Equal(c.want) {
			t.Errorf("%s: opens at %v, want %v", c.name, got, c.want)
		}
	}
	if got := noShowOpensAt("not a date", "14:00"); !got.IsZero() {
		t.Errorf("an unreadable date gives the zero time (so a no-show is never refused for it): %v", got)
	}
}
