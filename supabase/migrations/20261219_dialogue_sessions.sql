CREATE TABLE IF NOT EXISTS vmv_viral.dialogue_oauth_sessions (
  kind text NOT NULL CHECK(kind IN ('pending','code','access','refresh')),
  token_hash text NOT NULL,
  payload jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY(kind,token_hash)
);
ALTER TABLE vmv_viral.dialogue_oauth_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON vmv_viral.dialogue_oauth_sessions FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,DELETE ON vmv_viral.dialogue_oauth_sessions TO service_role;
CREATE INDEX IF NOT EXISTS dialogue_oauth_expires_idx ON vmv_viral.dialogue_oauth_sessions(expires_at);
