-- +migrate Up

-- The land-registry parcel an orchard is located by: cadastral municipality code plus parcel
-- number (e.g. 812 and "464/2"). Nullable: existing orchards have none until their owner sets one.
ALTER TABLE orchard
    ADD COLUMN parcel_municipality INTEGER,
    ADD COLUMN parcel_number TEXT,
    ADD CONSTRAINT orchard_parcel_complete
        CHECK ((parcel_municipality IS NULL) = (parcel_number IS NULL));

-- +migrate Down

ALTER TABLE orchard
    DROP CONSTRAINT IF EXISTS orchard_parcel_complete,
    DROP COLUMN IF EXISTS parcel_number,
    DROP COLUMN IF EXISTS parcel_municipality;
