CREATE TABLE cloud_lists (
    owner_id text PRIMARY KEY,
    epoch text NOT NULL,
    records json NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE cloud_shares (
    id text PRIMARY KEY,
    owner_id text NOT NULL REFERENCES cloud_lists ON DELETE CASCADE,
    snapshot json NOT NULL,
    expires_at timestamptz NOT NULL DEFAULT now() + interval '720 hours'
);
CREATE INDEX ON cloud_shares(owner_id);
CREATE INDEX ON cloud_shares(expires_at);
