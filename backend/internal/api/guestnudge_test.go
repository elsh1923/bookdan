package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// ---- the arrival reminder and the "how was your stay?" request (guestnudge.go)

// addisAt is today at the given hour in Addis Ababa.
func addisAt(t *testing.T, hour int) time.Time {
	t.Helper()
	midnight, err := time.Parse("2006-01-02", day(0))
	if err != nil {
		t.Fatal(err)
	}
	return midnight.Add(time.Duration(hour-3) * time.Hour)
}

type nudged struct {
	guest        *client
	email, phone string
	id, ref      string
}

// stay makes a confirmed booking for a guest with a phone and a real email address, then moves it to the dates a test needs, as if it
// had been made three days ago.
func stay(t *testing.T, hotel *client, night int, checkIn, checkOut int) nudged {
	t.Helper()
	g := nudged{guest: newClient(t, "guest"), email: fmt.Sprintf("nudge%d@guests.test", time.Now().UnixNano()), phone: fmt.Sprintf("nudge-phone-%d", time.Now().UnixNano())}
	// A real-looking address (demo ones are never emailed), so the sign-in code is the random one that was sent to it.
	if r := g.guest.do("POST", "/auth/otp/request", map[string]string{"type": "email", "value": g.email}); r.status != 200 {
		t.Fatalf("code: %d %s", r.status, r.raw)
	}
	codes := mailer.to(g.email)
	if len(codes) == 0 {
		t.Fatalf("no code was emailed to %s", g.email)
	}
	r := g.guest.do("POST", "/auth/otp/verify", map[string]string{"type": "email", "value": g.email, "code": codes[len(codes)-1].code})
	if r.status != 200 {
		t.Fatalf("sign in: %d %s", r.status, r.raw)
	}
	g.guest.token, g.guest.refresh = r.str("token"), r.str("refresh_token")
	withProfile(g.guest)
	if r := registerToken(g.guest, "/me/devices/push-token", g.phone); r.status != 200 {
		t.Fatalf("phone: %d %s", r.status, r.raw)
	}
	g.id, g.ref, _, _ = confirmedBooking(t, g.guest, hotel, night, night+1, fmt.Sprintf("key-nudge-%d", night))
	setStay(t, g.id, `check_in = $2::date, check_out = $3::date, created_at = now() - interval '3 days'`, day(checkIn), day(checkOut))
	return g
}

func setStay(t *testing.T, id, set string, args ...any) {
	t.Helper()
	if _, err := pool.Exec(context.Background(), `UPDATE bookings SET `+set+` WHERE id = $1`, append([]any{id}, args...)...); err != nil {
		t.Fatalf("set booking: %v", err)
	}
}

func (g nudged) alerts(status string) (out []message) {
	for _, m := range push.to(g.phone) {
		if m.data["status"] == status {
			out = append(out, m)
		}
	}
	return out
}

func (g nudged) mailsAbout(words string) (out []sentMail) {
	for _, m := range mails.to(g.email) {
		if strings.Contains(m.subject, words) {
			out = append(out, m)
		}
	}
	return out
}

func TestTheGuestIsRemindedTheDayBeforeArrival(t *testing.T) {
	ctx, hotel := context.Background(), hotelFor(t)
	g := stay(t, hotel, 200, 1, 3)

	app.SendGuestReminders(ctx, addisAt(t, 9))
	if len(g.alerts("arrival_reminder")) != 0 {
		t.Fatal("nobody is reminded before 10:00 in Addis Ababa")
	}
	app.SendGuestReminders(ctx, addisAt(t, 12))
	app.SendGuestReminders(ctx, addisAt(t, 13))

	got := g.alerts("arrival_reminder")
	if len(got) != 1 || got[0].data["type"] != "booking_update" || got[0].data["booking_id"] != g.id || got[0].data["channel"] != "booking_updates" ||
		!strings.Contains(got[0].body, "Meskel Square Palace Hotel") || !strings.Contains(got[0].body, "tomorrow") {
		t.Fatalf("one reminder that opens the booking: %+v", got)
	}
	m := g.mailsAbout("tomorrow")
	if len(m) != 1 || !strings.Contains(m[0].text, g.ref) || !strings.Contains(m[0].text, "Hotel phone:") {
		t.Fatalf("one reminder email with the reference and the hotel's phone: %+v", m)
	}
}

func TestNoArrivalReminderWhenThereIsNothingToRemind(t *testing.T) {
	ctx, hotel := context.Background(), hotelFor(t)
	later := stay(t, hotel, 202, 2, 4)
	justBooked := stay(t, hotel, 204, 1, 2)
	setStay(t, justBooked.id, `created_at = now()`)
	relocating := stay(t, hotel, 206, 1, 2)
	setStay(t, relocating.id, `status = 'NEEDS_RELOCATION'`)

	app.SendGuestReminders(ctx, addisAt(t, 12))

	for name, g := range map[string]nudged{"two days away": later, "booked today": justBooked, "the hotel cannot host": relocating} {
		if got := g.alerts("arrival_reminder"); len(got) != 0 {
			t.Errorf("%s: no reminder expected, got %+v", name, got)
		}
	}
}

func TestTheGuestIsAskedForAReviewAfterCheckOut(t *testing.T) {
	ctx, hotel := context.Background(), hotelFor(t)
	g := stay(t, hotel, 208, -3, -1)
	setStay(t, g.id, `status = 'COMPLETED'`)

	app.SendGuestReminders(ctx, addisAt(t, 12))
	app.SendGuestReminders(ctx, addisAt(t, 13))

	got := g.alerts("review_request")
	if len(got) != 1 || got[0].data["booking_id"] != g.id || !strings.Contains(got[0].title, "How was your stay") || !strings.Contains(got[0].body, "Meskel Square Palace Hotel") {
		t.Fatalf("one request for a review that opens the booking: %+v", got)
	}
	if m := g.mailsAbout("How was your stay"); len(m) != 1 {
		t.Fatalf("one review email: %+v", m)
	}
}

func TestNoReviewRequestWhenTheGuestCannotOrNeedNotReview(t *testing.T) {
	ctx, hotel := context.Background(), hotelFor(t)
	long := stay(t, hotel, 210, -12, -10)
	noShow := stay(t, hotel, 212, -3, -1)
	setStay(t, noShow.id, `status = 'NO_SHOW'`)
	today := stay(t, hotel, 214, -1, 0)
	other := stay(t, hotel, 216, -3, -1)
	setStay(t, other.id, `booked_for_other = true`)
	reviewed := stay(t, hotel, 218, -3, -1)
	if r := reviewed.guest.do("POST", "/bookings/"+reviewed.id+"/review", map[string]any{"rating": 5, "text": "Lovely"}); r.status != 200 {
		t.Fatalf("review: %d %s", r.status, r.raw)
	}

	app.SendGuestReminders(ctx, addisAt(t, 12))

	for name, g := range map[string]nudged{"left ten days ago": long, "never came": noShow, "leaves today": today, "booked for someone else": other, "already reviewed": reviewed} {
		if got := g.alerts("review_request"); len(got) != 0 {
			t.Errorf("%s: no request expected, got %+v", name, got)
		}
	}
}
