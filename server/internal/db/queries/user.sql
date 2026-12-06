-- name: SetUserLocale :exec
INSERT INTO user_locale (user_id, locale)
VALUES (sqlc.arg('user_id'), sqlc.arg('locale'))
ON CONFLICT (user_id) DO UPDATE SET locale = EXCLUDED.locale;

-- name: FirstUserLocale :one
-- The language of the first of the given users that has one; '' if none has.
SELECT coalesce((
    SELECT l.locale
    FROM user_locale l
    WHERE l.user_id = ANY(sqlc.arg('user_ids')::text[])
    ORDER BY array_position(sqlc.arg('user_ids')::text[], l.user_id)
    LIMIT 1
), '')::text AS locale;
