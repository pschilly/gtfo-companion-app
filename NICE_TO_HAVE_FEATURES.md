# GTFO Companion App — Nice-to-Have / Stretch Goal Features

A backlog of stretch-goal ideas and architectural plans for future iterations of the GTFO Companion App.

---

## 1. In-App Tacview Debrief Viewer

**Status:** Proposed / Stretch Goal  
**Related Feature:** `S3 - Training → Tacview Replays` & `Your Dossier → My Replays`  
**Goal:** Allow pilots and flight leads to review server-recorded `.acmi` / `.zip.acmi` Tacview replays directly inside the Companion App without needing to leave the app or install Tacview locally.

### Architecture Overview

Rather than embedding replay playback into `CampaignMapTab.tsx` (which is focused on live operational planning), build a **dedicated Debrief Map Viewer** (launched from a **"Debrief in App"** button on any replay or trimmed flight) that reuses the app's existing Leaflet + `createDcsTileLayers()` tactical map stack.

Because Tacview `.acmi` telemetry uses standard **WGS84 latitude/longitude**, it aligns natively with the existing DCS theatre tiles, MGRS/DDM coordinate readouts, and `geodesy.ts` utilities.

### Phase 1 — 2D Tactical Debrief Viewer (Recommended MVP)

1. **Native Rust `.acmi` / `.zip.acmi` Parser (`src-tauri`)**
   - Leverage the existing `zip` crate in `src-tauri/Cargo.toml` to decompress `.zip.acmi` archives and parse ACMI 2.1/2.2 text logs natively in Rust (preventing WebView freezes on 30–100 MB server recordings).
   - Extract and return compact JSON to React:
     - Recording metadata (`ReferenceTime`, `Title`, `DataSource`, duration)
     - Filtered objects (aircraft, helicopters, missiles, bombs, SAMs — with optional toggle to include/exclude static ground units)
     - Downsampled track keyframes (e.g., 1 Hz or adaptive interpolation) with `lat`, `lon`, `alt`, `heading`, `speed`, `roll`/`pitch`
     - Structured **Event Timeline** (takeoffs, weapon launches, hits, kills, ejections, crashes, landings)
   - Support parsing either full recordings or single trimmed flights (via DCSServerBot's `?flight={object_id}` download endpoint) for near-instant load times.

2. **Interactive 2D Leaflet Debrief Map (`React`)**
   - Reuse `createDcsTileLayers()` from `src/views/campaigns/map/portalLayers.ts` with auto-selected theatre tiles and dark tactical mode.
   - Render coalition-colored aircraft/missile markers with heading rotation, altitude/speed data blocks, and configurable flight trails.
   - **Playback Controls:** Play/Pause, timeline scrubber, variable speed (`1×`, `2×`, `4×`, `8×`, `16×`, `32×`), and jump-to-timestamp.
   - **Side Panels:**
     - **Unit / Flight Roster:** Filter by coalition/type, toggle trails, click to follow/lock camera on an aircraft.
     - **Clickable Event Log:** Jump straight to weapon launches, splashes, hits, or landings.
   - **Vertical Profile Strip (Optional Collapsible Panel):** Synchronized altitude & airspeed chart along the timeline (similar to `LsoFlightReplay.tsx`).

3. **Optional Campaign / Training Map Overlay (Planned vs. Actual)**
   - **Standalone Mode (Default):** Works immediately for any server recording regardless of campaign linkage.
   - **Overlay Mode (Optional Selector):** Pick an active Campaign or Training Map (or auto-match by theatre/server) to layer on top of the debrief:
     - Bullseyes, Airbases, Navaids, and Tactical Markings / AORs
     - Known SAM / Threat WEZ rings (verify whether flights stayed outside threat envelopes)
     - **Filed Flight Plans:** Compare planned routes, waypoints, and TOTs directly against the actual flown Tacview track.

### Phase 2 — Optional 3D Debrief Mode (Future)

- **Lightweight Local 3D (`Three.js`):** Best option for BFM/ACM engagement reviews — 3D flight ribbons, camera orbit/follow, and optional local elevation mesh without heavy globe overhead.
- **Full 3D Globe (`CesiumJS`):** Full WGS84 3D terrain & globe visualization (similar to `Node.js-DCS-WebGCI`), if full-theatre 3D terrain debriefing is ever desired (note: larger bundle size and imagery/terrain tile requirements).

### Key Technical Considerations
- **Large Server Recordings:** 4+ hour full-server `.acmi` files can contain hundreds of ground units and thousands of munitions. Defaulting to air + weapon tracks (or recommending a trimmed flight via `object_id`) keeps memory usage low and playback at 60 FPS.
- **Cache Reuse:** Reuse `%TEMP%\gtfo_companion\replays` (already managed by the **Clear Replay Cache** tool in App Settings) so opening a replay in the in-app Debrief viewer or launching it in Tacview shares the same cached file.
