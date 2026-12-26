package api

import (
	"context"
	"log/slog"
	"net/http"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// A guest who hearted a hotel is told when it gets cheaper: once a day, in the daytime, the cheapest bookable night of the next 30 days
// is compared with what it was when they hearted it (or at the last notice). 10% lower sends one app notification, at most once a week
// for each hotel. It is advertising, not news about a booking, so it has its own Android channel and a switch to turn it off.

// The cheapest night with a room left, priced as the search prices it (before taxes), of every hotel somebody hearted.
const cheapestNights = `
	SELECT rt.property_id, min(` + boostedRateSQL + `)::bigint AS price
	FROM room_types rt
	CROSS JOIN LATERAL room_night_rates(rt.id, $1::date, $1::date + 30) r
	LEFT JOIN inventory i ON i.room_type_id = rt.id AND i.night = r.night
	WHERE rt.property_id IN (SELECT property_id FROM saved_properties) AND r.price_santim IS NOT NULL
	  AND coalesce(i.capacity - i.held - i.booked, rt.total_rooms) > 0
	GROUP BY rt.property_id`

// The first look at a hearted hotel only remembers its price. Rows to tell are those 10% under it, whose guest wants these notices and
// has a phone to get them on; the price told is remembered, so it is not told again.
const priceDrops = `
	WITH cheapest AS (` + cheapestNights + `),
	first_look AS (
		UPDATE saved_properties s SET seen_price_santim = c.price FROM cheapest c
		WHERE s.property_id = c.property_id AND s.seen_price_santim IS NULL
	)
	UPDATE saved_properties s SET seen_price_santim = c.price, notified_at = $2
	FROM cheapest c, properties p, users u
	WHERE s.property_id = c.property_id AND p.id = s.property_id AND p.status = 'active' AND u.id = s.user_id AND u.price_alerts
	  AND c.price * 10 <= s.seen_price_santim * 9
	  AND (s.notified_at IS NULL OR s.notified_at <= $2::timestamptz - interval '7 days')
	  AND EXISTS (SELECT 1 FROM devices d WHERE d.user_id = s.user_id AND d.app = 'guest' AND d.push_token IS NOT NULL AND d.revoked_at IS NULL)
	RETURNING s.user_id::text, s.property_id::text, p.name, c.price`

// SendPriceAlerts sends the price-drop notices due at the moment now. The sweeper calls it once a day.
func (s *Server) SendPriceAlerts(ctx context.Context, now time.Time) {
	if !isNudgeHour(now) {
		return
	}
	type drop struct {
		user, property, hotel string
		price                 int64
	}
	rows, err := s.pool.Query(ctx, priceDrops, now.UTC().Add(3*time.Hour).Format("2006-01-02"), now)
	if err != nil {
		slog.Error("finding price drops failed", "err", err)
		return
	}
	drops, err := pgx.CollectRows(rows, func(r pgx.CollectableRow) (d drop, err error) {
		return d, r.Scan(&d.user, &d.property, &d.hotel, &d.price)
	})
	if err != nil {
		slog.Error("recording price drops failed", "err", err)
		return
	}
	for _, d := range drops {
		rows, err := s.pool.Query(ctx, `SELECT push_token FROM devices WHERE user_id = $1 AND app = 'guest' AND push_token IS NOT NULL AND revoked_at IS NULL`, d.user)
		if err != nil {
			slog.Error("price drop: phones", "err", err)
			continue
		}
		tokens, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			slog.Error("price drop: phones", "err", err)
			continue
		}
		s.push(ctx, tokens, "Price drop", d.hotel+" is now from "+formatETB(d.price)+" a night.",
			map[string]string{"type": "price_drop", "property_id": d.property, "channel": "price_alerts"})
	}
}

// priceAlerts reads the guest's switch.
func (s *Server) priceAlerts(w http.ResponseWriter, r *http.Request) error {
	var enabled bool
	if err := s.pool.QueryRow(r.Context(), `SELECT price_alerts FROM users WHERE id = $1`, claimsFrom(r).Sub).Scan(&enabled); err != nil {
		return err
	}
	respondPriceAlerts(w, enabled)
	return nil
}

// setPriceAlerts turns the notices on or off.
func (s *Server) setPriceAlerts(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Enabled *bool `json:"enabled"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	if in.Enabled == nil {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Say whether the notices are on or off")
	}
	if _, err := s.pool.Exec(r.Context(), `UPDATE users SET price_alerts = $2 WHERE id = $1`, claimsFrom(r).Sub, *in.Enabled); err != nil {
		return err
	}
	respondPriceAlerts(w, *in.Enabled)
	return nil
}

func respondPriceAlerts(w http.ResponseWriter, enabled bool) {
	respond(w, http.StatusOK, struct {
		httpx.Meta
		Enabled bool `json:"enabled"`
	}{httpx.NowMeta(), enabled})
}
