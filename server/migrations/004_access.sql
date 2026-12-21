-- +goose Up
REVOKE INSERT, UPDATE ON users, access_tokens FROM qingdan_app;
GRANT SELECT, INSERT ON users, access_tokens TO qingdan_issuer;
GRANT UPDATE(revoked_at) ON access_tokens TO qingdan_issuer;
-- Existing tokens have no explicit grant: retire them, never infer broad access.
-- An interim build already applied these changes as 002. Keep its scoped tokens.
UPDATE access_tokens SET revoked_at=now() WHERE revoked_at IS NULL
 AND NOT EXISTS (SELECT FROM goose_db_version WHERE version_id=2 AND is_applied);
ALTER TABLE access_tokens DROP CONSTRAINT IF EXISTS explicit_scope;
ALTER TABLE access_tokens ADD COLUMN IF NOT EXISTS channel text CHECK(channel IN ('rest','mcp')),
 ADD COLUMN IF NOT EXISTS privilege text CHECK(privilege IN ('read','write','confirm')),
 ADD CONSTRAINT explicit_scope CHECK(revoked_at IS NOT NULL OR (channel IS NOT NULL AND privilege IS NOT NULL));
CREATE INDEX IF NOT EXISTS active_entries ON scene_items(owner_id,scene_id,id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS active_boxes ON boxes(owner_id,scene_id,id) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS location_children ON locations(owner_id,parent_id,id) WHERE deleted_at IS NULL;
-- +goose Down
DROP INDEX active_entries, active_boxes, location_children;
ALTER TABLE access_tokens DROP COLUMN channel, DROP COLUMN privilege;
REVOKE ALL ON users, access_tokens FROM qingdan_issuer;
