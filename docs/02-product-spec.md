# 02 — Product Requirements & UX Specification

This document defines the user experience, parental policy engine, identity flows, time-limit behavior, and caregiver dashboard for **KidNet-Pi**. All rules operate 100% offline.

---

## 1. Personas & Goals

| Persona | Primary Goals | Key Constraints |
| :--- | :--- | :--- |
| **Caregiver / Parent** | Set up in < 10 minutes; assign age-appropriate boundaries and daily time budgets once; stop nagging about screen time; trust zero ads/strangers/tracking; inspect or export kid creations; add packs safely via USB. | Non-technical friendly UI at `http://kid.net/parent`; fast 1-tap overrides (`Pause`, `+15 min`); no mobile app install required. |
| **Tier 1: Little Explorer (4–6)** | Big colorful picture tiles, read-aloud/audio cues, simple drawing/music, gentle puzzles, zero scary text walls or tricky menus. | Pre-reader or early reader; needs huge touch targets (`>= 64px`) and optional `auto_login` device binding so they don't memorize a PIN. |
| **Tier 2: Curious Reader (7–9)** | Explore virtual museums, Vikidia rabbit holes, PhET sims, flipbooks, comics, classic HTML5 games, and *The Family Fridge*. | Building reading confidence; optional dyslexia-friendly font; benefits from clear play-vs-learn sub-quotas. |
| **Tier 3: Independent Builder (10–12)** | Deep Simple Wikipedia research, Scratch/TurboWarp coding, beat making, longer stories, LAN multiplayer with siblings, arcade high scores. | Wants autonomy and ownership over saved projects without sibling tampering (`pin_locked` device binding optional). |
| **Tier 4: Pre-Teen / Teen (13+)** | Broader reference archives (optional Kolibri/full encyclopedia packs), complex simulations, longer creative tools, relaxed supervision if parent chooses. | Still strictly offline inside KidNet-Pi; parent can grant `Expanded` access and higher quotas. |

---

## 2. Age Tiers, Access Levels & Policy Engine

### 2.1 Default Age Tiers (Parent-Customizable)

Every child profile selects a birth year (or age bracket) which maps to one of four customizable default tiers. Parents can change any setting independently after creation.

| Tier | Label | Age Range | Default Access Level | Default Enabled Wings | Default Suggested Daily Quota |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Little Explorer | `4–6` | `guided` | Explore, Create, Play (limited), Learn (picture/story) | 30 min weekday / 45 min weekend |
| **2** | Curious Reader | `7–9` | `standard` | Explore, Learn, Play, Create | 60 min weekday / 90 min weekend |
| **3** | Independent Builder | `10–12` | `standard` | Explore, Learn, Play, Create | 90 min weekday / 120 min weekend |
| **4** | Pre-Teen / Teen | `13+` | `expanded` | Explore, Learn, Play, Create | 120 min weekday / 150 min weekend |

### 2.2 Access Levels

- **`guided`:** Strict allowlist mode. Only items explicitly pinned/approved for the child **or** tagged `accessLevelDefault: "guided"` within their age tier appear. Designed for younger children or homework-only windows.
- **`standard`:** Age-tier filtered catalog across all enabled wings. Kids see every non-blocked item whose `minAge..maxAge` overlaps their profile's age/tier and is not flagged `expanded`-only.
- **`expanded`:** Everything in `standard` plus `expanded`-tagged "stretch" content (e.g., advanced science sims, complex strategy games, larger encyclopedia ZIMs) approved by the parent.

### 2.3 Deterministic Policy Evaluation Precedence

When deciding whether child `C` may launch or view content item `I` (in wing `W`), the server evaluates rules **top-to-bottom** and stops at the first match:

1. **Global Disabled:** If `I.is_enabled_global == false` (or its parent pack is disabled/uninstalled) → **DENY** (`global_disabled`).
2. **Child Explicit Block:** If `profile_content_overrides` has `(C, I, 'block')` → **DENY** (`child_blocked`).
3. **Child Explicit Allow:** If `profile_content_overrides` has `(C, I, 'allow')` → **ALLOW** (`child_allowed`, even if outside `C`'s age range or access level — *note: still respects global time limits/bedtime and wing disabled? No, explicit allow overrides wing disabled only if parent explicitly confirms during override; default rule checks wing state first unless `forceAllow` is flagged*). For v1 simplicity and predictability: **Explicit Allow overrides age/access-level gating, while Wing Disabled still hides the wing unless enabled.**
4. **Wing Disabled for Child:** If wing `W` is disabled on profile `C` → **DENY** (`wing_disabled`).
5. **Access Level & Age-Tier Match:**
   - If `C.access_level == 'guided'`: allow only if `I.access_level_default == 'guided'` **and** `I` matches `C`'s age tier/range; otherwise **DENY** (`not_in_guided`).
   - If `C.access_level == 'standard'`: allow if `I.access_level_default IN ('guided', 'standard')` **and** `C.age` is within `[I.min_age, I.max_age]` (or `C.age_tier` is in `I.age_tiers`); otherwise **DENY** (`age_gated`).
   - If `C.access_level == 'expanded'`: allow if `C.age_tier` or `C.age` meets `I.min_age` (no upper cap for older kids unless `max_age` is explicitly tagged `young_only` hidden clutter, which stays allowed if requested by direct link); otherwise **DENY** (`age_gated`).

> **Security Invariant:** The exact same server-side evaluator gates catalog API responses, app asset requests (`/apps/*`), Kiwix proxy paths (`/kiwix/*`), and WebSocket room joins (`/ws/*`). Hiding a tile in React is never the sole defense.

### 2.4 Browsing at Scale: 100s–1,000+ Games & Activities

Because KidNet-Pi ships large curated open-source game and educational suites (Sugarizer, Blockly Games, Simon Tatham WASM Puzzles, `js13kGames`, classic HTML5/WASM/fantasy-console packs, and optional Ruffle `.swf` collections), the Play and Learn wings are designed to stay cozy and navigable even with **500–1,000+ permitted items**:

- **Genre / Category Filter Chips:**
  - **Play Wing:** `All`, `Arcade`, `Puzzle & Logic`, `Educational Games`, `Coding & Math`, `Retro & Flash`, `LAN Multiplayer`.
  - **Learn Wing:** `All`, `Encyclopedias`, `Interactive Labs`, `Early Learning`, `Coding & Logic`, `Stories`.
- **"Touch Friendly" Filter:** Uses each item's `input_modes_json` metadata (`touch`, `mouse`, `keyboard`). Automatically pre-enabled on phones/tablets so young kids aren't frustrated by keyboard-only classic Flash or HTML5 games (with an easy toggle to show keyboard games when using a Bluetooth keyboard or laptop).
- **Favorites Shelf (`profile_favorites`):** Every child can star/heart favorite games and activities so they always appear at the top of their wing regardless of library size.
- **Recently Played Row:** Shows the child's last 6 launched titles for effortless return.
- **"Featured Today" Cozy Shelf:** Curated rotating shelf of 4–6 age-appropriate picks (particularly helpful for **Tier 1 Little Explorers** so they see big welcoming cards rather than an overwhelming wall of hundreds of tiles).
- **Instant Offline Search:** Client-cached/server-filtered search matching permitted titles, summaries, genres, runtimes, and tags with zero external requests.

---

## 3. Identity & Device Binding UX

KidNet-Pi supports households with shared tablets, personal devices, or a mix of both.

### 3.1 Shared Device Flow (Profile + PIN)

1. Connect tablet/phone/laptop to the KidNet-Pi Wi-Fi SSID.
2. Captive portal sheet pops up showing a cozy welcome message and **"Enter KidNet"** button (triggers `/api/capport/ack` so the OS keeps the offline Wi-Fi connected and exits the restricted mini-browser).
3. Browser opens `http://kid.net` → **Who's Exploring?** avatar picker.
4. Child taps their avatar and enters a **4-digit numeric PIN** (large touch keypad; optional picture/emoji hint for Tier 1).
5. Active session starts inside their personalized Home Portal. A small **"Switch Kid"** action logs out the current session cleanly so a sibling can take over.

### 3.2 Personal Device Flow (Optional MAC Binding)

From `/parent → Devices`, a parent sees connected/recent devices (hostname hint, IP, MAC, last seen) and can bind a device MAC to a specific child profile with one of two modes:

| Binding Mode | Behavior on `http://kid.net` | Best For |
| :--- | :--- | :--- |
| **`auto_login`** | Automatically signs into the bound child's profile with zero PIN prompt (no "Switch Kid" button unless Parent Passcode is entered). | Ages 4–6 personal tablets; kids who struggle with PINs. |
| **`pin_locked`** | Locks the avatar picker to *only* the bound child's profile and still requires their 4-digit PIN. Prevents siblings from borrowing a tablet to spend another kid's quota. | Ages 7–13 personal phones/tablets/laptops. |

Parents also see an inline tip explaining how to set **"Private Wi-Fi Address" → Off / Fixed** *only for the KidNet Wi-Fi network* on iOS/iPadOS, Android, and Windows so MAC bindings remain stable.

### 3.3 Unknown Device Policy

Configured globally by the parent in `/parent → Devices`:

- **`pin_only` (Default):** Any new device joining Wi-Fi can reach the welcome/PIN screen and sign into any profile with its PIN. Zero friction when grandparents visit or a tablet rotates its MAC.
- **`approval_required` (Strict):** Unknown devices see a friendly *"Waiting for a grown-up to approve this device"* screen (with a short 4-character pairing code) until a parent approves it from `/parent`. Parent dashboard always bypasses this lock after Parent Passcode authentication.

---

## 4. Time Limits, Schedules & Gentle Wind-Down Mechanics

### 4.1 Quota & Schedule Rules (Per Child Profile)

- **Daily Total Quota:** Separate minute budgets for **Weekdays (Mon–Fri)** and **Weekends (Sat–Sun)** (e.g., 60m weekday / 90m weekend). `0` means unlimited.
- **Per-Wing Sub-Quotas:** Optional independent minute caps per wing (e.g., `Play: 45 min/day` while `Learn` and `Create` remain open until the daily total runs out — or configure `exempt_from_total` per wing, e.g., allowing unlimited `Learn` reading within allowed hours).
- **Allowed Hours / Bedtime Windows:** Day-of-week allowed time spans (e.g., Mon–Thu `07:00–19:30`, Fri `07:00–21:00`, Sat–Sun `08:00–20:30`). Supports multiple windows per day (e.g., morning + after-school block, school-hours pause).
- **5-Minute Idle Pause Rule:** Client sends periodic activity heartbeats over `/ws/session` (tracking pointer/touch/key/media activity + `document.visibilityState`). After **5 minutes** without interaction or while backgrounded, the server pauses quota accrual automatically so walking away from a tablet never burns a child's budget.

### 4.2 Gentle Wind-Down UX

KidNet-Pi avoids abrupt, frustrating cutoffs that trigger meltdowns:

1. **Ambient Time Pill:** Subtle corner pill in the persistent top bar showing remaining minutes (switches from soft green → warm amber → sunset coral as time winds down; can be hidden for anxious younger kids in favor of visual sand-timer rings).
2. **Milestone Warnings:** Calm, non-blocking toast banners + gentle wooden marimba/chime (muteable):
   - **10 minutes left:** *"10 minutes left today — start wrapping up!"*
   - **5 minutes left:** *"5 minutes left — good moment to save your work."*
   - **1 minute left:** *"1 minute left — almost time to say goodbye!"*
3. **2-Minute Save Grace Period (Create Wing):** When a timer hits `0` while a child is actively inside a Create Wing app, the system triggers a **2-minute read-only-new / save-only grace window** (*"Time is up! Let's save your masterpiece."*), triggers an auto-save snapshot to `/api/creations`, and then transitions cleanly to the sleep screen.
4. **Friendly Sleep Screen:** Soft illustrated night/rest screen (*"See you tomorrow, [Name]!"*) showing next allowed open time, today's saved creations count, and a small **"Ask a Grown-Up (+Time)"** link (requiring Parent Passcode) — zero harsh error codes.

### 4.3 Instant Parent Overrides

Available immediately from `/parent → Live Family Board`:

- **Pause Child / Pause All ("Dinner Mode"):** Instantly freezes active sessions with a friendly *"Paused by a grown-up — see you soon!"* banner.
- **Bonus Time (`+15 min` / `+30 min` / Custom):** Adds minutes to `usage_daily.bonus_minutes` for **today only** (automatically resets at local midnight without changing regular daily rules).
- **Bedtime Override:** Temporarily opens allowed hours until a chosen end time (e.g., *"Allow until 9:00 PM tonight"*).

---

## 5. Core User Flows & Diagrams

### 5.1 First-Boot Setup Wizard

When `system_config.setup_completed == false`, connecting to `http://kid.net` routes straight into a guided 6-step wizard:

```mermaid
flowchart TD
    A["Boot Fresh KidNet-Pi (Default Setup AP)"] --> B["Parent Connects & Opens http://kid.net"]
    B --> C["Step 1: Set Parent Passcode (6+ chars/digits)"]
    C --> D["Step 2: Customize Wi-Fi SSID & WPA2 Password"]
    D --> E["Step 3: Clock Sync (Detect Browser Time & Timezone)"]
    E --> F["Step 4: Create Child Profiles (Name, Avatar, Age Tier, PIN)"]
    F --> G["Step 5: Choose Installed Starter Content Packs"]
    G --> H["Step 6: Apply Wi-Fi Config & Enter Live Family Board"]
```

*(Step 6 displays a clear reminder with the new SSID/password and shows a QR code generated locally offline so parents can reconnect family devices easily.)*

### 5.2 Child Session & Wind-Down State Machine

```mermaid
stateDiagram-v2
    [*] --> Disconnected
    Disconnected --> CaptiveWelcome: "Join Wi-Fi (RFC 8910 / Probe)"
    CaptiveWelcome --> ProfilePicker: "Tap Enter KidNet (/api/capport/ack)"
    CaptiveWelcome --> Active: "MAC bound (auto_login)"
    ProfilePicker --> Active: "Valid PIN & within schedule/quota"
    ProfilePicker --> LockedSchedule: "Outside allowed hours / bedtime"
    ProfilePicker --> LockedQuota: "Daily quota exhausted"
    Active --> IdlePaused: "No input / backgrounded >= 5 min"
    IdlePaused --> Active: "User interacts again"
    Active --> WindDown: "Remaining <= 10m / 5m / 1m"
    WindDown --> SaveGrace: "Timer == 0 while in Create Wing"
    SaveGrace --> LockedQuota: "Auto-save done or 2m elapsed"
    WindDown --> LockedQuota: "Timer == 0 (Explore/Learn/Play)"
    Active --> LockedSchedule: "Bedtime reached"
    Active --> PausedByParent: "Parent taps Pause"
    PausedByParent --> Active: "Parent resumes"
    LockedQuota --> Active: "Parent grants Bonus Time"
    LockedSchedule --> Active: "Parent grants Bedtime Override"
    Active --> ProfilePicker: "Switch Kid / Logout"
```

### 5.3 Parent Caregiver Dashboard (`/parent`) Information Architecture

Protected by the **Parent Passcode** (short-lived signed HTTP-only cookie, auto-locks after 15 minutes idle, brute-force throttled):

| Section | Purpose & Controls |
| :--- | :--- |
| **Live Family Board** | Real-time status cards for every child (active/idle/paused/asleep, current wing/app, minutes left today), **Pause All**, per-child `Pause` / `+15m` / `+30m` / `Bedtime Override`. |
| **Profiles & Rules** | Create/edit/archive child profiles; avatar, age/birth year, age tier, access level (`guided`/`standard`/`expanded`), PIN reset, dyslexia font toggle, wing toggles, weekday/weekend quotas, per-wing sub-quotas, day-of-week allowed windows. |
| **Devices & MAC Binding** | Active & historical Wi-Fi clients; friendly nicknames; bind MAC to profile (`auto_login` or `pin_locked`); toggle Unknown Device Policy (`pin_only` vs. `approval_required`); inline Private Wi-Fi Address help card. |
| **Content Library & Overrides** | Browse all installed packs & items across the 4 wings; filter by **pack, runtime (`sugarizer`, `ruffle_swf`, `tic80`, `wasm4`, `html5`, etc.), genre, input mode, or SPDX license**; bulk Allow/Block/Retag age ranges; per-child explicit `Allow` / `Block` matrix; *The Daily Acorn* editorial/submission approval queue; *The Family Fridge* moderation (clear/remove magnets). |
| **Creations Gallery & Export** | Browse every child's saved drawings, pixel art, flipbooks, comics, beat tracks, and stories; print/download PNG/JSON/HTML bundles directly to parent's device. |
| **USB Packs & Maintenance** | Inspect detected read-only USB drives, verify/install `.kidpack` and `.zim` bundles, run the **BYO Flash (`.swf`) / Scratch (`.sb3`) / TIC-80 (`.tic`) / WASM-4 (`.wasm`) Bulk USB Importer** (with in-browser test preview, input-mode tagging & batch age-tiering), view checksums & disk usage; toggle **Ethernet Maintenance Mode** (timed window with countdown & auto-close). |
| **System Health & Clock Sync** | Pi CPU/temp/RAM/storage meters, clock drift banner with **1-Tap Sync to This Device**, Wi-Fi SSID/password rotation + offline QR code, encrypted/plain JSON config backup & restore, restart/safe shutdown buttons, `audit_log` viewer. |

---

## 6. Non-Functional Requirements & Physical Recovery

- **Strict Offline Purity:** Zero outbound requests from browser bundles or backend services during normal operation (no external Google Fonts, CDNs, analytics, crash reporters, or Gravatars).
- **Responsive Touch-First UI:** Tested at phone (`390x844`), tablet portrait/landscape (`768x1024`, `1024x768`), and laptop (`1280x800`) viewports; minimum touch target `48px` (`64px` in Tier 1 theme).
- **Accessibility:** Optional OpenDyslexic / Atkinson Hyperlegible bundled local fonts; high-contrast calm palette; captions/visual cues paired with all gentle chimes; full keyboard navigation in the Caregiver Dashboard and Desktop browsers.
- **Performance Targets (Pi 4/5):** Home portal cold load `< 1.0 s` over local Wi-Fi; API policy checks `< 25 ms` p95; smooth operation with **4–8 concurrent active kids** (e.g., 2 browsing Kiwix, 1 painting, 1 playing HTML5/LAN multiplayer).
- **Offline Physical Recovery (Forgotten Parent Passcode):** Because there is no cloud "Forgot Password" email, recovery requires physical access to the Pi:
  1. Power off Pi, mount microSD/boot partition on a computer, and create an empty file `/boot/firmware/KIDNET_RESET_PIN` — **or** plug in keyboard/monitor (or local Ethernet SSH if explicitly enabled by owner) and run `sudo kidnet-ctl reset-parent-passcode`.
  2. On next boot, `kidnet-server` detects the flag, deletes it immediately, clears `caregivers.passcode_hash`, and displays a local prompt on the next `/parent` visit to set a new passcode without deleting child profiles, creations, or installed packs.
  3. Record every reset event in `audit_log`.
