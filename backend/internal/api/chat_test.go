package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

// ---- the guest and the hotel writing to each other about a booking

type chatting struct {
	guest, hotel *client
	id           string
	phone, desk  string // the guest's and a receptionist's push tokens
}

// newChat makes a paid request for one night; accept says whether the hotel has said yes.
func newChat(t *testing.T, night int, accept bool) chatting {
	t.Helper()
	ctx := context.Background()
	n := time.Now().UnixNano()
	c := chatting{guest: newClient(t, "guest"), hotel: hotelFor(t), phone: fmt.Sprintf("chat-guest-%d", n), desk: fmt.Sprintf("chat-desk-%d", n)}
	c.guest.signIn("email", uniqueEmail("chat"))
	withProfile(c.guest)
	if r := registerToken(c.guest, "/me/devices/push-token", c.phone); r.status != 200 {
		t.Fatalf("phone: %d %s", r.status, r.raw)
	}
	desk := staffMember(t, "receptionist", realAddress("chatdesk"), c.desk)
	t.Cleanup(func() {
		pool.Exec(ctx, `DELETE FROM devices WHERE user_id = $1`, desk)
		pool.Exec(ctx, `DELETE FROM property_staff WHERE user_id = $1`, desk)
	})
	b := hold(c.guest, quote(c.guest, meskel, standard, night, night+1, 1, 1).str("id"), fmt.Sprintf("chat-%d-%d", night, n))
	c.id = b.str("id")
	if c.id == "" {
		t.Fatalf("hold: %d %s", b.status, b.raw)
	}
	payOnline(t, c.guest, c.id, "succeeded")
	if accept {
		c.accept(t)
	}
	return c
}

func (c chatting) accept(t *testing.T) {
	t.Helper()
	if r := c.hotel.do("POST", "/partner/bookings/"+c.id+"/accept", nil); r.status != 200 {
		t.Fatalf("accept: %d %s", r.status, r.raw)
	}
}

func (c chatting) guestSays(text string) resp {
	return c.guest.do("POST", "/bookings/"+c.id+"/messages", map[string]string{"message": text})
}

func (c chatting) hotelSays(text string) resp {
	return c.hotel.do("POST", "/partner/bookings/"+c.id+"/messages", map[string]string{"message": text})
}

func messagesOf(t *testing.T, r resp) []map[string]any {
	t.Helper()
	if r.status != 200 {
		t.Fatalf("messages: %d %s", r.status, r.raw)
	}
	list, ok := r.body["messages"].([]any)
	if !ok {
		t.Fatalf("no list of messages: %s", r.raw)
	}
	out := []map[string]any{}
	for _, m := range list {
		out = append(out, m.(map[string]any))
	}
	return out
}

func chatAlerts(token string) (out []message) {
	for _, m := range push.to(token) {
		if m.data["type"] == "booking_message" {
			out = append(out, m)
		}
	}
	return out
}

func TestAGuestAndTheHotelChatAboutAnAcceptedBooking(t *testing.T) {
	c := newChat(t, 345, false)

	// Nothing can be written until the hotel says yes.
	for who, r := range map[string]resp{"guest": c.guestSays("hello"), "hotel": c.hotelSays("hello")} {
		if r.status != 409 || r.str("error", "code") != "CHAT_CLOSED" {
			t.Errorf("%s writes before the hotel accepted: %d %s", who, r.status, r.raw)
		}
	}
	if r := c.guest.do("GET", "/bookings/"+c.id+"/messages", nil); r.body["can_send"] != false || len(messagesOf(t, r)) != 0 {
		t.Errorf("an empty, closed chat: %s", r.raw)
	}
	c.accept(t)

	if r := c.guestSays("  I will arrive late  "); r.status != 200 {
		t.Fatalf("guest writes: %d %s", r.status, r.raw)
	}
	alerts := chatAlerts(c.desk)
	if len(alerts) != 1 || alerts[0].data["booking_id"] != c.id {
		t.Fatalf("the front desk is told: %d %v", len(alerts), alerts)
	}
	// A message is not a new booking: it must not ring with the loud alarm of one.
	if alerts[0].data["channel"] != "booking_messages" {
		t.Errorf("the hotel phone's sound for a message: %v", alerts[0].data)
	}
	if strings.Contains(alerts[0].title+alerts[0].body, "arrive late") {
		t.Errorf("the words stay off the lock screen: %q %q", alerts[0].title, alerts[0].body)
	}
	if r := c.hotel.do("GET", "/partner/bookings/"+c.id, nil); r.num("unread_messages") != 1 {
		t.Errorf("the hotel sees one unread message: %s", r.raw)
	}
	r := c.hotel.do("GET", "/partner/bookings/"+c.id+"/messages", nil)
	got := messagesOf(t, r)
	if len(got) != 1 || got[0]["from_hotel"] != false || got[0]["body"] != "I will arrive late" || got[0]["created_at"] == "" || r.body["can_send"] != true {
		t.Fatalf("the hotel reads it: %s", r.raw)
	}
	if r := c.hotel.do("GET", "/partner/bookings/"+c.id, nil); r.num("unread_messages") != 0 {
		t.Errorf("reading it marks it read: %s", r.raw)
	}

	if r := c.hotelSays("We are waiting for you"); r.status != 200 {
		t.Fatalf("hotel writes: %d %s", r.status, r.raw)
	}
	alerts = chatAlerts(c.phone)
	if len(alerts) != 1 || alerts[0].data["booking_id"] != c.id || alerts[0].data["channel"] != "booking_updates" {
		t.Fatalf("the guest is told: %v", alerts)
	}
	if strings.Contains(alerts[0].title+alerts[0].body, "waiting for you") {
		t.Errorf("the words stay off the lock screen: %q %q", alerts[0].title, alerts[0].body)
	}
	if r := c.guest.do("GET", "/bookings/"+c.id, nil); r.num("unread_messages") != 1 {
		t.Errorf("the guest sees one unread message: %s", r.raw)
	}
	list := c.guest.do("GET", "/bookings", nil)
	if items, _ := list.body["items"].([]any); len(items) != 1 || items[0].(map[string]any)["unread_messages"] != float64(1) {
		t.Errorf("and in the list of bookings: %s", list.raw)
	}
	got = messagesOf(t, c.guest.do("GET", "/bookings/"+c.id+"/messages", nil))
	if len(got) != 2 || got[0]["from_hotel"] != false || got[1]["from_hotel"] != true {
		t.Fatalf("both sides, oldest first: %v", got)
	}
	if r := c.guest.do("GET", "/bookings/"+c.id, nil); r.num("unread_messages") != 0 {
		t.Errorf("read: %s", r.raw)
	}
}

func TestAChatIsPrivateAndClosesAfterTheStay(t *testing.T) {
	ctx := context.Background()
	c := newChat(t, 347, true)
	if r := c.guestSays("Where exactly is the hotel?"); r.status != 200 {
		t.Fatalf("write: %d %s", r.status, r.raw)
	}
	path := "/bookings/" + c.id + "/messages"

	// Another guest, and the staff of another hotel, find nothing.
	stranger := newClient(t, "guest")
	stranger.signIn("email", uniqueEmail("nosy"))
	mail := realAddress("elsewhere")
	var uid, other string
	if err := pool.QueryRow(ctx, `INSERT INTO users (email, role) VALUES ($1, 'owner') RETURNING id`, mail).Scan(&uid); err != nil {
		t.Fatal(err)
	}
	if err := pool.QueryRow(ctx, `SELECT id FROM properties WHERE id <> $1 LIMIT 1`, meskel).Scan(&other); err != nil {
		t.Fatal(err)
	}
	if _, err := pool.Exec(ctx, `INSERT INTO property_staff (property_id, user_id, role) VALUES ($1, $2, 'owner')`, other, uid); err != nil {
		t.Fatal(err)
	}
	defer pool.Exec(ctx, `DELETE FROM property_staff WHERE user_id = $1`, uid)
	elsewhere := newClient(t, "partner")
	elsewhere.token = signInWithEmailedCode(elsewhere, "/auth/otp/request", "/auth/otp/verify", mail).str("token")
	for who, r := range map[string]resp{
		"another guest reads":         stranger.do("GET", path, nil),
		"another guest writes":        stranger.do("POST", path, map[string]string{"message": "hi"}),
		"another hotel reads":         elsewhere.do("GET", "/partner"+path, nil),
		"another hotel writes":        elsewhere.do("POST", "/partner"+path, map[string]string{"message": "hi"}),
		"a booking that is not there": c.guest.do("GET", "/bookings/nonsense/messages", nil),
	} {
		if r.status != 404 {
			t.Errorf("%s: %d %s", who, r.status, r.raw)
		}
	}
	if r := c.guest.do("GET", "/partner"+path, nil); r.status != 401 && r.status != 403 {
		t.Errorf("a guest on the hotel's side: %d %s", r.status, r.raw)
	}
	if r := c.hotel.do("GET", "/admin"+path, nil); r.status != 401 && r.status != 403 {
		t.Errorf("a hotel on the admin's side: %d %s", r.status, r.raw)
	}

	// Three days after check-out it can still be written in; on the fourth it can only be read.
	setStay(t, c.id, `check_in = $2::date, check_out = $3::date`, day(-4), day(-3))
	if r := c.guestSays("I left my charger"); r.status != 200 {
		t.Fatalf("three days after: %d %s", r.status, r.raw)
	}
	setStay(t, c.id, `check_in = $2::date, check_out = $3::date`, day(-5), day(-4))
	if r := c.hotelSays("We found it"); r.status != 409 || r.str("error", "code") != "CHAT_CLOSED" {
		t.Errorf("four days after: %d %s", r.status, r.raw)
	}
	if r := c.guest.do("GET", path, nil); r.body["can_send"] != false || len(messagesOf(t, r)) != 2 {
		t.Errorf("still readable: %s", r.raw)
	}

	// A cancelled booking closes it too.
	d := newChat(t, 349, true)
	if r := d.guestSays("See you"); r.status != 200 {
		t.Fatalf("write: %d %s", r.status, r.raw)
	}
	if r := d.guest.do("POST", "/bookings/"+d.id+"/cancel", nil); r.status != 200 {
		t.Fatalf("cancel: %d %s", r.status, r.raw)
	}
	if r := d.hotelSays("Sorry to hear"); r.status != 409 {
		t.Errorf("after cancelling: %d %s", r.status, r.raw)
	}
	if got := messagesOf(t, d.hotel.do("GET", "/partner/bookings/"+d.id+"/messages", nil)); len(got) != 1 {
		t.Errorf("still readable: %v", got)
	}
}

func TestChatMessagesAreLimited(t *testing.T) {
	ctx := context.Background()
	c := newChat(t, 351, true)
	for name, text := range map[string]string{"empty": "   ", "501 letters": strings.Repeat("ሀ", 501)} {
		if r := c.guestSays(text); r.status != 400 {
			t.Errorf("%s: %d %s", name, r.status, r.raw)
		}
	}
	long := strings.Repeat("ሀ", 500)
	// A double tap, or a retry on a weak connection, is one message.
	for i := 0; i < 2; i++ {
		if r := c.guestSays(long); r.status != 200 {
			t.Fatalf("500 Amharic letters: %d %s", r.status, r.raw)
		}
	}
	if got := messagesOf(t, c.guest.do("GET", "/bookings/"+c.id+"/messages", nil)); len(got) != 1 || got[0]["body"] != long {
		t.Fatalf("kept once: %d", len(got))
	}
	if len(chatAlerts(c.desk)) != 1 {
		t.Errorf("and announced once: %d", len(chatAlerts(c.desk)))
	}
	if _, err := pool.Exec(ctx, `INSERT INTO booking_messages (booking_id, from_hotel, sender_id, body)
		SELECT $1, false, b.user_id, 'n' || g FROM bookings b, generate_series(1, 99) g WHERE b.id = $1`, c.id); err != nil {
		t.Fatal(err)
	}
	if r := c.guestSays("one more"); r.status != 409 || r.str("error", "code") != "CHAT_FULL" {
		t.Errorf("the 101st from one side: %d %s", r.status, r.raw)
	}
	if r := c.hotelSays("We read you"); r.status != 200 {
		t.Errorf("the other side still writes: %d %s", r.status, r.raw)
	}
}

func TestSupportReadsAChatAndTheAccountChoicesCoverIt(t *testing.T) {
	ctx := context.Background()
	c := newChat(t, 353, true)
	c.guestSays("My private question")
	c.hotelSays("Our answer")

	admin := adminClient(t)
	r := admin.do("GET", "/admin/bookings/"+c.id+"/messages", nil)
	if got := messagesOf(t, r); len(got) != 2 || got[0]["body"] != "My private question" {
		t.Fatalf("support reads the chat: %s", r.raw)
	}
	var reads int
	pool.QueryRow(ctx, `SELECT count(*) FROM audit_log WHERE action = 'booking_chat_read' AND details->>'booking_id' = $1`, c.id).Scan(&reads)
	if reads != 1 {
		t.Errorf("each read is recorded: %d", reads)
	}
	// Reading as support does not mark anything read for the two sides.
	if h := c.hotel.do("GET", "/partner/bookings/"+c.id, nil); h.num("unread_messages") != 1 {
		t.Errorf("still unread for the hotel: %s", h.raw)
	}
	var ref string
	pool.QueryRow(ctx, `SELECT code FROM bookings WHERE id = $1`, c.id).Scan(&ref)
	list := admin.do("GET", "/admin/bookings?q="+ref, nil)
	if items, _ := list.body["items"].([]any); len(items) != 1 || items[0].(map[string]any)["messages"] != float64(2) {
		t.Errorf("the admin's list says there is a chat: %s", list.raw)
	}

	if e := c.guest.do("GET", "/me/export", nil); e.status != 200 || !strings.Contains(string(e.raw), "My private question") || !strings.Contains(string(e.raw), "Our answer") {
		t.Errorf("the export has the chat: %d %s", e.status, e.raw)
	}
	if x := c.guest.do("POST", "/bookings/"+c.id+"/cancel", nil); x.status != 200 {
		t.Fatalf("cancel: %d %s", x.status, x.raw)
	}
	if x := c.guest.do("DELETE", "/me/account", map[string]string{"confirm": "DELETE"}); x.status != 200 {
		t.Fatalf("delete account: %d %s", x.status, x.raw)
	}
	got := messagesOf(t, c.hotel.do("GET", "/partner/bookings/"+c.id+"/messages", nil))
	if len(got) != 2 || got[0]["body"] != "[deleted]" || got[1]["body"] != "Our answer" {
		t.Errorf("the guest's words go, the hotel's stay: %v", got)
	}
}
