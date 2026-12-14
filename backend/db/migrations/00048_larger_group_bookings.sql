-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- Group bookings: one booking can now hold up to 100 rooms of one type (it was 9). What a guest can really get is still limited by the
-- rooms the hotel has free on every night (inventory_never_oversold); 100 is only a technical ceiling against abuse, the same as
-- maxRooms in the API. Every room still has at least one guest (guests >= rooms). Longer stays need no change here: the database never
-- limited the number of nights.
ALTER TABLE quotes   DROP CONSTRAINT quotes_rooms_check,   ADD CONSTRAINT quotes_rooms_check   CHECK (rooms BETWEEN 1 AND 100);
ALTER TABLE bookings DROP CONSTRAINT bookings_rooms_check, ADD CONSTRAINT bookings_rooms_check CHECK (rooms BETWEEN 1 AND 100);

-- +goose Down
SET LOCAL search_path = app, extensions, public;

-- Puts the old limit back. If a booking or quote for more than 9 rooms exists by then, this stops with an error and changes nothing:
-- bookings and their money are never deleted or rewritten to make a rollback fit.
ALTER TABLE quotes   DROP CONSTRAINT quotes_rooms_check,   ADD CONSTRAINT quotes_rooms_check   CHECK (rooms BETWEEN 1 AND 9);
ALTER TABLE bookings DROP CONSTRAINT bookings_rooms_check, ADD CONSTRAINT bookings_rooms_check CHECK (rooms BETWEEN 1 AND 9);
