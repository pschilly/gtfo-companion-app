# Multi-Repo Workspace: GTFO Companion App (Primary) + Laravel API

## Architecture & Migration Direction
1. **Primary Root (`E:/4. GTFO/7. Infrastructure/gtfo-companion-app`):** Tauri 2 Windows desktop app (`src/` for the React 19 + TypeScript + Tailwind 4 frontend, `src-tauri/` for Rust commands & OS integration). **All new UI and client-side features belong here.**
2. **Secondary Reference (`@laravel-api` / `E:/4. GTFO/7. Infrastructure/globaltaskforceoverlord`):** Laravel backend transitioning to **API-only**. The legacy Filament member panel (`app/Filament`) is being sunset and its remaining features ported into this app. Read that repo's own `AGENTS.md` and `.ai/rules/` before editing it.

The paths contain spaces, so always quote them in shell commands.

**One frontend, two targets:** the same `src/` build ships as the desktop app and as the web portal at `portal.globaltaskforceoverlord.org` (Cloudflare, `wrangler.jsonc`). Every UI change must work in both.

## Where Things Live
- `src/views/`: pages. `src/components/`: shared UI. `src/context/AppContext.tsx`: global app state and navigation.
- `src/services/`: one file per API domain. `src/types/index.ts`: shared types.
- `src/services/tauriBridge.ts`: wrappers for Rust commands, portal requests, and runtime detection.
- `src/config/constants.ts`: `VITE_*` environment values and their defaults.
- `src-tauri/src/lib.rs`: Tauri commands. `src-tauri/src/srs/`: SRS radio client.
- Laravel side: companion endpoints are under `/api/v1/companion` in `routes/api.php`, with controllers in `app/Http/Controllers/Api/Companion*Controller.php` and tests in `tests/Feature/Companion*Test.php`.

## Migration & Coding Rules
- **Porting Features:** When migrating a feature from `@laravel-api` into Tauri, inspect the existing Filament resource/page, controller, or Blade view there, expose or reuse a clean JSON API endpoint in `routes/api.php`, and build the UI/client logic natively in this app.
- **No New Web UI in Laravel:** Do not build new web views, Filament screens, or session-based web routes in `@laravel-api`; keep all Laravel changes focused on JSON API endpoints, validation, and backend data logic.
- **Portal Requests:** Call the API through a `src/services/` function that uses `sendPortalApiRequest`. It handles desktop and web transport, auth tokens, and expired sessions.
- **Desktop-Only Features:** Guard Rust calls with `isTauriRuntime()` and give the web build a sensible fallback.
- **New Rust Commands:** Register each command in `tauri::generate_handler!` in `lib.rs` and add a typed wrapper in `tauriBridge.ts`.
- **New External Hosts:** Add the host to the CSP in both `src-tauri/tauri.conf.json` (desktop) and `public/_headers` (web).
- **Deep Links:** Keep `src/utils/deepLinks.ts` and Laravel's `CompanionDeepLinkController` allow-list in sync.
- **Database Safety:** Never run `migrate:fresh`, `migrate:reset`, or `db:wipe` in `@laravel-api`. Use `php artisan migrate` only.

## Verification
- Run `npm run build` after editing the frontend (type-checks with `tsc`, then builds). There is no frontend test suite or linter.
- Run `cargo check --manifest-path src-tauri/Cargo.toml` after editing Rust files, and `cargo test --manifest-path src-tauri/Cargo.toml` when changing logic that has tests.
- Run the affected tests with `php artisan test --compact <path>` inside `E:/4. GTFO/7. Infrastructure/globaltaskforceoverlord` when modifying Laravel API endpoints.
- To run the desktop app locally, use `npm run tauri:dev`.

## Releases
- Only bump versions, tag, or push a release when asked.
- Keep the version identical in `package.json`, `src-tauri/Cargo.toml`, and `src-tauri/tauri.conf.json`, and add a `CHANGELOG.md` entry.
- Pushing a `vX.Y.Z` tag publishes the live release. `beta-v*` tags, or `v*` tags containing a hyphen, publish to the beta channel.
