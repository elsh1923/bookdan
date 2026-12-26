package api

import (
	"fmt"
	"net/http"

	"github.com/bookdan/backend/internal/httpx"
)

// Bookings open this many days ahead. (Base prices no longer expire: this is how far ahead BOOKADDIS sells, not how long a price lasts.)
const maxAdvanceDays = 365

// What a guest is told when a stay or a party is outside the limits.
var (
	stayLengthMessage = fmt.Sprintf("A stay is between 1 and %d nights", maxNights)
	partySizeMessage  = fmt.Sprintf("Choose 1 to %d rooms and up to %d guests", maxRooms, maxGuests)
	horizonMessage    = fmt.Sprintf("Bookings open up to %d days ahead", maxAdvanceDays)
)

// searchStay reads the stay for a search. The dates are optional: with none, hotels come back with a "from" price for tonight and no
// claim about rooms (datesKnown is false). Dates that are given must be today or later (Addis Ababa time) and within maxAdvanceDays.
func (s *Server) searchStay(r *http.Request) (checkIn, checkOut string, guests, rooms int, datesKnown bool, err error) {
	q := r.URL.Query()
	today := s.addisToday()
	if q.Get("check_in") == "" && q.Get("check_out") == "" {
		guests, rooms = atoiDefault(q.Get("guests"), 1), atoiDefault(q.Get("rooms"), 1)
		if guests < 1 || guests > maxGuests || rooms < 1 || rooms > maxRooms {
			return "", "", 0, 0, false, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, partySizeMessage)
		}
		return today, addDaysISO(today, 1), guests, rooms, false, nil
	}
	checkIn, checkOut, guests, rooms, err = s.stay(r)
	if err != nil {
		return "", "", 0, 0, false, err
	}
	if checkIn < today {
		return "", "", 0, 0, false, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Check-in cannot be in the past")
	}
	if nightsBetween(today, checkIn) > maxAdvanceDays {
		return "", "", 0, 0, false, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, horizonMessage)
	}
	return checkIn, checkOut, guests, rooms, true, nil
}
