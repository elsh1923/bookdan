package config

import "testing"

func TestTheAuthenticatorAppIsRequiredForAdminsInProduction(t *testing.T) {
	for _, c := range []struct {
		env, setting string
		want         bool
	}{
		{"production", "", true},
		{"production", "false", false},
		{"production", "true", true},
		{"development", "", false},
		{"development", "true", true},
	} {
		t.Setenv("APP_ENV", c.env)
		t.Setenv("ADMIN_REQUIRE_MFA", c.setting) // empty counts as not set
		if got := Load().AdminRequireMFA; got != c.want {
			t.Errorf("APP_ENV=%s ADMIN_REQUIRE_MFA=%q: required = %v, want %v", c.env, c.setting, got, c.want)
		}
	}
}
