# 04 — Content Ecosystem, 4 Wings & `.kidpack` Specification

This document defines the unified content manifest format, the `.kidpack` offline archive bundle, every v1 module across the four KidNet-Pi wings, offline hygiene standards, manual USB import, and Ethernet Maintenance Mode.

---

## 1. Unified Content Manifest & `.kidpack` Bundle Spec

Every game, mini-site, museum, Kiwix ZIM, ebook collection, and studio app is described by a single declarative `manifest.json` file that feeds the `content_packs` and `content_items` SQLite tables.

### 1.1 Example `manifest.json`

```json
{
  "schemaVersion": 1,
  "pack": {
    "slug": "explore-starter-pack",
    "title": "Starter Explore Mini-Sites",
    "version": "1.0.0",
    "license": "CC-BY-SA-4.0 / MIT",
    "attribution": "Original KidNet-Pi content & OpenStreetMap contributors"
  },
  "items": [
    {
      "slug": "pocket-museum-dinosaurs",
      "title": "Dino Bone Hall",
      "summary": "Explore prehistoric fossils, timelines, and dig-site clues linked to Vikidia.",
      "wing": "explore",
      "type": "museum",
      "genre": "science",
      "executionModel": "client_static",
      "inputModes": ["touch", "mouse"],
      "minAge": 5,
      "maxAge": 14,
      "ageTiers": [1, 2, 3, 4],
      "accessLevelDefault": "guided",
      "tags": ["dinosaurs", "science", "history", "museum"],
      "entryPath": "museums/dinosaurs/index.html",
      "zimId": null,
      "thumbnail": "museums/dinosaurs/thumb.png",
      "offlineVerified": true,
      "licenseSpdx": "CC-BY-SA-4.0",
      "license": "CC-BY-SA-4.0",
      "attribution": "KidNet-Pi Original Exhibits",
      "sourceUrl": null
    }
  ]
}
```

### 1.2 Field Reference

| Field | Required | Values / Constraints |
| :--- | :---: | :--- |
| `slug` | Yes | Unique kebab-case identifier (`[a-z0-9-]+`). |
| `title` / `summary` | Yes | Short kid-friendly display copy (`title <= 48 chars`). |
| `wing` | Yes | `explore` \| `learn` \| `play` \| `create`. |
| `type` | Yes | `html5_app` \| `game_html5` \| `scratch_sb3` \| `ruffle_swf` \| `sugarizer_app` \| `blockly_game` \| `wasm_puzzle` \| `tic80_cart` \| `wasm4_cart` \| `jclic_activity` \| `h5p_activity` \| `zim_archive` \| `story_book` \| `museum` \| `minisite` \| `atlas` \| `studio_app`. |
| `genre` | No | Filter category (e.g., `arcade`, `puzzle`, `coding`, `math`, `literacy`, `science`, `retro_flash`, `multiplayer`). |
| `executionModel` | Yes | `client_static` (default; zero Pi CPU via `X-Accel-Redirect`), `kiwix_proxy`, or `ws_multiplayer`. |
| `inputModes` | Yes | Non-empty subset of `["touch", "mouse", "keyboard"]` powering the tablet **Touch Friendly** filter. |
| `minAge` / `maxAge` | Yes | Integers `0..18`, `maxAge >= minAge`. |
| `ageTiers` | Yes | Non-empty subset of `[1, 2, 3, 4]`. |
| `accessLevelDefault` | Yes | `guided` \| `standard` \| `expanded`. |
| `entryPath` | Cond. | Relative path inside pack (required for non-ZIM items; no `..` or leading `/`). |
| `zimId` | Cond. | Filename stem served by `kiwix-serve` (required when `type == "zim_archive"`). |
| `offlineVerified` | Yes | Must be `true` after passing the hygiene scanner (Section 3). |
| `licenseSpdx` / `license` / `attribution` | Yes | SPDX license ID (e.g., `MIT`, `Apache-2.0`, `AGPL-3.0`, `CC-BY-SA-4.0`, `BYO-LOCAL`), human summary, and attribution stored for offline Credits & AGPL compliance. |
| `sourceUrl` | No | Upstream repository reference for audit/Credits display only (never fetched at runtime). |

### 1.3 `.kidpack` Archive Layout & Importer Validation

A `.kidpack` file is a standard `.tar.zst` or `.zip` bundle containing:

```text
my-pack-1.0.0.kidpack
├── manifest.json
├── checksums.sha256       # SHA-256 hash of every payload file
├── assets/                # HTML/JS/CSS/images/audio/SB3/SWF/EPUB files (optional)
└── zims/                  # One or more .zim archives (optional)
```

Before extracting into `/srv/kidnet/packs/<slug>/`, the importer strictly validates:
1. Archive integrity and no **zip-slip / path traversal** (`..`, absolute paths, symlinks pointing outside target directory).
2. Available disk space (`required_bytes * 1.25` safety margin on `/srv/kidnet`).
3. Every file matches `checksums.sha256`.
4. **No executable binaries** (`.sh`, `.exe`, ELF binaries) inside `assets/` or `zims/`.
5. **External URL scan** flags any hardcoded `http://` / `https://` links to external hosts inside HTML/CSS/JS before parent confirmation.
6. Raw `.zim` files dropped directly onto a USB drive (without a `.kidpack` wrapper) are also supported: the Parent Dashboard offers a quick metadata form (Title, Wing=`learn`, Min/Max Age, Access Level) to register them cleanly.

---

## 2. Detailed Specification of the 4 Wings

### 2.1 Explore Wing ("The Wandering Wing")

Original, whimsical, interconnected mini-sites giving KidNet-Pi its "cozy mini-internet" soul:

| Experience | Age Tiers | Description & Technical Design |
| :--- | :---: | :--- |
| **The Family Fridge** | 1–4 | Shared household refrigerator board with draggable magnetic letters, words, doodles, stickers, notes, and **pinned Create Wing masterpieces**. Real-time sync across devices via `/ws/fridge`. Parents can clear/moderate items in `/parent`. |
| **The Daily Acorn** | 2–4 | Offline local kid newspaper with rotating daily issues drawn from bundled packs (animal/science fun facts, trivia, riddles, "On This Day", cross-links to encyclopedia entries) **plus kid-submitted articles** approved by parents in `/parent`. |
| **Pocket Museums** *(3 starter exhibits)* | 1–4 | Curated interactive exhibits: **(1) Dino Bone Hall**, **(2) Deep Ocean Trench**, and **(3) Backyard Space Observatory**. Rich cards, timelines, interactive hotspots, and safe cross-links directly into matching Vikidia / Simple Wikipedia articles. |
| **Offline Atlas** | 1–4 | Zoomable local interactive world map/globe powered by Leaflet/MapLibre + bundled offline tiles (low-detail global zoom included in Starter; higher-detail regional packs optional). Pins continents, biomes, wildlife, and capitals linked to local encyclopedia pages. |
| **Surprise Me! (Curiosity Trail)** | 1–4 | Prominent playful button that drops the child into one random **age- and access-level-permitted** mini-site, museum exhibit, science sim, or fun encyclopedia article via `GET /api/catalog/surprise`. Zero algorithmic engagement tracking. |

### 2.2 Learn Wing ("The Library Wing")

- **Gated `kiwix-serve` Proxy Wrapper:**
  - Kids never see the raw Kiwix library index. All `/kiwix/*` requests route through `kidnet-server`, which checks policy permissions per `zimId` and strips/scopes search to permitted archives only.
  - HTML responses from Kiwix receive a lightweight injected **KidNet Persistent Top Bar** featuring: *Back to KidNet Home*, *Wing indicator*, and the *Ambient Time Pill / wind-down banner*.
  - External outbound links inside Wikipedia/Vikidia articles are rewritten or intercepted with a calm *"That link lives outside KidNet — stay and explore here!"* notice instead of hanging or failing with a cryptic browser error.
- **Browser-Native Open-Source Educational Suites ("Open-Source ABCmouse" Equivalents — 100% Client-Side):**
  - **Sugarizer (`sugarizer_app`, `Apache-2.0` core):** 50+ offline HTML5/JS learning activities ported from OLPC Sugar (math, fractions, abacus, memory, physics, turtle coding, typing, music, drawing, writing) running statically without Sugarizer Server.
  - **Blockly Games (`blockly_game`, `Apache-2.0`):** Google's 8 progressive block-coding puzzle games (Puzzle, Maze, Bird, Turtle, Movie, Music, Pond Tutor, Pond).
  - **Simon Tatham's Portable Puzzle Collection (`wasm_puzzle`, `MIT`):** 40 classic logic & math puzzles compiled to WebAssembly + JS (~2 MB total, 0% Pi CPU).
  - **Snap! (UC Berkeley) & Music Blocks (Sugar Labs) (`AGPL-3.0`):** Visual block programming and music-math microworlds running client-side (with source notice/link metadata recorded in `/api/credits` to satisfy AGPLv3).
  - **JClic HTML5 Player (`jclic_activity`, `EUPL-1.2`) & H5P Standalone Player (`h5p_activity`, `MIT`):** Modular offline interactive early-literacy, association, and quiz activity packs.
  - **Curated Early-Learning HTML5 Mini-Games:** Audited `MIT`/`GPL` alphabet, phonics, counting, shapes, typing, and vocabulary mini-games sourced from OSGL Kids Browser category & GitHub `educational-game` + `html5` repositories.
- **Storage-Tiered Reference Bundles:**
  - **Starter Default:** Vikidia EN (`~80–150 MB`, `CC-BY-SA-3.0`), PhET Interactive HTML5 Sims (`~100–150 MB`), Simple English Wikipedia (`~300–400 MB` no-pic or `~1.0–1.5 GB` maxi).
  - **Curated Story Reader:** Built-in distraction-free offline EPUB/HTML reader with font sizing, dyslexia-friendly font toggle, warm sepia/night theme, and per-profile bookmarking — seeded with public-domain Project Gutenberg kids' classics (`~1–5 GB`, tagged by reading level).
  - **Optional Expansion Packs (Standard / Full Archive):** Modular **Kolibri** math/science channels (`~2–10 GB`) and, on 256–512 GB SSDs only, full English **Khan Academy ZIM (`~160–180 GB`)**.

### 2.3 Play Wing ("The Game Room")

Designed to hold **hundreds to 1,000+ lightweight client-side games** with near-zero Raspberry Pi CPU load (`executionModel: "client_static"` served via Nginx `X-Accel-Redirect`), organized by genre chips, Favorites, Recently Played, and the tablet-aware **Touch Friendly** filter:

- **Curated `js13kGames` Mega-Pack (`game_html5`):** 100+ tiny (`<= 13 KB` zipped each) license-audited offline HTML5 games across arcade, puzzle, platformer, space, and strategy genres in **< 5 MB total** (including highlights from the 2018 *"Offline"* theme).
- **Classic Open-Source HTML5/JS Games (`game_html5`):** License-audited browser classics sourced from `leereilly/games`, `bobeff/open-source-games`, and OSGL (e.g., **2048** `MIT`, **Hextris** `GPL-3.0`, **HexGL** `MIT`, Sokoban, Breakout, Chess/Checkers/Reversi, Word, Memory, Maze, and Pinball classics).
- **Fantasy Console Libraries (Permissive WASM Runtimes):**
  - **TIC-80 (`tic80_cart`, `MIT`):** HTML5/WASM 8-bit fantasy console player running tiny open-licensed `.tic` cartridges (plus built-in Lua/JS coding/sprite studio for Tier 3–4).
  - **WASM-4 (`wasm4_cart`, `ISC`):** Minimalist 160×160, 4-color WebAssembly web player running tiny open-licensed `.wasm` micro-games (~64 KB each).
- **Offline Scratch / TurboWarp Player (`scratch_sb3`):** Runs bundled `CC-BY-SA` community `.sb3` games and kid-created `.sb3` projects locally inside a sandboxed iframe.
- **First-Class Self-Hosted Ruffle Flash Player (`ruffle_swf`, `@ruffle-rs/ruffle`, `MIT` / `Apache-2.0`):** Rust-to-WASM Flash emulator bundled locally (**zero external CDN**) using a strict **Two-Track Legal Strategy**:
  - **Track A (Redistributable Open / CC / Public-Domain `.swf` Pack):** Curated Flash games whose `.swf`/`.fla` license explicitly permits redistribution.
  - **Track B (Parent "Bring Your Own Flash" / BYO `.swf` Bulk USB Importer):** Parents with legally obtained or archived `.swf` files (e.g., personal Flashpoint preservation copies) drop a folder of `.swf` files onto a USB drive and bulk-import them into the Play Wing with automatic Ruffle wrapping, CSP sandboxing, **in-browser test preview** (to catch rare ActionScript 3 incompatibilities), input-mode tagging (`keyboard` vs. `touch`/`mouse`), and age-tier assignment. **KidNet-Pi never redistributes copyrighted Flash games.**
- **Household-Only Arcade Leaderboards:** Stores top scores per game in `arcade_scores` strictly within the family (never online). Includes a per-profile toggle to play in "Cozy Mode" (hide scores for kids who get discouraged by competition).
- **3 Starter LAN Couch Multiplayer Games** (via `/ws/arcade/:roomId` — works safely despite `ap_isolate=1`):
  1. **Draw & Guess** — turn-based Canvas drawing with kid-safe word lists scaled by age tier.
  2. **Family Trivia** — buzzer-style trivia sourced from age-tier local question banks.
  3. **Four-in-a-Row** — classic drop-disc board game with 2-player LAN rooms plus an optional local bot.

### 2.4 Create Wing ("The Studio Wing")

Five cohesive browser studio apps sharing the unified **`/api/creations`** persistence API, so children can start a project on a tablet, resume it on a laptop, pin it to *The Family Fridge*, and parents can inspect/export everything from `/parent`:

| Studio App | Core v1 Capabilities | Saved Format |
| :--- | :--- | :--- |
| **Paint & Pixel Studio** | Dual mode: freehand brush/stamp canvas **and** crisp 16×16 / 32×32 pixel grid editor; undo/redo; kid-friendly palettes. | Layer JSON + PNG preview |
| **Flipbook Animator** | Frame strip with onion-skinning, adjustable FPS (`2–12 fps`), duplicate/reorder frames, export animated GIF/frame sheet. | Frame JSON + PNG preview |
| **Comic Maker** | Multi-panel layouts (2/3/4/6 panels), bundled open-licensed character/prop stickers, speech bubbles, captions, background tones. | Panel JSON + PNG preview |
| **Sound & Beat Lab** | Visual step-sequencer drum machine + simple pentatonic/major melody grid powered by offline Tone.js / Web Audio API. Zero microphone required (HTTP compatible). | Pattern JSON + SVG preview |
| **Story Book Studio** | Page-by-page illustrated storybook writer pairing rich text, dyslexia-font preview, and embedded drawings from Paint Studio; printable/exportable HTML. | Book JSON + cover PNG |

*(All 5 Studio apps integrate with the 2-minute Create Wing Save Grace Period: on receiving `wind_down: grace_2m` over `/ws/session`, they immediately show the save banner and execute an auto-save flush.)*

### 2.5 Open-Source Educational & Game Catalog Matrix & License Policy

| Project / Collection | Wing | Runtime Type | SPDX License | Age Tiers | Approx. Size | Default Input | Bundle Policy |
| :--- | :---: | :--- | :--- | :---: | :---: | :--- | :--- |
| **Vikidia EN** (kids' encyclopedia) | Learn | `zim_archive` | `CC-BY-SA-3.0` | 2–4 | ~80–150 MB | `touch`, `mouse` | Default Starter |
| **Sugarizer** (50+ activities) | Learn / Play | `sugarizer_app` | `Apache-2.0` *(core; audit activities)* | 1–3 | ~25–60 MB | `touch`, `mouse` | Default Starter |
| **Blockly Games** (8 games) | Learn | `blockly_game` | `Apache-2.0` | 2–4 | ~5–10 MB | `touch`, `mouse` | Default Starter |
| **Simon Tatham Puzzles** (40 games) | Learn / Play | `wasm_puzzle` | `MIT` | 2–4 | ~2 MB | `touch`, `mouse` | Default Starter |
| **PhET HTML5 Sims** | Learn | `zim_archive` / `html5_app` | `CC-BY` / `MIT` | 2–4 | ~100–150 MB | `touch`, `mouse` | Default Starter |
| **Snap! (Berkeley)** | Learn / Create | `html5_app` | `AGPL-3.0` | 3–4 | ~15–25 MB | `mouse`, `keyboard` | Starter *(AGPL notice)* |
| **Music Blocks (Sugar Labs)** | Learn / Create | `html5_app` | `AGPL-3.0` | 2–4 | ~15–30 MB | `touch`, `mouse` | Starter *(AGPL notice)* |
| **JClic HTML5 / H5P Players** | Learn | `jclic_activity` / `h5p_activity` | `EUPL-1.2` / `MIT` | 1–3 | ~10–25 MB | `touch`, `mouse` | Starter Engine *(EUPL source offer)* |
| **Early-Learning HTML5 Mini-Games** | Learn | `game_html5` | `MIT` / `GPL` *(per repo)* | 1–2 | ~5–20 MB | `touch`, `mouse` | Default Starter |
| **`js13kGames` Mega-Pack** (100+ games) | Play | `game_html5` | Per-repo (`MIT`/`Apache-2.0`/`BSD`/`GPL`) | 2–4 | < 5 MB | Mixed | Default Starter |
| **Classic HTML5** (2048, Hextris, HexGL, etc.) | Play | `game_html5` | Per-repo (`MIT`/`GPL-3.0`) | 2–4 | ~10–30 MB | Mixed | Default Starter |
| **TIC-80 Player + Open Carts** | Play / Create | `tic80_cart` | `MIT` | 2–4 | ~5–20 MB | `keyboard`, `touch` | Default Starter |
| **WASM-4 Player + Open Carts** | Play | `wasm4_cart` | `ISC` | 2–4 | ~2–10 MB | `keyboard`, `touch` | Default Starter |
| **TurboWarp / Scratch Player** | Play / Create | `scratch_sb3` | `BSD-3` / `GPL` *(runtime)*; `CC-BY-SA` *(carts)* | 1–4 | ~20–60 MB | Mixed | Default Starter |
| **Ruffle Flash Player** + Track A `.swf` | Play | `ruffle_swf` | `MIT` / `Apache-2.0` *(runtime)* | 2–4 | ~15 MB + `.swf` | `keyboard` / `mouse` | Runtime Default; Track B BYO via USB |
| **GCompris** (150+ activities) | — | *Native Qt only* | `AGPL-3.0` | 1–3 | — | — | **Excluded** *(no production WASM/HTML5 port yet)* |
| **Antura and the Letters** | — | *Unity build* | `CC BY-NC-SA` | 1–2 | — | — | **Personal/NC Only** *(excluded from redistributable bundles)* |

---

## 3. Offline Content Hygiene & Automated Harvester

### 3.1 Offline Content Hygiene Checklist

Before any built-in or `.kidpack` item sets `offlineVerified: true`, it must pass:

1. **Zero external requests:** Run in headless browser / Playwright with non-`kid.net` routes blocked; fail if any request attempts an external font, CDN script, analytics pixel, or image.
2. **CSP clean:** Zero violations under KidNet-Pi's `connect-src 'self'` and iframe sandbox policy.
3. **Asset budgets:** Thumbnail `<= 150 KB` WebP/PNG; single mini-site/game assets kept compact (prefer `< 25 MB` excluding `.zim` / large tile packs) so loading over local Wi-Fi stays instantaneous.
4. **Input & viewport tagging:** Playable/readable on `768x1024` tablet portrait/landscape; keyboard-only games are explicitly marked `inputModes: ["keyboard"]` (without `"touch"`) so tablet filters hide them cleanly.
5. **No ads, loot boxes, dark patterns, or open chat links.**
6. **Complete SPDX licensing:** Valid `licenseSpdx`, `license`, and `attribution` strings recorded in `manifest.json` and surfaced in offline Credits (`GET /api/credits`).

### 3.2 Automated Open-Source Content Harvester (`tools/pack-builder`)

During build/staging (never on the kids' live Wi-Fi), `tools/pack-builder` reads a declarative **`sources.lock`** manifest of pinned GitHub/upstream commits and builds repeatable `.kidpack` bundles:

1. **Pinned Fetch & Checksum:** Downloads exact commit tarballs/releases and records SHA-256 digests.
2. **SPDX License Allowlist Gate:** Automatically accepts `MIT`, `Apache-2.0`, `BSD-2-Clause`, `BSD-3-Clause`, `ISC`, `CC0-1.0`, `CC-BY-4.0`, `CC-BY-SA-3.0`, `CC-BY-SA-4.0`, `EUPL-1.2`, `GPL-2.0`, `GPL-3.0`, and `AGPL-3.0` (auto-generating source-offer & attribution entries for copyleft/CC packs). **Rejects** `NC`, proprietary, or missing-license repositories unless explicitly overridden for personal-only non-redistributed builds.
3. **Static Hygiene Scan:** Blocks/flags external CDN URLs, Google Fonts links, analytics snippets, and executable binaries.
4. **Auto-Thumbnail & Metadata Capture:** Renders a headless browser screenshot thumbnail (resized `<= 150 KB` WebP/PNG), records `genre`, `inputModes`, and `executionModel: "client_static"`, and outputs `manifest.json` + `checksums.sha256` inside the `.kidpack`.

---

## 4. Manual USB Import & Ethernet Maintenance Mode

### 4.1 USB `.kidpack`, `.zim` & BYO Raw Game Import Flow

1. Parent plugs a FAT32 / exFAT / ext4 USB drive into the Raspberry Pi.
2. `udev` triggers `kidnet-usb-watcher`, which mounts the partition **read-only** (`ro,noexec,nosuid,nodev`) under `/run/kidnet/usb/<device-id>`.
3. Parent opens **`http://kid.net/parent → USB Packs & Maintenance`**, which surfaces three import paths:
   - **`.kidpack` Bundles:** Shows size, SPDX license, age range, hygiene status, and SHA-256 verification → **Verify & Install**.
   - **Standalone `.zim` Archives:** Quick metadata form (Title, Wing=`learn`, Min/Max Age, Access Level) → register under `kiwix-serve`.
   - **BYO Raw Game Folders (Track B Flash `.swf`, `.sb3`, `.tic`, `.wasm`):** Scans folders of parent-supplied game files, auto-wraps each in its corresponding offline runtime (**Ruffle**, **TurboWarp**, **TIC-80**, or **WASM-4**), assigns `licenseSpdx: "BYO-LOCAL"`, lets the parent run an **in-browser test preview** (crucial for catching rare Flash ActionScript 3 incompatibilities), set `inputModes` (`touch`/`mouse`/`keyboard`), batch-assign age tiers/genres, and import cleanly into `/srv/kidnet/packs/byo-<kind>/`.
4. `kidnet-server` checks disk space and copies approved payloads cleanly, updates `content_packs` / `content_items`, and logs the action in `audit_log`.
5. Parent taps **Safely Eject** → unmounts cleanly before unplugging.

### 4.2 Ethernet Maintenance Mode

Because `wlan0` is permanently air-gapped (`ip_forward=0`, `nftables` forward policy `drop`), system updates or pack downloads require an explicit, time-bounded parent action:

1. Parent connects `eth0` to their home router and opens **`/parent → USB Packs & Maintenance`**.
2. Parent enables **Ethernet Maintenance Mode** for `15`, `30`, or `60` minutes.
3. Only the Pi's own local updater process (`kidnet-server` / `apt` / pack downloader) can reach the internet over `eth0`. **Kids on `wlan0` remain 100% air-gapped throughout the window.**
4. While open, `/parent` shows a clear amber maintenance banner with a live countdown timer and **"Close Now"** button. When the timer expires (or Ethernet is unplugged), maintenance mode closes automatically and records the window in `audit_log`.

---

## 5. Phase 2+ Optional Extensions (Not in v1)

- **Family Media Pack (USB/Local Movies, Shows, Audiobooks & Photos):** Explicitly out of scope for v1 per confirmed decisions. The `.kidpack` schema and `/parent → USB Packs` UI reserve clean extension points (`type: "media_library"` + optional Jellyfin or lightweight range-streaming endpoint behind the same policy/quota gate) so it can be added later without redesigning core architecture.
- **Local HTTPS Root CA Option:** Opt-in certificate generator for households wanting Service Workers, PWA install, or microphone audio recording.
- **Printable Activity Sheets / Kid Badges:** Offline printable coloring pages, scavenger hunts, and gentle non-addictive exploration stamps.
