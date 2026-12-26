package api

import (
	"context"
	"log/slog"
	"time"

	"github.com/jackc/pgx/v5"
)

// Two messages nobody asks for: the day before check-in the guest is reminded of their stay, and after check-out they are asked how it
// was. They go out like every other guest message (app notification, and email to guests who signed in with an address), once per stay,
// and only in the daytime in Addis Ababa. The sweeper calls this, so with several servers only one of them sends.

const (
	nudgeFromHour  = 10 // Addis Ababa time
	nudgeUntilHour = 20
	nudgeBatch     = 100 // per pass; the next pass, 20 seconds later, takes the rest
	// How long after check-out a guest is still asked for a review: enough to catch up after a server was down, not so long that the first
	// release writes to everyone who ever stayed.
	reviewAskDays = 3
)

// A booking made today gets no reminder: the guest has only just been told it is confirmed.
const arrivalsDue = `INSERT INTO guest_nudges (booking_id, kind, for_date)
	SELECT b.id, 'arrival_reminder', b.check_in FROM bookings b
	WHERE b.status = 'CONFIRMED' AND b.check_in = $1::date + 1 AND b.created_at < $2
	  AND NOT EXISTS (SELECT 1 FROM guest_nudges n WHERE n.booking_id = b.id AND n.kind = 'arrival_reminder' AND n.for_date = b.check_in)
	LIMIT $3
	ON CONFLICT DO NOTHING RETURNING booking_id`

// Someone who booked for another person did not stay, so they are not asked; nor is a guest who already wrote a review.
const reviewsDue = `INSERT INTO guest_nudges (booking_id, kind, for_date)
	SELECT b.id, 'review_request', b.check_out FROM bookings b
	WHERE b.status IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED') AND b.check_out >= $1::date - $2::int AND b.check_out < $1::date AND NOT b.booked_for_other
	  AND NOT EXISTS (SELECT 1 FROM reviews r WHERE r.booking_id = b.id)
	  AND NOT EXISTS (SELECT 1 FROM guest_nudges n WHERE n.booking_id = b.id AND n.kind = 'review_request' AND n.for_date = b.check_out)
	LIMIT $3
	ON CONFLICT DO NOTHING RETURNING booking_id`

// isNudgeHour says whether now is in the daytime in Addis Ababa, when messages nobody asked for may go out.
func isNudgeHour(now time.Time) bool {
	hour := now.UTC().Add(3 * time.Hour).Hour()
	return hour >= nudgeFromHour && hour < nudgeUntilHour
}

// SendGuestReminders sends whatever is due at the moment now.
func (s *Server) SendGuestReminders(ctx context.Context, now time.Time) {
	if !isNudgeHour(now) {
		return
	}
	local := now.UTC().Add(3 * time.Hour)
	today := local.Format("2006-01-02")
	midnight := local.Truncate(24 * time.Hour).Add(-3 * time.Hour) // the start of today in Addis Ababa
	s.nudge(ctx, "arrival_reminder", arrivalsDue, today, midnight, nudgeBatch)
	s.nudge(ctx, "review_request", reviewsDue, today, reviewAskDays, nudgeBatch)
}

// nudge records the bookings a message is due for and then sends it to each.
func (s *Server) nudge(ctx context.Context, kind, due string, args ...any) {
	rows, err := s.pool.Query(ctx, due, args...)
	if err != nil {
		slog.Error("finding guests to message failed", "kind", kind, "err", err)
		return
	}
	ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
	if err != nil {
		slog.Error("recording guests to message failed", "kind", kind, "err", err)
		return
	}
	for _, id := range ids {
		s.notifyGuest(ctx, id, kind)
	}
}
