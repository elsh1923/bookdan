package api_test

import (
	"context"
	"fmt"
	"testing"
	"time"
)

// ---- with ADMIN_REQUIRE_MFA on, the shared first-time password is not a way round the authenticator app

// setAsideEnrolledSupers disables every super admin who already has the app, for the length of one test (the database is shared with
// the other tests), so the server is as it is on the day the requirement is first switched on.
func setAsideEnrolledSupers(t *testing.T) {
	t.Helper()
	ctx := context.Background()
	rows, err := pool.Query(ctx, `UPDATE admin_accounts SET disabled_at = now() WHERE role = 'super' AND disabled_at IS NULL AND totp_enabled_at IS NOT NULL RETURNING user_id::text`)
	if err != nil {
		t.Fatal(err)
	}
	var ids []string
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	rows.Close()
	t.Cleanup(func() {
		pool.Exec(ctx, `UPDATE admin_accounts SET disabled_at = NULL WHERE user_id = ANY($1::uuid[])`, ids)
	})
}

func errorCode(body map[string]any) any {
	e, _ := body["error"].(map[string]any)
	return e["code"]
}

func sharedSignIn(t *testing.T, base, password string) (int, map[string]any) {
	t.Helper()
	return rawCall(t, base, "POST", "/admin/login", "", map[string]string{"email": "admin@bookdan.test", "password": password})
}

func TestTheSharedPasswordCanOnlyMakeAccountsWhenTheAppIsRequired(t *testing.T) {
	setAsideEnrolledSupers(t)
	base := adminServerRequiringMFA(t)

	status, login := sharedSignIn(t, base, adminPassword)
	if status != 200 {
		t.Fatalf("on the first day the shared password still signs in: %d %v", status, login)
	}
	token, _ := login["token"].(string)

	status, me := rawCall(t, base, "GET", "/admin/me", token, nil)
	if status != 200 || me["must_create_account"] != true || me["mfa_required"] != true {
		t.Fatalf("the page is told to create an account first: %d %v", status, me)
	}
	for _, path := range []string{"/admin/hotels", "/admin/bookings?q=abc", "/admin/analytics", "/admin/activity"} {
		if status, body := rawCall(t, base, "GET", path, token, nil); status != 403 || errorCode(body) != "ACCOUNT_REQUIRED" {
			t.Errorf("%s needs a personal account: %d %v", path, status, body)
		}
	}
	if status, body := rawCall(t, base, "GET", "/admin/admins", token, nil); status != 200 {
		t.Fatalf("the list of admins is open: %d %v", status, body)
	}
	email := fmt.Sprintf("first-%d@bookdan.test", time.Now().UnixNano())
	if status, body := rawCall(t, base, "POST", "/admin/admins", token, map[string]string{"email": email, "role": "super"}); status != 200 {
		t.Fatalf("and the first account can be made: %d %v", status, body)
	}
}

func TestOnceASuperAdminHasTheAppTheSharedPasswordIsOff(t *testing.T) {
	setAsideEnrolledSupers(t)
	base := adminServerRequiringMFA(t)
	_, login := sharedSignIn(t, base, adminPassword)
	shared, _ := login["token"].(string)

	// A super admin with their own account sets the app up.
	email := fmt.Sprintf("super-%d@bookdan.test", time.Now().UnixNano())
	status, made := rawCall(t, base, "POST", "/admin/admins", shared, map[string]string{"email": email, "role": "super", "password": "first-password-chosen-by-super"})
	if status != 200 {
		t.Fatalf("create: %d %v", status, made)
	}
	id, _ := made["id"].(string)
	t.Cleanup(func() {
		pool.Exec(context.Background(), `UPDATE admin_accounts SET disabled_at = now() WHERE user_id = $1`, id)
	})
	_, first := rawCall(t, base, "POST", "/admin/login", "", map[string]string{"email": email, "password": "first-password-chosen-by-super"})
	token, _ := first["token"].(string)
	_, changed := rawCall(t, base, "POST", "/admin/me/password", token, map[string]string{"current_password": "first-password-chosen-by-super", "new_password": strongPassword})
	token, _ = changed["token"].(string)
	_, setup := rawCall(t, base, "POST", "/admin/me/mfa/setup", token, nil)
	secret, _ := setup["secret"].(string)
	if status, body := rawCall(t, base, "POST", "/admin/me/mfa/enable", token, map[string]string{"code": totpCode(secret, time.Now().Unix()/30)}); status != 200 {
		t.Fatalf("enable: %d %v", status, body)
	}

	if status, body := sharedSignIn(t, base, adminPassword); status != 403 || errorCode(body) != "SHARED_PASSWORD_OFF" {
		t.Errorf("the shared password no longer signs in: %d %v", status, body)
	}
	if status, body := sharedSignIn(t, base, "not-the-shared-password"); status != 401 {
		t.Errorf("someone who does not know it learns nothing: %d %v", status, body)
	}
	if status, body := rawCall(t, base, "GET", "/admin/admins", shared, nil); status != 401 {
		t.Errorf("a shared session that was already open ends: %d %v", status, body)
	}
}
