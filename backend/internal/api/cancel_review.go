package api

import (
	"context"
	"log/slog"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// Cancellation rules (decided by the owner):
//   - before the hotel has answered, the guest can cancel and gets everything back;
//   - once the hotel has confirmed, a full refund until 48 hours before check-in (the hotel's own check-in time), nothing after that;
//   - a guest the hotel has not checked in yet can still cancel after check-in time, until the check-in window closes (06:00 on the check-out day);
//     with no refund, because the refund stops 48 hours before check-in. Once the hotel has checked the guest in, or the stay is over, there is no cancel;
//   - a booking paid at the hotel has no deposit, so there is nothing to refund.
const (
	freeCancelBeforeCheckIn = 48 * time.Hour
	defaultCheckInTime      = "12:00" // Addis Ababa time, when a hotel's own check-in time is unknown
)

// cancelWindow returns the moment check-in starts (UTC) at the hotel's check-in time ("HH:MM" Addis Ababa time, properties.check_in_time) and
// the last moment a cancellation is still refunded. The checkout, the booking screen and the refund itself all use this one moment.
func cancelWindow(checkIn time.Time, hotelCheckIn string) (checkInAt, fullRefundUntil time.Time) {
	at, err := time.Parse("15:04", hotelCheckIn)
	if err != nil {
		at, _ = time.Parse("15:04", defaultCheckInTime)
	}
	checkInAt = time.Date(checkIn.Year(), checkIn.Month(), checkIn.Day(), at.Hour(), at.Minute(), 0, 0, time.UTC).Add(-3 * time.Hour)
	return checkInAt, checkInAt.Add(-freeCancelBeforeCheckIn)
}

// cancelDeadline is the last moment a guest who has not been checked in can still cancel: 06:00 Addis Ababa time on the check-out date, the same moment
// the hotel's check-in window closes.
func cancelDeadline(checkOut time.Time) time.Time {
	return time.Date(checkOut.Year(), checkOut.Month(), checkOut.Day(), 6, 0, 0, 0, time.UTC).Add(-3 * time.Hour)
}

// unbookRooms gives back rooms that were already confirmed (booked), as opposed to held.
func unbookRooms(ctx context.Context, tx pgx.Tx, roomTypeID, in, out string, rooms int) error {
	_, err := tx.Exec(ctx, `UPDATE inventory SET booked = booked - $4
		WHERE room_type_id = $1 AND night >= $2::date AND night < $3::date`, roomTypeID, in, out, rooms)
	return err
}

func (s *Server) cancelBooking(w http.ResponseWriter, r *http.Request) error {
	id, uid, ctx := chi.URLParam(r, "id"), claimsFrom(r).Sub, r.Context()
	err := s.tx(ctx, func(tx pgx.Tx) error {
		var status, roomType, cur, hotelCheckIn string
		var in, out time.Time
		var rooms int
		var refundable bool
		err := tx.QueryRow(ctx, `SELECT b.status, b.room_type_id, b.check_in, b.check_out, b.rooms, b.currency, b.refundable, coalesce(to_char(p.check_in_time, 'HH24:MI'), '')
			FROM bookings b JOIN properties p ON p.id = b.property_id WHERE b.id = $1 AND b.user_id = $2 FOR UPDATE OF b`, id, uid).
			Scan(&status, &roomType, &in, &out, &rooms, &cur, &refundable, &hotelCheckIn)
		if err == pgx.ErrNoRows || isBadUUID(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if status != "PAID_AWAITING_HOTEL" && status != "CONFIRMED" && status != "NEEDS_RELOCATION" {
			return fail(http.StatusConflict, codeInvalidState, "This booking cannot be cancelled")
		}
		now := s.now()
		_, until := cancelWindow(in, hotelCheckIn)
		// A guest whose hotel cannot host them may always cancel, and is refunded in full. Otherwise cancelling stays possible until the guest is
		// checked in (a CHECKED_IN booking is not in the list above) or the check-in window has closed.
		if status != "NEEDS_RELOCATION" && !now.Before(cancelDeadline(out)) {
			return fail(http.StatusConflict, codeCancelTooLate, "The stay is over, so the booking can no longer be cancelled here. Contact the hotel.")
		}

		// How much comes back: everything while the hotel has not answered; after it confirmed, everything until 48 hours before check-in.
		var payID string
		var paid int64
		rf, err := lockRefundable(ctx, tx, id)
		hasPayment := err == nil
		if err != nil && err != pgx.ErrNoRows {
			return err
		}
		if hasPayment {
			payID, paid = rf.PaymentID, rf.Left // partial refunds already made are not refunded twice
		}
		var refund int64
		// Non-refundable: nothing back once the hotel has confirmed (before that the hotel has not accepted anything yet).
		if hasPayment && (status == "PAID_AWAITING_HOTEL" || status == "NEEDS_RELOCATION" || (refundable && !now.After(until))) {
			refund = paid
		}

		if err := actor(ctx, tx, "guest:"+uid, "guest cancelled"); err != nil {
			return err
		}
		if err := abandonDateChange(ctx, tx, id, "the booking was cancelled"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, `UPDATE bookings SET status = 'CANCELLED_REFUNDED', refund_santim = $2, cancelled_at = now(), cancelled_by = 'guest', hotel_deadline_at = NULL WHERE id = $1`, id, refund); err != nil {
			return err
		}
		if status == "NEEDS_RELOCATION" {
			if _, err := tx.Exec(ctx, `INSERT INTO support_messages (ticket_id, from_staff, author, body)
				SELECT id, false, 'guest', 'I cancelled the booking.' FROM support_tickets WHERE booking_id = $1 AND kind = 'relocation' AND status <> 'closed'`, id); err != nil {
				return err
			}
			if _, err := tx.Exec(ctx, `UPDATE support_tickets SET status = 'closed', closed_at = now(), closed_by = 'guest', outcome = 'relocation_cancelled', updated_at = now()
				WHERE booking_id = $1 AND kind = 'relocation' AND status <> 'closed'`, id); err != nil {
				return err
			}
		}
		ci, co := pgDate(in), pgDate(out)
		if status == "CONFIRMED" || status == "NEEDS_RELOCATION" {
			err = unbookRooms(ctx, tx, roomType, ci, co, rooms)
		} else {
			err = releaseRooms(ctx, tx, roomType, ci, co, rooms)
		}
		if err != nil {
			return err
		}
		if refund == 0 {
			return nil // late cancellation (or pay at hotel): the hotel keeps what it was owed, no money moves
		}
		if status == "PAID_AWAITING_HOTEL" {
			return accrueRefund(ctx, tx, id, payID, cur, refund)
		}
		return reverseConfirmedAndOweRefund(ctx, tx, id, payID, cur, refund)
	})
	if err != nil {
		return err
	}
	s.alertHotelOfCancellation(ctx, id)
	s.emailGuest(ctx, id, "cancelled")
	s.runRefunds(ctx)
	b, err := s.loadBooking(ctx, s.pool, id, uid)
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, b)
	return nil
}

// reverseConfirmedAndOweRefund undoes what accepting the booking recorded (the hotel's share and our commission) and records that
// the guest is owed their money, as one balanced ledger transaction. It reverses the exact amounts that were booked.
func reverseConfirmedAndOweRefund(ctx context.Context, tx pgx.Tx, bookingID, paymentID, currency string, refund int64) error {
	// Refunding only what is left of a payment that was partly refunded before reverses only that share of the hotel's money.
	var paid int64 // everything paid online on this booking (a date change to dearer dates adds a second payment)
	if err := tx.QueryRow(ctx, `SELECT coalesce(sum(amount_santim), 0)::bigint FROM payments WHERE booking_id = $1 AND status = 'succeeded'`, bookingID).Scan(&paid); err != nil {
		return err
	}
	if refund > 0 && refund < paid {
		return reverseShareOfConfirmed(ctx, tx, bookingID, paymentID, currency, "refund of what is left: the hotel's share is reduced in proportion and the refund is owed", refund, paid)
	}
	rows, err := tx.Query(ctx, `SELECT e.account_code, e.amount_santim FROM ledger_entries e JOIN ledger_transactions t ON t.id = e.transaction_id
		WHERE t.booking_id = $1 AND t.kind = 'booking_confirmed'`, bookingID)
	if err != nil {
		return err
	}
	var entries []entry
	for rows.Next() {
		var e entry
		if err := rows.Scan(&e.account, &e.santim); err != nil {
			rows.Close()
			return err
		}
		e.santim = -e.santim
		entries = append(entries, e)
	}
	rows.Close()
	if len(entries) == 0 {
		return accrueRefund(ctx, tx, bookingID, paymentID, currency, refund)
	}
	entries = append(entries, entry{"guest_deposits_held", refund}, entry{"refunds_payable", -refund})
	return ledger(ctx, tx, bookingID, paymentID, "refund", "guest cancelled: the hotel's share is reversed and the refund is owed", currency, entries...)
}

// alertHotelOfCancellation tells the hotel's phones. Failure is logged, never returned.
func (s *Server) alertHotelOfCancellation(ctx context.Context, bookingID string) {
	q, err := s.loadRequest(ctx, bookingID)
	if err != nil {
		slog.Error("alert hotel of cancellation", "err", err)
		return
	}
	// Whoever would have been alerted to the request is told it is gone (owners too, if the request had reached them).
	var escalated bool
	_ = s.pool.QueryRow(ctx, `SELECT hotel_escalated_at IS NOT NULL FROM bookings WHERE id = $1`, bookingID).Scan(&escalated)
	wave := firstWave(q.people, q.mode)
	if escalated {
		wave = append(wave, escalationWave(q.people)...)
	}
	wave = unmuted(wave, kindChanges)
	if len(wave) > 0 {
		s.push(ctx, tokensOf(wave), "Booking cancelled", q.guest+" · "+q.code+" was cancelled by the guest", s.alertData(q, "booking_cancelled"))
	}
}

// ---- reviews

type reviewOut struct {
	Rating int    `json:"rating"`
	Text   string `json:"text"`
	// Reply is what the hotel answered, if it did.
	Reply *replyOut `json:"hotel_reply"`
	// Photos are the guest's own, with whether each is waiting, shown or not accepted.
	Photos []myReviewPhoto `json:"photos"`
}

// submitReview saves a guest's review of a finished stay: only the guest of that booking, only once the check-out date has come,
// one review per booking.
func (s *Server) submitReview(w http.ResponseWriter, r *http.Request) error {
	id, uid, ctx := chi.URLParam(r, "id"), claimsFrom(r).Sub, r.Context()
	var in struct {
		Rating int    `json:"rating"`
		Text   string `json:"text"`
		// Optional sub-ratings, 1 to 5 each (0 or left out = not given).
		Cleanliness int `json:"cleanliness"`
		Location    int `json:"location"`
		Staff       int `json:"staff"`
		Value       int `json:"value"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	text := strings.TrimSpace(in.Text)
	if in.Rating < 1 || in.Rating > 5 || len(text) > 1000 {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Give 1 to 5 stars and at most 1000 characters of text")
	}
	for _, sub := range []int{in.Cleanliness, in.Location, in.Staff, in.Value} {
		if sub < 0 || sub > 5 {
			return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Sub-ratings are 1 to 5 stars")
		}
	}
	err := s.tx(ctx, func(tx pgx.Tx) error {
		var status, property string
		var out time.Time
		err := tx.QueryRow(ctx, `SELECT status, property_id, check_out FROM bookings WHERE id = $1 AND user_id = $2 FOR UPDATE`, id, uid).Scan(&status, &property, &out)
		if err == pgx.ErrNoRows || isBadUUID(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if (status != "CONFIRMED" && status != "CHECKED_IN" && status != "COMPLETED") || pgDate(out) > s.addisToday() {
			return fail(http.StatusConflict, codeReviewNotReady, "You can review a stay after check-out")
		}
		tag, err := tx.Exec(ctx, `INSERT INTO reviews (booking_id, property_id, user_id, rating, text, rating_cleanliness, rating_location, rating_staff, rating_value)
			VALUES ($1, $2, $3, $4, $5, NULLIF($6, 0), NULLIF($7, 0), NULLIF($8, 0), NULLIF($9, 0)) ON CONFLICT (booking_id) DO NOTHING`,
			id, property, uid, in.Rating, text, in.Cleanliness, in.Location, in.Staff, in.Value)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return fail(http.StatusConflict, codeAlreadyReviewed, "You already reviewed this stay")
		}
		return nil
	})
	if err != nil {
		return err
	}
	s.alertHotelOfReview(ctx, id, in.Rating)
	b, err := s.loadBooking(ctx, s.pool, id, uid)
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, b)
	return nil
}
