package api_test

import (
	"context"
	"testing"
)

// The quote shows the service charge on its own, so the checkout can list it; the subtotal still includes it and the total is unchanged.
func TestTheQuoteShowsTheServiceCharge(t *testing.T) {
	ctx := context.Background()
	before := loadPricing(t)
	t.Cleanup(func() {
		_, _ = pool.Exec(ctx, `UPDATE pricing_config SET service_bps = $1 WHERE id = 1`, before.service)
	})

	guest := newClient(t, "guest")
	guest.signIn("email", uniqueEmail("service"))
	for _, bps := range []int64{1000, 0} {
		if _, err := pool.Exec(ctx, `UPDATE pricing_config SET service_bps = $1 WHERE id = 1`, bps); err != nil {
			t.Fatal(err)
		}
		q := quote(guest, meskel, standard, 380, 382, 2, 1)
		if q.status != 200 {
			t.Fatalf("quote: %d %s", q.status, q.raw)
		}
		subtotal, service, vat, total := int64(q.num("subtotal_santim")), int64(q.num("service_santim")), int64(q.num("vat_santim")), int64(q.num("total_santim"))
		rooms := subtotal - service
		if want := (rooms*bps + 5000) / 10000; service != want || (bps > 0 && service == 0) {
			t.Fatalf("service %d bps: want %d santim on %d, got %d: %s", bps, want, rooms, service, q.raw)
		}
		if subtotal+vat != total {
			t.Fatalf("the subtotal (rooms + service) plus VAT is the total: %s", q.raw)
		}
	}
}
