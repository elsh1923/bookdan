package api_test

import "testing"

// Editing the name or nationality must not force the guest to type the ID number again: the number is never sent back to the
// phone. An empty number keeps the saved one, but only for the same ID type and only when one is saved.
func TestProfileCanBeEditedWithoutTypingTheIDAgain(t *testing.T) {
	c := newClient(t, "guest")
	c.signIn("email", uniqueEmail("edit"))
	put := func(name, idType, number string) resp {
		return c.do("PUT", "/me/profile", map[string]string{"full_name": name, "id_type": idType, "id_number": number, "nationality": "Ethiopian"})
	}
	if r := put("Hanna Tesfaye", "national_id", ""); r.str("error", "code") != "INVALID_ID" {
		t.Fatalf("with nothing saved the number is required: %s", r.raw)
	}
	withProfile(c)
	r := put("Hanna T. Bekele", "national_id", "")
	if r.status != 200 || r.str("profile", "full_name") != "Hanna T. Bekele" || r.str("profile", "id_last4") != "5561" {
		t.Fatalf("name change should keep the saved ID: %d %s", r.status, r.raw)
	}
	if r := put("Hanna T. Bekele", "passport", ""); r.str("error", "code") != "INVALID_ID" {
		t.Fatalf("a new ID type needs its number: %s", r.raw)
	}
	if r := put("Hanna T. Bekele", "passport", "EP1234567"); r.status != 200 || r.str("profile", "id_last4") != "4567" {
		t.Fatalf("a new number replaces the old one: %s", r.raw)
	}
}
