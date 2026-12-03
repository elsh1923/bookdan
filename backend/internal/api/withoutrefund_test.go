package api

import (
	"strings"
	"testing"
)

// A pay-at-hotel booking took no money, so no alert about it may promise a refund.
func TestAlertsForUnpaidBookingsPromiseNoRefund(t *testing.T) {
	for kind, msg := range guestMessages {
		if got := withoutRefund(msg[1]); strings.Contains(got, "refund") {
			t.Errorf("%s still promises a refund: %q", kind, got)
		}
	}
}
