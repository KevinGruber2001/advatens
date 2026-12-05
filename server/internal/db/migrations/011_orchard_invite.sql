-- +migrate Up

-- A pending membership: this email address may join this orchard with this
-- role. Inviting someone to several orchards writes one row per orchard.
-- The row is deleted when the invite is accepted, declined or revoked.
--
-- There is no secret token: an invite belongs to whoever signs in with the
-- address (Clerk verifies it), so the email is stored lowercase to match.
CREATE TABLE orchard_invite (
    id         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
    orchard_id UUID         NOT NULL REFERENCES orchard(id) ON DELETE CASCADE,
    email      TEXT         NOT NULL CHECK (email = lower(email)),
    -- An orchard has exactly one owner, so ownership cannot be handed out.
    role       orchard_role NOT NULL CHECK (role <> 'owner'),
    -- Clerk user ID of the owner who sent it.
    invited_by TEXT         NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    UNIQUE (orchard_id, email)
);

-- "Which invites are waiting for this address" is asked on every app load.
CREATE INDEX idx_orchard_invite_email ON orchard_invite (email);

-- The alerts every new member of an orchard starts with. One list for both
-- ways of becoming a member: creating an orchard and accepting an invite.
-- (010_alerting.sql gave existing members the same five.)
CREATE VIEW default_alert_rule AS
SELECT 'Low temperature'::text      AS name,
       'threshold'::text            AS kind,
       'temperature'::metric_type   AS metric_type,
       'below'::text                AS comparison,
       3::double precision          AS threshold,
       NULL::integer                AS offline_minutes
UNION ALL SELECT 'Frost',           'threshold', 'temperature'::metric_type,   'below', 0,    NULL
UNION ALL SELECT 'Soil too dry',    'threshold', 'soil_moisture'::metric_type, 'below', 25,   NULL
UNION ALL SELECT 'Battery low',     'threshold', 'battery_level'::metric_type, 'below', 3.7,  NULL
UNION ALL SELECT 'Station offline', 'offline',   NULL,                         NULL,    NULL, 60;

-- +migrate Down

DROP VIEW IF EXISTS default_alert_rule;
DROP TABLE IF EXISTS orchard_invite;
