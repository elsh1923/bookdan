package api_test

import (
	"io"
	"net/http"
	"os/exec"
	"strings"
	"testing"
)

// The hotel website shows new booking requests by itself: the page must load the watch before the app that uses it.
func TestHotelPortalServesTheRequestWatch(t *testing.T) {
	get := func(path string) (int, string) {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		body, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal(err)
		}
		return res.StatusCode, string(body)
	}
	if code, body := get("/hotel/watch.js"); code != 200 || !strings.Contains(body, "createWatch") {
		t.Fatalf("/hotel/watch.js: %d", code)
	}
	_, page := get("/hotel")
	watch, app := strings.Index(page, `src="/hotel/watch.js"`), strings.Index(page, `src="/hotel/app.js"`)
	if watch < 0 || watch > app {
		t.Fatalf("the page should load watch.js before app.js: %s", page)
	}
}

func TestHotelPortalRequestWatch(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("node is not installed: the hotel website's JavaScript is not tested here")
	}
	if out, err := exec.Command(node, "--test", "jstest/watch.test.js").CombinedOutput(); err != nil {
		t.Fatalf("%v\n%s", err, out)
	}
}
