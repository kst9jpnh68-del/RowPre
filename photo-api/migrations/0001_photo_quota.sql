CREATE TABLE caloria_photo_quota (
  bucket TEXT PRIMARY KEY NOT NULL,
  used INTEGER NOT NULL CHECK (used >= 1),
  expires_at INTEGER NOT NULL
);

CREATE INDEX caloria_photo_quota_expiry ON caloria_photo_quota (expires_at);
