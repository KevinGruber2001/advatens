-- ---------------------------------------------------------------------------
-- Rules: one member's alerts for one orchard
-- ---------------------------------------------------------------------------

-- name: ListAlertRulesForUser :many
SELECT * FROM alert_rule
WHERE orchard_id = $1
  AND user_id = $2
ORDER BY created_at ASC, name ASC;

-- name: GetAlertRule :one
SELECT * FROM alert_rule
WHERE id = $1;

-- name: CreateAlertRule :one
INSERT INTO alert_rule (
    orchard_id, user_id, name, kind, metric_type, comparison, threshold,
    offline_minutes, channels, enabled
)
VALUES (
    sqlc.arg('orchard_id'), sqlc.arg('user_id'), sqlc.arg('name'), sqlc.arg('kind'),
    sqlc.narg('metric_type'), sqlc.narg('comparison'), sqlc.narg('threshold'),
    sqlc.narg('offline_minutes'), sqlc.arg('channels'), sqlc.arg('enabled')
)
RETURNING *;

-- name: UpdateAlertRule :one
-- Full replace of the editable fields; the kind of a rule never changes.
UPDATE alert_rule
SET name            = sqlc.arg('name'),
    metric_type     = sqlc.narg('metric_type'),
    comparison      = sqlc.narg('comparison'),
    threshold       = sqlc.narg('threshold'),
    offline_minutes = sqlc.narg('offline_minutes'),
    channels        = sqlc.arg('channels'),
    enabled         = sqlc.arg('enabled'),
    updated_at      = now()
WHERE id = sqlc.arg('id')
RETURNING *;

-- name: DeleteAlertRule :exec
-- Its incidents go with it (ON DELETE CASCADE).
DELETE FROM alert_rule
WHERE id = $1;

-- name: ListEnabledThresholdRules :many
-- Every member's enabled threshold rules for an orchard: what a new reading
-- from one of its stations is checked against.
SELECT * FROM alert_rule
WHERE orchard_id = $1
  AND kind = 'threshold'
  AND enabled;

-- ---------------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------------

-- name: ListOpenAlertEventsForStation :many
SELECT * FROM alert_event
WHERE station_id = $1
  AND resolved_at IS NULL;

-- name: OpenAlertEvent :one
-- DO NOTHING on the open-incident index makes a concurrent duplicate a no-op
-- (pgx.ErrNoRows for the caller) instead of a second incident.
INSERT INTO alert_event (rule_id, station_id, fired_at, trigger_value, threshold)
VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (rule_id, station_id) WHERE resolved_at IS NULL DO NOTHING
RETURNING *;

-- name: ResolveAlertEvent :one
UPDATE alert_event
SET resolved_at = sqlc.arg('resolved_at')
WHERE id = sqlc.arg('id')
  AND resolved_at IS NULL
RETURNING *;

-- name: ResolveAlertEventsForRule :exec
-- Used when a rule is switched off: its open incidents end quietly.
UPDATE alert_event
SET resolved_at = now()
WHERE rule_id = $1
  AND resolved_at IS NULL;

-- name: OpenOfflineAlertEvents :many
-- Opens an incident for every enabled offline rule and station of its
-- orchard that has been silent for longer than the rule allows. Stations
-- that never reported are skipped: they are not deployed yet.
INSERT INTO alert_event (rule_id, station_id, fired_at)
SELECT r.id, s.id, sqlc.arg('now')::timestamptz
FROM alert_rule r
JOIN station s ON s.orchard_id = r.orchard_id
WHERE r.kind = 'offline'
  AND r.enabled
  AND s.sync_status <> 'delete_pending'
  AND s.last_seen_at < sqlc.arg('now')::timestamptz - make_interval(mins => r.offline_minutes)
ON CONFLICT (rule_id, station_id) WHERE resolved_at IS NULL DO NOTHING
RETURNING *;

-- name: ResolveOfflineAlertEvents :many
-- Closes offline incidents of stations that are reporting again.
UPDATE alert_event e
SET resolved_at = sqlc.arg('now')::timestamptz
FROM alert_rule r, station s
WHERE r.id = e.rule_id
  AND s.id = e.station_id
  AND r.kind = 'offline'
  AND e.resolved_at IS NULL
  AND s.last_seen_at >= sqlc.arg('now')::timestamptz - make_interval(mins => r.offline_minutes)
RETURNING e.*;

-- name: GetAlertEventDetail :one
-- An incident with everything needed to tell its owner about it.
SELECT e.id, e.fired_at, e.resolved_at, e.trigger_value, e.threshold,
       r.user_id, r.channels, r.name AS rule_name, r.kind, r.metric_type, r.comparison, r.offline_minutes,
       s.id AS station_id, s.name AS station_name, s.last_seen_at,
       o.id AS orchard_id, o.name AS orchard_name,
       coalesce(l.locale, '')::text AS locale
FROM alert_event e
JOIN alert_rule r ON r.id = e.rule_id
JOIN station s ON s.id = e.station_id
JOIN orchard o ON o.id = r.orchard_id
LEFT JOIN user_locale l ON l.user_id = r.user_id
WHERE e.id = $1;

-- name: ListAlertEventsForUser :many
-- A member's incidents in one orchard: open ones first, then newest first.
SELECT e.id, e.rule_id, e.station_id, e.fired_at, e.resolved_at, e.trigger_value, e.threshold,
       r.name AS rule_name, r.kind, r.metric_type, r.comparison,
       s.name AS station_name
FROM alert_event e
JOIN alert_rule r ON r.id = e.rule_id
JOIN station s ON s.id = e.station_id
WHERE r.orchard_id = sqlc.arg('orchard_id')
  AND r.user_id = sqlc.arg('user_id')
ORDER BY (e.resolved_at IS NULL) DESC, e.fired_at DESC
LIMIT sqlc.arg('max_rows');

-- ---------------------------------------------------------------------------
-- Stations
-- ---------------------------------------------------------------------------

-- name: TouchStationLastSeen :exec
UPDATE station
SET last_seen_at = GREATEST(last_seen_at, sqlc.arg('seen_at')::timestamptz)
WHERE id = sqlc.arg('id');
