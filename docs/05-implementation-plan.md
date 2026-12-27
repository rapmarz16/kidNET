# 05 — Phased Implementation Plan & Verification Matrix

This roadmap sequences the future build of **KidNet-Pi** into 7 verifiable phases so most software engineering and automated testing can run locally on a desktop before deploying to Raspberry Pi hardware. **No implementation begins during this specification task.**

---

## 1. Proposed Monorepo Layout

```text
kidnet/
├── docs/                          # Current research & specification suite
├── assets/                        # Brand icon & future original artwork
├── apps/
│   ├── server/                    # Node 22 LTS + TypeScript + Fastify + better-sqlite3 + WS
│   │   ├── src/
│   │   │   ├── config/
│   │   │   ├── db/                # Migrations & typed repositories
│   │   │   ├── policy/            # Age-tier, access-level & schedule/quota engine
│   │   │   ├── auth/              # PIN/passcode hashing, sessions, MAC binding
│   │   │   ├── capport/           # RFC 8908 + legacy OS probe handlers & ack state
│   │   │   ├── proxy/             # Gated /apps/* and /kiwix/* proxy + top-bar injection
│   │   │   ├── ws/                # /ws/session, /ws/fridge, /ws/arcade/:roomId
│   │   │   └── admin/             # Parent API, USB import, clock sync, maintenance mode
│   │   └── tests/
│   ├── portal/                    # React + Vite SPA (Welcome, Picker, 4-Wing Home, /parent)
│   └── minisites/                 # First-party Explore & Create apps + LAN multiplayer UI
│       ├── fridge/                # The Family Fridge
│       ├── acorn/                 # The Daily Acorn
│       ├── museums/               # Dino Bone Hall, Deep Ocean, Space Observatory
│       ├── atlas/                 # Offline Atlas (Leaflet/MapLibre + local tiles)
│       ├── studio/                # Paint/Pixel, Flipbook, Comic, Beat Lab, Story Book
│       └── arcade/                # Draw & Guess, Family Trivia, Four-in-a-Row
├── packages/
│   ├── shared/                    # Shared TS types, Zod schemas, policy constants
│   └── content-sdk/               # Tiny SDK for mini-sites (top bar, save grace, creations)
├── tools/
│   └── pack-builder/              # CLI to lint, hygiene-scan, hash & bundle .kidpack files
└── system/
    └── pi-os/                     # Idempotent Pi OS installer, hostapd/dnsmasq/nftables/nginx/systemd
```

---

## 2. Seven-Phase Build Roadmap

### Phase 0 — Monorepo Scaffolding & Desktop Dev Network Simulator
- **Dependencies:** None (runs on Windows / macOS / Linux).
- **Deliverables:**
  - TypeScript workspace setup (`apps/server`, `apps/portal`, `packages/shared`, `packages/content-sdk`), linting, test runner.
  - **Desktop Dev Network Simulator:** mock `dnsmasq` lease file, switchable fake client MAC headers, simulated `/api/capport` probe mode, mock clock-offset & fast-forward quota timer (e.g., 60× speed for testing wind-downs in seconds), and mock read-only USB folder.
- **Exit Criteria:** Clean local dev boot (`server` + `portal`) with automated unit test harness and simulated MAC/clock/quota controls working without Raspberry Pi hardware.

### Phase 1 — Raspberry Pi OS Air-Gap Appliance Provisioning
- **Dependencies:** Phase 0 repo layout + target Raspberry Pi 4 or Pi 5.
- **Deliverables:**
  - Idempotent provisioning script under `system/pi-os/` installing Node 22 LTS, Nginx, `hostapd`, `dnsmasq`, `nftables`, `kiwix-serve`, `fake-hwclock`, and `systemd` units.
  - `/etc/NetworkManager/conf.d/kidnet-unmanaged.conf` (`wlan0` unmanaged; `eth0` DHCP client).
  - Air-gap sysctls (`ip_forward=0`) and `nftables` rules (`forward DROP`, `wlan0` input strictly DNS/DHCP/HTTP).
  - RFC 8910 (`Option 114`), RFC 8908 (`/api/capport`), legacy OS probes, and `/api/capport/ack` CNA-escape handler.
- **Exit Criteria:** Fresh Pi OS 64-bit board broadcasts `KidNet-Setup-XXXX`, assigns `10.42.0.x` leases, pops up the welcome portal and escapes CNA cleanly on real iOS, Android, Windows, and macOS devices, and passes air-gap leak tests with `eth0` plugged in.

### Phase 2 — Identity, Policy Engine, Time-Limit Core & Clock Sync
- **Dependencies:** Phase 0 (developed/tested in simulator; deployed onto Phase 1 Pi).
- **Deliverables:**
  - All **15 SQLite tables** & migrations (WAL mode, FKs enabled), including `profile_favorites` and extended `content_items` metadata (`genre`, `execution_model`, `input_modes_json`, `license_spdx`, `source_url`).
  - `Argon2id` / `scrypt` hashing, brute-force lockouts, HTTP-only signed session cookies, and physical reset-file check (`/boot/firmware/KIDNET_RESET_PIN`).
  - First-Boot Setup Wizard APIs (`/api/setup/complete`).
  - Device registry + MAC binding (`none` / `auto_login` / `pin_locked`) + Unknown Device Policy (`pin_only` / `approval_required`).
  - Deterministic policy evaluator (precedence rules from [02 — Product Spec §2.3](./02-product-spec.md)).
  - Weekday/weekend quotas, per-wing sub-quotas, day-of-week schedules, 5-min idle pause, monotonic 30 s batched flush, instant pause/bonus/bedtime overrides, `/ws/session` real-time ticks, and `POST /api/admin/system/clock`.
- **Exit Criteria:** 100% unit test coverage on policy precedence, schedule windows, midnight rollover, idle pause, MAC binding modes, and brute-force lockout; verified under fast-forward time simulation.

### Phase 3 — Kid Home Portal & Caregiver Dashboard UI
- **Dependencies:** Phase 2 APIs & WebSockets.
- **Deliverables:**
  - Captive Welcome screen (`Enter KidNet` → `/api/capport/ack`), Setup Wizard (6 steps + offline Wi-Fi QR code), Avatar + PIN Picker, 4-Wing Home Portal (adaptive Tier 1 large targets + optional dyslexia font), plus scale-ready browsing (**Favorites**, **Recently Played**, **Featured Today** shelf, **Genre chips**, **Touch Friendly** filter, instant offline search, and `/api/credits`).
  - Ambient Time Pill, calm 10m/5m/1m banners/chimes, 2m Create grace banner, Friendly Sleep & Parent Pause screens.
  - Complete `/parent` Caregiver Dashboard (Live Family Board, Profiles & Rules, Devices & MAC Binding, **Bulk Content Library Curation & Overrides** filtered by pack/runtime/genre/license, Creations Gallery, USB/Maintenance UI shell, System Health & Clock Drift Sync banner, Audit Log).
- **Exit Criteria:** End-to-end Playwright flow covers First-Boot Wizard → child login → wind-down → sleep screen → parent `+15m` bonus unlock → MAC binding → pause-all on phone, tablet, and desktop viewports.

### Phase 4 — Content Registry, Harvester, `X-Accel-Redirect` Delivery & Learn Wing
- **Dependencies:** Phase 2–3.
- **Deliverables:**
  - `tools/pack-builder` CLI implementing the **SPDX License-Audited Open-Source Harvester** (`sources.lock` pinned fetching, SPDX allowlist gate, zero-external-URL hygiene scan, auto-thumbnail capture, SHA-256 generation).
  - Zero-Pi-CPU Nginx `auth_request` + `X-Accel-Redirect` delivery for static client-side `/apps/*` bundles and server-side gated proxy for `/kiwix/*` (injected KidNet top bar, scoped ZIM search, friendly external-link interception).
  - Starter Learn bundle staging script (Vikidia EN, Simple English Wikipedia, PhET HTML5 Sims, curated Gutenberg kids' classics) **plus** browser-native open-source educational suites: **Sugarizer** (50+ activities), **Blockly Games**, **Simon Tatham WASM Puzzles** (40 puzzles), **Snap!**, **Music Blocks**, **JClic/H5P** players, and audited early-learning HTML5 mini-games.
  - Distraction-free Story Reader with reading-level metadata & bookmarks.
- **Exit Criteria:** Age-gated child cannot access restricted ZIMs or raw `127.0.0.1:8081` URLs directly; external links inside articles show calm notice; SPDX license gate and offline hygiene scan pass with zero external network requests.

### Phase 5 — Create Wing, High-Volume Play Wing & Custom Whimsical Mini-Sites
- **Dependencies:** Phase 3–4 & `packages/content-sdk`.
- **Deliverables:**
  - **Create Wing (5 apps):** Paint & Pixel Studio, Flipbook Animator, Comic Maker, Sound & Beat Lab (Tone.js/Web Audio), Story Book Studio — wired to `/api/creations` + 2-minute wind-down auto-save.
  - **Play Wing (High-Volume Client-Side Catalog):** Curated **`js13kGames` Mega-Pack** (100+ tiny HTML5 games), **Classic Open-Source HTML5/JS Games** (2048, Hextris, HexGL, etc.), **TIC-80** (`MIT`) & **WASM-4** (`ISC`) fantasy console players + open carts, offline **Scratch/TurboWarp** `.sb3` player, **first-class self-hosted `@ruffle-rs/ruffle` Flash player** (Track A open/CC `.swf` pack), Household Leaderboards (`arcade_scores`), and 3 LAN couch multiplayer games (*Draw & Guess*, *Family Trivia*, *Four-in-a-Row*) over `/ws/arcade/:roomId`.
  - **Explore Wing:** *The Family Fridge* (`/ws/fridge`), *The Daily Acorn* (with parent approval queue), 3 *Pocket Museums* (Dino Bone Hall, Deep Ocean, Space Observatory), *Offline Atlas* (local Leaflet/MapLibre tiles), and *Surprise Me / Curiosity Trail*.
- **Exit Criteria:** Every bundled experience passes Playwright offline hygiene & SPDX checks (zero external hits), Create Wing auto-saves cleanly during simulated timer expiry, self-hosted Ruffle plays Track A `.swf` games with zero CDN calls, and two separate devices play a full LAN multiplayer match with `ap_isolate=1` active.

### Phase 6 — USB `.kidpack` / BYO Game Importer, Ethernet Maintenance Mode & Hardware QA Hardening
- **Dependencies:** Phase 1 & Phase 4–5.
- **Deliverables:**
  - `kidnet-usb-watcher` (`udev` read-only `ro,noexec,nosuid,nodev` mount) + Parent Dashboard verify/install/eject flow for `.kidpack`, standalone `.zim`, **and Track B BYO raw game folders (`.swf`, `.sb3`, `.tic`, `.wasm`)** with auto-wrapping, in-browser Ruffle test preview, input-mode tagging, and batch age-tier assignment.
  - Time-bounded **Ethernet Maintenance Mode** (isolated `eth0` updater, live countdown, auto-close, `audit_log` trail).
  - Backup/restore (`config + profiles`), SD-wear audit (`tmpfs` check, WAL flush check), power-loss resilience testing, and physical forgotten-passcode recovery verification.
- **Exit Criteria:** Full Hardware QA Verification Matrix below passes on target Raspberry Pi 4 or Pi 5 hardware.

---

## 3. Verification & Hardware Test Matrix

| Test ID | Area | Procedure | Pass Criterion |
| :--- | :--- | :--- | :--- |
| **QA-01** | Air-Gap Leak Test | Connect `eth0` to live home router; connect laptop/phone to `wlan0`; run HTTP/HTTPS/DNS/ping/traceroute to public IPs (`1.1.1.1`, `example.com`) and try connecting directly to `10.42.0.1:3000`, `:8081`, `:22`. | Zero forwarded packets leave `eth0`; `wlan0` sees only port `80` (plus DNS/DHCP); internal ports & SSH time out/drop. |
| **QA-02** | Captive Portal & CNA Escape | Fresh-join Wi-Fi on **iOS**, **Android**, **Windows 11**, and **macOS**; tap **Enter KidNet**; leave idle for 10 min. | Welcome sheet appears automatically; tapping Enter dismisses CNA, opens `http://kid.net` in full browser, and OS stays connected to offline Wi-Fi (does not fall back to cellular). |
| **QA-03** | Client Isolation + Multiplayer | From two `wlan0` clients (`ap_isolate=1`), verify direct ping/port scan fails; then join *Four-in-a-Row* / *Draw & Guess* room. | Direct peer-to-peer packets dropped by `hostapd`, while WebSocket LAN game plays smoothly through `kidnet-server`. |
| **QA-04** | Age-Gate & Quota Bypass | Sign in as Tier 1 (`guided`) child; attempt direct `GET /apps/<tier3-slug>/`, `GET /kiwix/<blocked-zim>/`, and requests after quota hits `0`. | Server returns `403` (`not_in_guided` / `age_gated` / `quota_exhausted`); zero restricted bytes served. |
| **QA-05** | Time Limits, Idle & Grace | Run active session → stop touching tablet for 6 min → resume → hit `0` remaining inside Paint Studio. | Quota pauses after 5 min idle; resumes on touch; calm banners/chimes fire at 10m/5m/1m; Paint Studio grants 2m grace & auto-saves before sleep screen. |
| **QA-06** | MAC Randomization Handling | Bind a device with Fixed MAC, then re-join with OS Private/Randomized MAC enabled under `pin_only` and `approval_required`. | Fixed MAC obeys `auto_login`/`pin_locked`; rotated MAC cleanly falls back to PIN prompt (or pending approval screen with pairing code) with no lockouts/crashes. |
| **QA-07** | Power-Loss & Clock Drift | Pull power mid-session on Pi 4 (no RTC) and Pi 5 (with RTC); reconnect; inspect `kidnet.db` & `/parent` drift banner. | SQLite WAL recovers cleanly with zero corruption (<= 30 s quota loss); Pi 5 retains accurate time; Pi 4 flags drift > 2m and 1-tap sync restores schedule accuracy. |
| **QA-08** | 4-Concurrent-Device Load | 4 devices simultaneously: 2 searching/browsing Kiwix ZIMs, 1 using Paint Studio, 1 playing HTML5 / LAN game for 30 min. | Zero OOM kills, CPU temp within thermal limits, portal/API p95 latency stays responsive (`< 50 ms`). |
| **QA-09** | USB Hygiene & Security | Plug USB drive containing (a) valid `.kidpack`, (b) tampered SHA-256 pack, (c) zip-slip `../` pack, (d) external CDN URL pack. | Valid pack installs & verifies; tampered and zip-slip packs rejected cleanly; external URL pack flagged and blocked from `offlineVerified`. |
| **QA-10** | Physical Recovery | Create `/boot/firmware/KIDNET_RESET_PIN` on boot partition, reboot, visit `/parent`. | Flag file auto-deleted, passcode reset prompted, all child profiles/creations/packs remain intact, reset recorded in `audit_log`. |
| **QA-11** | High-Volume Client-Side Load & Zero Pi-CPU | Stage **500+ static titles** (Sugarizer, Blockly, Simon Tatham WASM, `js13kGames`, TIC-80, WASM-4, Track A Ruffle `.swf`); load catalog, filter by **Touch Friendly**, star favorites, launch games on 4 concurrent devices via `X-Accel-Redirect`. | Catalog query `< 25 ms` p95; Pi CPU stays near idle during gameplay (compute runs in client browser); static cache headers served properly; keyboard-only games hidden when `Touch Friendly` is on. |
| **QA-12** | SPDX License & Harvester Gate | Feed `tools/pack-builder` fixture repos containing (a) `MIT`, (b) `AGPL-3.0`, (c) `CC BY-NC-SA`, (d) missing license, (e) external CDN `<script>` tag. | `MIT` builds cleanly; `AGPL-3.0` builds and populates offline Credits source notice; `CC BY-NC-SA`, missing-license, and external CDN fixtures are automatically rejected/flagged by default. |

---

## 4. Risk Register & Mitigations

| Risk | Severity | Impact | Spec Mitigation |
| :--- | :---: | :--- | :--- |
| **CNA Mini-Browser Trap / Cellular Drop** | High | Phones kill audio/storage or disconnect kids from "no internet" Wi-Fi | `/api/capport/ack` transitions client from `captive: true` → `false` and serves OS success probe responses; tested on 4 real OSes (QA-02). |
| **Randomized Wi-Fi MAC Addresses** | Medium | Personal device MAC bindings stop matching after OS updates/rejoins | Profile + PIN stays first-class default; inline UI guides parents to disable Private Wi-Fi Address *only for the KidNet SSID*. |
| **Pi 4 Missing Onboard RTC** | High | Power outage skews bedtime schedules and daily rollover | 3-layer strategy: recommend Pi 5 or DS3231 RTC + parent 1-tap clock drift sync + `CLOCK_MONOTONIC` session timers + `fake-hwclock`. |
| **Khan Academy ZIM Storage Shock (~180 GB)** | Medium | Blows past typical 32–128 GB microSD cards | Keep Starter tier `< 15 GB` (Vikidia + Simple Wiki + PhET + Gutenberg); prefer modular Kolibri on 128 GB; restrict full Khan ZIM to 256–512 GB SSDs. |
| **MicroSD Wear & Power-Loss Corruption** | High | Unplugging Pi corrupts database or OS | SQLite WAL mode, 30 s batched heartbeat writes, `/run/kidnet` on `tmpfs`, bounded logs, recommend high-endurance A2 microSD or USB/NVMe SSD. |
| **Third-Party HTML5 Games Leaking External URLs** | Medium | Broken assets, error boxes, or unintended tracking hints | Mandatory `pack-builder` offline hygiene scan, Playwright zero-external-request check, and strict CSP (`connect-src 'self'`). |
| **NetworkManager Conflicts on Bookworm/Trixie** | High | Broken DHCP/DNS/AP after OS upgrade | Explicit `unmanaged-devices=interface-name:wlan0` config + idempotent provisioning checks + `systemctl` health monitoring. |
| **Plain HTTP Lacks Secure Context** | Low | No Service Workers / mic / WebRTC in v1 | Documented explicitly; Beat Lab uses Web Audio synthesis (no mic needed); optional Phase 2 Local Root CA upgrade path reserved. |
| **Ruffle AS3 Compatibility & Keyboard-Only Games** | Medium | Rare ActionScript 3 `.swf` titles may glitch; arrow-key Flash/HTML5 games frustrates tablet kids | In-browser Ruffle preview inside the BYO USB importer flags broken titles before install; `input_modes_json` powers the tablet **Touch Friendly** filter. |
| **Upstream License Drift / Copyleft Attribution** | Medium | Bundling `NC`, unlicensed, or unattributed repos violates license terms | Automated `tools/pack-builder` SPDX allowlist gate blocks `NC`/unlicensed repos by default and populates `/api/credits` with required `AGPL-3.0` / `CC-BY` notices (and keeps copyrighted Flash strictly Track B BYO-only). |
