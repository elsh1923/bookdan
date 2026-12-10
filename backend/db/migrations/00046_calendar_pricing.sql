-- +goose Up
SET LOCAL search_path = app, extensions, public;

-- Calendar pricing. A room type's nightly price for a night (an Africa/Addis_Ababa date) is, first match wins:
--   1. a price set for that exact date (day_rate_overrides),
--   2. a named season covering the date (seasonal_rates),
--   3. the weekend price, when the night's weekday is one of the room type's weekend days,
--   4. the base price (rate_plans), which no longer runs out.
-- Holiday boosts (rate_boosts), the room options, coupons, the service charge and VAT are applied on top, as before. Prices already
-- frozen into quotes and bookings are never touched.

-- Base prices never expire. Until now a price was saved for two years and the room quietly left sale after that. The last rate plan of
-- each room type is stretched to the far future; earlier ones end before it starts, so the no-overlap rule still holds.
ALTER TABLE rate_plans ALTER COLUMN valid_to SET DEFAULT '2099-12-31';
UPDATE rate_plans rp SET valid_to = '2099-12-31'
WHERE rp.valid_to < '2099-12-31'
  AND NOT EXISTS (SELECT 1 FROM rate_plans later WHERE later.room_type_id = rp.room_type_id AND later.valid_from > rp.valid_from);

-- Weekend price: the nights whose weekday (0 = Sunday … 6 = Saturday) is in weekend_days cost weekend_price_santim. NULL = no weekend price.
-- The default weekend is Friday and Saturday night, when guests stay over.
ALTER TABLE room_types
  ADD COLUMN weekend_price_santim bigint
    CHECK (weekend_price_santim BETWEEN 10000 AND 100000000 AND weekend_price_santim % 100 = 0),
  ADD COLUMN weekend_days smallint[] NOT NULL DEFAULT '{5,6}'
    CHECK (cardinality(weekend_days) BETWEEN 1 AND 7 AND weekend_days <@ ARRAY[0, 1, 2, 3, 4, 5, 6]::smallint[]);

-- Seasons: a named price for a run of nights, first and last night included. Seasons of one room type never overlap, so there is never
-- any doubt which one applies.
CREATE TABLE seasonal_rates (
  id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_type_id         uuid NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  label                text NOT NULL CHECK (length(btrim(label)) BETWEEN 1 AND 60),
  nightly_price_santim bigint NOT NULL CHECK (nightly_price_santim BETWEEN 10000 AND 100000000 AND nightly_price_santim % 100 = 0),
  starts_on            date NOT NULL,
  ends_on              date NOT NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on),
  CONSTRAINT seasonal_rates_no_overlap EXCLUDE USING gist (room_type_id WITH =, daterange(starts_on, ends_on, '[]') WITH &&)
);
ALTER TABLE seasonal_rates ENABLE ROW LEVEL SECURITY;

-- One exact price for one night of one room type (a holiday, an event).
CREATE TABLE day_rate_overrides (
  room_type_id         uuid NOT NULL REFERENCES room_types (id) ON DELETE CASCADE,
  night                date NOT NULL,
  nightly_price_santim bigint NOT NULL CHECK (nightly_price_santim BETWEEN 10000 AND 100000000 AND nightly_price_santim % 100 = 0),
  created_at           timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (room_type_id, night)
);
ALTER TABLE day_rate_overrides ENABLE ROW LEVEL SECURITY;

-- The one place that decides a night's price. It returns every night in [p_from, p_to) (p_to is the day the guest leaves) with the
-- price, its currency and where it came from: override, season, weekend or base. A night no base rate covers has no price (NULL): the
-- room is not for sale that night, whatever else is set. Search, the hotel page, other dates, quotes, holds and date changes all use it.
-- It is a plain SQL function (no SET, not STRICT) so PostgreSQL can inline it into the calling query.
-- +goose StatementBegin
CREATE FUNCTION app.room_night_rates(p_room_type uuid, p_from date, p_to date)
RETURNS TABLE (night date, price_santim bigint, currency text, source text, season_id uuid, season_label text)
LANGUAGE sql STABLE AS $$
  SELECT n.night,
         CASE WHEN rp.nightly_price_santim IS NULL THEN NULL
              WHEN o.nightly_price_santim IS NOT NULL THEN o.nightly_price_santim
              WHEN sr.nightly_price_santim IS NOT NULL THEN sr.nightly_price_santim
              WHEN rt.weekend_price_santim IS NOT NULL AND extract(dow FROM n.night)::smallint = ANY (rt.weekend_days) THEN rt.weekend_price_santim
              ELSE rp.nightly_price_santim END,
         rp.currency,
         CASE WHEN rp.nightly_price_santim IS NULL THEN NULL
              WHEN o.nightly_price_santim IS NOT NULL THEN 'override'
              WHEN sr.nightly_price_santim IS NOT NULL THEN 'season'
              WHEN rt.weekend_price_santim IS NOT NULL AND extract(dow FROM n.night)::smallint = ANY (rt.weekend_days) THEN 'weekend'
              ELSE 'base' END,
         sr.id, sr.label
  FROM app.room_types rt
  CROSS JOIN LATERAL (SELECT p_from + i AS night FROM generate_series(0, p_to - p_from - 1) AS g(i)) n
  LEFT JOIN LATERAL (SELECT r.nightly_price_santim, r.currency FROM app.rate_plans r
                     WHERE r.room_type_id = rt.id AND n.night BETWEEN r.valid_from AND r.valid_to
                     ORDER BY r.valid_from DESC LIMIT 1) rp ON true
  LEFT JOIN app.day_rate_overrides o ON o.room_type_id = rt.id AND o.night = n.night
  LEFT JOIN app.seasonal_rates sr ON sr.room_type_id = rt.id AND n.night BETWEEN sr.starts_on AND sr.ends_on
  WHERE rt.id = p_room_type
$$;
-- +goose StatementEnd

-- +goose Down
SET LOCAL search_path = app, extensions, public;
DROP FUNCTION IF EXISTS app.room_night_rates(uuid, date, date);
DROP TABLE IF EXISTS app.day_rate_overrides, app.seasonal_rates;
ALTER TABLE app.room_types DROP COLUMN IF EXISTS weekend_days, DROP COLUMN IF EXISTS weekend_price_santim;
-- Open-ended base prices are left open-ended: cutting them back to two years would take rooms off sale.
ALTER TABLE app.rate_plans ALTER COLUMN valid_to DROP DEFAULT;
