package api_test

import (
	"context"
	"fmt"
	"strings"
	"testing"
	"time"
)

func hotelTicket(c *client, kind, subject, message, booking string) resp {
	body := map[string]any{"kind": kind, "subject": subject, "message": message}
	if booking != "" {
		body["booking_id"] = booking
	}
	return c.do("POST", "/partner/support/tickets", body)
}

func TestHotelStaffCanWriteToSupportAndSupportAnswers(t *testing.T) {
	n := time.Now().UnixNano()
	g, _ := supportGuest(t, "hsg")
	hotel := hotelFor(t)
	admin := adminClient(t)
	desk := receptionist(t, admin, "hsdesk")
	id, _, _, _ := confirmedBooking(t, g, hotel, 84, 86, fmt.Sprintf("hs-%d", n))

	r := hotelTicket(hotel, "problem", "A guest says the QR code does not scan", "The guest of this booking cannot be checked in with the QR code.", id)
	if r.status != 200 {
		t.Fatalf("open: %d %s", r.status, r.raw)
	}
	tid := r.str("id")
	general := hotelTicket(hotel, "question", "How do payouts work?", "When is our money paid out?", "")
	if general.status != 200 {
		t.Fatalf("general: %d %s", general.status, general.raw)
	}

	// The admin sees which hotel asks, and the booking next to it.
	got := admin.do("GET", "/admin/support/tickets/"+tid, nil)
	if got.str("ticket", "hotel") != "Meskel Square Palace Hotel" || got.str("ticket", "booking", "status") != "CONFIRMED" {
		t.Errorf("the admin sees the hotel and the booking: %s", got.raw)
	}
	if q := admin.do("GET", "/admin/support/tickets", nil); !strings.Contains(string(q.raw), "Meskel Square Palace Hotel") {
		t.Errorf("the queue names the hotel: %s", q.raw)
	}
	if a := admin.do("POST", "/admin/support/tickets/"+tid+"/reply", map[string]string{"message": "Ask for the 4-digit PIN instead, it works the same."}); a.status != 200 {
		t.Fatalf("answer: %d %s", a.status, a.raw)
	}
	tk := hotel.do("GET", "/partner/support/tickets/"+tid, nil)
	if tk.str("ticket", "status") != "answered" || !strings.Contains(string(tk.raw), "4-digit PIN") || strings.Contains(string(tk.raw), "admin@") {
		t.Errorf("the hotel reads the answer from Support: %s", tk.raw)
	}
	if r := hotel.do("POST", "/partner/support/tickets/"+tid+"/messages", map[string]string{"message": "Thank you, that worked."}); r.status != 200 {
		t.Errorf("the hotel replies: %d", r.status)
	}
	if list := hotel.do("GET", "/partner/support/tickets", nil); !strings.Contains(string(list.raw), tid) || !strings.Contains(string(list.raw), general.str("id")) {
		t.Errorf("the hotel's list: %s", list.raw)
	}

	// Privacy: a colleague, a guest and a signed-out caller cannot read it; the guest app's endpoints are not the hotel's.
	if x := desk.do("GET", "/partner/support/tickets/"+tid, nil); x.status != 404 {
		t.Errorf("a colleague's request is theirs: %d", x.status)
	}
	if x := g.do("GET", "/support/tickets/"+tid, nil); x.status != 404 {
		t.Errorf("a guest cannot read a hotel's request: %d", x.status)
	}
	if x := hotel.do("GET", "/support/tickets", nil); x.status != 401 {
		t.Errorf("the hotel's token does not work on the guest endpoints: %d", x.status)
	}
	if x := newClient(t, "partner").do("GET", "/partner/support/tickets", nil); x.status != 401 {
		t.Errorf("signed out: %d", x.status)
	}
	if x := g.do("GET", "/partner/support/tickets", nil); x.status != 401 {
		t.Errorf("a guest token does not work on the hotel endpoints: %d", x.status)
	}
}

func TestAHotelRequestMustBeAboutItsOwnBookings(t *testing.T) {
	n := time.Now().UnixNano()
	g, _ := supportGuest(t, "hso")
	hotel := hotelFor(t)
	desk := receptionist(t, adminClient(t), "hsodesk") // staff of Meskel only (the demo owner is staff of several hotels)
	// A booking at another hotel (Bole takes pay at hotel).
	other := hold(g, quote(g, bole, boleSingle, 88, 89, 1, 1).str("id"), fmt.Sprintf("hs-o-%d", n)).str("id")
	g.do("POST", "/bookings/"+other+"/pay", map[string]string{"method": "pay_at_hotel"})
	if r := hotelTicket(desk, "problem", "Not our booking", "A booking of another hotel.", other); r.status != 404 {
		t.Errorf("another hotel's booking: %d %s", r.status, r.raw)
	}
	held := hold(g, quote(g, meskel, standard, 90, 91, 1, 1).str("id"), fmt.Sprintf("hs-h-%d", n)).str("id")
	if r := hotelTicket(hotel, "problem", "A hold", "Not even booked yet.", held); r.status != 404 {
		t.Errorf("a hold is not a booking yet: %d", r.status)
	}
	for name, r := range map[string]resp{
		"bad kind":      hotelTicket(hotel, "dispute", "Not allowed", "Disputes are the guests'.", ""),
		"short subject": hotelTicket(hotel, "question", "Hi", "Text", ""),
		"empty message": hotelTicket(hotel, "question", "A real subject", "  ", ""),
		"bad booking":   hotelTicket(hotel, "question", "A real subject", "Text", "not-a-uuid"),
	} {
		if r.status == 200 || r.status >= 500 {
			t.Errorf("%s: %d", name, r.status)
		}
	}
	// The limit of five waiting requests applies to a hotel too.
	var ok int
	for i := 0; i < 7; i++ {
		if hotelTicket(hotel, "question", fmt.Sprintf("Question %d about something", i), "Text", "").status == 200 {
			ok++
		}
	}
	if ok > 5 {
		t.Errorf("at most five waiting requests: %d", ok)
	}
}

// B2: a hotel's request used to be written as "guest" (its first message and every reply), so the admin page could not tell the hotel's staff from a guest
// except by the hotel on the ticket, and a hotel named for a request was not checked against a booking it was filed with.
func TestAHotelsSupportMessagesAreSignedAsTheHotelAndTheHotelNamedMustBeTheirs(t *testing.T) {
	ctx := context.Background()
	n := time.Now().UnixNano()
	owner := hotelFor(t)
	admin := adminClient(t)
	desk := receptionist(t, admin, "hsigndesk") // staff of Meskel only
	// Other tests leave this owner with waiting requests, and only a few may wait at once.
	pool.Exec(ctx, `UPDATE support_tickets SET status = 'closed', closed_at = now() WHERE status <> 'closed' AND user_id IN (SELECT user_id FROM property_staff WHERE property_id = $1 AND role = 'owner')`, meskel)

	authors := func(ticket string) []string {
		t.Helper()
		rows, err := pool.Query(ctx, `SELECT author || '|' || from_staff::text FROM support_messages WHERE ticket_id = $1 ORDER BY created_at, id`, ticket)
		if err != nil {
			t.Fatal(err)
		}
		defer rows.Close()
		var out []string
		for rows.Next() {
			var a string
			rows.Scan(&a)
			out = append(out, a)
		}
		return out
	}

	// 1. A question about Bole: filed under Bole, signed "hotel:Bole Garden Guesthouse", and not as BOOKADDIS's staff.
	b := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "question", "subject": "About the Bole rooms", "message": "How do I close a room?", "property_id": strings.ToUpper(bole)})
	if b.status != 200 {
		t.Fatalf("a question about Bole (the id in capitals): %d %s", b.status, b.raw)
	}
	tid := b.str("id")
	if got := authors(tid); len(got) != 1 || got[0] != "hotel:Bole Garden Guesthouse|false" {
		t.Errorf("the first message is the hotel's: %v", got)
	}
	// 2. The hotel's reply is signed the same way, and the ticket waits for support again.
	if r := owner.do("POST", "/partner/support/tickets/"+tid+"/messages", map[string]string{"message": "One more thing."}); r.status != 200 {
		t.Fatalf("reply: %d %s", r.status, r.raw)
	}
	if got := authors(tid); len(got) != 2 || got[1] != "hotel:Bole Garden Guesthouse|false" {
		t.Errorf("the reply is the hotel's too: %v", got)
	}
	// 3. The admin page reads both as the hotel (with its name), and the hotel's own view calls them the hotel without anyone's address.
	adm := admin.do("GET", "/admin/support/tickets/"+tid, nil)
	for _, m := range adm.body["ticket"].(map[string]any)["messages"].([]any) {
		mm := m.(map[string]any)
		if mm["role"] != "hotel" || mm["author"] != "hotel:Bole Garden Guesthouse" {
			t.Errorf("the admin reads the hotel's messages as the hotel: %v", mm)
		}
	}
	if adm.str("ticket", "hotel") != "Bole Garden Guesthouse" {
		t.Errorf("filed under Bole: %s", adm.raw)
	}
	own := owner.do("GET", "/partner/support/tickets/"+tid, nil)
	for _, m := range own.body["ticket"].(map[string]any)["messages"].([]any) {
		if mm := m.(map[string]any); mm["role"] != "hotel" || strings.Contains(mm["author"].(string), "@") {
			t.Errorf("the hotel reads its own messages as the hotel: %v", mm)
		}
	}
	// 4. Support's answer is not the hotel's.
	if a := admin.do("POST", "/admin/support/tickets/"+tid+"/reply", map[string]string{"message": "Open the Rooms tab and choose Close rooms."}); a.status != 200 {
		t.Fatalf("answer: %d %s", a.status, a.raw)
	}
	if got := authors(tid); len(got) != 3 || strings.HasPrefix(got[2], "hotel:") || !strings.HasSuffix(got[2], "|true") {
		t.Errorf("support's answer is signed by support: %v", got)
	}
	// 5. A request that was written before this change ("guest") still reads fine, as the hotel's own.
	old := hotelTicket(owner, "question", "An older request", "Written the old way.", "")
	pool.Exec(ctx, `UPDATE support_messages SET author = 'guest' WHERE ticket_id = $1`, old.str("id"))
	if r := owner.do("GET", "/partner/support/tickets/"+old.str("id"), nil); r.status != 200 || r.str("ticket", "subject") != "An older request" {
		t.Errorf("an older request still opens: %d %s", r.status, r.raw)
	}
	if r := owner.do("POST", "/partner/support/tickets/"+old.str("id")+"/messages", map[string]string{"message": "A reply to the older one."}); r.status != 200 {
		t.Errorf("an older request can still be answered: %d", r.status)
	}

	// 6. The hotel named must be one the person works for, and with a booking it must be that booking's hotel.
	g, _ := supportGuest(t, "hsign")
	id, _, _, _ := confirmedBooking(t, g, owner, 112, 114, fmt.Sprintf("hsign-%d", n)) // a booking at Meskel
	if r := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "problem", "subject": "Wrong hotel named", "message": "This booking is at Meskel.", "booking_id": id, "property_id": bole}); r.status != 400 {
		t.Errorf("a booking and a different hotel: %d %s", r.status, r.raw)
	}
	if r := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "problem", "subject": "Right hotel named", "message": "This booking is at Meskel.", "booking_id": id, "property_id": meskel}); r.status != 200 {
		t.Errorf("a booking and its own hotel: %d %s", r.status, r.raw)
	}
	if r := desk.do("POST", "/partner/support/tickets", map[string]any{"kind": "question", "subject": "Not my hotel", "message": "A receptionist of Meskel naming Bole.", "property_id": bole}); r.status != 404 {
		t.Errorf("a hotel the person does not work for: %d %s", r.status, r.raw)
	}
	for name, id := range map[string]string{"an unknown hotel": "00000000-0000-0000-0000-00000000dead", "not an id": "bole"} {
		if r := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "question", "subject": "Unknown hotel", "message": "x", "property_id": id}); r.status != 404 {
			t.Errorf("%s: %d", name, r.status)
		}
	}
	// 7. A guest has no hotel to name: refused, and a guest's own words stay "guest".
	if r := g.do("POST", "/support/tickets", map[string]any{"kind": "question", "subject": "Naming a hotel", "message": "I am a guest.", "property_id": meskel}); r.status != 400 {
		t.Errorf("a guest naming a hotel: %d %s", r.status, r.raw)
	}
	gt := g.do("POST", "/support/tickets", map[string]any{"kind": "question", "subject": "A guest asks", "message": "Hello from a guest."})
	if gt.status != 200 {
		t.Fatalf("guest ticket: %d %s", gt.status, gt.raw)
	}
	if got := authors(gt.str("id")); len(got) != 1 || got[0] != "guest|false" {
		t.Errorf("a guest's message is the guest's: %v", got)
	}
	if r := g.do("POST", "/support/tickets/"+gt.str("id")+"/messages", map[string]string{"message": "Another."}); r.status != 200 {
		t.Fatalf("guest reply: %d", r.status)
	}
	if got := authors(gt.str("id")); len(got) != 2 || got[1] != "guest|false" {
		t.Errorf("a guest's reply is the guest's: %v", got)
	}
}
