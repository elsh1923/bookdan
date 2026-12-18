package api

import "context"

// StubMapLinkNext replaces the one function that contacts Google when a short Maps link is resolved, so the HTTP tests (package api_test) can
// follow short links without the network. It returns what puts the real one back.
func StubMapLinkNext(f func(ctx context.Context, u string) (next, page string, err error)) (restore func()) {
	old := mapLinkNext
	mapLinkNext = f
	return func() { mapLinkNext = old }
}
