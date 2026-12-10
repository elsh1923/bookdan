package api

import (
	"context"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// Calendar pricing (migration 00046): besides its base price, which never expires, a room type can have a weekend price, named seasons
// and a price for any single date. room_night_rates in the database picks each night's price (day price, then season, then weekend, then
// base) for search, the hotel page, other dates, quotes, holds and date changes alike. These endpoints let platform admins (/v1/admin)
// and hotel owners (/v1/partner, their own hotels only, through canManage) set them. Every change is written to audit_log. Bookings and
// quotes keep the prices they were made with.

const (
	minNightSantim = 10000       // 100 ETB, the same bounds as the base price
	maxNightSantim = 100_000_000 // 1,000,000 ETB
	maxSeasonDays  = 366
	codeOverlap    = "SEASON_OVERLAP"
)

func validNightPrice(v int64) bool { return v >= minNightSantim && v <= maxNightSantim && v%100 == 0 }

func errNightPrice() error {
	return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "The price must be between 100 and 1,000,000 ETB, in whole birr")
}

// pricingRoom checks that the caller may manage the hotel and that the room type is the hotel's, and returns both ids.
func (s *Server) pricingRoom(r *http.Request) (string, string, error) {
	id, room := chi.URLParam(r, "id"), chi.URLParam(r, "room")
	if err := s.canManage(r, id); err != nil {
		return "", "", err
	}
	var exists bool
	if err := s.pool.QueryRow(r.Context(), `SELECT EXISTS (SELECT 1 FROM room_types WHERE id = $1 AND property_id = $2)`, room, id).Scan(&exists); err != nil {
		if isBadUUID(err) {
			return "", "", errNotFound
		}
		return "", "", err
	}
	if !exists {
		return "", "", errNotFound
	}
	return id, room, nil
}

// ---- weekend price

// adminSetWeekendRate sets (or, with price_santim null, clears) the weekend price of a room type and which nights are the weekend
// (0 = Sunday … 6 = Saturday; Friday and Saturday when not given). The weekday is that of the night's date in Addis Ababa.
func (s *Server) adminSetWeekendRate(w http.ResponseWriter, r *http.Request) error {
	id, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	var in struct {
		PriceSantim *int64 `json:"price_santim"`
		Days        []int  `json:"days"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	if in.PriceSantim != nil && !validNightPrice(*in.PriceSantim) {
		return errNightPrice()
	}
	days, err := weekendDays(in.Days)
	if err != nil {
		return err
	}
	err = s.tx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `UPDATE room_types SET weekend_price_santim = $2, weekend_days = $3 WHERE id = $1`, room, in.PriceSantim, days); err != nil {
			return err
		}
		return s.adminAudit(r, tx, "admin_weekend_rate_set", id, map[string]any{"room_type_id": room, "price_santim": in.PriceSantim, "days": days})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

// weekendDays checks and sorts the weekend days; none given means Friday and Saturday.
func weekendDays(in []int) ([]int16, error) {
	if len(in) == 0 {
		return []int16{5, 6}, nil
	}
	seen := map[int]bool{}
	out := []int16{}
	for _, d := range in {
		if d < 0 || d > 6 {
			return nil, fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Weekend days are 0 (Sunday) to 6 (Saturday)")
		}
		if !seen[d] {
			seen[d] = true
			out = append(out, int16(d))
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i] < out[j] })
	return out, nil
}

// ---- seasons

type seasonOut struct {
	ID          string `json:"id"`
	Label       string `json:"label"`
	PriceSantim int64  `json:"price_santim"`
	StartsOn    string `json:"starts_on"`
	EndsOn      string `json:"ends_on"` // the last night of the season (included)
}

func (s *Server) roomSeasons(ctx context.Context, room string, endingFrom string) ([]seasonOut, error) {
	rows, err := s.pool.Query(ctx, `SELECT id, label, nightly_price_santim, starts_on, ends_on FROM seasonal_rates
		WHERE room_type_id = $1 AND ends_on >= $2::date ORDER BY starts_on`, room, endingFrom)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []seasonOut{}
	for rows.Next() {
		var o seasonOut
		var from, to time.Time
		if err := rows.Scan(&o.ID, &o.Label, &o.PriceSantim, &from, &to); err != nil {
			return nil, err
		}
		o.StartsOn, o.EndsOn = pgDate(from), pgDate(to)
		out = append(out, o)
	}
	return out, rows.Err()
}

// adminSeasons lists a room type's seasons that have not ended yet, earliest first.
func (s *Server) adminSeasons(w http.ResponseWriter, r *http.Request) error {
	_, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	items, err := s.roomSeasons(r.Context(), room, s.addisToday())
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, struct {
		httpx.Meta
		Items []seasonOut `json:"items"`
	}{httpx.NowMeta(), items})
	return nil
}

// adminAddSeason adds a named season. Seasons of one room type may not overlap: the database refuses it, and the caller gets a 409 that
// names the season in the way.
func (s *Server) adminAddSeason(w http.ResponseWriter, r *http.Request) error {
	id, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	var in struct {
		Label       string `json:"label"`
		PriceSantim int64  `json:"price_santim"`
		StartsOn    string `json:"starts_on"`
		EndsOn      string `json:"ends_on"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	in.Label = strings.TrimSpace(in.Label)
	bad := func(msg string) error { return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, msg) }
	switch {
	case in.Label == "" || len([]rune(in.Label)) > 60:
		return bad("Give the season a name of up to 60 characters, for example Timkat")
	case !validNightPrice(in.PriceSantim):
		return errNightPrice()
	case !isDate(in.StartsOn) || !isDate(in.EndsOn):
		return bad("starts_on and ends_on must be dates (YYYY-MM-DD)")
	case in.EndsOn < in.StartsOn:
		return bad("The season must end on or after the day it starts")
	case in.EndsOn < s.addisToday():
		return bad("That season is already over")
	case nightsBetween(in.StartsOn, in.EndsOn)+1 > maxSeasonDays:
		return bad("A season can be at most 366 nights long")
	}
	var out seasonOut
	err = s.tx(r.Context(), func(tx pgx.Tx) error {
		// Find the clash first so the message can name it; the exclusion constraint still guards against a race.
		var clash string
		var cFrom, cTo time.Time
		err := tx.QueryRow(r.Context(), `SELECT label, starts_on, ends_on FROM seasonal_rates WHERE room_type_id = $1
			AND daterange(starts_on, ends_on, '[]') && daterange($2::date, $3::date, '[]') ORDER BY starts_on LIMIT 1`, room, in.StartsOn, in.EndsOn).Scan(&clash, &cFrom, &cTo)
		if err == nil {
			return overlapErr(clash, pgDate(cFrom), pgDate(cTo))
		}
		if err != pgx.ErrNoRows {
			return err
		}
		if err := tx.QueryRow(r.Context(), `INSERT INTO seasonal_rates (room_type_id, label, nightly_price_santim, starts_on, ends_on)
			VALUES ($1, $2, $3, $4::date, $5::date) RETURNING id`, room, in.Label, in.PriceSantim, in.StartsOn, in.EndsOn).Scan(&out.ID); err != nil {
			return err
		}
		out.Label, out.PriceSantim, out.StartsOn, out.EndsOn = in.Label, in.PriceSantim, in.StartsOn, in.EndsOn
		return s.adminAudit(r, tx, "admin_season_added", id, map[string]any{"room_type_id": room, "season_id": out.ID, "label": in.Label,
			"price_santim": in.PriceSantim, "starts_on": in.StartsOn, "ends_on": in.EndsOn})
	})
	if isExclusion(err) {
		return overlapErr("", "", "")
	}
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, struct {
		httpx.Meta
		seasonOut
	}{httpx.NowMeta(), out})
	return nil
}

func overlapErr(label, from, to string) error {
	if label == "" {
		return fail(http.StatusConflict, codeOverlap, "These dates overlap another season of this room. Change the dates or remove the other season first.")
	}
	return fail(http.StatusConflict, codeOverlap, "These dates overlap the season \""+label+"\" ("+from+" to "+to+"). Change the dates or remove that season first.")
}

// isExclusion reports a PostgreSQL exclusion-constraint violation (two seasons of one room on the same night).
func isExclusion(err error) bool {
	for e := err; e != nil; {
		if p, ok := e.(interface{ SQLState() string }); ok {
			return p.SQLState() == "23P01"
		}
		u, ok := e.(interface{ Unwrap() error })
		if !ok {
			return false
		}
		e = u.Unwrap()
	}
	return false
}

// adminDeleteSeason removes a season; its nights go back to the weekend or base price.
func (s *Server) adminDeleteSeason(w http.ResponseWriter, r *http.Request) error {
	id, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	season := chi.URLParam(r, "seasonId")
	err = s.tx(r.Context(), func(tx pgx.Tx) error {
		var label string
		err := tx.QueryRow(r.Context(), `DELETE FROM seasonal_rates WHERE id = $1 AND room_type_id = $2 RETURNING label`, season, room).Scan(&label)
		if err == pgx.ErrNoRows || isBadUUID(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		return s.adminAudit(r, tx, "admin_season_removed", id, map[string]any{"room_type_id": room, "season_id": season, "label": label})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

// ---- one date

// adminSetDayRate sets the exact price of one night (today or later) of a room type; it wins over seasons, weekends and the base price.
func (s *Server) adminSetDayRate(w http.ResponseWriter, r *http.Request) error {
	id, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	night, err := s.overrideDate(r)
	if err != nil {
		return err
	}
	var in struct {
		PriceSantim int64 `json:"price_santim"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	if !validNightPrice(in.PriceSantim) {
		return errNightPrice()
	}
	err = s.tx(r.Context(), func(tx pgx.Tx) error {
		if _, err := tx.Exec(r.Context(), `INSERT INTO day_rate_overrides (room_type_id, night, nightly_price_santim) VALUES ($1, $2::date, $3)
			ON CONFLICT (room_type_id, night) DO UPDATE SET nightly_price_santim = EXCLUDED.nightly_price_santim, created_at = now()`, room, night, in.PriceSantim); err != nil {
			return err
		}
		return s.adminAudit(r, tx, "admin_day_price_set", id, map[string]any{"room_type_id": room, "night": night, "price_santim": in.PriceSantim})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

// adminClearDayRate removes the price set for one night; the night goes back to its season, weekend or base price.
func (s *Server) adminClearDayRate(w http.ResponseWriter, r *http.Request) error {
	id, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	night := chi.URLParam(r, "date")
	if !isDate(night) {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "The date must be YYYY-MM-DD")
	}
	err = s.tx(r.Context(), func(tx pgx.Tx) error {
		tag, err := tx.Exec(r.Context(), `DELETE FROM day_rate_overrides WHERE room_type_id = $1 AND night = $2::date`, room, night)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return errNotFound
		}
		return s.adminAudit(r, tx, "admin_day_price_cleared", id, map[string]any{"room_type_id": room, "night": night})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

// overrideDate reads the {date} of a day-price route: a real date, not in the past, at most five years ahead.
func (s *Server) overrideDate(r *http.Request) (string, error) {
	night := chi.URLParam(r, "date")
	if !isDate(night) {
		return "", fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "The date must be YYYY-MM-DD")
	}
	today := s.addisToday()
	if night < today {
		return "", fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "That date has already passed")
	}
	if nightsBetween(today, night) > 5*366 {
		return "", fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "A day price can be set at most five years ahead")
	}
	return night, nil
}

// ---- the calendar

type calendarNight struct {
	Date        string  `json:"date"`
	Weekday     int     `json:"weekday"`      // 0 = Sunday … 6 = Saturday
	PriceSantim *int64  `json:"price_santim"` // null when the room has no price that night (no base price yet)
	Source      *string `json:"source"`       // base | weekend | season | override
	SeasonID    *string `json:"season_id"`
	SeasonLabel *string `json:"season_label"`
	// Override is the price set for this exact date, if any (it is also PriceSantim then).
	Override *int64 `json:"override_santim"`
}

// adminPricingCalendar shows the price of one room type on each night from ?from= (default today) for ?days= nights (30 to 60, default
// 42), where each price comes from, and the room's base and weekend prices, seasons and day prices, so the portals can draw the month.
func (s *Server) adminPricingCalendar(w http.ResponseWriter, r *http.Request) error {
	_, room, err := s.pricingRoom(r)
	if err != nil {
		return err
	}
	q := r.URL.Query()
	from := q.Get("from")
	if from == "" {
		from = s.addisToday()
	}
	if !isDate(from) {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "from must be a date (YYYY-MM-DD)")
	}
	days := 42
	if v := q.Get("days"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 30 || n > 60 {
			return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "days must be between 30 and 60")
		}
		days = n
	}
	start, _ := time.Parse("2006-01-02", from)
	to := pgDate(start.AddDate(0, 0, days))
	ctx := r.Context()

	var out struct {
		httpx.Meta
		RoomTypeID   string          `json:"room_type_id"`
		RoomName     string          `json:"room_name"`
		From         string          `json:"from"`
		Days         int             `json:"days"`
		Today        string          `json:"today"`
		Currency     string          `json:"currency"`
		BasePrice    *int64          `json:"base_price_santim"`
		WeekendPrice *int64          `json:"weekend_price_santim"`
		WeekendDays  []int16         `json:"weekend_days"`
		Nights       []calendarNight `json:"nights"`
		Seasons      []seasonOut     `json:"seasons"`
	}
	out.Meta, out.RoomTypeID, out.From, out.Days, out.Today, out.Currency = httpx.NowMeta(), room, from, days, s.addisToday(), "ETB"
	if err := s.pool.QueryRow(ctx, `SELECT rt.name, rt.weekend_price_santim, rt.weekend_days,
		(SELECT nightly_price_santim FROM rate_plans WHERE room_type_id = rt.id AND $2::date BETWEEN valid_from AND valid_to ORDER BY valid_from DESC LIMIT 1),
		coalesce((SELECT currency FROM rate_plans WHERE room_type_id = rt.id ORDER BY valid_from DESC LIMIT 1), 'ETB')
		FROM room_types rt WHERE rt.id = $1`, room, s.addisToday()).Scan(&out.RoomName, &out.WeekendPrice, &out.WeekendDays, &out.BasePrice, &out.Currency); err != nil {
		return err
	}
	rows, err := s.pool.Query(ctx, `SELECT r.night, extract(dow FROM r.night)::int, r.price_santim, r.source, r.season_id::text, r.season_label, o.nightly_price_santim
		FROM room_night_rates($1, $2::date, $3::date) r
		LEFT JOIN day_rate_overrides o ON o.room_type_id = $1 AND o.night = r.night
		ORDER BY r.night`, room, from, to)
	if err != nil {
		return err
	}
	defer rows.Close()
	out.Nights = []calendarNight{}
	for rows.Next() {
		var n calendarNight
		var night time.Time
		if err := rows.Scan(&night, &n.Weekday, &n.PriceSantim, &n.Source, &n.SeasonID, &n.SeasonLabel, &n.Override); err != nil {
			return err
		}
		n.Date = pgDate(night)
		out.Nights = append(out.Nights, n)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	rows.Close()
	if out.Seasons, err = s.roomSeasons(ctx, room, s.addisToday()); err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// boostedRateSQL is a night's calendar rate r.price_santim (from room_night_rates) with the hotel's holiday boosts (rate_boosts) added,
// rounded half up to the santim exactly as priceStay does it in Go, so search, the hotel page and other dates show what a quote charges.
// The query must name the room type rt and the night's rate r.
const boostedRateSQL = `((r.price_santim * (10000 + COALESCE((SELECT sum(b.percent_bp) FROM rate_boosts b WHERE b.property_id = rt.property_id AND r.night BETWEEN b.starts_on AND b.ends_on), 0)) + 5000) / 10000)`
