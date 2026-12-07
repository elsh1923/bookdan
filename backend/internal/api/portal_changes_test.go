package api_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// Day 10: the admin's "Hotel changes" said only "edited the hotel details", and a general question from an owner with two hotels was always
// filed under the first of them.
func TestPortalChangesNameTheFieldsAndQuestionsNameTheHotel(t *testing.T) {
	owner := hotelFor(t)
	admin := adminClient(t)

	before := owner.do("GET", "/partner/hotels/"+meskel, nil)
	if before.status != 200 {
		t.Fatalf("read: %d %s", before.status, before.raw)
	}
	body := func(phone string) map[string]any {
		return map[string]any{
			"name": before.str("name"), "type": before.str("type"), "city": before.str("city"), "area": before.str("area"), "address": before.str("address"), "phone": phone,
			"description": before.str("description"), "description_am": before.body["description_am"], "directions": before.body["directions"], "directions_am": before.body["directions_am"],
			"lat": before.body["lat"], "lng": before.body["lng"], "amenities": before.body["amenities"], "house_rules": before.body["house_rules"],
			"pay_at_hotel": before.body["pay_at_hotel"], "check_in_time": before.str("check_in_time"), "check_out_time": before.str("check_out_time"), "status": before.str("status"),
		}
	}
	newPhone := fmt.Sprintf("+251 911 %06d", time.Now().UnixNano()%1000000)
	if r := owner.do("PUT", "/partner/hotels/"+meskel, body(newPhone)); r.status != 200 {
		t.Fatalf("edit: %d %s", r.status, r.raw)
	}
	defer owner.do("PUT", "/partner/hotels/"+meskel, body(before.str("phone")))

	act := admin.do("GET", "/admin/activity?limit=20&by=hotel", nil)
	var changed []any
	for _, it := range act.body["items"].([]any) {
		m := it.(map[string]any)
		if m["action"] == "admin_hotel_updated" && m["property_id"] == meskel {
			changed, _ = m["details"].(map[string]any)["changed"].([]any)
			break
		}
	}
	if len(changed) != 1 || changed[0] != "phone" {
		t.Errorf("the record names only the changed field: %v (%s)", changed, act.raw)
	}

	// A general question can name one of the owner's hotels; a hotel that is not theirs is refused. (Other tests leave this owner with open
	// questions, and an owner may only have a few waiting at once.)
	if _, err := pool.Exec(context.Background(), `UPDATE support_tickets SET status = 'closed', closed_at = now() WHERE status <> 'closed' AND user_id IN (SELECT user_id FROM property_staff WHERE property_id = $1 AND role = 'owner')`, meskel); err != nil {
		t.Fatal(err)
	}
	q := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "question", "subject": "Which hotel is this about", "message": "About this hotel.", "property_id": meskel})
	if q.status != 200 {
		t.Fatalf("question: %d %s", q.status, q.raw)
	}
	if got := admin.do("GET", "/admin/support/tickets/"+q.str("id"), nil); got.str("ticket", "hotel") != before.str("name") {
		t.Errorf("filed under the chosen hotel: %s", got.raw)
	}
	admin.do("POST", "/admin/support/tickets/"+q.str("id")+"/close", nil)
	if r := owner.do("POST", "/partner/support/tickets", map[string]any{"kind": "question", "subject": "Not my hotel", "message": "x", "property_id": "00000000-0000-0000-0000-000000000000"}); r.status != 404 {
		t.Errorf("a hotel that is not theirs is refused: %d %s", r.status, r.raw)
	}
}
