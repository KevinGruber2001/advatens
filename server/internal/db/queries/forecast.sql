-- name: InsertForecasts :copyfrom
INSERT INTO forecast (orchard_id, source, issued_at, valid_at,
                      temperature, humidity, precipitation, wind_speed, cloud_cover)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9);

-- Orchards that lie somewhere and have no forecast issued after fresh_after.
-- An orchard lies at the middle of its plot (the mean of the outline's
-- [longitude, latitude] corners, close enough for a 2 km weather model), or
-- without a plot at the middle of its placed stations. The valid_at condition
-- only lets TimescaleDB skip chunks that cannot hold a fresh forecast.

-- name: ListOrchardsDueForForecast :many
SELECT o.id,
       coalesce(plot.latitude, stations.latitude)::double precision   AS latitude,
       coalesce(plot.longitude, stations.longitude)::double precision AS longitude
FROM orchard o
LEFT JOIN LATERAL (
    SELECT avg((corner->>1)::double precision) AS latitude,
           avg((corner->>0)::double precision) AS longitude
    FROM jsonb_array_elements(o.plot_outline) AS corner
) plot ON true
LEFT JOIN LATERAL (
    SELECT avg(s.latitude) AS latitude, avg(s.longitude) AS longitude
    FROM station s
    WHERE s.orchard_id = o.id
      AND s.latitude IS NOT NULL
      AND s.sync_status != 'delete_pending'
) stations ON true
WHERE coalesce(plot.latitude, stations.latitude) IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM forecast f
      WHERE f.orchard_id = o.id
        AND f.source = sqlc.arg('source')
        AND f.issued_at > sqlc.arg('fresh_after')::timestamptz
        AND f.valid_at > sqlc.arg('fresh_after')::timestamptz
  );

-- The newest forecast for every hour from from_time on.

-- name: GetLatestForecast :many
SELECT DISTINCT ON (valid_at)
       valid_at, issued_at, source,
       temperature, humidity, precipitation, wind_speed, cloud_cover
FROM forecast
WHERE orchard_id = sqlc.arg('orchard_id')
  AND valid_at >= sqlc.arg('from_time')::timestamptz
ORDER BY valid_at, issued_at DESC;
