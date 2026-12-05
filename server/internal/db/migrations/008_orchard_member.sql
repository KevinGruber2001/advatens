-- +migrate Up

-- Declared weakest to strongest; the server ranks roles itself rather than
-- relying on enum ordering.
CREATE TYPE orchard_role AS ENUM (
    'viewer',
    'manager',
    'owner'
);

-- Who may access an orchard, and how. This replaces orchard.owner_id as the
-- single source of truth for access; user_id is a Clerk user ID.
CREATE TABLE orchard_member (
    orchard_id UUID         NOT NULL REFERENCES orchard(id) ON DELETE CASCADE,
    user_id    TEXT         NOT NULL,
    role       orchard_role NOT NULL,
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (orchard_id, user_id)
);

-- "Which orchards can this user see" is the hot lookup (sidebar listing).
CREATE INDEX idx_orchard_member_user ON orchard_member (user_id);

-- Exactly one owner per orchard.
CREATE UNIQUE INDEX idx_orchard_member_single_owner
    ON orchard_member (orchard_id) WHERE role = 'owner';

INSERT INTO orchard_member (orchard_id, user_id, role)
SELECT id, owner_id, 'owner' FROM orchard;

ALTER TABLE orchard DROP COLUMN owner_id;

-- +migrate Down

ALTER TABLE orchard ADD COLUMN owner_id TEXT;

UPDATE orchard o
SET owner_id = m.user_id
FROM orchard_member m
WHERE m.orchard_id = o.id AND m.role = 'owner';

ALTER TABLE orchard ALTER COLUMN owner_id SET NOT NULL;

DROP TABLE IF EXISTS orchard_member;
DROP TYPE IF EXISTS orchard_role;
