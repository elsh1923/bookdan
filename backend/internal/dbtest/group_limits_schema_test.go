package dbtest_test

import (
	"database/sql"
	"fmt"
	"io/fs"
	"strings"
	"testing"
	"time"

	"github.com/bookdan/backend/db"
	"github.com/bookdan/backend/internal/dbtest"
)

// groupQuote tries to save a price for this many rooms and guests.
func groupQuote(tx *sql.Tx, user, property, roomType string, guests, rooms int) (id string, err error) {
	err = tx.QueryRow(`INSERT INTO quotes (user_id, property_id, room_type_id, check_in, check_out, guests, rooms, currency,
		base_santim, service_santim, vat_santim, total_santim, deposit_santim, balance_due_santim, price_snapshot, expires_at)
		VALUES ($1, $2, $3, '2026-11-01', '2027-01-15', $4, $5, 'ETB', 320000, 0, 48000, 368000, 368000, 0, '{}', now() + interval '10 minutes')
		RETURNING id`, user, property, roomType, guests, rooms).Scan(&id)
	return id, err
}

func groupBooking(tx *sql.Tx, quote, user, property, roomType string, guests, rooms int) error {
	_, err := tx.Exec(`INSERT INTO bookings (code, quote_id, user_id, property_id, room_type_id, check_in, check_out, guests, rooms, guest_name, currency,
		base_santim, service_santim, vat_santim, total_santim, deposit_santim, balance_due_santim, hold_expires_at)
		VALUES ($1, $2, $3, $4, $5, '2026-11-01', '2027-01-15', $6, $7, 'Hanna Tesfaye', 'ETB', 320000, 0, 48000, 368000, 368000, 0, now() + interval '15 minutes')`,
		fmt.Sprintf("BD-%06d", time.Now().UnixNano()%1000000), quote, user, property, roomType, guests, rooms)
	return err
}

func TestAGroupBookingCanHoldUpToAHundredRooms(t *testing.T) {
	setup := func(tx *sql.Tx) (user, property, roomType string) {
		user = newUser(t, tx)
		property = newProperty(t, tx)
		return user, property, newRoomType(t, tx, property, 150)
	}
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		user, property, rt := setup(tx)
		for _, n := range []int{10, 12, 100} {
			quote, err := groupQuote(tx, user, property, rt, n, n)
			if err != nil {
				t.Fatalf("a quote for %d rooms: %v", n, err)
			}
			if err := groupBooking(tx, quote, user, property, rt, n, n); err != nil {
				t.Fatalf("a booking for %d rooms: %v", n, err)
			}
		}
	})
	for _, rooms := range []int{0, 101} {
		dbtest.Tx(t, conn, func(tx *sql.Tx) {
			user, property, rt := setup(tx)
			_, err := groupQuote(tx, user, property, rt, 200, rooms)
			dbtest.MustFail(t, err, "quotes_rooms_check")
		})
		dbtest.Tx(t, conn, func(tx *sql.Tx) {
			user, property, rt := setup(tx)
			quote, err := groupQuote(tx, user, property, rt, 200, 1)
			if err != nil {
				t.Fatal(err)
			}
			dbtest.MustFail(t, groupBooking(tx, quote, user, property, rt, 200, rooms), "bookings_rooms_check")
		})
	}
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		user, property, rt := setup(tx)
		_, err := groupQuote(tx, user, property, rt, 11, 12) // fewer guests than rooms
		dbtest.MustFail(t, err, "quote_guests_cover_rooms")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		user, property, rt := setup(tx)
		quote, err := groupQuote(tx, user, property, rt, 12, 12)
		if err != nil {
			t.Fatal(err)
		}
		dbtest.MustFail(t, groupBooking(tx, quote, user, property, rt, 11, 12), "booking_guests_cover_rooms")
	})
}

// Down puts the 9-room limit back and Up lifts it again. With a bigger booking already saved, Down refuses rather than touching it.
func TestGroupLimitMigrationGoesDownAndUpCleanly(t *testing.T) {
	b, err := fs.ReadFile(db.Migrations, "migrations/00048_larger_group_bookings.sql")
	if err != nil {
		t.Fatal(err)
	}
	src := string(b)
	i := strings.Index(src, "-- +goose Down")
	if i < 0 {
		t.Fatal("no Down section")
	}
	up, down := strings.TrimPrefix(src[:i], "-- +goose Up"), src[i+len("-- +goose Down"):]
	try := func(tx *sql.Tx, rooms int) error {
		user := newUser(t, tx)
		property := newProperty(t, tx)
		rt := newRoomType(t, tx, property, 150)
		if _, err := tx.Exec(`SAVEPOINT sp`); err != nil {
			t.Fatal(err)
		}
		_, err := groupQuote(tx, user, property, rt, rooms, rooms)
		if _, rerr := tx.Exec(`ROLLBACK TO SAVEPOINT sp`); rerr != nil {
			t.Fatal(rerr)
		}
		return err
	}
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		if _, err := tx.Exec(down); err != nil {
			t.Fatalf("down: %v", err)
		}
		if err := try(tx, 9); err != nil {
			t.Fatalf("after down, 9 rooms still work: %v", err)
		}
		if err := try(tx, 10); err == nil {
			t.Fatal("after down, 10 rooms are refused again")
		}
		if _, err := tx.Exec(up); err != nil {
			t.Fatalf("up again: %v", err)
		}
		if err := try(tx, 100); err != nil {
			t.Fatalf("up again lifts the limit: %v", err)
		}
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		user := newUser(t, tx)
		property := newProperty(t, tx)
		rt := newRoomType(t, tx, property, 150)
		if _, err := groupQuote(tx, user, property, rt, 12, 12); err != nil {
			t.Fatal(err)
		}
		_, err := tx.Exec(down)
		dbtest.MustFail(t, err, "quotes_rooms_check")
	})
}
