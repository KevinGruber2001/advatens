-- name: CreateOrchard :one
-- The orchard and its owner membership are written in one statement so an
-- orchard can never exist without an owner.
WITH new_orchard AS (
    INSERT INTO orchard (name)
    VALUES (sqlc.arg('name'))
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
UPDATE orchard
SET name = coalesce(sqlc.narg('name'), name)
WHERE id = $1
    RETURNING *;

-- name: DeleteOrchard :exec
DELETE FROM orchard
WHERE id = $1;
