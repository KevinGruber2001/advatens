-- name: CreateOrchard :one
INSERT INTO orchard (name, owner_id, parcel_municipality, parcel_number)
VALUES ($1, $2, sqlc.narg('parcel_municipality'), sqlc.narg('parcel_number'))
    RETURNING *;

-- name: GetOrchardById :one
SELECT * FROM orchard
WHERE id = $1;

-- name: ListOrchards :many
SELECT * FROM orchard
         WHERE owner_id = $1
ORDER BY created_at DESC;

-- name: UpdateOrchard :one
UPDATE orchard
SET name = coalesce(sqlc.narg('name'), name),
    parcel_municipality = coalesce(sqlc.narg('parcel_municipality'), parcel_municipality),
    parcel_number = coalesce(sqlc.narg('parcel_number'), parcel_number)
WHERE id = $1
    RETURNING *;

-- name: DeleteOrchard :exec
DELETE FROM orchard
WHERE id = $1;