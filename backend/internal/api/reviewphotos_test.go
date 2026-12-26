package api_test

import (
	"bytes"
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"
)

// reviewed is a guest whose stay is over and who has written a review, with no photos yet.
func reviewed(t *testing.T, night int) (guest, hotel *client, booking string) {
	t.Helper()
	hotel = hotelFor(t)
	guest, _ = supportGuest(t, "photo")
	booking = completedStay(t, guest, hotel, night, 2, fmt.Sprintf("photo-%d-%d", night, time.Now().UnixNano()))
	if r := guest.do("POST", "/bookings/"+booking+"/review", map[string]any{"rating": 4, "text": "A pleasant stay."}); r.status != 200 {
		t.Fatalf("review: %d %s", r.status, r.raw)
	}
	return guest, hotel, booking
}

// picture is a JPEG as a camera writes it: with a block of hidden data (where and when it was taken) after the start marker.
func picture(t *testing.T, side int) map[string]string {
	t.Helper()
	plain := photoBytes(t, side, side)
	hidden := []byte("Exif\x00\x00where-the-guest-was")
	data := append([]byte{0xFF, 0xD8, 0xFF, 0xE1, 0, byte(len(hidden) + 2)}, hidden...)
	data = append(data, plain[2:]...)
	return map[string]string{"image": base64.StdEncoding.EncodeToString(data)}
}

func addPhoto(t *testing.T, g *client, booking string, side int) resp {
	t.Helper()
	return g.do("POST", "/bookings/"+booking+"/review/photos", picture(t, side))
}

// myPhotos is what the guest's booking says about the photos of their review.
func myPhotos(r resp) []map[string]any {
	review, _ := r.body["review"].(map[string]any)
	list, _ := review["photos"].([]any)
	out := []map[string]any{}
	for _, p := range list {
		out = append(out, p.(map[string]any))
	}
	return out
}

func publicPhoto(t *testing.T, id, size string) (int, string, []byte) {
	t.Helper()
	res, err := http.Get(srv.URL + "/v1/review-photos/" + id + "/" + size)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	return res.StatusCode, res.Header.Get("Content-Type"), body
}

// shownOn says whether a list of reviews (the hotel page, or the hotel's own list) shows this photo.
func shownOn(r resp, id string) bool {
	return strings.Contains(string(r.raw), "/v1/review-photos/"+id+"/")
}

func TestAReviewPhotoIsNotPublicUntilAnAdminApprovesIt(t *testing.T) {
	hotel := hotelFor(t)
	guest, _ := supportGuest(t, "photoa")
	booking := completedStay(t, guest, hotel, 334, 2, fmt.Sprintf("photo-334-%d", time.Now().UnixNano()))
	if r := addPhoto(t, guest, booking, 64); r.status != 409 || r.str("error", "code") != "REVIEW_NOT_READY" {
		t.Fatalf("a photo before the review: %d %s", r.status, r.raw)
	}
	guest.do("POST", "/bookings/"+booking+"/review", map[string]any{"rating": 5, "text": "Lovely."})

	other, _ := supportGuest(t, "photob")
	if r := addPhoto(t, other, booking, 64); r.status != 404 {
		t.Fatalf("someone else's review: %d %s", r.status, r.raw)
	}
	r := addPhoto(t, guest, booking, 900)
	if r.status != 200 || len(myPhotos(r)) != 1 {
		t.Fatalf("add a photo: %d %s", r.status, r.raw)
	}
	mine := myPhotos(r)[0]
	id, _ := mine["id"].(string)
	if mine["status"] != "pending" || mine["url"] != nil || mine["thumb"] != nil {
		t.Fatalf("a waiting photo: %v", mine)
	}

	// Waiting: nobody can see it.
	if status, _, _ := publicPhoto(t, id, "main"); status != 404 {
		t.Fatalf("a waiting photo is public: %d", status)
	}
	if shownOn(hotelPage(t), id) || shownOn(hotel.do("GET", "/partner/reviews", nil), id) {
		t.Fatal("a waiting photo is listed")
	}

	// Only a platform admin may look at the queue.
	admin := adminClient(t)
	queue := admin.do("GET", "/admin/review-photos", nil)
	if queue.status != 200 || !strings.Contains(string(queue.raw), id) {
		t.Fatalf("queue: %d %s", queue.status, queue.raw)
	}
	for name, c := range map[string]*client{"a guest": guest, "a hotel owner": hotel} {
		for _, path := range []string{"/admin/review-photos", "/admin/review-photos/" + id + "/main"} {
			if x := c.do("GET", path, nil); x.status != 401 && x.status != 403 {
				t.Errorf("%s opened %s: %d", name, path, x.status)
			}
		}
		if x := c.do("POST", "/admin/review-photos/"+id+"/approve", nil); x.status != 401 && x.status != 403 {
			t.Errorf("%s approved a photo: %d", name, x.status)
		}
	}
	finance, _, _ := newAdmin(t, admin, "finance")
	if x := finance.do("GET", "/admin/review-photos", nil); x.status != 403 {
		t.Errorf("finance opened the queue: %d", x.status)
	}
	if x := admin.do("GET", "/admin/review-photos/"+id+"/thumb", nil); x.status != 200 || !bytes.HasPrefix(x.raw, []byte{0xFF, 0xD8}) {
		t.Fatalf("the admin looks at it: %d", x.status)
	}

	if x := admin.do("POST", "/admin/review-photos/"+id+"/approve", nil); x.status != 200 {
		t.Fatalf("approve: %d %s", x.status, x.raw)
	}
	if x := admin.do("POST", "/admin/review-photos/"+id+"/approve", nil); x.status != 409 {
		t.Fatalf("approve twice: %d", x.status)
	}
	status, kind, data := publicPhoto(t, id, "main")
	if status != 200 || kind != "image/jpeg" {
		t.Fatalf("approved photo: %d %s", status, kind)
	}
	if bytes.Contains(data, []byte("Exif")) {
		t.Fatal("the camera's hidden data was kept")
	}
	if page := hotelPage(t); !shownOn(page, id) {
		t.Fatalf("an approved photo is not on the hotel page: %d %.1500s", page.status, page.raw)
	}
	if list := hotel.do("GET", "/partner/reviews", nil); !shownOn(list, id) {
		t.Fatalf("an approved photo is not in the hotel's list: %d %.1500s", list.status, list.raw)
	}
	after := myPhotos(guest.do("GET", "/bookings/"+booking, nil))
	if len(after) != 1 || after[0]["status"] != "approved" || after[0]["url"] == nil || after[0]["thumb"] == nil {
		t.Fatalf("the guest sees it approved: %v", after)
	}
	var audits int
	pool.QueryRow(context.Background(), `SELECT count(*) FROM audit_log WHERE action = 'review_photo_approved' AND details->>'photo_id' = $1`, id).Scan(&audits)
	if audits != 1 {
		t.Fatalf("approval audited %d times", audits)
	}
}

func TestReviewPhotosAreLimitedAndARejectedOneStaysAway(t *testing.T) {
	guest, _, booking := reviewed(t, 336)
	admin := adminClient(t)

	for name, body := range map[string]map[string]string{
		"nothing":       {},
		"not base64":    {"image": "%%%"},
		"not a picture": {"image": base64.StdEncoding.EncodeToString([]byte("hello, I am a text file"))},
	} {
		if r := guest.do("POST", "/bookings/"+booking+"/review/photos", body); r.status != 400 {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	big := map[string]string{"image": base64.StdEncoding.EncodeToString(make([]byte, 11<<20))}
	if r := guest.do("POST", "/bookings/"+booking+"/review/photos", big); r.status != 413 {
		t.Errorf("too big: %d", r.status)
	}

	// The same picture sent again (a retry on a weak network) is kept once.
	addPhoto(t, guest, booking, 40)
	if r := addPhoto(t, guest, booking, 40); r.status != 200 || len(myPhotos(r)) != 1 {
		t.Fatalf("the same picture twice: %d %s", r.status, r.raw)
	}
	addPhoto(t, guest, booking, 41)
	r := addPhoto(t, guest, booking, 42)
	if len(myPhotos(r)) != 3 {
		t.Fatalf("three photos: %s", r.raw)
	}
	if x := addPhoto(t, guest, booking, 43); x.status != 409 || x.str("error", "code") != "PHOTO_LIMIT" {
		t.Fatalf("a fourth photo: %d %s", x.status, x.raw)
	}
	first, _ := myPhotos(r)[0]["id"].(string)
	second, _ := myPhotos(r)[1]["id"].(string)

	if x := admin.do("POST", "/admin/review-photos/"+first+"/reject", nil); x.status != 200 {
		t.Fatalf("reject: %d %s", x.status, x.raw)
	}
	if status, _, _ := publicPhoto(t, first, "main"); status != 404 {
		t.Fatalf("a rejected photo is public: %d", status)
	}
	if x := admin.do("GET", "/admin/review-photos/"+first+"/main", nil); x.status != 404 {
		t.Fatalf("a rejected photo's picture is still there: %d", x.status)
	}
	var kept bool
	pool.QueryRow(context.Background(), `SELECT main IS NOT NULL OR thumb IS NOT NULL FROM review_photos WHERE id = $1`, first).Scan(&kept)
	if kept {
		t.Fatal("a rejected picture must be deleted")
	}
	if got := myPhotos(guest.do("GET", "/bookings/"+booking, nil))[0]["status"]; got != "rejected" {
		t.Fatalf("the guest is told: %v", got)
	}
	if x := addPhoto(t, guest, booking, 44); x.status != 409 {
		t.Fatalf("rejecting does not free a place: %d", x.status)
	}

	// Hiding the review hides its photos; an approved photo can still be taken down later.
	admin.do("POST", "/admin/review-photos/"+second+"/approve", nil)
	var review string
	pool.QueryRow(context.Background(), `SELECT id::text FROM reviews WHERE booking_id = $1`, booking).Scan(&review)
	if x := admin.do("GET", "/admin/reviews?q=A+pleasant", nil); !strings.Contains(string(x.raw), second) {
		t.Fatalf("the admin's review list shows the photos: %s", x.raw)
	}
	admin.do("POST", "/admin/reviews/"+review+"/hide", map[string]string{"reason": "not about this hotel"})
	if status, _, _ := publicPhoto(t, second, "thumb"); status != 404 {
		t.Fatalf("a hidden review's photo is public: %d", status)
	}
	admin.do("POST", "/admin/reviews/"+review+"/restore", nil)
	if status, _, _ := publicPhoto(t, second, "thumb"); status != 200 {
		t.Fatalf("restored: %d", status)
	}
	if x := admin.do("POST", "/admin/review-photos/"+second+"/reject", nil); x.status != 200 {
		t.Fatalf("take down an approved photo: %d %s", x.status, x.raw)
	}
	if status, _, _ := publicPhoto(t, second, "thumb"); status != 404 {
		t.Fatalf("taken down: %d", status)
	}
}

func TestReviewPhotosFollowTheAccountChoices(t *testing.T) {
	guest, _, booking := reviewed(t, 342)
	r := addPhoto(t, guest, booking, 50)
	if len(myPhotos(r)) != 1 {
		t.Fatalf("add: %d %s", r.status, r.raw)
	}
	id, _ := myPhotos(r)[0]["id"].(string)
	adminClient(t).do("POST", "/admin/review-photos/"+id+"/approve", nil)

	if e := guest.do("GET", "/me/export", nil); !shownOn(e, id) {
		t.Fatalf("the export lists the photos: %s", e.raw)
	}
	if d := guest.do("DELETE", "/me/account", map[string]string{"confirm": "DELETE"}); d.status != 200 {
		t.Fatalf("delete account: %d %s", d.status, d.raw)
	}
	var n int
	pool.QueryRow(context.Background(), `SELECT count(*) FROM review_photos WHERE id = $1`, id).Scan(&n)
	if n != 0 {
		t.Fatal("the photo outlived the account")
	}
}

// hotelPage is what anyone sees on the hotel's page for one night.
func hotelPage(t *testing.T) resp {
	t.Helper()
	r := newClient(t, "guest").do("GET", "/properties/"+meskel+"?check_in="+day(1)+"&check_out="+day(2)+"&guests=1", nil)
	if r.status != 200 {
		t.Fatalf("hotel page: %d %s", r.status, r.raw)
	}
	return r
}
