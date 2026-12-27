-- Phase 2: the remaining 14 tables of docs/03 section 7. Table 1 (system_config) is in 0001.

-- 2. Caregiver / Parent accounts
CREATE TABLE caregivers (
  id             TEXT PRIMARY KEY,
  display_name   TEXT NOT NULL,
  passcode_hash  TEXT NOT NULL,
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);

-- 3. Child profiles (age tier, access level, quotas, schedules)
CREATE TABLE child_profiles (
  id                    TEXT PRIMARY KEY,
  name                  TEXT NOT NULL,
  avatar_key            TEXT NOT NULL,
  accent_color          TEXT NOT NULL DEFAULT '#4f8cff',
  birth_year            INTEGER,
  age_tier              INTEGER NOT NULL CHECK (age_tier IN (1, 2, 3, 4)),
  access_level          TEXT NOT NULL CHECK (access_level IN ('guided', 'standard', 'expanded')) DEFAULT 'standard',
  pin_hash              TEXT NOT NULL,
  pin_hint_emoji        TEXT,
  dyslexia_font         INTEGER NOT NULL DEFAULT 0 CHECK (dyslexia_font IN (0, 1)),
  hide_timer_digits     INTEGER NOT NULL DEFAULT 0 CHECK (hide_timer_digits IN (0, 1)),
  chimes_enabled        INTEGER NOT NULL DEFAULT 1 CHECK (chimes_enabled IN (0, 1)),
  enabled_wings_json    TEXT NOT NULL DEFAULT '["explore","learn","play","create"]',
  daily_quota_weekday_m INTEGER NOT NULL DEFAULT 60 CHECK (daily_quota_weekday_m >= 0),
  daily_quota_weekend_m INTEGER NOT NULL DEFAULT 90 CHECK (daily_quota_weekend_m >= 0),
  wing_quotas_json      TEXT NOT NULL DEFAULT '{}',
  -- e.g. {"play": {"minutes": 45, "exemptFromTotal": false}, "learn": {"minutes": 0, "exemptFromTotal": true}}
  schedule_json         TEXT NOT NULL DEFAULT '{}',
  -- e.g. {"mon": [["07:00","19:30"]], ...}
  is_paused             INTEGER NOT NULL DEFAULT 0 CHECK (is_paused IN (0, 1)),
  bedtime_override_until TEXT,
  is_archived           INTEGER NOT NULL DEFAULT 0 CHECK (is_archived IN (0, 1)),
  created_at            TEXT NOT NULL,
  updated_at            TEXT NOT NULL
);

-- 4. Known Wi-Fi devices & optional MAC binding
CREATE TABLE devices (
  id              TEXT PRIMARY KEY,
  mac_address     TEXT NOT NULL UNIQUE, -- lowercase aa:bb:cc:dd:ee:ff
  nickname        TEXT,
  hostname_hint   TEXT,
  last_ip         TEXT,
  bound_profile_id TEXT REFERENCES child_profiles(id) ON DELETE SET NULL,
  binding_mode    TEXT NOT NULL DEFAULT 'none' CHECK (binding_mode IN ('none', 'auto_login', 'pin_locked')),
  approval_status TEXT NOT NULL DEFAULT 'approved' CHECK (approval_status IN ('pending', 'approved', 'blocked')),
  pairing_code    TEXT,
  first_seen_at   TEXT NOT NULL,
  last_seen_at    TEXT NOT NULL
);
CREATE INDEX idx_devices_bound_profile ON devices(bound_profile_id);

-- 5. Active auth sessions (child & parent)
CREATE TABLE sessions (
  id             TEXT PRIMARY KEY,
  token_hash     TEXT NOT NULL UNIQUE,
  role           TEXT NOT NULL CHECK (role IN ('child', 'caregiver')),
  profile_id     TEXT REFERENCES child_profiles(id) ON DELETE CASCADE,
  caregiver_id   TEXT REFERENCES caregivers(id) ON DELETE CASCADE,
  device_id      TEXT REFERENCES devices(id) ON DELETE SET NULL,
  current_wing   TEXT CHECK (current_wing IN ('explore', 'learn', 'play', 'create') OR current_wing IS NULL),
  current_item_id TEXT,
  is_idle        INTEGER NOT NULL DEFAULT 0 CHECK (is_idle IN (0, 1)),
  created_at     TEXT NOT NULL,
  last_active_at TEXT NOT NULL,
  expires_at     TEXT NOT NULL
);
CREATE INDEX idx_sessions_profile ON sessions(profile_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

-- 6. Daily usage ledger (one row per child per local YYYY-MM-DD)
CREATE TABLE usage_daily (
  profile_id       TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
  local_date       TEXT NOT NULL, -- YYYY-MM-DD in system timezone
  seconds_explore  INTEGER NOT NULL DEFAULT 0,
  seconds_learn    INTEGER NOT NULL DEFAULT 0,
  seconds_play     INTEGER NOT NULL DEFAULT 0,
  seconds_create   INTEGER NOT NULL DEFAULT 0,
  bonus_minutes    INTEGER NOT NULL DEFAULT 0,
  updated_at       TEXT NOT NULL,
  PRIMARY KEY (profile_id, local_date)
);

-- 7. Installed content packs (.kidpack / .zim bundles)
CREATE TABLE content_packs (
  id              TEXT PRIMARY KEY,
  slug            TEXT NOT NULL UNIQUE,
  title           TEXT NOT NULL,
  version         TEXT NOT NULL,
  source          TEXT NOT NULL CHECK (source IN ('builtin', 'usb', 'maintenance')),
  install_path    TEXT NOT NULL,
  size_bytes      INTEGER NOT NULL DEFAULT 0,
  checksum_sha256 TEXT,
  license         TEXT NOT NULL,
  attribution     TEXT,
  is_enabled      INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  installed_at    TEXT NOT NULL
);

-- 8. Unified content registry (all 4 wings)
CREATE TABLE content_items (
  id                   TEXT PRIMARY KEY,
  pack_id              TEXT NOT NULL REFERENCES content_packs(id) ON DELETE CASCADE,
  slug                 TEXT NOT NULL UNIQUE,
  title                TEXT NOT NULL,
  summary              TEXT,
  wing                 TEXT NOT NULL CHECK (wing IN ('explore', 'learn', 'play', 'create')),
  item_type            TEXT NOT NULL CHECK (item_type IN (
                         'html5_app', 'game_html5', 'scratch_sb3', 'ruffle_swf',
                         'sugarizer_app', 'blockly_game', 'wasm_puzzle',
                         'tic80_cart', 'wasm4_cart', 'jclic_activity', 'h5p_activity',
                         'zim_archive', 'story_book', 'museum', 'minisite', 'atlas', 'studio_app'
                       )),
  genre                TEXT, -- e.g. 'arcade', 'puzzle', 'coding', 'math', 'literacy', 'science', 'retro_flash'
  execution_model      TEXT NOT NULL DEFAULT 'client_static' CHECK (execution_model IN ('client_static', 'kiwix_proxy', 'ws_multiplayer')),
  input_modes_json     TEXT NOT NULL DEFAULT '["touch","mouse"]', -- subset of 'touch','mouse','keyboard'
  min_age              INTEGER NOT NULL DEFAULT 4 CHECK (min_age >= 0 AND min_age <= 18),
  max_age              INTEGER NOT NULL DEFAULT 18 CHECK (max_age >= min_age AND max_age <= 18),
  age_tiers_json       TEXT NOT NULL DEFAULT '[1,2,3,4]',
  access_level_default TEXT NOT NULL CHECK (access_level_default IN ('guided', 'standard', 'expanded')) DEFAULT 'standard',
  tags_json            TEXT NOT NULL DEFAULT '[]',
  entry_path           TEXT,
  zim_id               TEXT,
  thumbnail_path       TEXT,
  offline_verified     INTEGER NOT NULL DEFAULT 1 CHECK (offline_verified IN (0, 1)),
  license_spdx         TEXT NOT NULL, -- SPDX identifier e.g. 'MIT', 'Apache-2.0', 'AGPL-3.0', 'CC-BY-SA-4.0', 'BYO-LOCAL'
  license              TEXT NOT NULL, -- human-readable license summary
  attribution          TEXT,
  source_url           TEXT,          -- upstream reference stored for Credits / audit only (never fetched at runtime)
  is_enabled_global    INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled_global IN (0, 1)),
  created_at           TEXT NOT NULL
);
CREATE INDEX idx_content_wing_enabled ON content_items(wing, is_enabled_global);
CREATE INDEX idx_content_wing_genre ON content_items(wing, genre, is_enabled_global);

-- 9. Per-child explicit Allow / Block overrides
CREATE TABLE profile_content_overrides (
  profile_id  TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
  content_id  TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  decision    TEXT NOT NULL CHECK (decision IN ('allow', 'block')),
  note        TEXT,
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (profile_id, content_id)
);

-- 10. Create Wing saved projects (drawings, pixel art, flipbooks, comics, beats, stories)
CREATE TABLE creations (
  id             TEXT PRIMARY KEY,
  profile_id     TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
  studio_kind    TEXT NOT NULL CHECK (studio_kind IN ('paint', 'pixel', 'flipbook', 'comic', 'beat_lab', 'story')),
  title          TEXT NOT NULL,
  data_path      TEXT NOT NULL,      -- JSON/project payload under /srv/kidnet/creations/
  thumbnail_path TEXT,               -- PNG preview path
  size_bytes     INTEGER NOT NULL DEFAULT 0,
  is_pinned_fridge INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned_fridge IN (0, 1)),
  created_at     TEXT NOT NULL,
  updated_at     TEXT NOT NULL
);
CREATE INDEX idx_creations_profile_kind ON creations(profile_id, studio_kind, updated_at DESC);

-- 11. Explore Wing: The Family Fridge shared canvas items
CREATE TABLE fridge_items (
  id          TEXT PRIMARY KEY,
  author_profile_id TEXT REFERENCES child_profiles(id) ON DELETE SET NULL,
  kind        TEXT NOT NULL CHECK (kind IN ('magnet_word', 'sticker', 'note', 'creation_pin')),
  payload_json TEXT NOT NULL, -- text, color, sticker_key, or creation_id
  pos_x       REAL NOT NULL,
  pos_y       REAL NOT NULL,
  rotation_deg REAL NOT NULL DEFAULT 0,
  z_index     INTEGER NOT NULL DEFAULT 0,
  updated_at  TEXT NOT NULL
);

-- 12. Explore Wing: The Daily Acorn local kid newspaper
CREATE TABLE gazette_articles (
  id             TEXT PRIMARY KEY,
  issue_date     TEXT NOT NULL, -- YYYY-MM-DD or evergreen slot
  category       TEXT NOT NULL CHECK (category IN ('fun_fact', 'trivia', 'riddle', 'featured_article', 'kid_submission')),
  title          TEXT NOT NULL,
  body_md        TEXT NOT NULL,
  answer_md      TEXT,
  min_age        INTEGER NOT NULL DEFAULT 4,
  author_label   TEXT NOT NULL,
  author_profile_id TEXT REFERENCES child_profiles(id) ON DELETE SET NULL,
  status         TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('pending', 'published', 'archived')),
  created_at     TEXT NOT NULL
);
CREATE INDEX idx_gazette_status_date ON gazette_articles(status, issue_date DESC);

-- 13. Play Wing: Household-only arcade high scores
CREATE TABLE arcade_scores (
  id          TEXT PRIMARY KEY,
  content_id  TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  profile_id  TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
  score       INTEGER NOT NULL,
  meta_json   TEXT, -- difficulty, level, etc.
  achieved_at TEXT NOT NULL
);
CREATE INDEX idx_arcade_scores_top ON arcade_scores(content_id, score DESC);

-- 14. Append-only security & caregiver audit log
CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_role  TEXT NOT NULL CHECK (actor_role IN ('system', 'caregiver', 'child')),
  actor_id    TEXT,
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  detail_json TEXT,
  created_at  TEXT NOT NULL
);
CREATE INDEX idx_audit_log_created ON audit_log(created_at DESC);

-- 15. Per-child pinned favorites for fast browsing across 500–1,000+ titles
CREATE TABLE profile_favorites (
  profile_id  TEXT NOT NULL REFERENCES child_profiles(id) ON DELETE CASCADE,
  content_id  TEXT NOT NULL REFERENCES content_items(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL,
  PRIMARY KEY (profile_id, content_id)
);
CREATE INDEX idx_profile_favorites_profile ON profile_favorites(profile_id, created_at DESC);

-- Baseline appliance configuration. Existing values are kept.
INSERT OR IGNORE INTO system_config (key, value_json, updated_at) VALUES
  ('setup_completed',         'false',      strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('unknown_device_policy',   '"pin_only"', strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('timezone',                '"UTC"',      strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('idle_timeout_seconds',    '300',        strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('ssid',                    '""',         strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('maintenance_until',       'null',       strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('passcode_reset_required', 'false',      strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
