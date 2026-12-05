-- name: GetOrchardRole :one
SELECT role FROM orchard_member
WHERE orchard_id = $1
  AND user_id = $2;

-- name: GetStationRole :one
-- The caller's role on the orchard a station belongs to.
SELECT m.role
FROM station s
JOIN orchard_member m ON m.orchard_id = s.orchard_id
WHERE s.id = $1
  AND m.user_id = $2
  AND s.sync_status != 'delete_pending';
