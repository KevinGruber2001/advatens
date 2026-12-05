-- +migrate Up

-- Where an orchard is. The parcel is what its owner types: cadastral municipality code plus
-- land-registry parcel number (e.g. 812 and "464/2"). The plot is what the server found for it
-- in the province's farm register when the parcel was set: the outline as a JSON array of
-- [longitude, latitude] pairs, and the registered area in square metres (not always given).
-- All nullable: existing orchards have none until a parcel is set.
ALTER TABLE orchard
    ADD COLUMN parcel_municipality INTEGER,
    ADD COLUMN parcel_number TEXT,
    ADD COLUMN plot_outline JSONB,
    ADD COLUMN plot_area DOUBLE PRECISION,
    ADD CONSTRAINT orchard_parcel_complete
        CHECK ((parcel_municipality IS NULL) = (parcel_number IS NULL)
           AND (parcel_number IS NULL) = (plot_outline IS NULL));

-- +migrate Down

ALTER TABLE orchard
    DROP CONSTRAINT IF EXISTS orchard_parcel_complete,
    DROP COLUMN IF EXISTS plot_area,
    DROP COLUMN IF EXISTS plot_outline,
    DROP COLUMN IF EXISTS parcel_number,
    DROP COLUMN IF EXISTS parcel_municipality;
