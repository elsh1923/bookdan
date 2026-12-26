-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- What a guest and a hotel write to each other about one booking. from_hotel says which side wrote; read_at is when the other side first
-- opened the chat after it (the unread counts). The words of a deleted guest account are replaced, the rows stay.
CREATE TABLE booking_messages (
  id         bigserial PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings (id),
  from_hotel boolean NOT NULL,
  sender_id  uuid NOT NULL REFERENCES users (id),
  body       text NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at    timestamptz
);
ALTER TABLE booking_messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX booking_messages_booking_idx ON booking_messages (booking_id, id);
CREATE INDEX booking_messages_unread_idx ON booking_messages (booking_id, from_hotel) WHERE read_at IS NULL;

-- +goose Down
DROP TABLE IF EXISTS app.booking_messages;
