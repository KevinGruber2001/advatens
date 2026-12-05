-- name: ListOwnedOrchards :many
-- The orchards among the given ones that the user owns.
SELECT o.id, o.name
FROM orchard o
JOIN orchard_member m ON m.orchard_id = o.id
WHERE m.user_id = sqlc.arg('user_id')
  AND m.role = 'owner'
  AND o.id = ANY(sqlc.arg('orchard_ids')::uuid[])
ORDER BY o.name;

-- name: CreateInvites :many
-- Invites one address to several orchards. Only orchards the inviter owns
-- are taken. Orchards where the address already belongs to a member
-- (member_user_ids: the accounts that have this address) are skipped, and an
-- existing invite gets the new role. Returns the orchards invited to.
INSERT INTO orchard_invite (orchard_id, email, role, invited_by)
SELECT m.orchard_id, sqlc.arg('email'), sqlc.arg('role'), sqlc.arg('invited_by')
FROM orchard_member m
WHERE m.user_id = sqlc.arg('invited_by')
  AND m.role = 'owner'
  AND m.orchard_id = ANY(sqlc.arg('orchard_ids')::uuid[])
  AND NOT EXISTS (
      SELECT 1 FROM orchard_member existing
      WHERE existing.orchard_id = m.orchard_id
        AND existing.user_id = ANY(sqlc.arg('member_user_ids')::text[])
  )
ON CONFLICT (orchard_id, email) DO UPDATE
SET role = EXCLUDED.role,
    invited_by = EXCLUDED.invited_by,
    created_at = now()
RETURNING orchard_id;

-- name: ListOrchardInvites :many
SELECT * FROM orchard_invite
WHERE orchard_id = $1
ORDER BY created_at, email;

-- name: DeleteOrchardInvite :execrows
DELETE FROM orchard_invite
WHERE id = $1
  AND orchard_id = $2;

-- name: ListInvitesForEmails :many
-- The invites waiting for someone, found by their verified email addresses.
SELECT i.orchard_id, o.name AS orchard_name, i.role, i.invited_by
FROM orchard_invite i
JOIN orchard o ON o.id = i.orchard_id
WHERE i.email = ANY(sqlc.arg('emails')::text[])
  AND NOT EXISTS (
      SELECT 1 FROM orchard_member m
      WHERE m.orchard_id = i.orchard_id
        AND m.user_id = sqlc.arg('user_id')
  )
ORDER BY o.name;

-- name: AcceptInvites :many
-- Turns invites into memberships. The invite rows, the memberships and the
-- new member's default alerts change in one statement, so someone can never
-- end up a member without alerts or with a spent invite still listed.
-- Returns the orchards joined.
WITH accepted AS (
    DELETE FROM orchard_invite
    WHERE email = ANY(sqlc.arg('emails')::text[])
      AND orchard_id = ANY(sqlc.arg('orchard_ids')::uuid[])
    RETURNING orchard_id, role
), new_members AS (
    -- Two addresses of one account can both be invited to an orchard: one
    -- membership, with the stronger role.
    INSERT INTO orchard_member (orchard_id, user_id, role)
    SELECT DISTINCT ON (orchard_id) orchard_id, sqlc.arg('user_id')::text, role
    FROM accepted
    ORDER BY orchard_id, role DESC
    ON CONFLICT (orchard_id, user_id) DO NOTHING
    RETURNING orchard_id
), default_alerts AS (
    INSERT INTO alert_rule (orchard_id, user_id, name, kind, metric_type, comparison, threshold, offline_minutes)
    SELECT n.orchard_id, sqlc.arg('user_id')::text, d.name, d.kind, d.metric_type, d.comparison, d.threshold, d.offline_minutes
    FROM new_members n
    CROSS JOIN default_alert_rule d
)
SELECT orchard_id FROM new_members;

-- name: DeclineInvites :exec
DELETE FROM orchard_invite
WHERE email = ANY(sqlc.arg('emails')::text[])
  AND orchard_id = ANY(sqlc.arg('orchard_ids')::uuid[]);
