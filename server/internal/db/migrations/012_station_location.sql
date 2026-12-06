-- +migrate Up

-- Where the station physically stands. Captured once from the installer's
-- phone (or by placing a pin on the map) rather than from on-board GNSS, so
-- all three columns are nullable: a station exists before it is placed.
-- location_accuracy_m is the horizontal accuracy radius the phone reported at
-- capture time; NULL when the pin was placed by hand.
ALTER TABLE station ADD COLUMN latitude DOUBLE PRECISION;
ALTER TABLE station ADD COLUMN longitude DOUBLE PRECISION;
ALTER TABLE station ADD COLUMN location_accuracy_m DOUBLE PRECISION;

ALTER TABLE station ADD CONSTRAINT station_location_complete
    CHECK ((latitude IS NULL) = (longitude IS NULL));
ALTER TABLE station ADD CONSTRAINT station_latitude_range
    CHECK (latitude BETWEEN -90 AND 90);
ALTER TABLE station ADD CONSTRAINT station_longitude_range
    CHECK (longitude BETWEEN -180 AND 180);
ALTER TABLE station ADD CONSTRAINT station_location_accuracy_valid
    CHECK (location_accuracy_m IS NULL
        OR (location_accuracy_m >= 0 AND latitude IS NOT NULL));

-- +migrate Down
ALTER TABLE station DROP CONSTRAINT IF EXISTS station_location_accuracy_valid;
ALTER TABLE station DROP CONSTRAINT IF EXISTS station_longitude_range;
ALTER TABLE station DROP CONSTRAINT IF EXISTS station_latitude_range;
ALTER TABLE station DROP CONSTRAINT IF EXISTS station_location_complete;
ALTER TABLE station DROP COLUMN IF EXISTS location_accuracy_m;
ALTER TABLE station DROP COLUMN IF EXISTS longitude;
ALTER TABLE station DROP COLUMN IF EXISTS latitude;
