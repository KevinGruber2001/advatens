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

-- name: GetAlertRuleRole :one
-- The caller's role on the orchard of an alert rule, if the rule is theirs.
-- Someone else's rule returns no row, like a rule that does not exist.
SELECT m.role
FROM alert_rule r
JOIN orchard_member m ON m.orchard_id = r.orchard_id AND m.user_id = r.user_id
WHERE r.id = $1
  AND r.user_id = $2;

-- name: ListOrchardMembers :many
SELECT user_id, role, created_at FROM orchard_member
WHERE orchard_id = $1
ORDER BY role DESC, created_at, user_id;

-- name: UpdateOrchardMemberRole :execrows
-- The owner's role is fixed: an orchard has exactly one owner.
UPDATE orchard_member
SET role = $3
WHERE orchard_id = $1
  AND user_id = $2
  AND role <> 'owner';

-- name: DeleteOrchardMember :execrows
-- Removes a member, and with them their alert rules for the orchard. The
-- owner cannot be removed; the orchard is deleted instead.
DELETE FROM orchard_member
WHERE orchard_id = $1
  AND user_id = $2
  AND role <> 'owner';
