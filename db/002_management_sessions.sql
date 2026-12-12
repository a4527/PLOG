BEGIN;

CREATE TABLE management_sessions (
    token_hash text PRIMARY KEY,
    expires_at timestamptz NOT NULL
);

CREATE INDEX management_sessions_expires ON management_sessions (expires_at);

CREATE TABLE management_login_windows (
    client_key text PRIMARY KEY,
    attempts int NOT NULL CHECK (attempts > 0),
    expires_at timestamptz NOT NULL
);

CREATE INDEX management_login_windows_expires ON management_login_windows (expires_at);

COMMIT;
