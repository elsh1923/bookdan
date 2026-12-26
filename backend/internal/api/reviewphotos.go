package api

import (
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

// Photos in guest reviews. A guest adds them to their own review; they stay unseen until platform support approves each one. Every
// public reader goes through one rule: approved, and the review is not hidden.

const (
	maxReviewPhotos    = 3
	codePhotoLimit     = "PHOTO_LIMIT"
	maxPhotoUploadBody = (maxUploadBytes/3)*4 + 1024 // a 10 MB picture as base64, with the JSON around it
)

// reviewPhotoLink is an approved photo as anyone may see it.
type reviewPhotoLink struct {
	URL   string `json:"url"`
	Thumb string `json:"thumb"`
}

// myReviewPhoto is one of the guest's own photos: whether it is waiting, shown or not accepted.
type myReviewPhoto struct {
	ID     string  `json:"id"`
	Status string  `json:"status"`
	URL    *string `json:"url"`
	Thumb  *string `json:"thumb"`
}

func (s *Server) reviewPhotoURL(id, size string) string {
	return s.cfg.PublicURL + "/v1/review-photos/" + id + "/" + size
}

// ownReviewPhotos reads the list the booking query builds as JSON and adds the addresses of the approved ones.
func (s *Server) ownReviewPhotos(list []byte) ([]myReviewPhoto, error) {
	out := []myReviewPhoto{}
	if len(list) == 0 {
		return out, nil
	}
	if err := json.Unmarshal(list, &out); err != nil {
		return nil, err
	}
	for i := range out {
		if out[i].Status == "approved" {
			url, thumb := s.reviewPhotoURL(out[i].ID, "main"), s.reviewPhotoURL(out[i].ID, "thumb")
			out[i].URL, out[i].Thumb = &url, &thumb
		}
	}
	return out, nil
}

// approvedPhotos finds the photos everyone may see, for each of these reviews.
func (s *Server) approvedPhotos(ctx context.Context, reviews []string) (map[string][]reviewPhotoLink, error) {
	out := map[string][]reviewPhotoLink{}
	if len(reviews) == 0 {
		return out, nil
	}
	rows, err := s.pool.Query(ctx, `SELECT review_id::text, id::text FROM review_photos WHERE review_id = ANY($1::uuid[]) AND status = 'approved' ORDER BY created_at, id`, reviews)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	for rows.Next() {
		var review, id string
		if err := rows.Scan(&review, &id); err != nil {
			return nil, err
		}
		out[review] = append(out[review], reviewPhotoLink{s.reviewPhotoURL(id, "main"), s.reviewPhotoURL(id, "thumb")})
	}
	return out, rows.Err()
}

// addReviewPhoto takes one picture (base64 in JSON) for the guest's own review.
func (s *Server) addReviewPhoto(w http.ResponseWriter, r *http.Request) error {
	id, uid, ctx := chi.URLParam(r, "id"), claimsFrom(r).Sub, r.Context()
	// The booking and its review are checked before the picture is read, so nobody can make the server resize pictures for nothing.
	var review *string
	err := s.pool.QueryRow(ctx, `SELECT v.id::text FROM bookings b LEFT JOIN reviews v ON v.booking_id = b.id WHERE b.id = $1 AND b.user_id = $2`, id, uid).Scan(&review)
	if err == pgx.ErrNoRows || isBadUUID(err) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	if review == nil {
		return fail(http.StatusConflict, codeReviewNotReady, "Write your review first, then add photos")
	}

	tooBig := fail(http.StatusRequestEntityTooLarge, httpx.CodeInvalidRequest, "The photo is too big (the limit is 10 MB)")
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, maxPhotoUploadBody))
	if err != nil {
		var over *http.MaxBytesError
		if errors.As(err, &over) {
			return tooBig
		}
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Could not read the request")
	}
	var in struct {
		Image string `json:"image"`
	}
	if err := json.Unmarshal(body, &in); err != nil {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "The request body is not valid")
	}
	data, err := base64.StdEncoding.DecodeString(in.Image)
	if err != nil || len(data) == 0 {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Choose a photo to upload")
	}
	if len(data) > maxUploadBytes {
		return tooBig
	}
	// A full review or a repeat is answered before the picture is resized; the transaction below checks again.
	digest := sha256.Sum256(data)
	var count int
	var same bool
	const have = `SELECT count(*)::int, coalesce(bool_or(digest = $2), false) FROM review_photos WHERE review_id = $1`
	if err := s.pool.QueryRow(ctx, have, *review, digest[:]).Scan(&count, &same); err != nil {
		return err
	}
	full := fail(http.StatusConflict, codePhotoLimit, "A review can have at most 3 photos")
	if !same && count >= maxReviewPhotos {
		return full
	}
	// Writing the picture again as a new JPEG also drops what the camera hid in the file, such as where it was taken.
	main, thumb, _, _, err := processPhoto(data)
	if errors.Is(err, errNotAnImage) {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "That file is not a photo. Use JPEG, PNG or WebP.")
	}
	if err != nil {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "That picture cannot be used: "+err.Error())
	}

	err = s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `SELECT 1 FROM reviews WHERE id = $1 FOR UPDATE`, *review); err != nil {
			return err
		}
		if err := tx.QueryRow(ctx, have, *review, digest[:]).Scan(&count, &same); err != nil {
			return err
		}
		if same {
			return nil
		}
		if count >= maxReviewPhotos {
			return full
		}
		_, err := tx.Exec(ctx, `INSERT INTO review_photos (review_id, digest, main, thumb) VALUES ($1, $2, $3, $4)`, *review, digest[:], main, thumb)
		return err
	})
	if err != nil {
		return err
	}
	b, err := s.loadBooking(ctx, s.pool, id, uid)
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, b)
	return nil
}

// sendPhoto writes one stored picture; the query must select exactly that picture.
func (s *Server) sendPhoto(w http.ResponseWriter, r *http.Request, query, cache string) error {
	size := chi.URLParam(r, "size")
	if size != "main" && size != "thumb" {
		return errNotFound
	}
	var data []byte
	err := s.pool.QueryRow(r.Context(), query, chi.URLParam(r, "id"), size).Scan(&data)
	if err == pgx.ErrNoRows || isBadUUID(err) || (err == nil && data == nil) {
		return errNotFound
	}
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", cache)
	w.Header().Set("X-Content-Type-Options", "nosniff")
	_, _ = w.Write(data)
	return nil
}

// serveReviewPhoto is public. Unlike a hotel's photos, one of these can be taken down, so it is only remembered for an hour.
func (s *Server) serveReviewPhoto(w http.ResponseWriter, r *http.Request) error {
	w.Header().Set("Access-Control-Allow-Origin", "*")
	return s.sendPhoto(w, r, `SELECT CASE $2 WHEN 'main' THEN p.main ELSE p.thumb END FROM review_photos p JOIN reviews v ON v.id = p.review_id
		WHERE p.id = $1 AND p.status = 'approved' AND v.hidden_at IS NULL`, "public, max-age=3600")
}

// adminReviewPhoto lets support look at a picture before deciding.
func (s *Server) adminReviewPhoto(w http.ResponseWriter, r *http.Request) error {
	if err := requireAdmin(r); err != nil {
		return err
	}
	return s.sendPhoto(w, r, `SELECT CASE $2 WHEN 'main' THEN main ELSE thumb END FROM review_photos WHERE id = $1`, "private, no-store")
}

// adminReviewPhotos is the queue of photos waiting for a decision, oldest first.
func (s *Server) adminReviewPhotos(w http.ResponseWriter, r *http.Request) error {
	if err := requireAdmin(r); err != nil {
		return err
	}
	type waiting struct {
		ID       string `json:"id"`
		Hotel    string `json:"hotel"`
		Author   string `json:"author"`
		BookCode string `json:"booking_code"`
		Rating   int    `json:"rating"`
		Text     string `json:"text"`
		Date     string `json:"date"`
	}
	var total int
	const from = ` FROM review_photos p JOIN reviews v ON v.id = p.review_id WHERE p.status = 'pending' AND v.hidden_at IS NULL`
	if err := s.pool.QueryRow(r.Context(), `SELECT count(*)::int`+from).Scan(&total); err != nil {
		return err
	}
	rows, err := s.pool.Query(r.Context(), `SELECT p.id::text, h.name, coalesce(nullif(split_part(gp.full_name, ' ', 1), ''), nullif(u.display_name, ''), 'Guest'), b.code, v.rating, v.text, p.created_at
		FROM review_photos p JOIN reviews v ON v.id = p.review_id JOIN properties h ON h.id = v.property_id JOIN users u ON u.id = v.user_id
		JOIN bookings b ON b.id = v.booking_id LEFT JOIN guest_profiles gp ON gp.user_id = v.user_id
		WHERE p.status = 'pending' AND v.hidden_at IS NULL ORDER BY p.created_at, p.id LIMIT 60`)
	if err != nil {
		return err
	}
	defer rows.Close()
	out := []waiting{}
	for rows.Next() {
		var p waiting
		var at time.Time
		if err := rows.Scan(&p.ID, &p.Hotel, &p.Author, &p.BookCode, &p.Rating, &p.Text, &at); err != nil {
			return err
		}
		p.Date = pgDate(at)
		out = append(out, p)
	}
	if err := rows.Err(); err != nil {
		return err
	}
	respond(w, http.StatusOK, struct {
		httpx.Meta
		Total  int       `json:"total"`
		Photos []waiting `json:"photos"`
	}{httpx.NowMeta(), total, out})
	return nil
}

func (s *Server) adminApproveReviewPhoto(w http.ResponseWriter, r *http.Request) error {
	return s.decideReviewPhoto(w, r, true)
}

// adminRejectReviewPhoto refuses a waiting photo, or takes down one that was approved. The picture is deleted.
func (s *Server) adminRejectReviewPhoto(w http.ResponseWriter, r *http.Request) error {
	return s.decideReviewPhoto(w, r, false)
}

func (s *Server) decideReviewPhoto(w http.ResponseWriter, r *http.Request, approve bool) error {
	if err := requireAdmin(r); err != nil {
		return err
	}
	ctx, id, uid := r.Context(), chi.URLParam(r, "id"), claimsFrom(r).Sub
	err := s.tx(ctx, func(tx pgx.Tx) error {
		var status, property string
		err := tx.QueryRow(ctx, `SELECT p.status, v.property_id::text FROM review_photos p JOIN reviews v ON v.id = p.review_id WHERE p.id = $1 FOR UPDATE OF p`, id).Scan(&status, &property)
		if err == pgx.ErrNoRows || isBadUUID(err) {
			return errNotFound
		}
		if err != nil {
			return err
		}
		action, set := "review_photo_rejected", `status = 'rejected', main = NULL, thumb = NULL`
		if approve {
			action, set = "review_photo_approved", `status = 'approved'`
		}
		if (approve && status != "pending") || status == "rejected" {
			return fail(http.StatusConflict, codeInvalidState, "Someone already decided about this photo")
		}
		if _, err := tx.Exec(ctx, `UPDATE review_photos SET `+set+`, decided_by = $2, decided_at = now() WHERE id = $1`, id, uid); err != nil {
			return err
		}
		return s.adminAudit(r, tx, action, property, map[string]any{"photo_id": id})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}
