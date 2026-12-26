package api

import (
	"net/http"
	"strings"
	"time"

	"github.com/bookdan/backend/internal/httpx"
)

// GET /v1/admin/bookings: a read-only lookup of bookings for the admin portal (support, finance and super admins).
// It exists to answer "what happened to booking BD-...?" without opening the database. It changes nothing and shows no full ID number:
// a guest's ID is only ever given as its type and last characters (id_last4), the same masked form a hotel's inbox shows. The full number
// stays encrypted and can be revealed only by the hotel's own reveal action, which is logged.
// A booking that is only held (the guest has not paid or asked the hotel yet) is not listed, as in a hotel's inbox.

type adminBookingOut struct {
	ID           string  `json:"id"`
	Reference    string  `json:"reference"`
	Status       string  `json:"status"`
	PropertyID   string  `json:"property_id"`
	PropertyName string  `json:"property_name"`
	RoomName     string  `json:"room_name"`
	GuestName    string  `json:"guest_name"`
	Contact      string  `json:"contact"`
	GuestPhone   string  `json:"guest_phone"`
	IDType       string  `json:"id_type"`
	IDLast4      string  `json:"id_last4"`
	IDPurged     bool    `json:"id_purged"`
	CheckIn      string  `json:"check_in"`
	CheckOut     string  `json:"check_out"`
	Nights       int     `json:"nights"`
	Guests       int     `json:"guests"`
	Rooms        int     `json:"rooms"`
	Total        int64   `json:"total_santim"`
	Currency     string  `json:"currency"`
	PayMethod    *string `json:"payment_method"`
	PaidAt       *string `json:"paid_at"`
	CheckedInAt  *string `json:"checked_in_at"`
	CreatedAt    string  `json:"created_at"`
	Messages     int     `json:"messages"` // how many the guest and the hotel wrote
}

func (s *Server) adminBookings(w http.ResponseWriter, r *http.Request) error {
	// The role middleware lets hotel owners through for the routes they may use on their own hotel; this list is the platform's, so owners are turned away here.
	if err := requireAdmin(r); err != nil {
		return err
	}
	q := r.URL.Query()
	limit := 50
	if q.Get("limit") != "" {
		n, err := pageLimit(r, 100)
		if err != nil {
			return err
		}
		limit = n
	}
	propertyID := strings.TrimSpace(q.Get("property_id"))
	if propertyID != "" && !uuidRE.MatchString(propertyID) {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "property_id is not valid")
	}
	after, afterID, err := decodeCursor(q.Get("cursor"))
	if err != nil {
		return err
	}
	text := strings.TrimSpace(q.Get("q"))
	if len(text) > 100 {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "q is at most 100 characters")
	}
	word := likeEscape(text)
	// A phone number is typed with spaces, dashes and brackets; compare only its digits (and a leading +) when it has enough of them to be one.
	digits := strings.Map(func(r rune) rune {
		if (r >= '0' && r <= '9') || r == '+' {
			return r
		}
		return -1
	}, text)
	if len(strings.TrimPrefix(digits, "+")) < 4 {
		digits = ""
	}
	digits = likeEscape(digits)

	rows, err := s.pool.Query(r.Context(), `
		SELECT b.id, b.code, b.status, p.id, p.name, rt.name, coalesce(nullif(b.guest_name, ''), g.full_name), g.contact, coalesce(b.guest_phone, ''),
		       g.id_type, g.id_last4, g.purged_at IS NOT NULL, b.check_in, b.check_out, b.guests, b.rooms, b.total_santim, b.currency,
		       b.payment_method, b.paid_at, b.checked_in_at, b.created_at,
		       (SELECT count(*)::int FROM booking_messages m WHERE m.booking_id = b.id)
		FROM bookings b JOIN booking_guests g ON g.booking_id = b.id JOIN room_types rt ON rt.id = b.room_type_id JOIN properties p ON p.id = b.property_id
		WHERE b.status <> 'HELD'
		  AND ($1::uuid IS NULL OR b.property_id = $1::uuid)
		  AND ($2 = '' OR b.code ILIKE '%' || $2 || '%' OR b.guest_name ILIKE '%' || $2 || '%' OR g.full_name ILIKE '%' || $2 || '%'
		       OR g.contact ILIKE '%' || $2 || '%' OR b.guest_phone ILIKE '%' || $2 || '%'
		       OR ($3 <> '' AND (regexp_replace(g.contact, '[^0-9+]', '', 'g') LIKE '%' || $3 || '%' OR regexp_replace(coalesce(b.guest_phone, ''), '[^0-9+]', '', 'g') LIKE '%' || $3 || '%')))
		  AND ($4::timestamptz IS NULL OR (b.created_at, b.id) < ($4::timestamptz, $5::uuid))
		ORDER BY b.created_at DESC, b.id DESC LIMIT $6`,
		nilIfEmpty(propertyID), word, digits, after, nilIfEmpty(afterID), limit+1)
	if err != nil {
		return err
	}
	defer rows.Close()
	items := []adminBookingOut{}
	created := []time.Time{}
	for rows.Next() {
		var b adminBookingOut
		var in, out, at time.Time
		var paid, checkedIn *time.Time
		if err := rows.Scan(&b.ID, &b.Reference, &b.Status, &b.PropertyID, &b.PropertyName, &b.RoomName, &b.GuestName, &b.Contact, &b.GuestPhone,
			&b.IDType, &b.IDLast4, &b.IDPurged, &in, &out, &b.Guests, &b.Rooms, &b.Total, &b.Currency, &b.PayMethod, &paid, &checkedIn, &at, &b.Messages); err != nil {
			return err
		}
		b.CheckIn, b.CheckOut = pgDate(in), pgDate(out)
		b.Nights = nightsBetween(b.CheckIn, b.CheckOut)
		b.CreatedAt = at.UTC().Format(time.RFC3339)
		if paid != nil {
			t := paid.UTC().Format(time.RFC3339)
			b.PaidAt = &t
		}
		if checkedIn != nil {
			t := checkedIn.UTC().Format(time.RFC3339)
			b.CheckedInAt = &t
		}
		items, created = append(items, b), append(created, at)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	var next *string
	if len(items) > limit {
		items, created = items[:limit], created[:limit]
		c := encodeCursor(created[limit-1], items[limit-1].ID)
		next = &c
	}
	respond(w, http.StatusOK, struct {
		httpx.Meta
		Items      []adminBookingOut `json:"items"`
		NextCursor *string           `json:"next_cursor"`
	}{httpx.NowMeta(), items, next})
	return nil
}
