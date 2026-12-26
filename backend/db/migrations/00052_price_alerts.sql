-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- Price-drop notices for hearted hotels. seen_price is the cheapest night when the guest hearted the hotel (taken at the first daily
-- check), or at the last notice. Guests can switch the notices off.
ALTER TABLE saved_properties
  ADD COLUMN seen_price_santim bigint CHECK (seen_price_santim > 0),
  ADD COLUMN notified_at timestamptz;
ALTER TABLE users ADD COLUMN price_alerts boolean NOT NULL DEFAULT true;

-- +goose Down
ALTER TABLE app.users DROP COLUMN IF EXISTS price_alerts;
ALTER TABLE app.saved_properties DROP COLUMN IF EXISTS notified_at, DROP COLUMN IF EXISTS seen_price_santim;
