-- name: CreateStation :one
INSERT INTO station (name, device_id, orchard_id, app_key)
VALUES ($1, $2, $3, $4)
    RETURNING *;

-- name: GetStationById :one
SELECT * FROM station
WHERE id = $1
  AND sync_status != 'delete_pending';

-- name: ListStationsByOrchard :many
SELECT * FROM station
WHERE orchard_id = $1
  AND sync_status != 'delete_pending'
ORDER BY created_at DESC;

-- name: ListStationsByOrchards :many
SELECT * FROM station
WHERE orchard_id = ANY(sqlc.arg('orchard_ids')::uuid[])
  AND sync_status != 'delete_pending'
ORDER BY created_at DESC;

-- name: UpdateStation :one
UPDATE station
SET name = coalesce(sqlc.narg('name'), name),
    sync_status = 'pending'
WHERE id = $1
  AND sync_status != 'delete_pending'
    RETURNING *;

-- name: MarkStationDeletePending :exec
UPDATE station
SET sync_status = 'delete_pending'
WHERE id = $1;

-- name: GetStationByDeviceId :one
SELECT * FROM station
WHERE device_id = $1
  AND sync_status != 'delete_pending';

-- name: ListStationsForSync :many
SELECT * FROM station;

-- name: SetStationSyncStatus :exec
UPDATE station
SET sync_status = $2
WHERE id = $1;

-- name: HardDeleteStation :exec
DELETE FROM station
WHERE id = $1;

-- Location is not ChirpStack state, so these leave sync_status untouched.

-- name: SetStationLocation :one
UPDATE station
SET latitude = sqlc.arg('latitude')::double precision,
    longitude = sqlc.arg('longitude')::double precision,
    location_accuracy_m = sqlc.narg('location_accuracy_m')
WHERE id = $1
  AND sync_status != 'delete_pending'
    RETURNING *;

-- name: ClearStationLocation :execrows
UPDATE station
SET latitude = NULL,
    longitude = NULL,
    location_accuracy_m = NULL
WHERE id = $1
  AND sync_status != 'delete_pending';
