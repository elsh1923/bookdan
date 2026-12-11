package api

import (
	"net/http"

	"github.com/jackc/pgx/v5"

	"github.com/bookdan/backend/internal/httpx"
)

type revokeOthersOut struct {
	httpx.Meta
	// Revoked is how many other phones or browsers were signed out.
	Revoked int `json:"revoked"`
}

// revokeOtherSessions: POST /v1/me/sessions/revoke-others ("Sign out of all other devices"). Every session of the account ends except the one
// making the request: the other devices' refresh tokens are revoked, the devices themselves too (so their access tokens stop working at once,
// not in 15 minutes), and they stop getting notifications.
func (s *Server) revokeOtherSessions(w http.ResponseWriter, r *http.Request) error {
	c := claimsFrom(r)
	if c.Dev == "" {
		return fail(http.StatusBadRequest, httpx.CodeInvalidRequest, "Sign in again first")
	}
	ctx := r.Context()
	out := revokeOthersOut{Meta: httpx.NowMeta()}
	err := s.tx(ctx, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, `UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND device_pk <> $2 AND revoked_at IS NULL`, c.Sub, c.Dev); err != nil {
			return err
		}
		tag, err := tx.Exec(ctx, `UPDATE devices SET revoked_at = coalesce(revoked_at, now()), push_token = NULL
			WHERE user_id = $1 AND id <> $2 AND (revoked_at IS NULL OR push_token IS NOT NULL)`, c.Sub, c.Dev)
		if err != nil {
			return err
		}
		out.Revoked = int(tag.RowsAffected())
		return s.audit(r, tx, "signed_out_other_devices", map[string]any{"devices": out.Revoked})
	})
	if err != nil {
		return err
	}
	respond(w, http.StatusOK, out)
	return nil
}
