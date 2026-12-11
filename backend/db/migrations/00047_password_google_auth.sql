-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- More ways to sign in, next to the one-time codes by email or phone (which stay):
--   * Continue with Google: google_sub is the Google account's permanent id ("sub" in the ID token Google signs). One Google account
--     belongs to one BookDan account. Google has verified the email, so a Google sign-in also fills users.email.
--   * An optional password: only a bcrypt hash is stored (never the password), with when it was last set. Nobody can set a password
--     for an email or number they have not first proved with a one-time code.
-- An account still needs a phone or an email (users_has_identifier): a Google account always brings its verified email.
ALTER TABLE users
  ADD COLUMN google_sub               text UNIQUE CHECK (google_sub <> '' AND length(google_sub) <= 255),
  ADD COLUMN password_hash            text CHECK (password_hash LIKE '$2_$%'),
  ADD COLUMN password_updated_at      timestamptz,
  -- Wrong passwords in a row for this account, and until when password sign-in is locked after too many. A right password (or a
  -- reset by one-time code) starts the count again.
  ADD COLUMN failed_password_attempts integer NOT NULL DEFAULT 0 CHECK (failed_password_attempts >= 0),
  ADD COLUMN password_locked_until    timestamptz,
  ADD CONSTRAINT users_password_dated CHECK (password_hash IS NULL OR password_updated_at IS NOT NULL);

-- Every password sign-in attempt, kept a day, so one connection trying passwords against many accounts is stopped even though no single
-- account reaches its own limit. The identifier is the normalised email or phone that was tried.
CREATE TABLE password_attempts (
  id         bigserial PRIMARY KEY,
  ip         inet,
  identifier text NOT NULL,
  ok         boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX password_attempts_ip_idx ON password_attempts (ip, created_at DESC);
CREATE INDEX password_attempts_created_idx ON password_attempts (created_at);
ALTER TABLE password_attempts ENABLE ROW LEVEL SECURITY;

-- +goose Down
DROP TABLE IF EXISTS app.password_attempts;
ALTER TABLE app.users
  DROP CONSTRAINT IF EXISTS users_password_dated,
  DROP COLUMN IF EXISTS password_locked_until,
  DROP COLUMN IF EXISTS failed_password_attempts,
  DROP COLUMN IF EXISTS password_updated_at,
  DROP COLUMN IF EXISTS password_hash,
  DROP COLUMN IF EXISTS google_sub;
