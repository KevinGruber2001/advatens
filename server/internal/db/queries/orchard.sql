-- name: CreateOrchard :one
-- The orchard, its owner membership and the owner's default alerts are
-- written in one statement, so an orchard can never exist without an owner
-- or without alerts.
WITH new_orchard AS (
    INSERT INTO orchard (name, parcel_municipality, parcel_number, plot_outline, plot_area)
    VALUES (sqlc.arg('name'), sqlc.narg('parcel_municipality'), sqlc.narg('parcel_number'),
            sqlc.narg('plot_outline'), sqlc.narg('plot_area'))
    RETURNING *
), new_owner AS (
    INSERT INTO orchard_member (orchard_id, user_id, role)
    SELECT id, sqlc.arg('user_id')::text, 'owner'::orchard_role FROM new_orchard
), default_alerts AS (
    -- The default alerts. Each member can change or delete their own copy.
    INSERT INTO alert_rule (orchard_id, user_id, name, kind, metric_type, comparison, threshold, offline_minutes)
    SELECT o.id, sqlc.arg('user_id')::text, d.name, d.kind, d.metric_type, d.comparison, d.threshold, d.offline_minutes
    FROM new_orchard o
    CROSS JOIN (VALUES
        ('Low temperature', 'threshold', 'temperature'::metric_type,   'below', 3::double precision, NULL::integer),
        ('Frost',           'threshold', 'temperature'::metric_type,   'below', 0,                   NULL),
        ('Soil too dry',    'threshold', 'soil_moisture'::metric_type, 'below', 25,                  NULL),
        ('Battery low',     'threshold', 'battery_level'::metric_type, 'below', 3.7,                 NULL),
        ('Station offline', 'offline',   NULL,                         NULL,    NULL,                60)
    ) AS d (name, kind, metric_type, comparison, threshold, offline_minutes)
)
SELECT * FROM new_orchard;

-- name: GetOrchardById :one
SELECT * FROM orchard
WHERE id = $1;

-- name: ListOrchardsForUser :many
SELECT sqlc.embed(o), m.role
FROM orchard o
JOIN orchard_member m ON m.orchard_id = o.id
WHERE m.user_id = $1
ORDER BY o.created_at DESC;

-- name: UpdateOrchard :one
-- A parcel is only ever replaced as a whole, together with the plot found for it; the area
-- is not coalesced because the new plot may have none.
UPDATE orchard
SET name = coalesce(sqlc.narg('name'), name),
    parcel_municipality = coalesce(sqlc.narg('parcel_municipality'), parcel_municipality),
    parcel_number = coalesce(sqlc.narg('parcel_number'), parcel_number),
    plot_outline = coalesce(sqlc.narg('plot_outline'), plot_outline),
    plot_area = CASE WHEN sqlc.narg('plot_outline')::jsonb IS NULL THEN plot_area ELSE sqlc.narg('plot_area') END
WHERE id = $1
    RETURNING *;

-- name: DeleteOrchard :exec
DELETE FROM orchard
WHERE id = $1;
