-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- Photos a guest adds to their review. Nobody but the guest's own booking (as a status) and platform support can tell they exist until
-- support approves them. A rejected photo keeps its row, so it still counts towards the limit, but its picture is deleted.
CREATE TABLE review_photos (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id  uuid NOT NULL REFERENCES reviews (id) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  digest     bytea NOT NULL, -- of the file as sent, so a retry on a weak network is kept once
  main       bytea CHECK (octet_length(main) BETWEEN 1 AND 3000000),
  thumb      bytea CHECK (octet_length(thumb) BETWEEN 1 AND 500000),
  decided_by uuid REFERENCES users (id),
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (review_id, digest),
  CONSTRAINT review_photo_picture CHECK ((status = 'rejected') = (main IS NULL) AND (main IS NULL) = (thumb IS NULL)),
  CONSTRAINT review_photo_decided CHECK ((status = 'pending') = (decided_at IS NULL))
);
ALTER TABLE review_photos ENABLE ROW LEVEL SECURITY;

CREATE INDEX review_photos_waiting_idx ON review_photos (created_at) WHERE status = 'pending';

-- +goose Down
DROP TABLE IF EXISTS app.review_photos;
