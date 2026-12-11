package api

import (
	"context"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/jackc/pgx/v5"
	"golang.org/x/crypto/bcrypt"

	"github.com/bookdan/backend/internal/httpx"
)

// Passwords are optional: every account can still sign in with a one-time code. A password is only ever set by someone who has proved they
// own the email or phone (a code, or being signed in), so nobody can claim another person's address with a password first.
//
// Guessing is limited three ways: 5 wrong passwords lock the address for 15 minutes (whether or not an account uses it, so the lock says
// nothing about who has an account); 30 wrong passwords from one connection in 15 minutes stop that connection; and a wrong password and an
// unknown address get the same answer in about the same time.

const (
	bcryptCost         = 12
	passwordMinRunes   = 8
	passwordMaxBytes   = 72 // bcrypt reads at most 72 bytes
	passwordMaxFails   = 5
	passwordLockFor    = 15 * time.Minute
	passwordIPWindow   = 15 * time.Minute
	passwordMaxFailsIP = 30

	codeBadCredentials = "INVALID_CREDENTIALS"
	codeWeakPassword   = "WEAK_PASSWORD"
	codeWrongPassword  = "WRONG_PASSWORD"
	codePasswordExists = "PASSWORD_EXISTS"
	codeNoAccount      = "NO_ACCOUNT"
)

var errBadCredentials = fail(http.StatusUnauthorized, codeBadCredentials, "The email, phone number or password is wrong")

// checkNewPassword applies the password rules: 8 to 72 characters (bcrypt's limit is 72 bytes: Amharic letters take 3), not only spaces.
func checkNewPassword(p string) error {
	if !utf8.ValidString(p) || utf8.RuneCountInString(p) < passwordMinRunes || len(p) > passwordMaxBytes || strings.TrimFunc(p, unicode.IsSpace) == "" {
		return fail(http.StatusBadRequest, codeWeakPassword, "Use a password of 8 to 72 characters (Amharic letters count as three)")
	}
	return nil
}

func bcryptHash(p string) (string, error) {
	h, err := bcrypt.GenerateFromPassword([]byte(p), bcryptCost)
	return string(h), err
}

var (
	bcryptDummyOnce sync.Once
	bcryptDummy     []byte
)

// spendBcryptTime compares against a hash nobody has, so an unknown address takes as long to refuse as a wrong password.
func spendBcryptTime(p string) {
	bcryptDummyOnce.Do(func() {
		bcryptDummy, _ = bcrypt.GenerateFromPassword([]byte("no account has this password"), bcryptCost)
	})
	_ = bcrypt.CompareHashAndPassword(bcryptDummy, []byte(p))
}

func lockedOut() error {
	return fail(http.StatusTooManyRequests, codeTooMany, fmt.Sprintf("Too many wrong passwords. Try again in %d minutes, or sign in with a code.", int(passwordLockFor.Minutes())))
}

// passwordLimits refuses before any password is checked: a connection with too many wrong passwords, or an address that is locked.
func (s *Server) passwordLimits(ctx context.Context, ip, identifier string) error {
	if ip != "" {
		var n int
		if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM password_attempts WHERE ip = $1::inet AND NOT ok AND created_at > now() - $2::interval`,
			ip, fmt.Sprintf("%d seconds", int(passwordIPWindow.Seconds()))).Scan(&n); err != nil {
			return err
		}
		if n >= passwordMaxFailsIP {
			return fail(http.StatusTooManyRequests, codeTooMany, "Too many wrong passwords from this connection. Try again later, or sign in with a code.")
		}
	}
	// Wrong passwords for this address since its last success (or its last reset), within the lock period. Counted from the attempts, so an
	// address no account uses locks exactly like one that does.
	var n int
	if err := s.pool.QueryRow(ctx, `SELECT count(*) FROM password_attempts WHERE identifier = $1 AND NOT ok AND created_at > now() - $2::interval
		AND created_at > coalesce((SELECT max(created_at) FROM password_attempts WHERE identifier = $1 AND ok), '-infinity')`,
		identifier, fmt.Sprintf("%d seconds", int(passwordLockFor.Seconds()))).Scan(&n); err != nil {
		return err
	}
	if n >= passwordMaxFails {
		return lockedOut()
	}
	var locked bool
	if err := s.pool.QueryRow(ctx, `SELECT EXISTS (SELECT 1 FROM users WHERE (email = $1 OR phone = $1) AND password_locked_until > now())`, identifier).Scan(&locked); err != nil {
		return err
	}
	if locked {
		return lockedOut()
	}
	return nil
}

// recordPasswordFail notes a wrong password (outside any transaction, so it stays) and locks the account after the fifth in a row.
func (s *Server) recordPasswordFail(ctx context.Context, ip, identifier, userID string) {
	_, _ = s.pool.Exec(ctx, `INSERT INTO password_attempts (ip, identifier, ok) VALUES (NULLIF($1, '')::inet, $2, false)`, ip, identifier)
	if userID != "" {
		// The fifth wrong password in a row locks the account, and the count starts again for after the lock.
		_, _ = s.pool.Exec(ctx, `UPDATE users SET
			password_locked_until = CASE WHEN failed_password_attempts + 1 >= $2 THEN now() + $3::interval ELSE password_locked_until END,
			failed_password_attempts = CASE WHEN failed_password_attempts + 1 >= $2 THEN 0 ELSE failed_password_attempts + 1 END
			WHERE id = $1`, userID, passwordMaxFails, fmt.Sprintf("%d seconds", int(passwordLockFor.Seconds())))
	}
}

// clearPasswordFails ends a lock: after the right password, or a new password set with a code.
func clearPasswordFails(ctx context.Context, tx pgx.Tx, ip, identifier, userID string) error {
	if _, err := tx.Exec(ctx, `INSERT INTO password_attempts (ip, identifier, ok) VALUES (NULLIF($1, '')::inet, $2, true)`, ip, identifier); err != nil {
		return err
	}
	_, err := tx.Exec(ctx, `UPDATE users SET failed_password_attempts = 0, password_locked_until = NULL WHERE id = $1`, userID)
	return err
}

// passwordLogin: POST /v1/auth/password/login {type, value, password}. Same headers and session as signing in with a code.
func (s *Server) passwordLogin(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		identity
		Password string `json:"password"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	dev, err := sessionHeaders(r)
	if err != nil {
		return err
	}
	id, _, err := in.identity.clean()
	if err != nil {
		return errBadCredentials // a malformed address is not an account either
	}
	if in.Password == "" || len(in.Password) > 1024 {
		return errBadCredentials
	}
	ctx, ip := r.Context(), clientIP(r)
	if err := s.passwordLimits(ctx, ip, id.Value); err != nil {
		return err
	}
	col := "phone"
	if id.Type == "email" {
		col = "email"
	}
	var userID string
	var hash *string
	err = s.pool.QueryRow(ctx, `SELECT id, password_hash FROM users WHERE `+col+` = $1`, id.Value).Scan(&userID, &hash)
	if err != nil && err != pgx.ErrNoRows {
		return err
	}
	if hash == nil {
		spendBcryptTime(in.Password) // no account, or no password: the same answer, in the same time
		s.recordPasswordFail(ctx, ip, id.Value, userID)
		return errBadCredentials
	}
	if bcrypt.CompareHashAndPassword([]byte(*hash), []byte(in.Password)) != nil {
		s.recordPasswordFail(ctx, ip, id.Value, userID)
		return errBadCredentials
	}
	var out tokensOut
	err = s.tx(ctx, func(tx pgx.Tx) error {
		// The password is right: now the account's state may be told (suspended, or not hotel staff in the hotel app).
		uid, role, err := s.userFor(ctx, tx, id, dev.app)
		if err != nil {
			return err
		}
		if uid != userID {
			return errBadCredentials // the address moved to another account between the two reads
		}
		if err := clearPasswordFails(ctx, tx, ip, id.Value, userID); err != nil {
			return err
		}
		if out, err = s.startSession(ctx, tx, userID, role, dev); err != nil {
			return err
		}
		out.Identity = &id
		return nil
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// withCode runs fn after checking a one-time code for the address; a wrong code is counted against the code (outside fn's transaction).
func (s *Server) withCode(ctx context.Context, id identity, code string, fn func(tx pgx.Tx) error) error {
	err := s.tx(ctx, func(tx pgx.Tx) error {
		if err := s.checkOTP(ctx, tx, id, code); err != nil {
			return err
		}
		return fn(tx)
	})
	var wc *wrongCode
	if asWrong(err, &wc) {
		_, _ = s.pool.Exec(ctx, `UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = $1 AND attempts < max_attempts`, wc.id)
		return fail(http.StatusUnauthorized, codeInvalidOTP, "That code is wrong or has expired")
	}
	return err
}

// passwordRegister: POST /v1/auth/password/register {type, value, code, password}. Signing up with a password: the code (from
// /auth/otp/request) proves the address is the person's. The guest app creates the account if there is none; the hotel app admits only staff.
// An account that already has a password is told to sign in or reset it.
func (s *Server) passwordRegister(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		identity
		Code     string `json:"code"`
		Password string `json:"password"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	id, _, err := in.identity.clean()
	if err != nil {
		return err
	}
	dev, err := sessionHeaders(r)
	if err != nil {
		return err
	}
	if err := checkNewPassword(in.Password); err != nil {
		return err
	}
	hash, err := bcryptHash(in.Password)
	if err != nil {
		return err
	}
	ctx := r.Context()
	var out tokensOut
	err = s.withCode(ctx, id, in.Code, func(tx pgx.Tx) error {
		userID, role, err := s.userFor(ctx, tx, id, dev.app)
		if err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2, password_updated_at = now() WHERE id = $1 AND password_hash IS NULL`, userID, hash)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return fail(http.StatusConflict, codePasswordExists, "This account already has a password. Sign in with it, or reset it.")
		}
		if err := clearPasswordFails(ctx, tx, clientIP(r), id.Value, userID); err != nil {
			return err
		}
		if out, err = s.startSession(ctx, tx, userID, role, dev); err != nil {
			return err
		}
		out.Identity = &id
		return s.auditAs(r, tx, userID, "password_set", nil)
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// passwordReset: POST /v1/auth/password/reset {type, value, code, new_password}. Forgot password: a code sent to the address sets a new one.
// Every session of the account ends (whoever knew the old password is signed out); the person then signs in with the new password.
func (s *Server) passwordReset(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		identity
		Code        string `json:"code"`
		NewPassword string `json:"new_password"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	id, _, err := in.identity.clean()
	if err != nil {
		return err
	}
	if err := checkNewPassword(in.NewPassword); err != nil {
		return err
	}
	hash, err := bcryptHash(in.NewPassword)
	if err != nil {
		return err
	}
	ctx := r.Context()
	col := "phone"
	if id.Type == "email" {
		col = "email"
	}
	err = s.withCode(ctx, id, in.Code, func(tx pgx.Tx) error {
		var userID, status string
		err := tx.QueryRow(ctx, `SELECT id, status FROM users WHERE `+col+` = $1 FOR UPDATE`, id.Value).Scan(&userID, &status)
		if err == pgx.ErrNoRows {
			// The code proved the address is theirs, so saying there is no account tells them nothing they could not find out.
			return fail(http.StatusNotFound, codeNoAccount, "No account uses this email or phone number. Sign up instead.")
		}
		if err != nil {
			return err
		}
		if status != "active" {
			return fail(http.StatusForbidden, codeForbidden, "This account is suspended")
		}
		if _, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2, password_updated_at = now() WHERE id = $1`, userID, hash); err != nil {
			return err
		}
		if err := clearPasswordFails(ctx, tx, clientIP(r), id.Value, userID); err != nil {
			return err
		}
		if err := endSessions(r, tx, userID); err != nil {
			return err
		}
		return s.auditAs(r, tx, userID, "password_reset", nil)
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, httpx.NowMeta())
	return nil
}

// setPassword: PUT /v1/me/password {current_password?, new_password}. A signed-in guest adds a password (no current one needed: being
// signed in proves the account is theirs) or changes it (the current one is checked, and wrong guesses count towards the lock).
func (s *Server) setPassword(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		CurrentPassword string `json:"current_password"`
		NewPassword     string `json:"new_password"`
	}
	if err := decode(r, &in); err != nil {
		return err
	}
	if err := checkNewPassword(in.NewPassword); err != nil {
		return err
	}
	ctx, uid := r.Context(), claimsFrom(r).Sub
	var hash *string
	var lockedUntil *time.Time
	if err := s.pool.QueryRow(ctx, `SELECT password_hash, CASE WHEN password_locked_until > now() THEN password_locked_until END FROM users WHERE id = $1`, uid).Scan(&hash, &lockedUntil); err != nil {
		return err
	}
	if hash != nil {
		if lockedUntil != nil {
			return lockedOut()
		}
		if in.CurrentPassword == "" || bcrypt.CompareHashAndPassword([]byte(*hash), []byte(in.CurrentPassword)) != nil {
			s.recordPasswordFail(ctx, clientIP(r), "account:"+uid, uid)
			return fail(http.StatusForbidden, codeWrongPassword, "Your current password is wrong")
		}
	}
	newHash, err := bcryptHash(in.NewPassword)
	if err != nil {
		return err
	}
	err = s.tx(ctx, func(tx pgx.Tx) error {
		// Only if nothing changed since the check above (two changes at once cannot skip the current password).
		tag, err := tx.Exec(ctx, `UPDATE users SET password_hash = $2, password_updated_at = now(), failed_password_attempts = 0, password_locked_until = NULL
			WHERE id = $1 AND password_hash IS NOT DISTINCT FROM $3`, uid, newHash, hash)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return fail(http.StatusConflict, codeInvalidState, "Your password was just changed. Try again.")
		}
		action := "password_set"
		if hash != nil {
			action = "password_changed"
		}
		return s.audit(r, tx, action, nil)
	})
	if err != nil {
		return err
	}
	out, err := s.identitiesOf(ctx, uid)
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}

// auditAs is audit for a request that is not signed in yet (sign-up, reset): the account is named explicitly.
func (s *Server) auditAs(r *http.Request, tx pgx.Tx, userID, action string, details map[string]any) error {
	if details == nil {
		details = map[string]any{}
	}
	_, err := tx.Exec(r.Context(), `INSERT INTO audit_log (user_id, action, ip, details) VALUES ($1, $2, NULLIF($3, '')::inet, $4)`, userID, action, clientIP(r), details)
	return err
}

// tidyPasswordAttempts forgets attempts older than a day (only the last 15 minutes matter).
func (s *Server) tidyPasswordAttempts(ctx context.Context) {
	_, _ = s.pool.Exec(ctx, `DELETE FROM password_attempts WHERE created_at < now() - interval '1 day'`)
}
