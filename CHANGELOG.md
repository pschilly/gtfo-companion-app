# Changelog

All notable changes to the GTFO Companion App are documented in this file.

## [1.1.1] - 2027-01-01
- **AH-64D Apache DTC Planning, Export & Import**:
  - Added AH-64D `.dtc` cartridge **export** and **import** to the **Flight Planner** (`FlightPlannerDrawer`), alongside the existing F/A-18C, F-16C, and F-14B(U) support.
  - Added four Apache tabs (`Ah64Tabs`): **Lines & Areas** (phase lines, boundaries, engagement areas, and fire zones drawn directly on the map, with draggable points and `Alt+click` to remove), **Weapons** (laser codes, Hellfire channels, and per-seat gun, rocket, range, and acquisition settings), **ASE** (chaff/flare programs, RLWR voice, autopage, and laser warning priorities), and **Systems** (IFF, performance data, ADF presets, and ten preset messages).
  - Extended the existing tabs for the Apache: **DTC Mission 2** plan selection in **Summary**, up to 10 named routes with point types and idents in **Routes**, target/threat types and idents in **Targets**, and per-preset encryption plus datalink net settings in **Comms**.
  - Apache lines and areas are shown on both the planner map and the read-only **Track Map** (`ReadOnlyFlightPlanMap`).
- **Loadout Planning for Six More Aircraft**:
  - Added loadout silhouettes and airframe support for the **AH-64D**, **F-4E**, **F-100D**, **F-104G**, **Ka-50 III**, and **Mi-24P** in the **Flight Planner** and **EFB**.
  - Added wing mirroring for aircraft that define their own station pairs, with a notice listing any station that cannot carry the matching store.
  - Widened the planner schematic so pylon lines meet their station boxes, and improved silhouette and label contrast in both the planner (`LoadoutTab`) and the EFB **Loadout** page.
- **Flight Planner Fixes**:
  - Fixed **Gun** and **Countermeasures** selections so the saved plan matches what the **Loadout** tab shows, including defaults and after an airframe change. The EFB and kneeboards now show `Not specified` when a plan has no value instead of assuming a standard load.
  - Fixed loadout summaries counting empty racks and launchers as stores, and splitting names containing thousands separators such as `2,000 lb`.
  - DTC downloads now report an error when the portal request fails instead of saving a generic fallback file, and the desktop app shows the portal's reason when a download is rejected.
  - Radio frequencies are now checked against the radio's tuning step on bands that define one.
- **Searchable Tables & EFB Page Editor Fixes**:
  - Added a **Searchable Table** block (`SearchableTableBlock`) to the **Blok** editor with CSV/TSV import, search, column sorting, and pagination. It is interactive in EFB standard pages and prints as a full static table in kneeboard exports.
  - Fixed tables, callouts, toggles, columns, tabs, and nested lists being lost or flattened when the editor saves to Markdown (`BlokMarkdownEditor`), and updated EFB and kneeboard standard pages to render the original block layout.
- **Issue Qualifications from the Airframes Tab**:
  - Added **Issue \<Qualification\>** buttons to in-training airframes on a member's **Airframes** tab (`RosterMemberDetailView`) and in the airframe management window (`MemberManagementControls`), opening the issue form with the member and qualification already filled in.
  - **Mark Qualified** is now offered only when no qualification awards the airframe or the member already holds one that does. Members cannot issue their own qualification.
  - Fixed retrying after an evaluation failed to save (`QuickIssueQualificationModal`): the qualification is no longer issued a second time.
- **Service Grades from the Portal**:
  - Removed the built-in `G0`–`G11` grade list. Grade names, insignia, XP thresholds, and progress now come from the portal (`DashboardView`, `DossierSummaryWidget`, `RosterMemberDetailView`), so new or changed grades appear without an app update.
  - The minimum grade limits in **Elections** now follow the highest grade stored in the portal.

## [1.1.0] - 2026-12-31
- **Electronic Flight Bag (EFB)**:
  - Added a dedicated, top-level **Electronic Flight Bag** (`EfbView`) positioned directly beneath **Task Force Servers** in both the expanded sidebar and collapsed icon rail, strictly gated to **ATC-filed flight plans** with persistent last-plan/last-page recall and one-click **Deactivate** controls (in the EFB header, picker header, and sidebar quick-power button).
  - Quick-select flight plan cards show ATC-filed plans from the **last 30 days** while keeping older filed plans searchable via local and API search.
  - Added large cockpit-friendly **Previous / Next** navigation paddles, keyboard shortcuts (`PageUp`/`PageDown`, `ArrowLeft`/`ArrowRight`, `B`), collapsible page index with grouped headers, and **dog-ear / pin** bookmarking with a quick-jump ribbon.
  - Built native, full-width responsive pages (`EfbMissionPage`, `EfbKneeboardPages`) covering **Mission** briefing details (linked mission/sortie, objectives with copyable MGRS, frequencies, roster, sanitized SMEAC, imagery lightbox), **Overview** (clickable Table of Contents), **Route** (sequence/divert filter pills, copyable coords & MGRS, F-14 LANTIRN), **Targets**, **Loadout** (matching the Flight Planner's interactive `4:1` aircraft silhouette, SVG cubic-Bezier pylon connectors, station boxes strip, bidirectional hover/click tracing, warehouse status & depleted ordnance advisories), **CMDS** (`F/A-18C`, `F-16C`, `F-14BU`), **COMM 1 / COMM 2 (+ Link 16 / MIDS)**, **Recovery**, **Support**, **Weather / ATIS**, and responsive **Airfield Charts** (`Fit Height`/`Fill Width`, zoom, lightbox).
  - Added `Open in EFB` / `EFB` launch buttons across **Flight Plans** (`AtcView`) and Home widgets (`FiledFlightPlansWidget`, `MyFlightPlansWidget`), plus `gtfo://efb` deep link support.
- **Read-Only Tactical Waypoint Track Map**:
  - Added the reusable `ReadOnlyFlightPlanMap` component (used in both the EFB **Waypoint Track** page before airfield charts and as a new **Track Map** tab for ATC-filed plans in `AtcView`).
  - Strictly read-only (`can_edit: false`) with route auto-fit, waypoint quick-jump dropdown, **Measure** (ruler, bearing & ETE), **Coords** converter, **Doghouses** toggle, read-only airbase **Weather / Warehouse / Charts** drawers, and the restored **right-click tactical context menu** (copy LLDM/MGRS, open in converter, share link, add measure point, map settings, and airbase quick actions).
  - Fixed map tiles disappearing when toggling **Measure** or coordinate picking by keeping the Leaflet container `className` static and updating the cursor inline.
- **EFB Standard Pages (Task Force-Wide, Squadron SOPs & Airframe Reference)**:
  - Added the **EFB Pages** sub-tab (`InstructorEfbPagesTab`, `efbStandardPageService.ts`) inside **Instructor Desk** for **Specialists**, **Squadron Leadership**, and **Council Members** (no review workflow — Active toggle publishes immediately, with server-enforced scope permissions: Task Force-wide Council-only, Squadron Leadership scoped to led squadrons and their airframes, Specialists/Instructors scoped to their own airframes).
  - Supports both rich **Content** pages (reusing the lazy **Blok** lesson-plan builder with R2 image uploads) and **Image / PDF** pages (drag-drop upload or multi-page PDF thumbnail picker creating one R2-backed page per selected PDF page).
  - Displayed as a dedicated grouped category after Airfield Charts in the EFB (**Task Force Standard Pages**, **Squadron SOPs**, **\<Airframe\> Reference**) and included in **Kneeboard Generation** PDF/PNG exports (`KneeboardStandardPage`, checklist in `FlightPlanExportModal`) and **OpenKneeboard**.
- **Super Admin Airbase Management & Fixes**:
  - Added the **Airbases** management tab (`SuperAdminAirbasesTab`) inside **Super Admin Dashboard** (`SuperAdminManageView`, `superAdminService.ts`).
  - Fixed DMS coordinate formatting in `kneeboard-data` (`GeodesyService::latLonToDms()`), download notification handling (`NotificationCenterDropdown`, `notificationService`, `FlightPlanExportModal`, `ManualDownloadModal`, `ReplaysView`), replay trim progress indicator (`ReplaysView`), `RibbonRack` numeral adjustments, and updated dossier ribbon rack wording to **Awards & Recognition** (`DashboardView`, `RosterMemberDetailView`).
  - Updated **Instructor Desk** breadcrumb and share links to `/open/training/instructor-desk` (keeping legacy `instructor-zone` links working).

## [1.0.7] - 2026-12-30
- **4-Tier Ribbon Rack Layout, Service Stripes & Council/Founder Insignia**:
  - Reorganized `RibbonRack` into a clean 4-tier centered military hierarchy: (1) Flight Qualification Badge (max 1), (2) Award Ribbons (max 3 wide, top remainder centered), (3) Support Badges (`ATC`, `GCI`, `JTAC`, ordered earliest `issued_at` left-to-right) alongside Council / Founder / Special badges at a uniform ~20% larger scale (max 3 wide, with Founder superseding Council when a member holds both), and (4) Time Served Service Stripes (`6mo`, `1yr`–`10yr`) centered alone on the bottom row.
  - Simplified qualification badge positioning in `QualificationCrudModal` by removing the legacy per-badge alignment controls now that all tiers center automatically.
- **Super Admin Rack Badges Manager**:
  - Added the **Rack Badges** management view (`SuperAdminRackBadgesView`, `superAdminService.ts`) under **S5 - Administration** (`SuperAdminDashboardView`, `Sidebar`, `App`, `AppContext`) with full CRUD, WebP/PNG/JPG badge artwork uploads, category filtering (`Service Stripes`, `Council`, `Special / Other`), rule configuration (`time_served`, `council`, `position_tag`, `role`, `manual` member assignment), and one-click **Sync Service Stripes** and **Sync Rack Badges** actions.
- **Roman Numeral Ribbon Alignment & WebP Support**:
  - Added `numeralAlignment` (`left` / `center` / `right`) support across `RibbonRack`, `TaskForceRibbon` (`types/index.ts`), `taskforceService.ts`, `AwardsView`, and `DashboardView` to render the updated flat `.webp` Roman numeral award overlays (`Gold-2`–`Gold-10`, `Silver-2`–`Silver-10`) with proper alignment and preserved aspect ratios.

## [1.0.6] - 2026-12-30
- **Hero Spotlight Randomizer & Admin Shuffle**:
  - Randomized the **Home Spotlight** hero image rotation (`heroService` / `heroRandomizer.ts` / `HomeView`) so all approved & active gallery photos participate instead of repeating the same fixed 15 images in `sort_order`.
  - Added client-side recent-view history (`localStorage`, up to 60 IDs) and Fisher-Yates shuffle helpers so unseen photos lead each batch, the opening slide never repeats the last shown photo, and auto-advance fetches a fresh batch or re-shuffles at the end of each cycle.
  - Added a **Shuffle** button next to the Home Spotlight slide navigation arrows, while keeping manual Prev/Next/Dot navigation deterministic within the current batch.
  - Added a **Randomize Order** button in **S4 - Logistics → Hero Gallery → Vetting & Management** (`HeroGalleryManageView`) next to the drag-to-reorder indicator, shuffling and persisting `sort_order` for the active status filter (keeping live shots ahead of benched ones) with optimistic updates and rollback on error.
- **Year in Review Walkthrough & Council Studio**:
  - Added a reusable, multi-year **Year in Review** experience (`YearInReviewView`) with directional slide transitions, count-up KPIs, growing bars, keyboard navigation, chapter waypoints, configurable auto-play (`3–60s` persisted in `localStorage`, respecting `prefers-reduced-motion`), and a continuous **Full Report** mode.
  - Added a **Teaser Video** slide supporting YouTube, Vimeo, and uploaded MP4/WebM with optional poster, plus per-page flare photos (widescreen banner or staggered grid) with a shared lightbox.
  - Added **Council Studio** (`YearInReviewCouncilEditor`) for editing titles, subtitles, intro/outro Markdown, chapter toggles, cover photos, section notes, teaser video, multi-file flare uploads, approved Hero Gallery batch picks, and optional Discord announcement teasers linking back into the app.
  - Added a **Year in Review** tab in the **Super Admin Dashboard** (`YearInReviewManageView`) with per-year visibility toggles and **Initialize Year**, plus sidebar badges (`Hidden` for staff while unpublished) and `gtfo://year-in-review` deep links.
- **Client-Side React Kneeboard Renderer & Unified Styling**:
  - Moved flight plan kneeboard rendering from server-side DomPDF to a shared client-side React A4 portrait renderer (`960×1358` logical canvas, `2×` HiDPI export at `1920×2716`) backed by `/kneeboard-data` and `/kneeboard/feed/{token}/data` (`src/components/kneeboard/`, `kneeboardRenderService.ts`, `src/types/kneeboard.ts`).
  - Covered Summary (with dynamic TOC and sanitized rich HTML), Route (auto-paginated at 20 waypoints/page, F-14 LANTIRN, Recovery & Diverts), Targets, Loadout, CMDS (`F-16C`, `F/A-18C`, `F-14BU`), COMM 1/2 (+ Link 16/MIDS), Recovery Pattern, Support Assets & SAMs, Weather & ATIS, Route Map, and edge-to-edge Airfield Charts.
  - Unified all pages and `mapScreenshot.ts` route map headers with the warm stone + amber tactical Light/Dark aesthetic, GTFO logo, Squadron patch, and outlined pill badges.
  - Updated `FlightPlanExportModal` for instant live thumbnail previews with zero extra server requests, `OpenKneeboardView` for crisp vector DOM inside OpenKneeboard WebView2, and quick PDF buttons in `AtcView` and `SortieCheckInBanner` with automatic legacy PDF fallback.
- **Super Admin Discord Sync & Override User Deletion**:
  - Added the **Discord Sync** view (`DiscordSyncView` / `discordSyncService.ts`) under **S5 - Administration** with member reconciliation, manual linking, and a **Managed Role Map** comparing expected vs. actual counts.
  - Added a Danger Zone **Delete Member** flow (`deleteAdminMember()` in `taskforceService.ts`, `MemberManagementControls.tsx`, `RosterMemberDetailView.tsx`) requiring exact callsign confirmation with self/`super_admin` guards and automatic roster refresh + navigation back.
- **Updater Fix**:
  - Fixed a beta release channel deadlock when running a version lower than the required minimum (`AppUpdateModal`, `AppContext`, `updaterService`, `SettingsView`).

## [1.0.5] - 2026-12-29
- **Qualification Ribbon Rack Badges (Idea by MARAUD)**:
  - Added per-qualification badge artwork (**Standard**, **Instructor**, **XO**, and **CO** variations) with configurable **location** (`Above` / `Below`), **alignment** (`Left` / `Center` / `Right`), and **precedence** in both `QualificationCrudModal` and Filament `CertificateForm`.
  - Implemented role & precedence resolution (`User::getRibbonRackBadges()`): enforces a single flight badge tied strictly to the member's qualified **primary airframe** (pilot or crew, including `F-14 RIO` and `F-4E WSO`), with **CO → XO → Primary Airframe Instructor → Standard** priority alongside support specialty badges (`ATC`, `GCI`, `JTAC`).
  - Added the **Official Military Ribbon Rack** showcase card to **Member Dossier Overview** (`DashboardView`), scaled up **Task Force Roster** ribbon racks (`TaskForceRosterView`), differentiated flight vs. support badge sizing (`RibbonRack`), and replaced the flat black backdrop with a seamless dark military felt shadowbox texture.
  - Updated **Discord `/awards` Ribbon Rack PNG** generation (`User::renderRibbonRackPng()` / `POST /api/getAwards`) with true alpha transparency and badge compositing, plus the `qualifications:sync-badges-to-r2` bulk WebP sync command (preserving existing non-null badges unless `--overwrite` is passed).
- **Staff Notes & Comments Editing**:
  - Enabled note authors and **Super Admins** to edit staff notes across both **Member Notes** (`MemberNotesPanel`) and **Instructor Desk** student notes (`InstructorStudentNotesModal`), restricting other staff (including non-Super Admin Council members) from editing another author's notes while preserving Council pinning and moderation controls.
  - Added inline editing for staff note comments (`PATCH /api/v1/companion/member-note-comments/{comment}` / `MemberNoteCommentsSection`) with Markdown formatting and `@mention` autocomplete (notifying only newly added mentions) for comment authors and **Super Admins**.
  - Added persistent edit tracking (`edited_at` / `edited_by` / `is_edited`) and visible **Edited** badges with timestamps (and editor callsign when edited by a Super Admin) on edited notes and comments across Staff Notes, Instructor Desk, Evaluation Reports, Bravo Zulu, and the Review Queue without flagging pin-only updates.

## [1.0.4] - 2026-12-29
- **OpenKneeboard Live Web Dashboard Integration**:
  - Added per-member revocable private **OpenKneeboard Web Dashboard** links (`/kneeboard/k/<token>`) backed by new Laravel API endpoints (`GET /kneeboard`, `POST /kneeboard/regenerate`, `POST /kneeboard/active`, `GET /kneeboard/feed/{token}`, `GET /kneeboard/feed/{token}/pdf`) with `noindex, nofollow` and `no-referrer` headers.
  - Built a standalone full-bleed `OpenKneeboardView` using OpenKneeboard's experimental **`PageBasedContent`** (`SetPages`/`GetPages`/`pageChanged`) and **`DoodlesOnly`** APIs for native HOTAS page flipping and stylus note-taking, with 30-second auto-refresh when switching or editing flight plans and a desktop preview bar when opened outside OpenKneeboard.
  - Added **Send to OpenKneeboard**, **Copy Link**, and **Regenerate** controls across **Flight Plans** (`AtcView`), **Flight Planner** (`FlightPlannerDrawer` Export dropdown), and the **PDF / Kneeboard Exporter** (`FlightPlanExportModal`), pulling the share origin from existing app config (`STATIC_CONFIG.shareBaseUrl` / `getPortalOrigin`).
  - Switched `pdfjs-dist` to its `legacy/build` bundle with `Uint8Array.prototype.toHex` and `Map`/`WeakMap.prototype.getOrInsertComputed` polyfills for full compatibility with OpenKneeboard's embedded WebView2 runtime.
- **HiDPI Offscreen Kneeboard Route Maps & PDF Export**:
  - Added a **Map Screenshot** button to the Campaign Map toolbar (`CampaignMapToolbar` / `mapScreenshot.ts`) using `html2canvas-pro`.
  - Added automatic **offscreen A4 portrait (`2×` HiDPI, `1920 × 2716`) kneeboard route map generation** that captures a **Full Route Overview** plus closer overlapping **3-waypoint route segments** (`maxZoom: 13`, `padding: [50, 50]`) without panning or flickering the live map, including a theme-matched header and leg-by-leg route summary footer.
  - Included full live map overlays on kneeboard route maps (FLOT, corridors & enemy territory polygon groups, mission AORs, CAP tracks & support assets, threats, bullseyes, sortie-filtered tactical markings, contour shading, and Blue/Red airbases with `DEP` / `DEST` / `DIVERT` badges).
  - Automatically inserted route map pages **before any airfield charts** in both **Kneeboard PNG** exports (`2.5×` PDF render scale) and **PDF** exports (`Open PDF` / `Save PDF` / `Download PDF` via `pdf-lib`), now available from both the **Campaign Map** and **Flight Plans** page.
  - Updated the PDF page previewer labels to **`P1 - <title>`** with word-boundary heading and ICAO chart header detection (e.g., `OMAM - Parking`).
- **Dark Kneeboard Branding & PDF Cleanup**:
  - Updated dark-mode flight plan PDFs (`flight-plan.blade.php`, `FlightPlanExportService`, `pdfKneeboardService`) from navy/cyan to the warm stone + tactical amber/gold GTFO branding (`#0c0a09`, `#181614`, `#3a3530`, `#f59e0b`, `#fbbf24`).
  - Removed the redundant `"Open Flight Plan on Portal"` footer link from exported flight plan PDFs.
- **Campaign Map Improvements & Fixes**:
  - Updated default basemap tile priority to **GTFO Terrain Map** → **GTFO Satellite Map** → **DCS Terrain Map** → **DCS Tiles v2** → **Carto Dark**, and fixed initial `'Carto Dark'` state overriding `defaultName`.
  - Added `hillshade.pmtiles` support (`minZoom: 6`, `opacity: 1`) as a toggleable **`Contour Shading`** layer under **Terrain** in the **Layers** dropdown (`CampaignMapLayerControls` / `portalLayers.ts`).
  - Fixed **sortie-linked tactical markings** (`activeTacticalMarkingsLayer.ts`) so markings linked to a sortie match flight-plan visibility rules when selecting a sortie/mission.
  - Fixed WebView2/Chromium rectangular focus outlines appearing around clicked/hovered SVG map polygon overlays (`index.css`).
  - Fixed map screenshot notifications pushing bogus `FLIGHT PLAN` bell alerts that navigated to the ATC tab on click (`CampaignMapTab.tsx` / `NotificationCenterDropdown.tsx`).

## [1.0.3] - 2026-12-28
- **S3 - Training Reorganization & New Pages**:
  - Reorganized **S3 - Training** with dedicated pages and clean breadcrumbs: **Overview** (`TrainingOverviewView`), **Qualifications** (`QualificationsZoneView`), **Lesson Library** (`LessonLibraryView`), **Instructors** (`InstructorsView`), and **Instructor Desk** (`InstructorZoneView`, renamed from *Instructor Zone*).
  - Added the personalized **Training Overview** hub surfacing the logged-in member's **In-Training Airframes**, **Working On Qualifications**, relevant/recent **Lesson Plans**, and **Upcoming Training Missions**, plus quick-jump cards.
  - Moved **Tacview Replays** under **Statistical Analysis Centre** in the sidebar and top tab bar, and updated the Taskforce **Tacview Replays** header (`ReplaysView`) to match the **LSO Board** and **RSO Board**.
  - Updated Qualifications catalog wording (*Required Skills & Benchmarks*) and cleaned up redundant sub-tabs from **Qualifications** (keeping **Linked Lesson Plans** buttons inside expanded qualification cards).
- **Lesson Plans, Draft Workflow & Blok Rich Editor**:
  - Added full multi-page **Lesson Plans** authoring and review inside **Instructor Desk** (`InstructorLessonPlansTab` / `lessonPlanService`), linked to multiple airframes and qualifications.
  - Implemented **Draft → Pending Review → Council Publish** workflow with immutable revision history, safe rollback (**Restore to new draft**), and private **Instructor Notes** never exposed publicly.
  - Added **internal draft review comments** (threaded replies, resolve/reopen, and Google-Docs-style highlighted text / line / page anchors) that are automatically hidden once published.
  - Added Council-only **Public Share Links** (off by default, copy/regenerate/revoke) pointing to a styled, read-only public webpage (`/lessons/shared/{token}`) with GTFO topo background, logo, **On This Page** table of contents, multi-page navigation, and floating **Back to Top** button.
  - Added **Blok** (`@bloklabs/react` + `@bloklabs/core`) via a reusable full-width `BlokMarkdownEditor` exclusively for **Lesson Plans** with dual-format storage (`content_json` + derived `content_markdown`), native Callouts, Toggles, Columns, Tabs, Tables, Image crops/markup, Video uploads, Embeds, and full GTFO Discord **Mention**, **Timestamp**, and **Comment** controls.
  - Upgraded `MarkdownEditor` and `MarkdownViewer` with reusable image/video upload support (R2 / public fallback via `sendPortalApiRequest()`), drag-and-drop/paste fixes, upload spinner & status banner, **Write | Split | Preview** mode, and inline image width/alignment/caption controls.
- **LSO Grading Board Fix**:
  - Fixed the **LSO Flight Replay** (`LsoFlightReplay` / `CompanionStatisticsService`) hook arrest `X` marker for `TRAP` passes to anchor to the actual caught arresting wire station (`W#1`–`W#4`) instead of the raw touchdown distance, matching the printout scorecard.
- **Specialist & Airframe Instructor Sync**:
  - Added bidirectional sync (`InstructorSyncService` + `airframes.specialist_tag_id`) keeping `airframe_user.is_instructor`, `Specialist: *` position tags, and the `Specialist` role aligned, plus the `training:sync-specialists` reconciliation command.

## [1.0.2] - 2026-12-27
- **Monthly Recap Campaign Updates**:
  - Added a **Campaign Update** section to **Monthly Recap** (`MonthlyRecapPanel` / `monthlyRecapService`) displaying the active operational campaign's theatre, era, progress bar, and completed vs. total missions.
  - Added toggleable **Recent Missions Completed** (with mission type, objective completion counts, and monthly sortie counts) and **Current & Upcoming Operations** (with status, type, and next sortie date).
  - Added a **Sorties Flown** list for the period showing AAR badges and excerpts.
  - Added **Campaign Update** to the section toggles and Council custom note section options.
- **Desktop SRS Radio Scanner**:
  - Added a desktop-only, listen-only **SRS Radio Scanner** (`SrsRadioContext`, `SrsRadioDrawer`, `SrsMiniDock`) with EAM authentication, radio FX, and a native Rust SRS client (`src-tauri/src/srs`).
  - Integrated SRS scanner controls into `TopBar`, `ServersView`, and `SuperAdminManageView`, along with audio and drawer styling refinements.

## [1.0.1] - 2026-12-26
- **Monthly Recap Briefs & Award Alert Default**:
  - Added a **Monthly Recap** tab inside **Task Force News** (`NewsView` / `MonthlyRecapPanel`) for Council members and Super Admins to curate a running monthly draft and publish it as a standard Announcement (with Discord embed).
  - Auto-aggregates **Awards Issued** (grouped by award as space-separated Discord mentions without citations), **Promotions** (grouped by grade), **Transfers**, **Bravo Zulus**, **Welcome Aboard** (deduplicated recruits line), **Qualifications & Certifications** (mention with blockquote), **Callsign Changes**, **Leadership & Elections**, **Operations Snapshot**, and **Photo of the Month**.
  - Added per-section toggles, per-item include/exclude controls, Council custom notes, intro/outro Markdown fields, and live preview.
  - Changed **Post to Discord Announcements** to default **off** when issuing awards so recognitions are collected into the Monthly Recap instead of flooding announcements.
- **Companion Asset Manager & DCS Units**:
  - Added the **Companion Assets Manager** (`CompanionAssetsManageView`) for managing mods and liveries directly from the app.
  - Added the **DCS Units** management tab (`SuperAdminDcsUnitsTab`) in Super Admin settings.
- **Enemy Asset ORBAT & Campaign Intel**:
  - Added the **Campaign ORBAT Board** (`CampaignOrbatBoard`) and **Intel Observation Editor** (`IntelObservationEditor`) with updated **Campaign Intel** submission and review flows (`CampaignIntelTab`, `CampaignIntelSubmitModal`, `SortieAarWorkbench`).
- **LSO / RSO Grading Boards & Flight Replays**:
  - Fixed **LSO** landings displaying off-axis from their actual touchdown location.
  - Unified **LSO** and **RSO** replay styling and added a zoomed **RSO touchdown zone** view (`LsoFlightReplay`, `RsoFlightReplay`).
  - Updated **GradingBoardTab** and **PassDetailModal** with additional pass details.
- **Map Layers & Super Admin Tools**:
  - Added **GTFO map layers** across **Campaign Maps**, **AOR Map Draw**, and **Airbase Operations**.
  - Added the **Notification Templates Manager** (`NotificationTemplatesManageView`) and cleaned up Super Admin navigation and page ordering.

## [1.0.0] - 2026-12-24
- **GTFO Companion App 1.0 Release**:
  - Official v1.0.0 milestone release of the GTFO Companion Desktop App and Web Portal.
- **Super Admin Roles & Permissions Management**:
  - Added the **Roles & Permissions Manager** (`RolesManageView`) under **S5 - Administration** for creating/editing roles and managing granular Shield permissions.
  - Added direct member role assignment controls in **Roster Member Detail** (`MemberManagementControls`).
- **Flight Planner Bulk Waypoint & Route Editing**:
  - Added multi-select waypoint checkboxes (with Shift+Click range select, **All**, **Enroute**, and **Clear** controls), inline altitude/speed inputs, and a **Bulk Speed & Altitude** toolbar supporting both absolute **Set** and **± Offset** adjustments in **RoutesTab**.
  - Updated the **Enroute** selector to exclude `DEP`, `ARR`, and departure procedure (`SID`) `FIX` waypoints while preserving arrival/approach fixes and stamping procedure metadata on applied procedure fixes.
- **Additional Map Tile Layers**:
  - Added additional basemap tile layers across **Campaign Maps**, **Training Maps**, and **Airbase Operations** with matching CSP updates.

## [0.1.1] - 2026-12-23
- **Airfield Operations, Procedures & Charts**:
  - Added **Airfield Operations** (`AirbaseOperationsView`), **Procedure Planner**, and a live Campaign Map active procedure layer.
  - Added airbase chart storage and management (`AirbaseChartsDrawer`), a view-only chart viewer for flight planners (`AirbaseChartsViewerDrawer`), and automatic chart inclusion in Flight Plan PDF kneeboard exports.
- **Campaign Airbase Warehouse**:
  - Split **Airbase Warehouse** into dedicated **Airframes** and **Munitions** tabs with squadron filters, pagination, and airframe inventory management.
- **RSO & LSO Grading Boards**:
  - Improved **LSO & RSO Flight Replay** track rendering performance across grading board views.
  - Added dedicated **F-100 Super Sabre** and **F-104 Starfighter** aircraft track icons.
- **Member Certifications, Evaluations & Asset Progress**:
  - Added Council-only removal of qualified and in-training certifications from Member Dossiers (automatically removing campaign airframes granted solely by that qualification).
  - Made qualification evaluation reports visible to members in their Dossier with refined grading-level styles, added in-training qualification Discord roles and `@mention` pings, and added the live **InstallProgressDock** asset download/install indicator.
- **Fixes & Cleanup**:
  - Fixed Notification Center deep-linking for Transfer Requests (routing directly to `My Requests`, `Leadership`, or `Council` queues) and refined custom event hero image preview sizing.
  - Fixed walk-in attendee search in `CalendarEventAttendancePanel`, unified airframe image resolution across views, and removed legacy web portal links from Training Missions and Member Dossier controls.

## [0.1.1-beta.2] - 2026-12-22
- **Member Certifications Removal**:
  - Added Council-only ability to remove qualified and in-training certifications from a member's Roster Dossier (`RosterMemberDetailView` / `MemberManagementControls`), with confirmation warnings and automatic removal of any campaign airframes granted solely by that qualification.
- **Airframe Image Fixes**:
  - Unified airframe image resolution (`airframeImages.ts`) across Airframes, Squadrons, Roster Member Dossier, Qualified Airframes widget, and Super Admin management views.
- **Beta Release Workflow Fixes**:
  - Updated beta build tag resolution and Discord release notification output.

## [0.1.1-beta.1] - 2026-12-22
- **Asset Download & Install Progress Indicator**:
  - Added the live **InstallProgressDock** download/install status indicator and integrated it with asset installation and the New Member Checklist.
- **Member Evaluation Reports & Grading Styles**:
  - Made qualification evaluation reports visible to members in their Dossier (`EvaluationReportsView` / `EvaluationReportsSection`).
  - Refined grading-level visual styling in the evaluation form builder and Markdown viewer.
- **Qualification In-Training Roles & Role Pings**:
  - Added support for qualification in-training Discord roles and Discord qualification role `@mention` pings in the Markdown editor and Training Missions.
- **Event Attendance Walk-In Fix**:
  - Fixed walk-in attendee search in `CalendarEventAttendancePanel` so the Task Force roster loads reliably when typing a member name.

## [0.1.0] - 2026-12-21
- **Campaign Logistics & Warehouse Management**:
  - Added inline quantity editing, removal (`0`), and searchable **Add Munition** controls in **Airbase Warehouse** for Council/Super Admin.
  - Added full **Supply Shipments** lifecycle UI (create, add/remove items, submit, dispatch with ETA, deliver, cancel) with warehouse-credited badge and role gating.
- **Qualification Evaluation Templates & Quick Issue**:
  - Added per-qualification and global default **Evaluation Template** editors with categories, autocomplete, and move up/down reordering.
  - Added grouped **EvaluationFormBuilder** with `MarkdownEditor`, locked Pass outcome when issuing, round-trip edit parsing, and shared **QuickIssueQualificationModal** across Instructor Zone, Qualifications, and Member Management.
- **Staff Notes, Comments & UX Improvements**:
  - Added **Staff Note Comments** with role-gated `@mentions` and rich formatting toolbar, Bravo Zulu approval XP bonus (default 1000), and Super Admin scoping for soft-deleted notes/purge.
  - Added 8-way resize handles to **FloatingToolWindow**, converted Event Popup to **FloatingModalWindow**, collapsed sorties by default in the Mission modal with styled Complete confirmation, scoped Election Official Results to concluded elections, added GFM tables/`####` headings to `MarkdownViewer`, and added shared **SearchableSelect**.
- **Security Hardening (Phase 1 & 2)**:
  - Enabled a strict Content Security Policy (CSP) in `src-tauri/tauri.conf.json` and matching `CSP` + `HSTS` headers in `public/_headers`.
  - Hardened asset downloads and extraction (`verify_archive_checksum` for SHA-256/SHA-1, `.gtfo-part` staging with Git blob SHA-1 verification, bounded ZIP extraction limits, atomic `installed_assets.json` writes behind a lock, and HTTP timeouts).
  - Added CSRF `state` verification to Discord OAuth (Tauri & web fallback), authenticated the local DCS connect hook with `GTFO-Companion-Hook.key`, protected `options.lua` with `options.lua.gtfo-bak` crash recovery and `Drop` restoration, and enforced directory-boundary checks in archive subfolder extraction.
- **Stability, Performance & Stack Upgrade (Phase 2 & 3)**:
  - Added `AppErrorBoundary`, SemVer 2.0.0 prerelease precedence in `compareSemver`, trusted-host validation for manual update links, stale async request guards, Tauri listener unmount guards, PDF.js canvas/document cleanup, and EOF-seeking log tailing.
  - Eliminated high-frequency React re-renders in **Campaign Map** (CSS keyframe auto-refresh ring) and **LSO/RSO Flight Replays** (ref-synced scrubber with 250ms throttled state updates), and skipped authenticated background syncs when signed out.
  - Upgraded to **React 19.1**, **Vite 7**, **Tailwind CSS v4** (`@tailwindcss/vite`), `reqwest 0.13`, `sha1/sha2 0.11`, `base64 0.23`, and `rand 0.10`, and removed unused `open`, `postcss`, and `autoprefixer`.
  - Hardened Vite env exposure (`VITE_`-only prefix), disabled `workers_dev` in `wrangler.jsonc`, added `AbortSignal.timeout` to portal/Discord release requests, and wrapped GDI+ resources in `try/finally` disposal blocks in `scripts/create-installer-artwork.ps1`.

## [0.0.49] - 2026-12-19
- **Security & Dependency Updates**:
  - Updated `zip` crate from `2.2` (`2.6.1`) to `9.0.5` (`9.10.0`) and adapted `entry.name()` error handling in `src-tauri/src/lib.rs`.
  - Updated `cookie` crate from `0.18.2` to `0.18.4`.
  - Ensured `vite` is `>=6.4.6` (`6.4.6`) and `postcss-selector-parser` is `6.1.6`.

## [0.0.48] - 2026-12-19
- **Flight Planner: CMDS Presets**:
  - Added personal and shared **CMDS presets** to the Flight Planner CMDS tab. Everyone can save and delete their own personal presets; only Specialists, Squadron Leadership and Council Members can save or delete shared airframe presets.
  - Delete buttons no longer depend on the flight plan being editable.
- **Campaign Missions**:
  - Reworked the Campaign Mission modal and added a floating mission briefing window.
- **Dev Role Previewer**:
  - The previewer now simulates shared CMDS preset permissions per role and refreshes stale saved snapshots.

## [0.0.47] - 2026-12-17
- **Instructor Zone: Tracked Students**:
  - Added a personal **Tracked Students** list so instructors can pin students, with a private per-student focus note, a **Tracked Only** report filter, and **Track / Tracked** toggles on every trainee row.
  - Added a **Notes** button on every trainee row that opens a quick-comment window to read and post instructor notes and evaluations without leaving the Instructor Zone.
- **Instructor Note Category**:
  - Added a new private **Instructor Note** note category alongside **Instructor Evaluation**.
  - Private notes can now be re-categorised from the edit window (within your clearance); Bravo Zulu notes remain locked.
- **Release Notifications**:
  - New-build Discord notifications no longer ping the testers role.

## [0.0.46] - 2026-12-17
- **LIVE / BETA Release Channels**:
  - Added a role-gated **Release Channel** switcher (`LIVE` / `BETA`) in **Settings → Application Updates**, visible only to Discord accounts holding the Beta Tester role.
  - Added a pulsing **BETA** indicator badge in the **Top Bar** whenever on the Beta channel or running a beta build, linking directly to Settings.
  - Added channel-aware updater support (`check_app_update_for_channel`) allowing cross-channel switching between Live and Beta releases, plus rolling `beta` pre-release publishing in CI with optional separate Beta API URL configuration.
- **Super Admin Member Override & DCS UCID Sync**:
  - Added the **Admin Override** modal in **Roster Member Detail** for editing callsign, Discord ID, DCS UCID, XP, roles, and positions, alongside one-click per-member UCID syncing.
  - Added bulk **Sync All UCIDs** in **Super Admin → DCS Servers** to force-sync DCS UCIDs for all members from the DCS server database.

## [0.0.45] - 2026-12-16
- **Pilot Notes & Bravo Zulu Commendations**:
  - Added **Pilot Notes** to **Roster Member Detail** with role-scoped visibility categories, note pinning, soft-delete, and audit history.
  - Added **Bravo Zulu** commendations and peer nomination modals so members can nominate teammates and leadership/Council can publish commendations directly.
  - Added the **Council Bravo Zulu Review & Audit Queue** in **Task Force Roster** with approve, edit-and-approve, reject, and restore workflows plus Notification Center integration.
- **S3 Instructor Zone**:
  - Added the **Instructor Zone** under **S3 - Training** (`gtfo://instructor-zone`) with a live **Training Demand Report** tracking in-training airframes, interested pilots, endorsed instructors, and tracked qualifications, alongside quick access to **Instructor Resources**.
- **Squadron Management & Administration**:
  - Added **Squadron Management** for Squadron Leadership (CO/XO) to manage squadron roster positions (`CO`, `XO`, `FL`, `FI`, `AV`) and flight identifiers.
  - Added **Squadron Administration** covering **Identity**, **Roster**, **Comms**, **Qualifications**, and **Discord** configuration, and expanded **Member Management Controls** on **Roster Member Detail**.
- **Discord Mentions in Markdown Editor & Viewer**:
  - Added live `@mention` autocomplete and Discord mention badge rendering across the unified Markdown editor and viewer for **Groups**, **Squadrons**, **Airframes**, and **Members**.
- **Task Force Roster Styling Polish**:
  - Refined Council leader and roster member card layout and alignment in **Task Force Roster**.

## [0.0.44] - 2026-12-16
- **Cross-Page Floating Authoring Windows**:
  - Added draggable, resizable, and minimizable floating authoring windows (`FloatingWindowHost`) for **News Announcements**, **Calendar Events**, **Training Missions**, **Campaign Missions**, **Intel Reports**, **Qualifications**, **Hero Gallery Submissions**, and **Bug Reports** so drafts persist while navigating across pages.
- **Unified Markdown Editor & Discord Rendering Parity**:
  - Standardized rich-text composers across **News**, **Calendar Events**, **Training Missions**, **Campaign Missions**, **Qualifications**, **Awards**, **Elections**, and **Sortie AARs** onto the unified Discord Markdown Editor (headings `H1`–`H3`, underline, strikethrough, subtext, code block language picker with Plain/Diff/Lua/JSON/YAML/PHP/JS, and live preview parity), and fixed the code-block language selector closing while scrolling inside the menu.
- **Event Calendar Agenda & Role-Scoped Permissions**:
  - Scoped **Event Calendar → Agenda** to upcoming events only (excluding past and concluded events) and removed the redundant header summary stat cards.
  - Updated calendar and training creation permissions so **Squadron Leadership** and **Council** can create all event types and training missions while **Specialists** can create **Training Missions** and **Community Events** only.
- **Modal Backdrop Safety Fix**:
  - Disabled accidental modal closing when clicking outside modal backdrops across the app so in-progress edits are not lost.
- **Discord Timestamps for Announcements & Markdown Composers**:
  - Added a **Discord Timestamp Builder** (`<t:UNIX:STYLE>`) to the **Task Force News** composer and shared Discord Markdown editors featuring an inline calendar grid, side-by-side time controls with quick presets and minute nudges, Local vs. UTC/Zulu input mode switching, live previews for all 7 Discord styles (`t`, `T`, `d`, `D`, `f`, `F`, `R`), optional relative countdown pairing, and edit-in-place support.
  - Added native localized Discord timestamp rendering across announcement articles, composer previews, news feed & Home widget excerpts, and notifications—complete with local + Zulu hover tooltips and live-updating relative countdowns so raw `<t:...>` tags are never shown to readers.
- **Global Omnisearch Expansion**:
  - Expanded the Top Bar **Omnisearch** with debounced server-side **Flight Plan** search (by `FP-` ID, numeric ID, callsign, or name) alongside direct search and navigation across **Campaigns**, **Qualifications**, **Task Force Roster Members**, **Squadrons**, **Awards**, **Training Maps & Missions**, **Airframes**, **Liveries**, and **Mods**.
- **Interactive App Walkthrough & Onboarding Tour**:
  - Added a guided **App Walkthrough** tour covering sidebar navigation, global omnisearch, top bar shortcuts, the Home workspace, and staff sections, with synced completion state and a replay button in **Settings → About**.
- **Web App Sidecar & PWA Support**:
  - Added browser/PWA sidecar runtime support with persistent web auth sessions, responsive web-safe fallbacks for desktop-only DCS/Tauri actions, Cloudflare hosting configuration, web app manifest, and PWA/Apple touch icons.
- **Member Dossier UI Cleanup**:
  - Removed the redundant bottom asset quick-action strip from the **Member Dossier** hero card.

## [0.0.43] - 2026-12-15
- **LSO & RSO Grading Board Upgrades**:
  - Added personal **LSO Board**, **RSO Board**, and **Sortie Log** sub-tabs directly inside **Your Dossier → Flight Log** and **Roster Member Detail**, grouped by airframe for quick individual grading review.
  - Upgraded the **LSO & RSO Grading Boards** with custom **Date Range Picker** presets, period-over-period average comparisons (`This Month vs Last`, `This Quarter vs Last`, `This Year vs Last`, `All Time`) with delta indicators, and configurable pass/trap display limits (`10`, `15`, `20`, `25`).
- **Event Calendar Expansion & Attendance Management**:
  - Added full creation and editing support for non-sortie calendar events (Meetings, Community, Administrative, and more) with recurring schedules, XP rewards, Discord channel/role pings, a custom **Date & Time Picker**, and Discord event cover image cropping.
  - Added an interactive **Event Attendance** panel with RSVP presence toggles, walk-in roster member lookup, and XP reward awarding.
  - Extracted and streamlined the **Training Mission** creation/edit modal across **Event Calendar** and **Training Missions**.
- **24-Hour Sortie Check-In Banner**:
  - Added a live **Upcoming Sortie Check-In Banner** on **Home** featuring real-time T-minus countdowns, one-click sortie check-in, and direct DTC cartridge, JF-17 airspace, and PDF kneeboard download/install actions.

## [0.0.42] - 2026-12-14
- **Dark Mode Flight Plan Kneeboards & Export Modal** *(Credit: **OneAway**)*:
  - Added **Dark Mode / Light Mode** flight plan kneeboard & PDF export themes *(special thanks to **OneAway** for the dark mode flight plan kneeboards)*.
  - Added a dedicated **Flight Plan Export** modal with live PDF page previews, page range selection/subsetting, customizable DCS kneeboard export destination paths, and exported file tracking/cleanup controls (also accessible in **Settings**).
- **Individual Sortie Flight Logs & Sortie Detail Inspector**:
  - Added individual DCSServerBot **Sortie Log** tables across **Your Dossier → Flight Log** and **Roster Member Detail** with server, date range, and airframe filters.
  - Added an interactive **Sortie Detail** modal showing sortie duration, outcome, combat & refueling breakdowns, and a timestamped event timeline.
- **Campaign & Training Map Measure Tool Fixes**:
  - Rebuilt the map **Ruler & Bearing** measure layer with smooth draggable vertices, clickable leg midpoint insertion, and live distance/bearing/ETE badges.
- **Grade Progression Bar Fix** *(Credit: **Hushkex**)*:
  - Fixed the grade XP progression bar and completion percentage across **Member Dossier**, **Pilot Dossier Home Widget**, and **Roster Member Detail** so progress tracks within the current grade tier and starts at `0%` upon promotion instead of using total XP ratio *(credit to **Hushkex** for the grade bar fix)*.
- **Hero Gallery Usability Improvements**:
  - Added drag-and-drop image upload handling and keyboard arrow navigation improvements in **Hero Gallery**.

## [0.0.41] - 2026-12-12
- **Training Sortie Squadron Pings**:
  - Added squadron ping target selection in **Training Missions** so training sorties can ping designated squadrons/roles when created or updated.
- **Automatic Timezone Sync**:
  - Added automatic local IANA timezone detection synced during Discord login exchange, portal token refresh, and session startup across desktop and web dev runtimes.
- **Campaign Sortie Editor & Discord Sync Fixes**:
  - Moved the Campaign Mission **Add / Edit Sortie** form into a centered top-level modal so editing existing sorties works reliably.
  - Updated campaign sortie creation to surface Discord announcement sync status cleanly.

## [0.0.40] - 2026-12-10
- **Task Force Servers Browser**:
  - Added the **Task Force Servers** page in navigation under **Task Force News** with live DCSServerBot cluster telemetry, theatre/map labels, active missions, pilot counts, active linked campaigns & training maps, SRS addresses, deep linking (`gtfo://servers`), and **S5 Administration → DCS Servers** management.
  - Strictly enforced **CORE Members Only** access gating so non-CORE members cannot reveal passwords or connect to CORE-restricted servers.
- **One-Click Launch DCS & Connect**:
  - Added automated DCS GUI hook management (`GTFO-Companion-Connect.lua`) and launcher bypass (`--no-launcher` + `options.lua` safeguard), loading the pilot's active callsign from `nicknames.lua` after pre-launch callsign verification and emitting live connection progress updates.
- **Live Server Telemetry Details**:
  - Added a real-time **Scheduled Restart** countdown ticker on server cards and details modals, plus live **Weather / METAR**, **Active Pilots**, **Server Extensions**, and **Integrity Check** indicators.
- **Avatar, Qualification & UI Polish**:
  - Fixed member avatar display handling, qualification UI fixes, and refined **Council Elections** header titles.

## [0.0.39] - 2026-12-09
- **Flight Plans Section & Plan Deletion**:
  - Renamed the **Air Traffic Control** navigation section and workbench labels to **Flight Plans** across the sidebar, page header, home widgets, search, notifications, and mission modals (keeping ATC-filing badges and `SUP-ATC` billet labels intact).
  - Added policy-gated **Delete Plan** controls (both list-row quick delete and detail-header button with confirmation modal and ATC-filed warning) to **Flight Plans → My Plans**, and synced map Flight Planner deletions back to **My Plans**.
- **Local System Time Standardization**:
  - Fixed the **Filed** timestamp badge in **Flight Plans** mislabeling local time with a `Z` suffix and updated hover tooltips to display formatted local date, time, and timezone.
  - Standardized real-world timestamps and schedule inputs across **Campaigns**, **Event Calendar**, **Training Missions**, **LSO/RSO Pass Details**, and the **Upcoming Sorties** widget to display in each user's local system timezone.
- **Notification Baselining**:
  - Seeded baseline seen-notification fingerprints on fresh installs / first sync so new users are not flooded with historical alerts.

## [0.0.38] - 2026-12-09
- **S1 - Personnel Transfer Requests**:
  - Added full **Transfer Requests** workflow under **S1 - Personnel** supporting both **Squadron Transfers** and **Group Transfers** (`CORE` / `Community`).
  - Added a visual **Target Squadron** logo radio selector with subdued unselected emblems and full-color scaled selection states, plus tabbed **My Transfers**, **Leadership Queue** (CO/XO departing & incoming approvals), and **Council Queue** (process, reject with note, and all-requests view) panels.
  - Added visual Departing / Incoming approval status trackers and pills across member history cards and leadership queue tables.
- **S2 - Operations Mission CRUD, Main-Map AOR Drawing & Floating Briefing**:
  - Expanded Campaign Mission CRUD with dedicated mission modals, interactive **AOR polygon drawing** on the campaign map, improved **SMEAC Markdown** editing, and a **floating briefing window**.
- **Flight Planner CRUD Fixes**:
  - Fixed several Flight Planner loadout and summary fields not persisting changes properly when saving.
- **UI & Dev Tooling Polish**:
  - Fixed a header breadcrumb flash on initial mount in **GTFO Elections** by falling back to the cached `activeElectionSummary`.
  - Streamlined the development **Role Switcher** into one-click role presets (`Member`, `CORE`, `Specialist`, `Squadron Leadership`, `Council Member`, `Super Admin`).

## [0.0.37] - 2026-12-08
- **Tacview Replays (S3 - Training & Your Dossier)**:
  - Added **Tacview Replays** under **S3 - Training** and **My Replays** under **Your Dossier**, with pilot/server/date filtering, full and per-flight trimmed `.acmi` downloads, direct local Tacview launch, and automatic replay cache cleanup in Settings.
- **S3 - Training Qualifications CRUD & Find Instructors**:
  - Renamed **Qualification Zone** to **Qualifications**, added Squadron Leadership & Council CRUD with rich HTML WYSIWYG editing, and added a **Find Instructors** directory covering operational airframes (excluding Airframe Agnostic) plus **ATC**, **JTAC**, and **GCI** specialists pulled from `Specialist: ATC` / `Specialist: JTAC` / `Specialist: GCI` administrative positions.
- **S2 - Operations Campaign Missions, Sorties & Intel CRUD**:
  - Added Council-gated **Missions CRUD** with a two-pane dossier builder, inline Markdown editing for Mission Briefing and SMEAC orders, rich **Objectives** (with points, resource type, priority, and status), **Comms & Frequencies** management, **Sortie** scheduling/management, and right-click **"Place Mission Here"** on the Campaign Map.
  - Added CORE-member **Intel Report** submission with Discord-compatible Markdown editor/preview, plus Council & Mission Maker **Edit**, **Invalidate**, and **Restore** controls.
- **S1 - Personnel Administrative Positions Management**:
  - Added **Admin Positions** management in Roster Member Management so Council and Super Admin can assign/remove `user_positions` tags (including `Specialist: ATC`, `Specialist: GCI`, `Specialist: JTAC`, and custom tags).
- **S5 - Administration Super Admin Management**:
  - Added strictly Super Admin-only CRUD views under **S5 - Administration** for **SAM Systems**, **Warehouse Items**, **Theatres**, **Task Types**, **Airframes**, and **Ranks** (including Grade Insignia image upload & management).

## [0.0.36] - 2026-12-08
- **Multi-Purpose S4 - Logistics Hero Gallery Hub**:
  - Moved **Hero Gallery** back to **S4 - Logistics** and opened it to all members with three focused views: **Community Gallery** (full searchable/filterable grid of all approved screenshots), **My Submissions** (full-page personal submission management with status summary cards), and permission-gated **Vetting & Management** for Council reviewers.
- **Hero Submissions Editing, Deletion & Alteration Requests**:
  - Added direct **Edit / Re-crop** (text metadata, **Re-crop Current**, and **Replace Image**) and **Delete** controls for unapproved submissions (`pending` or `rejected`, with rejected edits automatically resubmitting for review).
  - Added an **Alteration Request** workflow for already-approved screenshots allowing submitters to propose text or crop/image fixes (with optional notes) or withdraw pending requests while keeping the live spotlight untouched until reviewed.
  - Added an **Alteration Requests** filter pill, card badges, sidebar pending count inclusion, and a side-by-side **Review Alteration** diff modal in **Vetting & Management** for Council to approve or decline requested changes.

## [0.0.35] - 2026-12-07
- **S5 - Administration (Hero Gallery & Awards Management)**:
  - Moved **Hero Gallery** into a new **S5 - Administration** sidebar section and added a full permission-gated **Awards Management** CRUD view (`AwardsManageView`) supporting award creation, editing, deletion, precedence reordering, ribbon/medal artwork uploads, requirements, and default citation templates.
- **Award Citations, Templates & Discord Announcements**:
  - Added a **Citation** textarea (with automatic `{callsign}`, `{name}`, `{grade}`, `{squadron}`, `{award}`, `{date}` template interpolation) and **Post to Discord Announcements** toggle to the **Issue Award** modal.
  - Added per-issuance citation previews and a full **Citation Reader** modal to **Your Dossier → Awards & Decorations**, plus **View Award** notification routing.
- **Military Ribbon Rack & Pagination Improvements**:
  - Updated the Dossier **Awards & Decorations** ribbon rack to use the shared military 3-per-row `RibbonRack` component with `xl` and `2xl` scaling.
  - Added pagination across **Dossier → Awards** and **Roster Member Detail** tabs (Airframes: 9/page, streamlined Certifications with Qualifications Zone links: 9/page, most recent Award Issuances: 4/page, Service Record: 10/page).
- **4K Hero Screenshot Fidelity & Enforced Portal Auth Fix**:
  - Raised Hero Spotlight uploads to `3840×2160` 4K UHD (`20 MB` raw cap) with bit-for-bit pass-through for untouched 16:9 PNG/WEBP/JPEG files and lossless PNG output for crops up to `6 MB`.
  - Fixed immediate post-login HTTP 401 logouts when `COMPANION_AUTH_ENFORCED=true` by routing all Task Force roster/squadron/qualifications/campaign/training/statistics requests through the Tauri keyring-authenticated bridge instead of unauthenticated browser `fetch()`.

## [0.0.34] - 2026-12-07
- **Adobe Acrobat & Windows PDF Viewer Reliability**:
  - Upgraded the Windows default-app launcher from legacy `ShellExecuteW` to `ShellExecuteExW` (`SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI`, parent working directory, and full Win32 `GetLastError` diagnostics), with an STA-DDE retry and `explorer.exe` desktop-shell delegation fallback to resolve `code 5: Access denied` errors with Adobe Acrobat.
- **Configurable Default PDF Viewer Setting**:
  - Added a **Flight Plan & Kneeboard PDF Viewer** preference in **Settings → App Settings** supporting **System Default**, auto-detected installed browsers and PDF viewers (Edge, Chrome, Firefox, Brave, SumatraPDF, Foxit, PDF-XChange, Adobe Acrobat), and a native Windows `.exe` browser picker with automatic fallback to System Default if the configured executable is moved or removed.

## [0.0.33] - 2026-12-07
- **S1 Member Record Management & Enlistment Applicants**:
  - Added full in-app **Member Record Management** controls (`MemberManagementControls`) on `RosterMemberDetailView` for updating roster groups, assigning/dismissing squadrons, changing callsigns, adjusting XP, issuing awards & certificates, and managing service record entries.
  - Added a **Pending Applicants** tab (`RosterApplicantsTab`) in the Task Force Roster with search, inspection modal, and approve/deny enlistment processing.
- **Server-Synced Notifications & Deep-Link Routing**:
  - Added Member Portal database notification syncing (`fetchServerNotifications`, mark read/all read, delete/clear) on startup and when opening the Notification Center dropdown.
  - Added notification click routing for enlistment applications (opening **Roster → Applicants** to the applicant) and external URLs (such as submitted GitHub bug reports).
- **Bug Reporter & Hero Image Quality Improvements**:
  - Added a **Submit Another** flow, submission notification, and stabilized log loading in `BugReportModal`.
  - Raised Hero Spotlight image optimization from `1920×1080` (~1.25 MB) to `2560×1440` QHD (~3.5 MB) with higher WebP quality and lossless pass-through for untouched 16:9 WEBP/JPEG uploads.

## [0.0.32] - 2026-12-07
- **In-App Bug Reporter (GitHub Issues)**:
  - Added a **Report a Bug** modal (`BugReportModal`) accessible from the Top Bar and Settings → Application Logs, submitting issues directly to the GitHub repository via the Member Portal API.
  - Automatically attaches the current session's `gtfo-app.log` (with preview, reload, toggle, and automatic token redaction) alongside user comments, optional steps to reproduce, and diagnostic metadata.
  - Added optional screenshot attachments (up to 5 PNG/JPG/WEBP images) supporting browse, drag-and-drop, and `Ctrl+V` clipboard paste.
- **Manual Asset Downloader & Installer**:
  - Added a **Manual Download** workflow (`ManualDownloadModal`) on asset cards and asset details modals allowing users to download and optionally extract liveries/mods to a custom folder (remembering the last chosen directory) with live download progress and quick folder opening.

## [0.0.31] - 2026-12-07
- **Hero Spotlight 16:9 Cropper & Image Optimizer**:
  - Added an interactive 16:9 `HeroImageCropper` with pan/zoom framing, client-side high-resolution image optimization (`heroImageProcessing.ts`), and strict image-only file validation across both `HeroImageSubmitModal` and `HeroGalleryManageView`.
- **Windows PDF Viewer & External Link Opening Fix**:
  - Replaced `open::that` (`powershell.exe` / `Invoke-Item`) on Windows with native Win32 `ShellExecuteW` (with STA COM initialization, automatic Windows "Open with..." fallback when `.pdf` has no default association, and detailed Win32 error reporting) for opening flight plan PDFs, local files, and URLs.
  - Added filename sanitization and locked-file fallback naming when writing temporary flight plan PDFs.

## [0.0.30] - 2026-12-07
- **Hero Spotlight Screenshot Submission**:
  - Added a permission-gated (`Create:HeroImage`) **Submit** button beside the Home Spotlight navigation controls, opening a new `HeroImageSubmitModal` with drag-and-drop image picking, client-side high-res optimization, live 16:9 Spotlight preview, metadata fields, and a **My Submissions** status tracker.
- **S4 - Logistics Hero Gallery Management**:
  - Added the Council-only (`Manage:HeroImages`) **Hero Gallery** section under **S4 - Logistics** (`HeroGalleryManageView`) with pending count badge, KPI filters, fullscreen inspection lightbox, and per-action Shield-gated Approve, Reject (with reason presets), Bench/Activate, Edit, and Delete controls.
  - Added pointer-based drag-and-drop card reordering persisted via batch reorder.
- **Notification Click Routing Fixes**:
  - Only genuine App Update notifications now open the update modal; Hero Gallery notifications route to **Home → My Submissions** for members and **S4 - Logistics → Hero Gallery** for permitted Council members.

## [0.0.29] - 2026-12-07
- **Optional & Required Application Update Enforcement**:
  - Added release-manifest `updatePolicy` (`minRequiredVersion`, `reason`) in `package.json` / `scripts/generate-updater-json.js` and live Member Portal `/api/v1/companion/version-policy` support in `updaterService.ts`.
  - Added a full-screen, non-dismissible **Required Update** blocking gate in `AppUpdateModal` (mounted above both `LoginGateView` and `MainShell` in `App.tsx`) with one-click install & relaunch, manual installer download fallback, and **Quit App** control, plus crimson **REQUIRED UPDATE** formatting in `scripts/notify-discord-release.js`.
  - Added a DEV-only **App Update UI Preview** switcher (**Optional Modal** / **Required Gate**) in `DevPermissionsDropdown` and debug-only `.test` TLS support in `src-tauri/src/lib.rs` for local Herd development.
- **UI & Terminology Refinements**:
  - Standardized member tier wording (`CORE Member` / `Community Member`) across assets, roster, elections, calendar, login gate, and settings views.

## [0.0.28] - 2026-12-05
- **Granular Portal-Driven Permissions & Navigation Gating**:
  - Added centralized Member Portal Shield permission syncing (`CompanionPermissions` and `canViewSection`) across sidebar navigation, view access guards, Home dashboard widgets & election banner, Campaign Map, Statistics LSO/RSO boards, and CORE assets.
  - Replaced coarse management flags in **Task Force News** (`canViewDrafts`, `canCreate`, `canUpdate`, `canDelete`, `canPublish`) and **GTFO Council Elections** (`can_create`, `can_update`, `can_manage_nominations`, `can_manage_phases`) with per-action Shield enforcement.
- **Member Record Management Gating & DEV Simulator Controls**:
  - Strictly gated the **Member Record Management** section in `RosterMemberDetailView` behind Shield `MemberManagement` and filtered capability badges by individual permissions (`Update:User`, `AssignUserSquadron`, `DismissUserSquadron`, `OverrideSquadronQualification`).
  - Fixed non-council DEV preset fallback and added an **S1 — Member Record Management** toggle group in `DevPermissionsDropdown`.
- **Polished Discord OAuth2 Callback Page & Automated Tester Release Alerts**:
  - Redesigned the local OAuth callback browser page (`src-tauri/src/lib.rs`) to match GTFO's tactical aesthetic with clear verified/cancelled states, query parameter scrubbing, and a Close Browser Tab button.
  - Added an automated Discord webhook release notification step (`scripts/notify-discord-release.js`) to the GitHub Actions release pipeline.

## [0.0.27] - 2026-12-05
- **Installed Windows App & Standard AppData Storage**:
  - Removed portable runtime mode and moved local app state (`installed_assets.json`, `cached_manifest.json`, `window_preferences.json`), temporary downloads, and `logs/` to `%LOCALAPPDATA%\GTFO_Companion_App` with automatic one-time migration from legacy `gtfo_portable_data` folders.
  - Scoped Tauri bundling and release CI strictly to the Windows NSIS installer (`*-setup.exe`).
- **Documentation & Stability**:
  - Rewrote `README.md` for end users with GTFO membership requirements and clear installation/onboarding steps.
  - Stabilized startup portal/manifest sync effect dependencies in `AppContext`.

## [0.0.26] - 2026-12-05
- **Secure Portal API Authentication & Credential Storage**:
  - Added Discord OAuth-to-Sanctum Bearer token exchange (`/api/v1/companion/auth/discord`), silent token rotation, and session logout revocation.
  - Stored Portal API tokens securely in **Windows Credential Manager** via the Rust `keyring` backend and stripped all secret tokens from `localStorage`.
  - Gated startup background API requests until authentication is verified, added seamless `v0.0.25` → `v0.0.26` session auto-upgrade, automatic `401` recovery back to the login gate, and authenticated PDF opening.
- **Task Force Roster Profiles, Personal Flight Log & Ribbon Rack**:
  - Added the dedicated **Roster Member Detail** view (`RosterMemberDetailView`), **Personal Flight Log** and **Flight Record** sections, and visual **Ribbon Rack** display with updated deep-link and sidebar navigation.

## [0.0.25] - 2026-12-04
- **S3 Training — Statistical Analysis Centre**:
  - Added the **Statistical Analysis Centre** under **S3 - Training** with **Overview**, **LSO Board**, and **RSO Board** views plus deep-link & share-link support (`gtfo://training/statistics`, `gtfo://training/statistics/lso/{id}`, `gtfo://training/statistics/rso/{id}`).
  - **Overview** surfaces live Taskforce and Personal flight analytics (Flight Hours, Sorties, Takeoffs, Landings, Ejections, Crashes, Kills, Deaths, Refuelings, and Sortie Attendance) with server filtering and board summary cards.
  - **LSO & RSO Boards** include the full 15-pass grading matrix, cumulative pilot statistics table, search & facility/aircraft/flight-rules filters, grade legend, multi-circuit breakdown, interactive carrier/runway radar replay & printout scorecard modal, and permission-gated pass/circuit invalidation & restoration.
- **UI & UX Consistency**:
  - Standardized page headers (`PageHeader`) and visual styling across views, along with refinements to Task Force News, Settings, Flight Planner, and Tauri backend helpers.

## [0.0.24] - 2026-12-04
- **Task Force News & Announcement Notifications**:
  - Added the **Task Force News** blog/dispatch feed (paginated, searchable, and scoped strictly to official GTFO Announcements) with a **Latest Task Force News** widget on the **Home** dashboard and deep-link support (`gtfo://news`).
  - Built a full article reader with formatted Markdown, attached image gallery & zoom lightbox, share links, and direct Discord jump links.
  - Added strict Council-Member-only announcement management (create, edit, schedule, publish, unpublish, Discord sync, delete, and R2 image uploads) with live Markdown preview.
  - Wired up background notifications (in-app **Notification Center** with a **News** filter pill & click-to-read routing, system tray badge, desktop OS toasts, and a **Task Force News & Announcements** toggle in **Settings**) for newly published dispatches and headline/content updates.
- **Airbase Munitions & Warehouse Inventory**:
  - Added a floating **Airbase Warehouse** drawer on **Campaign Maps**, accessible from airbase map popups and the airbase right-click context menu, displaying live munitions and warehouse inventory.
- **Markdown Viewer Improvements**:
  - Added safe external URL handling (`openExternalUrl`) and fenced code block rendering in `MarkdownViewer`.

## [0.0.23] - 2026-11-30
- **GTFO Council Elections**:
  - Added the **Elections** view under **S1 - Personnel** with an active election spotlight banner on the **Home** dashboard and deep-link support (`gtfo://elections`).
  - Displays the **Council Seat Structure** (4 Permanent Senior Director seats + 3 Elected Director seats, occupancy bar, Incumbent & Open for Vote cards), phase progress stepper, and formatted Markdown election call details.
  - Supports full member workflows: self-nomination (including incumbent Directors), member vouching with real-time eligibility checks and own-squadron caps, secret ballot voting, and final results display.
  - Added permission-gated Council management controls to call/edit elections (with rich Markdown toolbar & live preview), qualify/disqualify nominees, advance election phases, sync Discord embeds, and apply Director tags to winners.
- **Sortie RSVP Callsign Assignment**:
  - Added inline callsign controls across **Event Calendar**, **Training Missions**, and **Campaign Mission** RSVPs for streamlined flight callsign management.
- **Flight Planner & ATC Fixes**:
  - Fixed target point creation behavior in the Flight Planner and ATC views.

## [0.0.22] - 2026-11-29
- **Live Airbase Weather Reports (ATIS)**:
  - Added a floating **Airbase Weather Report** window across **Campaign Maps** and **Training Maps**, accessible from airbase map popups and the right-click context menu.
  - Displays active runways, cloud preset imagery, core telemetry (temperature, surface wind, turbulence, visibility, cloud base, and cloud density), QNH/QFE barometric pressure (`inHg`, `hPa`, `mmHg`), wind aloft layers, and cloud layers.
  - Includes an airbase quick-switcher, live/cached status badge, fallback METAR/mission weather display when live ATIS is unavailable, and one-click ATIS & pressure copy buttons.
- **Airbase Map Context Menu & Flight Plan Actions**:
  - Added airbase right-click context menu actions to set **Departure**, set **Destination**, add **Diverts**, open **Airbase Info & Frequencies**, or pull **Weather Reports**.
  - Organized **Procedures** (departures, arrivals, and approaches) and **Map & Coordinates** into cascading flyout submenus with automatic viewport edge-flipping.
  - Silenced unwanted push notifications triggered by routine map flight-plan role edits.
- **Sortie AAR Workbench & Augmentees**:
  - Unified the After-Action Report (AAR) completion workflow across **Campaign Missions**, **Training Missions**, and **Event Calendar**.
  - Added support for adding last-minute **Augmentee** attendees directly during AAR completion and displaying `AUGMENTEE` badges across sortie rosters and **Service Records**.

## [0.0.21] - 2026-11-28
- **S3 Training — Training Missions & Training Maps**:
  - Added **Training Missions** under **S3 - Training** with List and Calendar layouts, status filters (`Upcoming`, `All`, `Attending`, `Completed`), RSVP and callsign assignment, sortie completion/debriefing, and create/edit/delete controls for authorized staff.
  - Added **Training Maps** under **S3 - Training** with map switcher, sidebar sub-navigation, and full interactive map integration (flight planning, tactical markings, and layer controls).
  - Indexed training missions and training maps in global Omnisearch and connected cross-links across ATC flight plans, Event Calendar, and Training Maps.
- **Deep Links & Shareable Links**:
  - Registered the `gtfo://` custom URL scheme and single-instance handler so opening deep links focuses the running app and routes directly to the target view.
  - Added share link copy buttons across **Campaigns**, **Mission Dossiers**, **Campaign Maps**, **Flight Plans**, **Training Missions**, **Training Maps**, **Event Calendar**, **Qualifications Zone**, and **ATC**.
- **Navigation History**:
  - Added Back and Forward history buttons in the top bar along with mouse side-button (`Back` / `Forward`) and keyboard (`Alt+Left` / `Alt+Right`) navigation shortcuts.
- **Home Spotlight, Sidebar & Map Polish**:
  - Upgraded the **Home** hero spotlight banner with smooth 20-second crossfade transitions, subtle edge scrims, a cleaner header without the overlaid grade card, and a fullscreen **Spotlight Lightbox** with keyboard navigation.
  - Refined collapsed and expanded **Sidebar** header alignment and added a dedicated expand toggle when collapsed.
  - Fixed right-clicking on the map to convert coordinates so the converter pin drops immediately.
- **Dev Permissions Simulator**:
  - Added training sortie permission overrides (`Create`, `Edit`, `Delete`, `Complete`) to the developer permissions dropdown and presets across **Training Missions** and **Event Calendar**.

## [0.0.20] - 2026-11-28
- **Application Updates & Release Notes**:
  - Rendered update release notes as formatted Markdown (including headings, bold, inline code, and nested bullet lists) in both the **Application Update** modal and **Settings > Updates**, and formatted the published timestamp cleanly.
  - Added a paginated, scrollable **Release Changelog** viewer under **Settings > Updates** parsed directly from `CHANGELOG.md` with `Installed` / `Latest` version badges and per-page **Expand All / Collapse All** controls.
  - Consolidated release notes onto `CHANGELOG.md` as the single source of truth (removing redundant `RELEASE_NOTES.md` and updating `scripts/generate-updater-json.js` to extract full per-version sections cleanly).
- **Background Update Checks While Minimized**:
  - Added a native Rust 60-second Tokio background heartbeat (`background-heartbeat`) and tray `window-restored` event so background update and portal checks continue reliably when minimized or hidden to the system tray (avoiding WebView2 timer throttling).
  - Stabilized the background sync scheduler in `AppContext` with refs, overlapping-check guards, `visibilitychange` / `focus` resume checks, and a 10-minute app update check cadence.
- **System Settings Layout**:
  - Aligned the **System Settings** page container width (`max-w-[2400px]`) with the rest of the application views.

## [0.0.19] - 2026-11-28
- **Task Force Roster & Chain of Command**:
  - Added a hierarchical **Leadership** tab (now the default roster view) displaying the **Task Force Council** (**Senior Directors** and **Directors**, including vacant seat cards) flowing into **Squadron Leadership** (**CO**, **XO**, and **Flight Leaders**), with full airframe names and consistent card alignment.
  - Updated the **Full Roster** and **Squadron Roster** views to sort and present personnel in a tiered **Chain of Command** layout (**CO** → **XO** → **Staff** [`FL`, `FI`, Specialists, and administrative billets] → **Flight Personnel** ordered by grade and seniority) with org-chart connectors, color-coded billet badges, and a **Squadron Chain-of-Command** header banner.
  - Updated the **Task Force Roster** sidebar entry with a cleaner icon and removed the `CORE` pill.
- **Pilot Dossier — Airframes & Overview**:
  - Renamed **Qualified Airframes** to **Airframes**, displaying both **Qualified** and **In Training** aircraft in dedicated sections with a 4-card readiness strip.
  - Added the ability to add and remove **In Training** airframes directly from the dossier (backed by the portal training airframes API).
  - Fixed the Dossier Overview Squadron Assignment card to show the member's **primary airframe** instead of the squadron's first assigned airframe.
  - Cleaned up navigation wording (**Hangar** → **Liveries** / **View Airframes**) and streamlined header copy across **Home**, **Awards**, and **Service Record**.
- **Qualifications Zone**:
  - Removed local-only self-checkable syllabus hop checkboxes, `COMPLETED`/`PENDING` hop pills, and fake self-paced progress bars from the **Qualifications Zone**, **Training Queue** home widget, and **Settings**, replacing them with read-only syllabus cards and real portal-driven `ISSUED` status and XP/hop metadata.
- **UI & Updater Polish**:
  - Portaled modal backdrops across **Event Calendar**, **Squadrons**, **Task Force Roster**, **Airframes**, and **App Update** modals to `document.body` to eliminate top-bar backdrop gaps.
  - Fixed clicking **Open** on an app update notification so it triggers an update check and displays clear checking/up-to-date states in the update modal.

## [0.0.18] - 2026-11-28
- **Air Traffic Control (ATC) & Flight Plans**:
  - Added an **"Open the plan on the map"** button in the flight plan dossier header to navigate directly to the plan's Campaign Map, open the Flight Planner drawer, and focus the route.
  - Added filtering (**Active**, **24H**, **7D**, **All**) and sorting (**Newest first**, **Oldest first**, **By launch time**, **By callsign**) for ATC Filed Plans, persisted across sessions.
  - Scoped **Active** filed plans to **Active** and **Open** missions while automatically hiding plans tied to sorties with an AAR, with a header summary badge and one-click "Show all" control for older plans.
  - Replaced the `PRIV` text badge with **Private (lock)** and **Public (globe)** icons with hover tooltips.
- **System Settings — Map & Flight Path Preferences**:
  - Added a dedicated **Map** tab under System Settings and relocated **Flight Path Settings** (**Leg Doghouses** and **Route Ticks**) there so preferences persist across sessions (automatically migrating existing local preferences and adding a **Map Settings…** shortcut in the map right-click menu).
  - Added a persistent **Default Unit of Measure (`NM` or `KM`)** setting for the Campaign Map, plus a **Reset Map Defaults** button.
- **Event Calendar & RSVP**:
  - Refined RSVP eligibility and support role qualification checks using portal `rsvp_options`, improved default slot selection, and updated the RSVP flow.

## [0.0.17] - 2026-11-25
- **Typography & Readability**:
  - Replaced `Inter`, `Lexend`, and `JetBrains Mono` with `Barlow Semi Condensed` (headings/display), `IBM Plex Sans` (UI/body), and `IBM Plex Mono` (telemetry, coordinates, and technical data) across the app and PDF kneeboard generator.
  - Bumped unreadable sub-12px micro-text across views, components, modals, tactical map drawers, and Leaflet popups while preserving compact fixed-pixel map pin markers.
  - Removed unnecessary monospace styling from buttons, tabs, form labels, status badges, and prose while retaining monospace and tabular numerals for operational flight data.

## [0.0.16] - 2026-11-20
- **Build/Release**:
  - Inject CARTO_KEY into CI builds (fixes map API-key overlay).
  - Release now ships the installer only (no portable exe).

## [0.0.15] - 2026-11-20
- **S2 Operations - Campaign Map**:
  - Added flight planning tool.
  - Added threats & assets (Support Assets & Threats (Enemy IRs)) to the map.
  - Added coordinate converter.
- **General App Changes**:
  - Overall Style changes for screen widths.

## [0.0.14] - 2026-11-20
- **S2 Operations - Campaign Map**:
  - Added flight planning tool.
  - Added threats & assets (Support Assets & Threats (Enemy IRs)) to the map.
  - Added coordinate converter.
- **General App Changes**:
  - Overall Style changes for screen widths.

## [0.0.13] - 2026-11-18

### Added
- **S2 Operations — Campaigns & Theater Command (`CampaignsView`)**:
  - Active-only campaign hub with live updating breadcrumbs (`S2 - Operations > Campaigns > [Campaign] > [Section]`) and expandable sidebar sub-navigation (`Overview`, `Campaign Lore`, `Missions`, `Intel Reports`, `Airframes`).
  - **Campaign Overview (`CampaignOverviewTab`)**: Full-width campaign briefing container, operational progress tracker, theater resource pools, transaction ledger, pending supply orders manifest, and section quick-jump cards.
  - **Campaign Lore (`CampaignLoreTab`)**: Multi-chapter theater lore reader with paginated chapters, cover imagery, comms intercept audio, and embedded video briefings.
  - **Campaign Missions & Two-Pane Mission Dossier (`CampaignMissionsTab`, `CampaignMissionModal`)**: Active and completed mission grouping, actual objective names, priority/point/resource rewards, SMEAC operational orders, flight & package rosters, frequency ladder, sortie schedule strips, and a full-window portaled dossier modal with soft backdrop blur.
  - **Unified Intelligence & Sortie AAR Feed (`CampaignIntelTab`)**: Aggregated standalone S2 intel dispatches alongside filed Sortie After Action Reports (`AAR & BDA`), Friendly vs. Estimated Enemy Losses, debrief narratives, BDA reconnaissance media galleries, relevance/recency aging window (`Current & Relevant`, `Last 14 Days`, `Full Archive`), pagination (`6 / 12 / 24 / 48` per page), and staged media loading.
  - **Theater Airframes Inventory (`CampaignAirframesTab`)**: Squadron-grouped tracked airframe inventory with airbase breakdowns.
- **Customizable Home Dashboard & Pinned Campaign Widget**:
  - Added modular home dashboard widgets with `PinnedCampaignWidget` and synchronized pin/unpin controls across Home and Campaigns.

### Changed & Fixed
- **Cross-View Sortie & Mission Navigation**:
  - Opening a sortie event from a mission page or Mission Dossier preserves origin context (`calendarReturnContext`) so closing the Event Calendar modal returns directly to the originating mission dossier tab or Missions view, while providing a **Stay on Calendar** option and automatic campaign roster refresh after RSVP updates.
- **UI & Layout Refinements**:
  - Added collapsible sidebar mode (`Sidebar`), updated top-bar telemetry/navigation controls (`TopBar`), fixed mission sortie list indentation, and unified full-viewport lightbox/modal backdrop blur portals.
- **Release Packaging**:
  - Enhanced `scripts/generate-updater-json.js` to fall back to `CHANGELOG.md` release notes automatically when building `latest.json`.

---

## [0.0.12] - 2026-11-04

### Added
- **Training Sortie Completion & AAR Workbench**:
  - Enabled sortie conclusion and attendance recording for instructors and authorized leads (`can_complete`) in `EventCalendarView`.
  - Added an interactive debrief form and attendance checklist (🟢 Present / 🔴 Absent No-Show) with "Mark All Present" and "Mark All Absent" batch controls.
  - Submits completion and debrief notes to the member portal API and triggers Discord AAR publication.
- **Sortie Debrief & Attendance Badges**:
  - Added tailored "Training Debrief & Attendance Record" summary card omitting combat loss metrics.
  - Added dynamic `+100 XP` attendance award badge for training attendees (preserving `+500 XP` for campaign operations).
- **Service Record Integration**:
  - Added support for `'training-sortie'` service records in the member dossier with graduation cap icon and tactical amber styling.

### Fixed
- **Flight Planning & ATC**:
  - Resolved flight planning adjustments and waypoint sync in `AtcView`.
  - Fixed squadron navigation link reference in `SquadronsView`.
- **Calendar RSVP & Callsigns**:
  - Enhanced multi-squadron callsign conflict resolution and attendee roster groupings across campaign and training events.

---

## [0.0.11] - 2026-11-03

### Added
- **Task Force Roster & Personnel**:
  - Integrated S1 Personnel Roster with pilot grades, flight hours, and qualification status.
  - Added squadron rosters and visual ribbon rack layout in pilot dossier.
- **Qualifications LMS**:
  - Integrated S3 Training & Qualifications syllabus catalog in `QualificationsZoneView`.

---

## [0.0.10] - 2026-10-28

### Added
- Tactical flight planner and kneeboard generator.
- Discord Rich Presence integration and DCS liveries asset installer.

