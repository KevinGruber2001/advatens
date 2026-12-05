-- name: CreateOrchard :one
-- The orchard and its owner membership are written in one statement so an
-- orchard can never exist without an owner.
WITH new_orchard AS (
    INSERT INTO orchard (name, parcel_municipality, parcel_number, plot_outline, plot_area)
    VALUES (sqlc.arg('name'), sqlc.narg('parcel_municipality'), sqlc.narg('parcel_number'),
            sqlc.narg('plot_outline'), sqlc.narg('plot_area'))
    RETURNING *
), new_owner AS (
    INSERT INTO orchard_member (orchard_id, user_id, role)
    SELECT id, sqlc.arg('user_id')::text, 'owner'::orchard_role FROM new_orchard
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
