package api

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// The chat of a booking: the guest and the hotel's staff write to each other once the hotel has accepted, until a few days after check-out.
// Nobody else can read it, except BOOKADDIS support when there is a complaint (each read is recorded). A notification names who wrote,
// never what, so nothing private shows on a lock screen.

const (
	maxChatLetters   = 500
	maxChatPerSide   = 100              // one side cannot flood a booking
	chatDaysAfter    = 3                // days after check-out on which it can still be written in (a forgotten charger)
	chatRepeatWithin = 10 * time.Second // the same words again this soon are a double tap or a retry
	codeChatClosed   = "CHAT_CLOSED"
	codeChatFull     = "CHAT_FULL"
	deletedWords     = "[deleted]"
)

type chatMessage struct {
	FromHotel bool   `json:"from_hotel"`
	Body      string `json:"body"`
	CreatedAt string `json:"created_at"`
}

type chatOut struct {
	httpx.Meta
	CanSend  bool          `json:"can_send"`
	Messages []chatMessage `json:"messages"`
}

// chatOpen says whether a booking in this state can be written in today. Relocations and disputes go through BOOKADDIS support.
func (s *Server) chatOpen(status string, checkOut time.Time) bool {
	switch status {
	case "CONFIRMED", "CHECKED_IN", "COMPLETED":
		return s.addisToday() <= addDaysISO(pgDate(checkOut), chatDaysAfter)
	}
	return false
}

// chatBooking finds the booking the signed-in person may chat about: a guest's own, or one at a hotel they work for. Anything else is not found.
func (s *Server) chatBooking(r *http.Request, asHotel bool) (string, error) {
	ctx, id, uid := r.Context(), chi.URLParam(r, "id"), claimsFrom(r).Sub
	var found string
	var err error
	if asHotel {
		hotels, _, herr := s.staffHotels(ctx, uid)
		if herr != nil {
			return "", herr
		}
		err = s.pool.QueryRow(ctx, `SELECT id::text FROM bookings WHERE id = $1 AND property_id = ANY($2::uuid[]) AND status <> 'HELD'`, id, hotels).Scan(&found)
	} else {
		err = s.pool.QueryRow(ctx, `SELECT id::text FROM bookings WHERE id = $1 AND user_id = $2`, id, uid).Scan(&found)
	}
	if err == pgx.ErrNoRows || isBadUUID(err) {
		return "", errNotFound
	}
	return found, err
}

// readChat returns a booking's messages, oldest first, and the id of the last one.
func (s *Server) readChat(ctx context.Context, bookingID string) (chatOut, int64, error) {
	out := chatOut{Meta: httpx.NowMeta(), Messages: []chatMessage{}}
	var status string
	var checkOut time.Time
	if err := s.pool.QueryRow(ctx, `SELECT status, check_out FROM bookings WHERE id = $1`, bookingID).Scan(&status, &checkOut); err != nil {
		return out, 0, err
	}
	out.CanSend = s.chatOpen(status, checkOut)
	rows, err := s.pool.Query(ctx, `SELECT id, from_hotel, body, created_at FROM booking_messages WHERE booking_id = $1 ORDER BY id`, bookingID)
	if err != nil {
		return out, 0, err
	}
	defer rows.Close()
	var last int64
	for rows.Next() {
		var m chatMessage
		var at time.Time
		if err := rows.Scan(&last, &m.FromHotel, &m.Body, &at); err != nil {
			return out, 0, err
		}
		m.CreatedAt = at.UTC().Format(time.RFC3339)
		out.Messages = append(out.Messages, m)
	}
	return out, last, rows.Err()
}

func (s *Server) showChat(w http.ResponseWriter, r *http.Request, asHotel bool) error {
	id, err := s.chatBooking(r, asHotel)
	if err != nil {
		return err
	}
	out, last, err := s.readChat(r.Context(), id)
	if err != nil {
		return err
	}
	// What the other side wrote, up to what is shown now, is read.
	if _, err := s.pool.Exec(r.Context(), `UPDATE booking_messages SET read_at = now() WHERE booking_id = $1 AND from_hotel = $2 AND id <= $3 AND read_at IS NULL`, id, !asHotel, last); err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

func (s *Server) sendChat(w http.ResponseWriter, r *http.Request, asHotel bool) error {
	var in struct {
		Message string `json:"message"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	text, ok := trimLen(in.Message, 1, maxChatLetters)
	if !ok {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, fmt.Sprintf("Write your message (at most %d characters)", maxChatLetters))
	}
	id, err := s.chatBooking(r, asHotel)
	if err != nil {
		return err
	}
	ctx, uid := r.Context(), claimsFrom(r).Sub
	var added bool
	err = s.tx(ctx, func(tx pgx.Tx) error {
		added = false
		var status string
		var checkOut time.Time
		// Locking the booking makes the repeat check and the count exact when two phones send at once.
		if err := tx.QueryRow(ctx, `SELECT status, check_out FROM bookings WHERE id = $1 FOR UPDATE`, id).Scan(&status, &checkOut); err != nil {
			return err
		}
		if !s.chatOpen(status, checkOut) {
			return fail(http.StatusConflict, codeChatClosed, "Messages can be sent after the hotel accepts, until 3 days after check-out")
		}
		var repeat bool
		var sent int
		if err := tx.QueryRow(ctx, `SELECT coalesce(bool_or(body = $3 AND sender_id = $4 AND created_at > now() - make_interval(secs => $5)), false), count(*)::int
			FROM booking_messages WHERE booking_id = $1 AND from_hotel = $2`, id, asHotel, text, uid, chatRepeatWithin.Seconds()).Scan(&repeat, &sent); err != nil {
			return err
		}
		if repeat {
			return nil
		}
		if sent >= maxChatPerSide {
			return fail(http.StatusConflict, codeChatFull, "This chat is full. Please call, or ask BOOKADDIS support.")
		}
		added = true
		_, err := tx.Exec(ctx, `INSERT INTO booking_messages (booking_id, from_hotel, sender_id, body) VALUES ($1, $2, $3, $4)`, id, asHotel, uid, text)
		return err
	})
	if err != nil {
		return err
	}
	if added {
		if asHotel {
			s.tellGuestOfMessage(ctx, id)
		} else {
			s.tellHotelOfMessage(ctx, id)
		}
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

func (s *Server) tellHotelOfMessage(ctx context.Context, bookingID string) {
	q, err := s.loadRequest(ctx, bookingID)
	if err != nil {
		slog.Error("tell hotel of message", "err", err)
		return
	}
	wave := append(firstWave(q.people, q.mode), escalationWave(q.people)...)
	if len(wave) == 0 {
		return
	}
	data := s.alertData(q, "booking_message")
	data["channel"] = "booking_messages" // an ordinary sound: the loud one is kept for requests that must be answered
	s.push(ctx, tokensOf(wave), "New message from a guest", q.guest+" · "+q.code, data)
}

func (s *Server) tellGuestOfMessage(ctx context.Context, bookingID string) {
	rows, err := s.pool.Query(ctx, `SELECT d.push_token, p.name, b.code FROM bookings b JOIN properties p ON p.id = b.property_id
		JOIN devices d ON d.user_id = b.user_id AND d.app = 'guest' AND d.push_token IS NOT NULL AND d.revoked_at IS NULL
		WHERE b.id = $1`, bookingID)
	if err != nil {
		slog.Error("tell guest of message", "err", err)
		return
	}
	defer rows.Close()
	var tokens []string
	var hotel, code string
	for rows.Next() {
		var t string
		if rows.Scan(&t, &hotel, &code) == nil {
			tokens = append(tokens, t)
		}
	}
	if len(tokens) == 0 {
		return
	}
	s.push(ctx, tokens, "Message from "+hotel, "Open BOOKADDIS to read it (booking "+code+").",
		map[string]string{"booking_id": bookingID, "type": "booking_message", "channel": "booking_updates"})
}

func (s *Server) guestChat(w http.ResponseWriter, r *http.Request) error {
	return s.showChat(w, r, false)
}

func (s *Server) guestChatSend(w http.ResponseWriter, r *http.Request) error {
	return s.sendChat(w, r, false)
}

func (s *Server) partnerChat(w http.ResponseWriter, r *http.Request) error {
	return s.showChat(w, r, true)
}

func (s *Server) partnerChatSend(w http.ResponseWriter, r *http.Request) error {
	return s.sendChat(w, r, true)
}

// adminChat lets support read a booking's chat to settle a complaint. Reading it is recorded and marks nothing as read.
func (s *Server) adminChat(w http.ResponseWriter, r *http.Request) error {
	if err := requireAdmin(r); err != nil {
		return err
	}
	ctx, id := r.Context(), chi.URLParam(r, "id")
	var found string
	err := s.pool.QueryRow(ctx, `SELECT id::text FROM bookings WHERE id = $1`, id).Scan(&found)
	if err == pgx.ErrNoRows || isBadUUID(err) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	out, _, err := s.readChat(ctx, found)
	if err != nil {
		return err
	}
	if err := s.tx(ctx, func(tx pgx.Tx) error {
		return s.audit(r, tx, "booking_chat_read", map[string]any{"booking_id": found})
	}); err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}
