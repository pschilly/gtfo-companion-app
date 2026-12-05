# GTFO Companion App — Feature Overview (Tester Guide)

**App:** GTFO Companion App (v0.0.25+)  
**Platform:** Windows 11 Desktop (Tauri v2 / React / TypeScript / Rust)  
**Purpose:** All-in-one desktop hub for Global Task Force Overlord operations, personnel records, flight planning, DCS asset deployment, training analytics, and community governance.

---

## 1. Authentication, Clearance & Onboarding
- **Discord OAuth2 (PKCE) & Login Gate:** Verifies Discord guild membership and GTFO roles (`Community Member` vs `CORE Member`) before granting access.
- **Membership Clearance Modal & Role Sync:** Inspects detected Discord roles, tier clearance, and refreshes portal/Discord sync on demand.
- **DCS Path Onboarding Wizard:** First-run and re-runnable wizard that auto-detects local `Saved Games\DCS`, `Saved Games\DCS.openbeta`, and DCS World root directories (with manual override).
- **DCS Nickname / Tag Sync:** Checks `nicknames.lua` slot #1 against your GTFO callsign/tag and offers a one-click **Fix Tag** update directly from Dossier Overview or Settings.

---

## 2. Navigation, Search & Desktop Experience
- **Collapsible Sidebar:** Full expanded navigation (`Home`, `Event Calendar`, `Task Force News`, plus collapsible `Your Dossier`, `S1 - Personnel`, `S2 - Operations`, `S3 - Training`, `S4 - Logistics` sections) and a compact icon-rail mode with hover/click popout menus and live count/status badges.
- **Global Omnisearch (Top Bar):** Instant cross-app search with category filters across Campaigns, Training Missions/Maps, Flight Plans, Certificates, Liveries, Mods, and Awards.
- **Navigation History:** Top-bar Back/Forward buttons, mouse side-button navigation (`Back`/`Forward`), and keyboard shortcuts (`Alt+Left` / `Alt+Right`).
- **Deep Links & Shareable Links (`gtfo://` & `/open/...`):** Single-instance protocol handler that focuses the running app and routes directly to Home, News articles, Calendar events, Qualifications, Campaigns, Missions, Campaign Maps, Training Missions, Training Maps, Flight Plans, ATC, Roster/Member Dossiers, Elections, and Statistics (LSO/RSO boards and specific pass replays).
- **Notification Center & System Tray:** In-app notification bell with category filters (`App`, `Liveries`, `Mods`, `Flight Plans`, `Calendar`, `News`), Windows desktop toast notifications, tray icon unread badge, minimize/close-to-tray support, and a native Rust background heartbeat that keeps portal & update checks running while minimized.
- **Auto-Updater & Changelog:** Background/manual update checks, Markdown release notes modal, one-click update installer, and a paginated in-app Changelog viewer.
- **Activity Console & Logs:** Local telemetry log viewer and quick access to the local app logs folder.

---

## 3. Home Dashboard
- **Community Hero Spotlight:** Auto-rotating community screenshot banner with 20-second crossfade, photographer credit, and fullscreen lightbox viewer with keyboard navigation.
- **Active Election Banner:** Live spotlight banner whenever nominations or voting are open.
- **Customizable Modular Widget Grid:** Drag/resize-persisted dashboard synced to portal preferences, featuring 8 widgets:
  1. **Latest Task Force News**
  2. **Upcoming Sorties**
  3. **Filed Flight Plans**
  4. **Pinned Campaign** (synced with Campaigns pin control)
  5. **My Flight Plans**
  6. **Dossier Summary**
  7. **Tracked Qualifications (Training Queue)**
  8. **Qualified Airframes**

---

## 4. Event Calendar
- **Unified Schedule:** Combines **Campaign Operations** and **Training Sorties** in one calendar/list view.
- **RSVP & Slot Management:** Role/airframe/support-slot eligibility validation (BLUFOR, OPFOR, Game Master, JTAC, ATC, GCI) plus inline **RSVP Callsign** assignment.
- **Sortie AAR Workbench:** Authorized leads can record attendance (Present/Absent batch toggles), add last-minute **Augmentee** attendees (`AUGMENTEE` badge), enter debrief notes, award sortie XP, and trigger Discord AAR publication.
- **Origin-Preserving Navigation:** Opening a sortie from a Campaign Mission returns straight back to that mission dossier when closing the event modal (with an option to stay on Calendar).
- **Event Reminders:** Configurable pre-event reminder intervals with optional "only events I'm attending" filtering.

---

## 5. Task Force News
- **Official Dispatch Feed:** Paginated, searchable feed scoped to official GTFO Announcements.
- **Article Reader:** Formatted Markdown body, audience mention pills, attached image gallery with zoom lightbox, Newer/Older dispatch navigation, shareable deep links, and direct Discord jump links.
- **Council Management Controls:** Permission-gated CRUD to create, edit, schedule, publish/unpublish, upload R2 images, preview Markdown live, sync Discord posts, and delete announcements.

---

## 6. Your Dossier
- **Overview:**
  - 3-column Pilot Identity card (membership tier, Council/Leadership badges, DCS Tag status, DCS Server Bot link indicator, time served), Service Grade & XP progression (`G0`–`G11`), and Squadron Assignment card.
  - Quick asset deployment strip (missing required packages, outdated package updates, quick links to Liveries, Mods, Installed Library).
  - **Your Flight Record** personal DCSServerBot telemetry widget + Dossier sub-page cards.
- **Flight Log:**
  - Server-filterable personal telemetry view with 8 expanded stat cards (Flight Hours, Takeoffs, Landings, Ejections, Crashes, Kills, Deaths, Aerial Refuelings), Combat Record (Kills & Losses by air-to-air, helicopters, ground, SAMs, ships, PvP, teamkills, K/D ratio), Operational Attendance & Recovery summary, and quick links to Service Record, LSO Board, and RSO Board.
- **Airframes:**
  - Dedicated **Qualified** and **In-Training** airframe sections, readiness KPIs, Primary/Pilot/Crew/Instructor badges, livery matching, and self-service Add/Remove In-Training airframes.
- **Certifications:**
  - Earned and in-progress flight credentials with XP totals, search, and expandable syllabus requirements/benchmarks.
- **Awards & Ribbons:**
  - Authorized military ribbon rack, category filter, ribbon/medal artwork, XP bonuses, issue counts, and full issuance citation history.
- **Service Record:**
  - Sortie attendance KPI strip, category filters (`All`, `Sorties`, `Progression`, `Certifications`, `Squadron`, `Admin`), search, `AUGMENTEE` badges, and paginated chronological timeline.

---

## 7. S1 — Personnel
- **Squadrons:** Squadron directory with search, emblems, roles, operated airframes, tactical callsigns, frequency ladders, live member counts, detail modal, and jump-to-Squadron-Roster action.
- **Task Force Roster:**
  - **Leadership View (Default):** Hierarchical org chart showing **GTFO Council** (4 Senior Director + 3 Director seats, including vacant seats) flowing into **Squadron Leadership** trees (`CO`, `XO`, `Flight Leaders`).
  - **Full Roster View:** `CORE` / `All` toggle, Squadron & Appointment filters, search, pagination, tiered Chain-of-Command layout (`Command Leadership` → `Staff & Specialists` → `Flight Personnel`), and inline Ribbon Racks.
  - **Full-Page Member Dossier:** Elaborated member profile page with persistent 3-column hero card, sub-tabs (`Overview`, `Airframes`, `Certifications`, `Awards & Ribbons`, `Service Record`, `Flight Log`), shareable deep links (`gtfo://roster/{id}`), and a permission-gated **Member Record Management** foundation strip for Council / S1 authorized staff.
- **GTFO Elections:**
  - Council seat occupancy overview, phase stepper, formatted election call, self-nomination, member vouching (with real-time eligibility & same-squadron cap checks), secret ballot voting, and results view.
  - Council management controls to call/edit elections, qualify/disqualify nominees, advance phases, sync Discord embeds, and apply Director tags.

---

## 8. S2 — Operations
- **Campaigns:**
  - Active campaign hub with sidebar sub-navigation and **Pin to Home** toggle:
    - **Overview:** Campaign briefing, operational progress, theater resource pools, transaction ledger, pending supply orders, and quick-jump cards.
    - **Campaign Map:** Interactive Leaflet tactical map with DCS tile layers, airbases, navaids, bullseyes, front lines, polygon groups/AORs, logistics, missions, procedures (SID/STAR/Approach), clustered flight plans, map legend, terrain elevation & geodesy HUD, **Measure Tool**, **Coordinate Converter** (Lat/Lon DDM/DMS, MGRS), **Airbase Weather Reports (Live ATIS / METAR)**, **Airbase Warehouse & Munitions Inventory**, **Tactical Markings** (personal/sortie/mission/campaign scopes + Mission/Objective AOR assignment), **Threats (SAM/Enemy IRs)**, **Support Assets**, **ISR Requests & Target Markup**, and integrated **Flight Planner** (Routes, Targets, Loadouts with personal presets, Comms/MIDS/CMDS, airframe-specific avionics for F/A-18C, F-16C, F-14, JF-17, DTC import, cloning, and ATC filing).
    - **Campaign Lore:** Paginated chapter reader with cover imagery, comms intercept audio, and embedded videos.
    - **Missions:** Active & completed mission groups with two-pane Mission Dossier modal (Overview, Objectives, SMEAC orders, Sorties & RSVPs, AAR workbench, Comms Packages).
    - **Intel Reports:** Unified S2 Intel & Sortie AAR/BDA feed with loss tallies, media galleries, recency windowing, and pagination.
    - **Airframes:** Squadron-grouped theater airframe inventory by airbase.
- **Air Traffic Control (ATC):**
  - **Filed Plans**, **Active Sortie Plans**, and **My Plans** with time/status filters (`Active`, `24H`, `7D`, `All`), sorting, privacy icons, `"Open on Map"` jump, and direct DCS exports/installers:
    - **Native DTC / DTC Mod** cartridge export & local install
    - **DCS `.lua` Route Preset** download & merge
    - **JF-17 Custom Airspace `.ini`** export & install
    - **PDF Kneeboard Packet** viewer/export & per-aircraft PNG kneeboard page installation

---

## 9. S3 — Training
- **Statistical Analysis Centre:**
  - **Overview:** Server-filterable Task Force & Personal DCSServerBot telemetry KPIs plus LSO & RSO board summaries.
  - **LSO Carrier Board & RSO Airfield Board:** 15-pass grading matrix, cumulative pilot statistics table, search & facility/aircraft/flight-rules filters, grade legend, multi-circuit breakdowns, interactive 2D carrier deck / runway pattern radar replay & scorecard modal, and permission-gated pass/circuit invalidation & restoration.
- **Training Missions:** List & Calendar views, status filters (`Upcoming`, `All`, `Attending`, `Completed`), RSVP & callsign assignment, debrief/AAR completion, and staff create/edit/delete controls.
- **Training Maps:** Dedicated interactive training theater maps with full Flight Planner, Tactical Markings, Airbase Weather, Procedures, and Layer Controls.
- **Qualifications Zone (LMS):** Searchable syllabus catalog with hop requirements, benchmarks, XP values, earned status badges, and personal Training Queue tracking.
- **Knowledge Base:** Quick external link to `kb.globaltaskforceoverlord.org`.

---

## 10. S4 — Logistics — Asset Manager
- **Unified Package Manager:** **Installed Library**, **Liveries**, and **Mods** tabs with module, requirement level (`Required All`, `Required CORE`, `Optional`), and install status filters.
- **Deployment & Verification:** One-click deploy for missing required assets, one-click update all outdated assets, local folder scan, SHA-256 integrity verification, repair prompts, uninstall, and asset detail gallery modal.

---

## 11. System Settings
- **7 Configuration Tabs:**
  - **App:** Portal API sync, polling interval, roster display defaults, home widget layout reset.
  - **Map:** Default NM/KM distance units, leg doghouses, and route ticks.
  - **DCS:** `Saved Games` and `DCS World` path auto-detection/override and DCS Nickname Tag sync.
  - **Window:** Start minimized, minimize to tray, close to tray.
  - **Notifications:** Per-category desktop notification toggles, calendar reminder timings, and test notification trigger.
  - **Updates:** Manual update check, Markdown release notes, and paginated Changelog viewer.
  - **About:** App version, portal connection status, and local logs folder shortcut.
