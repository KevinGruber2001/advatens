-- +migrate Up

-- Time of the newest uplink, kept on the station row so "station offline"
-- rules don't have to scan the measurement hypertable every minute.
ALTER TABLE station ADD COLUMN last_seen_at TIMESTAMPTZ;

UPDATE station s
SET last_seen_at = (SELECT max(m.time) FROM measurement m WHERE m.station_id = s.id);

-- One member's alert for one orchard: "when this happens here, tell me
-- there". Every member has their own rules; nothing is shared.
CREATE TABLE alert_rule (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    orchard_id      UUID NOT NULL,
    user_id         TEXT NOT NULL,
    name            TEXT NOT NULL,
    kind            TEXT NOT NULL CHECK (kind IN ('threshold', 'offline')),
    -- threshold rules: a reading of metric_type is below/above threshold, in
    -- the unit the metric is stored in (°C, %, volts for battery_level).
    metric_type     metric_type,
    comparison      TEXT CHECK (comparison IN ('below', 'above')),
    threshold       DOUBLE PRECISION,
    -- offline rules: a station has not reported for this long.
    offline_minutes INTEGER CHECK (offline_minutes > 0),
    -- Where the alert goes. Empty = recorded in the app, but not sent.
    channels        TEXT[] NOT NULL DEFAULT '{email}',
    enabled         BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Only members have rules, and they go when the membership goes.
    FOREIGN KEY (orchard_id, user_id)
        REFERENCES orchard_member (orchard_id, user_id) ON DELETE CASCADE,
    CHECK (
        (kind = 'threshold' AND metric_type IS NOT NULL AND comparison IS NOT NULL
            AND threshold IS NOT NULL AND offline_minutes IS NULL)
        OR
        (kind = 'offline' AND metric_type IS NULL AND comparison IS NULL
            AND threshold IS NULL AND offline_minutes IS NOT NULL)
    )
);

CREATE INDEX idx_alert_rule_orchard_user ON alert_rule (orchard_id, user_id);

-- What fired: one row per rule and station, open while resolved_at is NULL.
CREATE TABLE alert_event (
    id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rule_id       UUID NOT NULL REFERENCES alert_rule(id) ON DELETE CASCADE,
    station_id    UUID NOT NULL REFERENCES station(id) ON DELETE CASCADE,
    fired_at      TIMESTAMPTZ NOT NULL,
    resolved_at   TIMESTAMPTZ,
    -- threshold rules: the reading that fired it and the threshold at that
    -- moment, so later edits of the rule don't rewrite history.
    trigger_value DOUBLE PRECISION,
    threshold     DOUBLE PRECISION
);

-- At most one open incident per rule and station: this is what stops a
-- breached rule from notifying on every 15-minute uplink.
CREATE UNIQUE INDEX idx_alert_event_open
    ON alert_event (rule_id, station_id) WHERE resolved_at IS NULL;

CREATE INDEX idx_alert_event_station ON alert_event (station_id);

-- Everyone who already has access to an orchard gets the default alerts.
-- New orchards get them from the CreateOrchard query (queries/orchard.sql),
-- which lists the same five.
INSERT INTO alert_rule (orchard_id, user_id, name, kind, metric_type, comparison, threshold, offline_minutes)
SELECT m.orchard_id, m.user_id, d.name, d.kind, d.metric_type, d.comparison, d.threshold, d.offline_minutes
FROM orchard_member m
CROSS JOIN (VALUES
    ('Low temperature', 'threshold', 'temperature'::metric_type,   'below', 3::double precision, NULL::integer),
    ('Frost',           'threshold', 'temperature'::metric_type,   'below', 0,                   NULL),
    ('Soil too dry',    'threshold', 'soil_moisture'::metric_type, 'below', 25,                  NULL),
    ('Battery low',     'threshold', 'battery_level'::metric_type, 'below', 3.7,                 NULL),
    ('Station offline', 'offline',   NULL,                         NULL,    NULL,                60)
) AS d (name, kind, metric_type, comparison, threshold, offline_minutes);

-- +migrate Down

DROP TABLE IF EXISTS alert_event;
DROP TABLE IF EXISTS alert_rule;
ALTER TABLE station DROP COLUMN IF EXISTS last_seen_at;
