-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- The arrival reminder and the "how was your stay?" request each go to a guest once. A row here is that "once": the server writes it
-- before sending, so a restart or a second server cannot send the message again. for_date is the check-in or check-out day the message
-- was about, so a stay that is moved to new dates is reminded again.
CREATE TABLE guest_nudges (
  booking_id uuid NOT NULL REFERENCES bookings (id),
  kind       text NOT NULL CHECK (kind IN ('arrival_reminder', 'review_request')),
  for_date   date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (booking_id, kind, for_date)
);
ALTER TABLE guest_nudges ENABLE ROW LEVEL SECURITY;

-- The sweeper looks for these every 20 seconds.
CREATE INDEX bookings_arrivals_idx ON bookings (check_in) WHERE status = 'CONFIRMED';
CREATE INDEX bookings_departures_idx ON bookings (check_out) WHERE status IN ('CONFIRMED', 'CHECKED_IN', 'COMPLETED');

-- +goose Down
DROP INDEX IF EXISTS app.bookings_departures_idx;
DROP INDEX IF EXISTS app.bookings_arrivals_idx;
DROP TABLE IF EXISTS app.guest_nudges;
