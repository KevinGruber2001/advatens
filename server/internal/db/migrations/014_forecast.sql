-- +migrate Up

-- Weather forecasts for where an orchard lies, kept as they were issued:
-- every fetch adds rows and none are overwritten. One hour (valid_at) so has
-- several rows, one per fetch (issued_at). The newest is what the app shows;
-- all of them, next to what the orchard's stations then measured, are what a
-- later correction per station learns from.
--
-- One per orchard rather than per station: the public models have cells of
-- about 2 km, so the stations of an orchard would all get the same forecast.
CREATE TABLE forecast (
    orchard_id    UUID        NOT NULL REFERENCES orchard(id) ON DELETE CASCADE,
    source        TEXT        NOT NULL,   -- 'open-meteo'
    issued_at     TIMESTAMPTZ NOT NULL,   -- when it was fetched
    valid_at      TIMESTAMPTZ NOT NULL,   -- the hour it is for
    temperature   DOUBLE PRECISION,       -- °C at 2 m
    humidity      DOUBLE PRECISION,       -- % relative at 2 m
    precipitation DOUBLE PRECISION,       -- mm in the hour before valid_at
    wind_speed    DOUBLE PRECISION,       -- m/s at 10 m
    cloud_cover   DOUBLE PRECISION,       -- %
    PRIMARY KEY (orchard_id, source, valid_at, issued_at)
);

SELECT create_hypertable('forecast', 'valid_at', chunk_time_interval => INTERVAL '7 days');

ALTER TABLE forecast SET (
    timescaledb.compress,
    timescaledb.compress_segmentby = 'orchard_id',
    timescaledb.compress_orderby = 'valid_at DESC, issued_at DESC'
);

-- Forecasts are only ever written for the future, so a week-old chunk is final.
SELECT add_compression_policy('forecast', INTERVAL '7 days');

-- +migrate Down

DROP TABLE IF EXISTS forecast;
