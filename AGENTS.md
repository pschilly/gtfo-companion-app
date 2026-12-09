# Multi-Repo Workspace: GTFO Companion App (Primary) + Laravel API

## Architecture & Migration Direction
1. **Primary Root (`E:/Code/projects/gtfo-companion-app`):** Tauri Windows desktop app (`src/` for frontend UI, `src-tauri/` for Rust commands & OS integration). **All new UI and client-side features belong here.**
2. **Secondary Reference (`@laravel-api` / `E:/Code/globaltaskforceoverlord`):** Laravel backend transitioning to **API-only**. Legacy web views/controllers here are gradually being ported into this Tauri app.

## Migration & Coding Rules
- **Porting Features:** When migrating a feature from `@laravel-api` into Tauri, inspect the existing Laravel controller/Blade view in `E:/Code/globaltaskforceoverlord`, expose or reuse a clean JSON API endpoint in `routes/api.php`, and build the UI/client logic natively in Tauri.
- **No New Web UI in Laravel:** Do not build new web views or session-based web routes in `@laravel-api`; keep all Laravel changes focused on JSON API endpoints, validation, and backend data logic.
- **Verification:**
  - Run `cargo check --manifest-path src-tauri/Cargo.toml` after editing Rust files.
  - Run `php artisan test` inside `E:/Code/globaltaskforceoverlord` when modifying Laravel API endpoints.