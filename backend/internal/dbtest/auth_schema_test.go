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

const bcryptLike = "$2a$12$abcdefghijklmnopqrstuuJ1v0fKz3o6S2QH9a5y3o4Wn7tqFz9xK" // shaped like a bcrypt hash (the database only checks the shape)

func uniq(prefix string) string { return fmt.Sprintf("%s-%d", prefix, time.Now().UnixNano()) }

func TestAGoogleAccountBelongsToOneUser(t *testing.T) {
	sub := uniq("google-sub")
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		// A Google sign-in brings a verified email: that is the account's identifier.
		one(t, tx, `INSERT INTO users (email, google_sub) VALUES ($1, $2) RETURNING id`, uniq("g")+"@example.com", sub)
		_, err := tx.Exec(`INSERT INTO users (email, google_sub) VALUES ($1, $2)`, uniq("h")+"@example.com", sub)
		dbtest.MustFail(t, err, "users_google_sub_key")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		_, err := tx.Exec(`INSERT INTO users (email, google_sub) VALUES ($1, '')`, uniq("e")+"@example.com")
		dbtest.MustFail(t, err, "users_google_sub_check")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		// Still no account without a phone or an email, Google or not.
		_, err := tx.Exec(`INSERT INTO users (google_sub) VALUES ($1)`, uniq("lonely"))
		dbtest.MustFail(t, err, "users_has_identifier")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		// Phone accounts, email accounts and accounts with both keep working with none of the new columns.
		one(t, tx, `INSERT INTO users (phone) VALUES ('+251911000047') RETURNING id`)
		one(t, tx, `INSERT INTO users (email, phone, google_sub) VALUES ($1, '+251911000048', $2) RETURNING id`, uniq("both")+"@example.com", uniq("sub"))
	})
}

func TestOnlyAPasswordHashIsStoredWithItsDate(t *testing.T) {
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		_, err := tx.Exec(`INSERT INTO users (email, password_hash, password_updated_at) VALUES ($1, 'hunter22', now())`, uniq("plain")+"@example.com")
		dbtest.MustFail(t, err, "users_password_hash_check")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		_, err := tx.Exec(`INSERT INTO users (email, password_hash) VALUES ($1, $2)`, uniq("nodate")+"@example.com", bcryptLike)
		dbtest.MustFail(t, err, "users_password_dated")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		_, err := tx.Exec(`INSERT INTO users (email, failed_password_attempts) VALUES ($1, -1)`, uniq("neg")+"@example.com")
		dbtest.MustFail(t, err, "users_failed_password_attempts_check")
	})
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		id := one(t, tx, `INSERT INTO users (email, password_hash, password_updated_at) VALUES ($1, $2, now()) RETURNING id`, uniq("ok")+"@example.com", bcryptLike)
		var attempts int
		var locked sql.NullTime
		if err := tx.QueryRow(`SELECT failed_password_attempts, password_locked_until FROM users WHERE id = $1`, id).Scan(&attempts, &locked); err != nil {
			t.Fatal(err)
		}
		if attempts != 0 || locked.Valid {
			t.Fatalf("a new password starts unlocked with no failures: %d %v", attempts, locked)
		}
		one(t, tx, `INSERT INTO password_attempts (ip, identifier, ok) VALUES ('192.0.2.1', 'x@example.com', false) RETURNING id::text`)
	})
}

// The migration's Down undoes its Up, and Up runs again on top: tried inside a transaction that is rolled back, so the shared test
// database is left as it was.
func TestPasswordGoogleMigrationGoesDownAndUpCleanly(t *testing.T) {
	b, err := fs.ReadFile(db.Migrations, "migrations/00047_password_google_auth.sql")
	if err != nil {
		t.Fatal(err)
	}
	src := string(b)
	i := strings.Index(src, "-- +goose Down")
	if i < 0 {
		t.Fatal("no Down section")
	}
	up, down := strings.TrimPrefix(src[:i], "-- +goose Up"), src[i+len("-- +goose Down"):]
	columns := func(tx *sql.Tx) int {
		var n int
		if err := tx.QueryRow(`SELECT count(*) FROM information_schema.columns WHERE table_schema = 'app' AND table_name = 'users'
			AND column_name IN ('google_sub', 'password_hash', 'password_updated_at', 'failed_password_attempts', 'password_locked_until')`).Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	attemptsTable := func(tx *sql.Tx) bool {
		var ok bool
		if err := tx.QueryRow(`SELECT to_regclass('app.password_attempts') IS NOT NULL`).Scan(&ok); err != nil {
			t.Fatal(err)
		}
		return ok
	}
	dbtest.Tx(t, conn, func(tx *sql.Tx) {
		if columns(tx) != 5 || !attemptsTable(tx) {
			t.Fatal("the migration is applied in the test database")
		}
		if _, err := tx.Exec(down); err != nil {
			t.Fatalf("down: %v", err)
		}
		if columns(tx) != 0 || attemptsTable(tx) {
			t.Fatal("down leaves nothing behind")
		}
		if _, err := tx.Exec(up); err != nil {
			t.Fatalf("up again: %v", err)
		}
		if columns(tx) != 5 || !attemptsTable(tx) {
			t.Fatal("up again restores everything")
		}
	})
}
