package api

import (
	"context"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// An unpaid hold keeps rooms away from every other guest for 15 minutes, so one account may have only a few at once: without a limit it
// could keep a hotel looking sold out for nothing, hold after hold. A guest who changes their mind releases a hold instead of waiting it out.

// checkHoldLimit refuses another hold when the guest already has maxUnpaidHolds running ones. It locks the guest's own row until the
// transaction ends, so two holds asked for at the same moment are counted one after the other. A hold whose time is up does not count,
// whether or not the sweeper has closed it yet.
func checkHoldLimit(ctx context.Context, tx pgx.Tx, userID string) error {
	if _, err := tx.Exec(ctx, `SELECT 1 FROM users WHERE id = $1 FOR NO KEY UPDATE`, userID); err != nil {
		return err
	}
	var running int
	if err := tx.QueryRow(ctx, `SELECT count(*)::int FROM bookings WHERE user_id = $1 AND status = 'HELD' AND hold_expires_at > now()`, userID).Scan(&running); err != nil {
		return err
	}
	if running >= maxUnpaidHolds {
		return fail(http.StatusConflict, codeHoldLimit, "You already have 2 unpaid bookings on hold. Pay for one or release it, then try again.")
	}
	return nil
}

// releaseHold lets a guest give up their own unpaid hold: the rooms can be booked again at once. The booking ends as EXPIRED, exactly
// like a hold that timed out, so a payment that still arrives for it is refunded in the same way. Asking again is harmless. A booking
// that has been paid, or requested as pay-at-hotel, is not a hold any more and is refused here: it is cancelled, with its refund rules.
func (s *Server) releaseHold(w http.ResponseWriter, r *http.Request) error {
	id, uid, ctx := chi.URLParam(r, "id"), claimsFrom(r).Sub, r.Context()
	// A payment made a moment ago may not have been reported yet: ask the provider before giving the rooms away.
	s.settleChapaPending(ctx, id, uid)
	err := s.tx(ctx, func(tx pgx.Tx) error {
		var status, roomType string
		var in, out time.Time
		var rooms int
		err := tx.QueryRow(ctx, `SELECT status, room_type_id, check_in, check_out, rooms FROM bookings WHERE id = $1 AND user_id = $2 FOR UPDATE`, id, uid).
			Scan(&status, &roomType, &in, &out, &rooms)
		if err == pgx.ErrNoRows || isBadUUID(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		if status == "EXPIRED" {
			return nil // already released, or it timed out first: the rooms are free
		}
		if status != "HELD" {
			return fail(http.StatusConflict, codeInvalidState, "This booking is no longer an unpaid hold")
		}
		if err := actor(ctx, tx, "guest:"+uid, "guest released the hold"); err != nil {
			return err
		}
		// cancelled_at marks a hold the guest gave up (a hold that had already run out just expired). cancelled_by stays empty: nothing
		// that was booked is being cancelled, so it is not counted as a cancellation.
		if _, err := tx.Exec(ctx, `UPDATE bookings SET status = 'EXPIRED', cancelled_at = CASE WHEN hold_expires_at > now() THEN now() END WHERE id = $1`, id); err != nil {
			return err
		}
		return releaseRooms(ctx, tx, roomType, pgDate(in), pgDate(out), rooms)
	})
	if err != nil {
		return err
	}
	b, err := s.loadBooking(ctx, s.pool, id, uid)
	if err != nil {
		return err
	}
	b.Meta = httpx.NowMeta()
	respond(w, http.StatusOK, b)
	return nil
}
