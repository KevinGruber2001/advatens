-- +migrate Up

-- The language a user reads the app in, so that mail to them is written in
-- it. Accounts live in Clerk; this is the one thing about a user the server
-- keeps itself. The app reports it on sign-in and when the language is
-- changed. A user without a row gets English.
CREATE TABLE user_locale (
    -- Clerk user ID.
    user_id TEXT PRIMARY KEY,
    -- A language the mails are written in: 'en', 'de' or 'it'.
    locale  TEXT NOT NULL
);

-- +migrate Down

DROP TABLE IF EXISTS user_locale;
