# 03 — System, Network, Security & Data Architecture

This document defines the hardware tiers, process topology, air-gapped networking stack, captive portal state machine, security boundaries, offline clock integrity, SD-card longevity, complete SQLite schema, and REST/WebSocket API contract for **KidNet-Pi**.

---

## 1. Hardware & Storage Tier Matrix

### 1.1 Compute Hardware

| Tier | Board | RAM | RTC | Concurrency | Recommendation |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Primary Baseline** | **Raspberry Pi 5** | 4 GB / 8 GB | **Onboard RTC** (add coin-cell battery) | 4–8+ concurrent kids smoothly | Best overall; fast NVMe HAT option and reliable offline clock |
| **Primary Baseline** | **Raspberry Pi 4 Model B** | 4 GB / 8 GB | None (add optional DS3231 I2C RTC) | 4–6 concurrent kids smoothly | Great value; pair with USB 3.0 SSD or high-endurance microSD |
| **Secondary Budget** *(caveats)* | Raspberry Pi 3B+ / Zero 2 W | 1 GB / 512 MB | None | 1–2 concurrent kids (light HTML5) | **Not primary target.** Tight RAM for Node + `kiwix-serve` + Nginx; 2.4 GHz only; starter packs only |

*(Optional hardware add-on: USB Wi-Fi AP adapter if extending range or running higher client density; recommended official 5V PSU to avoid brownouts and SD corruption.)*

### 1.2 Storage Tiers

| Storage Tier | Recommended Media | Typical Used Space | Included Content Scope |
| :--- | :--- | :--- | :--- |
| **Starter** (`32–64 GB`) | High-endurance A2 microSD | **~5–15 GB** | Vikidia EN, Simple English Wikipedia (No-Pic or Maxi), PhET HTML5 Sims, curated Gutenberg kids' classics, all HTML5/TurboWarp games, 5 Create Studio apps, all Explore mini-sites |
| **Standard** (`128 GB`) *(Baseline)* | High-endurance 128 GB microSD or USB 3.0 SSD | **~30–80 GB** | Starter tier + Simple Wikipedia Maxi + modular Kolibri math/science channels + larger Offline Atlas region tiles + room for years of kid creations |
| **Full Archive** (`256–512 GB`) | USB 3.0 SSD / Pi 5 NVMe SSD | **~220–400 GB** | Standard tier + full English **Khan Academy ZIM (~160–180 GB)** + optional Ruffle archive & larger encyclopedias |

---

## 2. System Topology & Process Architecture

KidNet-Pi runs directly on **Raspberry Pi OS 64-bit (Bookworm or Trixie)** using native `systemd` units (avoiding unnecessary Docker memory overhead on constrained boards, while keeping clean filesystem boundaries).

```mermaid
flowchart TB
    subgraph Clients["Kids & Parents Devices (Wi-Fi Only)"]
        T1["Shared Tablet / Phone / Laptop"]
        T2["MAC-Bound Child Device"]
    end

    subgraph AP["wlan0: 10.42.0.1/24 (Unmanaged by NetworkManager)"]
        HOSTAPD["hostapd (WPA2-PSK, ap_isolate=1)"]
        DNSMASQ["dnsmasq (DHCP Opt 114, DNS */10.42.0.1)"]
        NFT["nftables (forward DROP, ip_forward=0)"]
    end

    subgraph Edge["Edge Layer (10.42.0.1:80)"]
        NGINX["nginx (Static Portal + Proxy + OS Probes)"]
    end

    subgraph App["Localhost Only (127.0.0.1)"]
        NODE["kidnet-server (127.0.0.1:3000) Node 22 + Fastify + WebSockets"]
        KIWIX["kiwix-serve (127.0.0.1:8081) Offline ZIM Engine"]
        DB["SQLite WAL (/var/lib/kidnet/kidnet.db)"]
        FILES["Content & Creations (/srv/kidnet/*)"]
    end

    subgraph Maint["Manual Update Interfaces (No Routing to wlan0)"]
        USB["kidnet-usb-watcher (udev RO Mount)"]
        ETH["eth0 (NetworkManager DHCP — Maintenance Mode Only)"]
    end

    T1 <--> HOSTAPD
    T2 <--> HOSTAPD
    HOSTAPD --> DNSMASQ
    HOSTAPD --> NFT
    NFT -->|"TCP 80 Only"| NGINX
    NGINX -->|"All /api, /apps, /kiwix, /ws"| NODE
    NODE --> KIWIX
    NODE --> DB
    NODE --> FILES
    USB -->|"Read-Only Scan & Copy"| NODE
    ETH -.->|"Explicit Parent Toggle Only"| NODE
```

### `systemd` Services Summary

| Unit Name | Bind Address / Interface | Role |
| :--- | :--- | :--- |
| `hostapd.service` | `wlan0` | Broadcasts private WPA2-PSK AP (`ap_isolate=1`). |
| `dnsmasq.service` | `wlan0:53`, `wlan0:67` | DHCP leases (`10.42.0.50–200`), DHCP Option 114, wildcard DNS (`#` → `10.42.0.1`). |
| `nftables.service` | Kernel | Enforces strict air-gap and minimal `wlan0` input surface. |
| `nginx.service` | `10.42.0.1:80` *(optional `:443`)* | Serves SPA static assets, RFC 8908 probe routes, and proxies dynamic/gated paths to `kidnet-server`. |
| `kidnet-server.service` | `127.0.0.1:3000` | Node.js 22 LTS + TypeScript + Fastify + `better-sqlite3` + `@fastify/websocket`. Owns auth, policy engine, quotas, gated proxy to `/kiwix/*` & `/apps/*`, Creations API, USB import orchestration. |
| `kiwix-serve.service` | `127.0.0.1:8081` | Serves `.zim` archives solely to localhost requests originating from `kidnet-server`. |
| `kidnet-usb-watcher.service` | `udev` event-driven | Mounts inserted USB storage read-only (`ro,noexec,nosuid,nodev`) under `/run/kidnet/usb/<id>` and notifies `kidnet-server`. |

---

## 3. Air-Gapped Networking & Firewall Specification

### 3.1 Addressing & Domain Conventions

- **Wi-Fi Interface (`wlan0`):** Static `10.42.0.1/24` (avoids colliding with standard `192.168.0.0/24` and `192.168.1.0/24` home routers when `eth0` is plugged in during maintenance).
- **DHCP Pool:** `10.42.0.50` – `10.42.0.200`, lease duration `12h`.
- **Canonical Domain:** `kid.net` (explicitly **not** `.local`, which triggers mDNS/Bonjour delays and conflicts on macOS, iOS, and Avahi/Linux). Wildcard DNS also resolves `*.kid.net` and captive probes cleanly to `10.42.0.1`.

### 3.2 NetworkManager Isolation (`/etc/NetworkManager/conf.d/kidnet-unmanaged.conf`)

```ini
[keyfile]
unmanaged-devices=interface-name:wlan0
```

`eth0` remains managed by NetworkManager as a normal DHCP client, disabled or disconnected during normal kid operation and toggled only inside **Ethernet Maintenance Mode** (see [04 — Content & Wings Spec §4](./04-content-and-wings-spec.md)).

### 3.3 `hostapd` Key Directives (`/etc/hostapd/hostapd.conf`)

- `interface=wlan0`, `driver=nl80211`
- `ssid=<customizable-household-ssid>` (initial setup AP: `KidNet-Setup-XXXX`)
- `wpa=2`, `wpa_key_mgmt=WPA-PSK`, `rsn_pairwise=CCMP`
- **`ap_isolate=1`** — prevents connected kids' devices from scanning or directly talking to each other peer-to-peer. All LAN multiplayer routes cleanly through `kidnet-server` WebSockets.
- Regulatory domain (`country_code`) configured during install/setup; 5 GHz (`hw_mode=a`) preferred on Pi 4/5 with 2.4 GHz (`hw_mode=g`) fallback for older tablets.

### 3.4 `dnsmasq` Key Directives (`/etc/dnsmasq.d/kidnet.conf`)

```ini
interface=wlan0
bind-interfaces
no-resolv
no-poll
listen-address=10.42.0.1
dhcp-range=10.42.0.50,10.42.0.200,255.255.255.0,12h
dhcp-option=option:router,10.42.0.1
dhcp-option=option:dns-server,10.42.0.1
dhcp-option=114,http://kid.net/api/capport
dhcp-leasefile=/run/kidnet/dnsmasq.leases
address=/#/10.42.0.1
```

*(Placing `dhcp-leasefile` under `/run/kidnet/` keeps DHCP churn on `tmpfs` rather than wearing the microSD card.)*

### 3.5 Defense-in-Depth Air-Gap (`sysctl` + `nftables`)

1. **Kernel forwarding disabled permanently** (`/etc/sysctl.d/99-kidnet-airgap.conf`):
   ```ini
   net.ipv4.ip_forward = 0
   net.ipv6.conf.all.forwarding = 0
   ```
2. **`nftables` policy summary:**
   - `table inet kidnet_filter`:
     - **`chain forward { type filter hook forward priority 0; policy drop; }`** — mathematically guarantees zero packets ever cross from `wlan0` to `eth0` (even while Ethernet Maintenance Mode is active!).
     - **`chain input`:**
       - Accept `lo` (loopback) and established/related.
       - From `wlan0`: accept **only** UDP `53`, `67`, `68`, TCP `53`, `80` (plus optional `443` in Phase 2+), and ICMP echo-request (rate-limited). **Drop everything else** (SSH `22`, Node `3000`, Kiwix `8081` are never reachable from `wlan0`).
       - From `eth0`: drop unsolicited inbound connections; allow only established/related responses (and optional owner-enabled LAN SSH if explicitly toggled).

---

## 4. Captive Portal & "Keep Offline Wi-Fi Connected" State Machine

A classic failure mode on offline Raspberry Pi APs is that iOS/Android either trap users in a limited **Captive Network Assistant (CNA)** mini-browser or silently disconnect from Wi-Fi because there is no internet. KidNet-Pi solves this using **RFC 8910 + RFC 8908 + legacy OS probe handlers** paired with a **CNA-escape ack state**.

```mermaid
sequenceDiagram
    participant OS as Client OS (iOS/Android/Win/macOS)
    participant DHCP as dnsmasq (wlan0)
    participant API as kidnet-server (/api/capport)
    participant BRW as Full System Browser

    OS->>DHCP: DHCP Discover / Request
    DHCP-->>OS: IP 10.42.0.x + Option 114 (http://kid.net/api/capport)
    OS->>API: GET /api/capport (RFC 8908)
    API-->>OS: {"captive": true, "user-portal-url": "http://kid.net/welcome", "venue-info-url": "http://kid.net"}
    Note over OS: Legacy probes (/hotspot-detect.html, /generate_204, /connecttest.txt) return portal redirect while unacked
    OS->>OS: Opens Captive Welcome Sheet
    OS->>API: User taps "Enter KidNet" -> POST /api/capport/ack
    API->>API: Marks client IP/MAC acked in memory (TTL 12h)
    API-->>OS: 200 OK (instructs OS to re-probe)
    OS->>API: GET /api/capport
    API-->>OS: {"captive": false, "venue-info-url": "http://kid.net"}
    OS->>API: Legacy probe re-check
    API-->>OS: OS-specific "Success" (e.g., 204 / Success HTML)
    Note over OS: OS dismisses CNA & keeps offline Wi-Fi connected
    BRW->>API: Opens http://kid.net in full browser (audio, storage, full tabs)
```

### Legacy OS Connectivity Probe Responses

| OS / Client | Probe Path / Host | Before `/api/capport/ack` | After `/api/capport/ack` |
| :--- | :--- | :--- | :--- |
| **Apple (iOS / iPadOS / macOS)** | `captive.apple.com/hotspot-detect.html` | `302` → `http://kid.net/welcome` | `200` `<HTML><HEAD><TITLE>Success</TITLE></HEAD><BODY>Success</BODY></HTML>` |
| **Android / ChromeOS** | `connectivitycheck.gstatic.com/generate_204`, `clients3.google.com/generate_204` | `302` → `http://kid.net/welcome` | `204 No Content` |
| **Windows 10/11** | `www.msftconnecttest.com/connecttest.txt`, `/ncsi.txt` | `302` → `http://kid.net/welcome` | `200` `Microsoft Connect Test` / `Microsoft NCSI` |
| **Firefox** | `detectportal.firefox.com/canonical.html` | `302` → `http://kid.net/welcome` | `200` `<meta http-equiv="refresh" .../>success` |

*(Edge note: RFC 8910 specifies HTTPS is preferred on some newer OS builds; KidNet-Pi advertises `http://kid.net/api/capport` for zero-cert compatibility and always maintains the legacy probe fallback so every OS pops up cleanly.)*

---

## 5. Security, Gateway Enforcement & HTTP/HTTPS Tradeoffs

### 5.1 Server-Side Gating Invariant & Zero-Pi-CPU Client-Side Execution

All games and interactive suites (HTML5/JS, WebAssembly, Sugarizer, Blockly Games, Simon Tatham WASM Puzzles, PhET, Snap!, Music Blocks, JClic/H5P, TurboWarp `.sb3`, TIC-80 `.tic`, WASM-4 `.wasm`, and self-hosted Ruffle `.swf`) execute **100% inside the child's browser** — *Pi serves bytes, browser runs compute*.

Nginx **never** exposes `/apps/*`, `/kiwix/*`, or `/creations/*` as unauthenticated directories, yet avoids routing megabytes of static game assets through the Node.js event loop:

- **Static Client-Side Apps & Games (`/apps/*`):** Nginx issues an internal **`auth_request`** subrequest to `kidnet-server` (`< 2 ms` in-memory session/quota/policy check), then serves the immutable asset directly from disk via **`X-Accel-Redirect`** (kernel `sendfile` zero-copy streaming) with `Cache-Control: private, max-age=86400`. This keeps Raspberry Pi CPU and RAM usage near zero even with **500–1,000+ installed titles**.
- **Dynamic / Gated Streams (`/kiwix/*`, `/creations/*`):** Proxied through `kidnet-server` for per-`zimId` policy enforcement, KidNet persistent top-bar injection, and external-link rewriting.

Every gated request enforces the same four steps:

1. Validate signed HTTP-only session cookie (and MAC binding lock if bound).
2. Confirm profile is not paused, inside allowed schedule window, and has remaining daily/wing quota.
3. Run the deterministic policy engine from [02 — Product Spec §2.3](./02-product-spec.md) against the requested `content_item` / `zimId`.
4. Return `403` with a friendly redirect/JSON reason (`age_gated`, `quota_exhausted`, `outside_schedule`, `paused`) on denial.

### 5.2 Application Hardening

- **Password & PIN Hashing:** `Argon2id` (or Node built-in `crypto.scrypt` fallback if native bindings are constrained) for `caregivers.passcode_hash` and `child_profiles.pin_hash`.
- **Brute-Force Lockout:** Progressive cooldown on PIN attempts (5 wrong tries → 60 s lock per device) and Parent Passcode (5 wrong tries → 5 min lock + `audit_log` entry).
- **Strict Content Security Policy (CSP):**
  - Default portal: `default-src 'self'; connect-src 'self' ws://kid.net; img-src 'self' data: blob:; media-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'`
  - Sandboxed third-party HTML5/Scratch app iframes: served with `sandbox="allow-scripts allow-same-origin allow-pointer-lock"` (no `allow-top-navigation`), strict `connect-src 'self'`, and **zero** external origins allowed.
- **Sessions & Cookies:** `HttpOnly`, `SameSite=Lax`, HMAC-SHA256 signed server-side tokens stored in `sessions` table (secret generated at first boot in `/var/lib/kidnet/secret.key`, `chmod 600`). Parent cookie auto-expires after 15 min idle.

### 5.3 HTTP-First vs. HTTPS Secure-Context Tradeoffs

Because KidNet-Pi operates completely offline without public CA access, **v1 ships HTTP-first (`http://kid.net`)** so families never have to install custom Root CA certificates on kids' devices.

| Browser API / Feature | Over Plain `http://kid.net` (v1 Default) | Requires HTTPS Secure Context (Optional Phase 2 CA) |
| :--- | :---: | :---: |
| HTML5 Canvas 2D / WebGL / Phaser / TurboWarp | Yes | — |
| Web Audio API / Tone.js synth & chimes | Yes | — |
| WebSockets (`ws://kid.net/ws/*`) | Yes | — |
| Fetch API / LocalStorage / IndexedDB / File downloads | Yes | — |
| Service Workers / PWA install prompt | No | Requires HTTPS |
| Microphone recording (`getUserMedia`) / WebRTC | No | Requires HTTPS |
| Clipboard API (`navigator.clipboard.writeText`) | Limited (fallback exists) | Requires HTTPS |

*(Phase 2 optional path: offer a Parent-Dashboard toggle to generate a local Root CA + `kid.net` cert with downloadable `.mobileconfig`/`.crt` profiles for advanced households that want microphone or PWA support.)*

---

## 6. Offline Clock Integrity & SD-Card Longevity

### 6.1 Three-Layer Offline Clock Strategy

Accurate local wall-clock time is required for bedtime schedules and midnight quota rollovers:

1. **Layer 1 — Hardware RTC (Best):** Use Pi 5's onboard RTC (with rechargeable battery) or add a ~$5 DS3231 I2C RTC module on Pi 4.
2. **Layer 2 — Parent Browser Drift Detection & 1-Tap Sync:** Whenever a parent opens `/parent`, the browser compares `Date.now()` + timezone against the Pi's reported system clock. If drift exceeds **2 minutes**, a prominent banner lets the parent tap **Sync Clock to This Device** (`POST /api/admin/system/clock`), which updates system time and writes to the RTC if present.
3. **Layer 3 — Monotonic Session Accounting + `fake-hwclock`:** Active quota timers increment using `CLOCK_MONOTONIC` (`process.hrtime.bigint()`) rather than wall-clock deltas, preventing sudden jumps from granting or stealing active playtime. `fake-hwclock` saves the clock periodically so reboots without an RTC never revert to 1970.

### 6.2 SD-Card Longevity Strategy

- **SQLite WAL mode** (`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;`).
- **Batched Heartbeat Writes:** Active session elapsed seconds accumulate in memory and flush to `usage_daily` every **30 seconds** (or immediately on logout, pause, or graceful `SIGTERM`), cutting flash writes by ~30×.
- **`tmpfs` Mounts:** Place `/run/kidnet` (DHCP leases, USB mount metadata, PID files) and volatile logs in RAM (`tmpfs`).
- **Bounded Logs:** `journald` capped at `SystemMaxUse=64M`; Nginx rotates compact access logs (or disables static-asset access logging).
- **Safe USB Mounts:** `udev` helper mounts USB drives with `ro,noexec,nosuid,nodev` so kids or corrupted sticks cannot execute binaries or corrupt Pi state.

---

## 7. Complete SQLite Data Schema (DDL)

Database path: `/var/lib/kidnet/kidnet.db` (managed via ordered SQL migrations).

```sql
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- 1. Global key/value appliance configuration
CREATE TABLE system_config (
  key         TEXT PRIMARY KEY,
  value_json  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
-- Seed keys: setup_completed, ssid, unknown_device_policy ('pin_only'|'approval_required'),
-- timezone, idle_timeout_seconds (300), maintenance_until, locale, content_version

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
```

---

## 8. REST & WebSocket API Contract

All JSON endpoints live under `http://kid.net/api/*` (served by `kidnet-server`). Errors use standard shape `{ "error": { "code": string, "message": string } }`.

### 8.1 Captive Portal & System Bootstrap

| Method & Path | Auth | Purpose / Key Payload |
| :--- | :--- | :--- |
| `GET /api/capport` | None | RFC 8908 JSON: `{ "captive": bool, "user-portal-url": "http://kid.net/welcome", "venue-info-url": "http://kid.net" }` |
| `POST /api/capport/ack` | None | Marks client IP/MAC as acknowledged; returns `{ "ok": true, "redirect": "http://kid.net" }` |
| `GET /api/bootstrap` | None | Initial portal state: `{ setupCompleted, deviceState, boundProfile?, profilesPublic[], unknownDevicePolicy, pairingCode? }` |
| `POST /api/setup/complete` | Setup-only | First-Boot Wizard payload (parent passcode, SSID/WPA2, timezone/clock, initial profiles, starter packs) |

### 8.2 Child Auth & Session

| Method & Path | Auth | Purpose / Key Payload |
| :--- | :--- | :--- |
| `POST /api/auth/kid/login` | None | `{ profileId, pin }` (or auto if MAC-bound `auto_login`) → sets HTTP-only session cookie, returns profile + remaining quota snapshot |
| `POST /api/auth/logout` | Child/Parent | Ends session and flushes elapsed quota immediately |
| `GET /api/session/me` | Child | Current profile, active theme/accessibility flags, `remainingTotalSeconds`, `wingRemaining`, `scheduleState`, `isPaused`, `graceEndsAt` |

### 8.3 Kid Catalog, Gated Proxy & Mini-Site APIs

| Method & Path | Auth | Purpose / Key Payload |
| :--- | :--- | :--- |
| `GET /api/catalog?wing=&genre=&runtime=&touchOnly=&favorites=&q=` | Child | Returns policy-filtered `content_items` (plus favorite/recent metadata) for the signed-in profile |
| `GET / POST / DELETE /api/favorites/:contentId` | Child | Read, star, or unstar a permitted game/activity in `profile_favorites` |
| `GET /api/credits` | None | Local offline open-source license, attribution, and AGPLv3/CC source notice directory |
| `GET /api/catalog/surprise` | Child | Returns one random age/access-level-permitted item ("Surprise Me / Curiosity Trail") |
| `GET /apps/:slug/*` | Child (gated) | Served via Nginx `auth_request` (`kidnet-server`) + `X-Accel-Redirect` zero-copy static streaming (or proxied when top-bar wrapper injection is configured) |
| `GET /kiwix/*` | Child (gated) | Proxies to `127.0.0.1:8081` **only** for `zimId` values permitted by child's policy; injects persistent time-pill bar + scoped search |
| `GET /api/creations` / `POST /api/creations` | Child | List/create saved Studio projects (per profile) |
| `GET / PUT / DELETE /api/creations/:id` | Child (owner) | Read/update/delete own project JSON & PNG thumbnail |
| `GET /api/fridge` / `POST /api/fridge` / `PATCH / DELETE /api/fridge/:id` | Child/Parent | Read & update *The Family Fridge* magnets/pins (broadcasts via `/ws/fridge`) |
| `GET /api/gazette` / `POST /api/gazette/submit` | Child | Fetch published *The Daily Acorn* issue; submit kid article (lands in `pending` parent queue) |
| `GET / POST /api/arcade/:slug/scores` | Child | View household leaderboard; submit validated game score |

### 8.4 Parent Admin APIs (`/api/admin/*`)

Requires Caregiver auth cookie obtained via `POST /api/auth/parent/login` (`{ passcode }`).

| Method & Path | Purpose |
| :--- | :--- |
| `GET /api/admin/overview` | Live Family Board state (all children, active sessions, wing, remaining time, system temp/disk/clock drift) |
| `POST /api/admin/profiles/:id/pause` / `resume` | Instant per-child pause/resume (`POST /api/admin/pause-all` for Dinner Mode) |
| `POST /api/admin/profiles/:id/bonus` | `{ minutes: 15 \| 30 \| number }` — adds `bonus_minutes` for today only |
| `POST /api/admin/profiles/:id/bedtime-override` | `{ untilIso: string \| null }` — opens schedule window temporarily |
| `GET / POST / PUT / DELETE /api/admin/profiles` | Full CRUD for child profiles, age tiers, access levels, quotas, schedules, PIN reset |
| `GET / PATCH /api/admin/devices` | View connected/seen MACs, nickname, approve/block, bind to profile (`none` / `auto_login` / `pin_locked`), toggle unknown device policy |
| `GET / PATCH /api/admin/content`, `PATCH /api/admin/content/bulk` & `PUT /api/admin/overrides` | Enable/disable packs/items, bulk age-tag/input-mode/genre retagging, manage per-child `allow` / `block` overrides |
| `GET / DELETE /api/admin/creations` & `GET /api/admin/creations/:id/export` | Browse & export any child's creations |
| `GET / PATCH / DELETE /api/admin/gazette` | Approve/reject kid newspaper submissions; manage fridge moderation (`DELETE /api/admin/fridge/:id`) |
| `GET /api/admin/usb/mounts`, `POST /api/admin/packs/install` & `POST /api/admin/packs/import-raw-games` | List detected read-only USB drives; verify & install `.kidpack`/`.zim`; bulk-import parent BYO `.swf`/`.sb3`/`.tic`/`.wasm` folders with auto-wrapping & batch age-tiering |
| `POST /api/admin/maintenance/ethernet` | `{ enable: boolean, durationMinutes: 15 \| 30 \| 60 }` — toggles isolated Ethernet maintenance window |
| `POST /api/admin/system/clock` | `{ isoTime: string, timezone: string }` — 1-tap offline clock sync (+ RTC write if present) |
| `POST /api/admin/system/wifi` | Update SSID / WPA2 passphrase and regenerate offline Wi-Fi QR payload |
| `GET /api/admin/system/backup` & `POST /api/admin/system/restore` | Export/import SQLite configuration & profiles backup |
| `GET /api/admin/audit` | Paginated `audit_log` entries |

### 8.5 WebSocket Channels (`/ws/*`)

| Channel | Auth | Events (Server ↔ Client) |
| :--- | :--- | :--- |
| **`/ws/session`** | Child / Parent | Client → Server: `heartbeat { wing, itemId, active }`, `activity`. Server → Client: `quota_tick { remainingTotal, wingRemaining }`, `wind_down { level: '10m'\|'5m'\|'1m'\|'grace_2m' }`, `state_change { status: 'active'\|'paused'\|'locked_quota'\|'locked_schedule' }`, `parent_board_update` (for `/parent`). |
| **`/ws/fridge`** | Child / Parent | Real-time broadcast of magnet/sticker additions, drags, edits, and deletions on *The Family Fridge*. |
| **`/ws/arcade/:roomId`** | Child (Play Wing) | Room lifecycle (`join`, `ready`, `start`, `move`, `state`, `finish`, `leave`) mediating LAN couch multiplayer since `ap_isolate=1` forbids direct client-to-client connections. |
