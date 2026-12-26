package api_test

import (
	"context"
	"io"
	"net/http"
	"os/exec"
	"strings"
	"testing"
)

// ---- the hotel sign-up page in English and Amharic

func TestTheSignUpPageServesItsTexts(t *testing.T) {
	get := func(path string) (int, string, string) {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, _ := io.ReadAll(res.Body)
		return res.StatusCode, res.Header.Get("Content-Type"), string(body)
	}
	if status, kind, _ := get("/apply/lang.js"); status != 200 || !strings.Contains(kind, "javascript") {
		t.Fatalf("/apply/lang.js: %d %s", status, kind)
	}
	_, _, page := get("/apply")
	texts, script := strings.Index(page, `src="/apply/lang.js"`), strings.Index(page, `src="/apply/apply.js"`)
	if texts < 0 || texts > script {
		t.Errorf("the page loads the texts before the script that uses them")
	}
}

// The texts themselves are checked in JavaScript: every line of the page has both languages.
func TestTheSignUpPageTexts(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed")
	}
	if out, err := exec.Command(node, "--test", "jstest/apply_lang.test.js").CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
}

// A limit of "120 characters" means 120 letters in any script; an Amharic letter takes three bytes.
func TestAHotelCanApplyInAmharic(t *testing.T) {
	c := newClient(t, "guest")
	form := applicationBody(strings.Repeat("ሀ", 100), uniqueEmail("am"))
	form["area"], form["address"], form["owner_name"] = "ቦሌ", "ቦሌ መንገድ ቁጥር 12", "ሐና ተስፋዬ"
	form["description"] = strings.Repeat("ሰላም ", 400) // 1600 letters
	// A clean table, so the hourly limit other tests used up does not matter.
	pool.Exec(context.Background(), `DELETE FROM hotel_applications`)
	defer pool.Exec(context.Background(), `DELETE FROM hotel_applications`)
	if r := c.do("POST", "/hotel-applications", form); r.status != 200 {
		t.Fatalf("a long Amharic application is accepted: %d %s", r.status, r.raw)
	}
	short := applicationBody("ሀ", uniqueEmail("am1"))
	if r := c.do("POST", "/hotel-applications", short); r.status != 400 {
		t.Errorf("one letter is still too short, whatever its size: %d %s", r.status, r.raw)
	}
}
