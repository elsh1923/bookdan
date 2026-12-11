package api

import (
	"context"
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// A room is sold as one of up to four options: room only or with breakfast, each with free cancellation or non-refundable.
// The hotel sets, per room type, what breakfast adds per night and how much cheaper the non-refundable option is.

const (
	mealRoomOnly  = "room_only"
	mealBreakfast = "breakfast"
	codeOptionOff = "OPTION_UNAVAILABLE"
)

type rateOption struct {
	Meal       string
	Refundable bool
}

func (o rateOption) valid() bool { return o.Meal == mealRoomOnly || o.Meal == mealBreakfast }

// roomOffer is what a room type offers besides the plain room.
type roomOffer struct {
	breakfast *int64 // santim per room per night
	nrBPS     *int   // discount for no refund, in basis points
}

func (s *Server) roomOffer(ctx context.Context, q interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}, roomTypeID string) (roomOffer, error) {
	var o roomOffer
	err := q.QueryRow(ctx, `SELECT breakfast_santim, nonrefundable_bps FROM room_types WHERE id = $1`, roomTypeID).Scan(&o.breakfast, &o.nrBPS)
	if err == pgx.ErrNoRows || isBadUUID(err) {
		return o, errNotFound
	}
	return o, err
}

// night prices one night of the room under an option. The base price is the night's rate (with any boost).
func (o roomOffer) night(base int64, opt rateOption) (int64, error) {
	if !opt.valid() {
		return 0, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "meal must be room_only or breakfast")
	}
	price := base
	if !opt.Refundable {
		if o.nrBPS == nil {
			return 0, fail(http.StatusConflict, codeOptionOff, "This room is not offered as non-refundable")
		}
		price = (base*int64(10000-*o.nrBPS) + 5000) / 10000
	}
	if opt.Meal == mealBreakfast {
		if o.breakfast == nil {
			return 0, fail(http.StatusConflict, codeOptionOff, "Breakfast is not offered with this room")
		}
		price += *o.breakfast
	}
	return price, nil
}

// roomOption is one way to book a room, as shown on the hotel page. Price is per night (the average over the stay when nights cost
// different amounts); Stay is the exact price of one room for the whole stay, every night priced on its own (before boosts, coupons,
// the service charge and VAT).
type roomOption struct {
	Meal       string `json:"meal"`
	Refundable bool   `json:"refundable"`
	Price      int64  `json:"price_santim"`
	Stay       int64  `json:"stay_santim"`
}

// stayOptions lists the options of a room for a stay whose nights have the given base rates (one per night, in order).
func (o roomOffer) stayOptions(nights []int64) []roomOption {
	out := []roomOption{}
	for _, opt := range []rateOption{{mealRoomOnly, true}, {mealRoomOnly, false}, {mealBreakfast, true}, {mealBreakfast, false}} {
		var sum int64
		ok := len(nights) > 0
		for _, base := range nights {
			p, err := o.night(base, opt)
			if err != nil {
				ok = false
				break
			}
			sum += p
		}
		if ok {
			out = append(out, roomOption{opt.Meal, opt.Refundable, averageNight(sum, len(nights)), sum})
		}
	}
	return out
}

func sumOf(xs []int64) int64 {
	var s int64
	for _, x := range xs {
		s += x
	}
	return s
}

// averageNight is sum / nights in whole santim, rounded half up (amounts are never negative).
func averageNight(sum int64, nights int) int64 {
	if nights <= 0 {
		return 0
	}
	n := int64(nights)
	return (sum + n/2) / n
}

// ratesVary reports whether the nights of a stay do not all cost the same.
func ratesVary(nights []int64) bool {
	for _, n := range nights[min(1, len(nights)):] {
		if n != nights[0] {
			return true
		}
	}
	return false
}
