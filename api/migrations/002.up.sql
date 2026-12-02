CREATE TABLE auth_rate_limits (
    bucket bytea PRIMARY KEY,
    attempts integer NOT NULL CHECK (attempts BETWEEN 1 AND 11),
    expires_at timestamptz NOT NULL
);
CREATE INDEX auth_rate_limits_expiry ON auth_rate_limits (expires_at);
