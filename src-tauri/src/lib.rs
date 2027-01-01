use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use futures_util::StreamExt;
use rand::Rng;
use serde::{Deserialize, Serialize};
use sha1::Sha1;
use sha2::{Digest, Sha256};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager,
};
use tauri_plugin_deep_link::DeepLinkExt;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

mod srs;

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct PreviewImage {
    pub label: String,
    pub url: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct AssetItem {
    pub id: String,
    pub name: String,
    pub description: String,
    pub category: String,
    #[serde(alias = "aircraft")]
    pub aircraft_or_module: String,
    pub version: String,
    pub author: String,
    #[serde(alias = "thumbnailUrl")]
    pub image_preview_url: String,
    pub preview_gallery: Option<Vec<PreviewImage>>,
    #[serde(alias = "target_folder")]
    pub target_folder: String,
    #[serde(alias = "install_folder_name")]
    pub install_folder_name: String,
    #[serde(alias = "github_repo")]
    pub github_repo: Option<String>,
    #[serde(alias = "github_branch")]
    pub github_branch: Option<String>,
    #[serde(alias = "github_path_prefixes")]
    pub github_path_prefixes: Option<Vec<String>>,
    #[serde(alias = "file_count")]
    pub file_count: Option<u32>,
    #[serde(alias = "required_tier")]
    pub required_tier: String,
    #[serde(alias = "requirement_level")]
    pub requirement_level: Option<String>,
    #[serde(alias = "download_url")]
    pub download_url: String,
    #[serde(alias = "archive_subfolder", alias = "archivePathPrefix", alias = "archive_path_prefix", alias = "zip_subfolder", alias = "zipSubfolder")]
    pub archive_subfolder: Option<String>,
    pub sha256: String,
    #[serde(alias = "file_size_bytes")]
    pub file_size_bytes: u64,
    #[serde(alias = "releasedAt", alias = "released_at")]
    pub updated_at: String,
    pub changelog: Option<Vec<String>>,
    pub tags: Option<Vec<String>>,
    pub featured: Option<bool>,
    #[serde(alias = "is_external", alias = "isExternal")]
    pub is_external: Option<bool>,
    #[serde(alias = "external_url", alias = "externalUrl")]
    pub external_url: Option<String>,
    #[serde(alias = "detection_path", alias = "detectionPath")]
    pub detection_path: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Announcement {
    pub title: String,
    pub message: String,
    #[serde(rename = "type")]
    pub kind: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct AssetManifest {
    pub schema_version: u32,
    pub community_name: String,
    pub manifest_version: String,
    pub generated_at: String,
    pub announcement: Option<Announcement>,
    #[serde(alias = "packages")]
    pub assets: Vec<AssetItem>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InstalledAssetRecord {
    pub asset_id: String,
    pub name: String,
    pub category: String,
    pub aircraft_or_module: String,
    pub installed_version: String,
    pub target_folder: String,
    pub install_folder_name: String,
    pub installed_path: String,
    pub installed_at: String,
    pub sha256: String,
    pub extracted_files: Vec<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DcsPathCandidate {
    pub label: String,
    pub path: String,
    pub exists: bool,
    pub variant: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DcsEnvironmentInfo {
    pub active_saved_games_path: String,
    pub detected_candidates: Vec<DcsPathCandidate>,
    pub saved_games_root: String,
    #[serde(default)]
    pub active_world_root_path: String,
    #[serde(default)]
    pub detected_world_candidates: Vec<DcsPathCandidate>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgressEvent {
    pub asset_id: String,
    pub stage: String,
    pub bytes_downloaded: u64,
    pub total_bytes: u64,
    pub percent: u8,
    pub message: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ManualDownloadResult {
    pub output_path: String,
    pub open_folder_path: String,
    pub file_count: usize,
    pub total_bytes: u64,
    pub saved_as_archive: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct IntegrityResult {
    pub valid: bool,
    pub missing_files: Vec<String>,
    pub modified_files: Vec<String>,
    pub checked_count: usize,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DiscordUserSession {
    pub id: String,
    pub username: String,
    pub global_name: String,
    pub discriminator: String,
    pub avatar_url: Option<String>,
    pub guild_id: String,
    pub is_guild_member: bool,
    pub role_ids: Vec<String>,
    pub tier: String,
    pub access_token: Option<String>,
    pub server_nickname: Option<String>,
    pub authenticated_at: String,
}

const PORTAL_KEYRING_SERVICE: &str = "org.globaltaskforceoverlord.companion";
const PORTAL_KEYRING_ACCOUNT: &str = "portal_sanctum_token";

static PORTAL_TOKEN_CACHE: OnceLock<Mutex<Option<Option<String>>>> = OnceLock::new();

fn portal_token_cache() -> &'static Mutex<Option<Option<String>>> {
    PORTAL_TOKEN_CACHE.get_or_init(|| Mutex::new(None))
}

fn keyring_entry() -> Result<keyring::Entry, String> {
    keyring::Entry::new(PORTAL_KEYRING_SERVICE, PORTAL_KEYRING_ACCOUNT)
        .map_err(|e| format!("Failed to initialize Windows Credential Manager entry: {}", e))
}

fn get_stored_portal_token() -> Option<String> {
    if let Ok(guard) = portal_token_cache().lock() {
        if let Some(cached) = guard.as_ref() {
            return cached.clone();
        }
    }

    let (loaded, should_cache) = match keyring_entry() {
        Ok(entry) => match entry.get_password() {
            Ok(secret) => {
                let trimmed = secret.trim().to_string();
                if trimmed.is_empty() {
                    (None, true)
                } else {
                    (Some(trimmed), true)
                }
            }
            Err(keyring::Error::NoEntry) => (None, true),
            Err(_) => (None, false),
        },
        Err(_) => (None, false),
    };

    if should_cache {
        if let Ok(mut guard) = portal_token_cache().lock() {
            *guard = Some(loaded.clone());
        }
    }

    loaded
}

fn set_stored_portal_token(token: &str) -> Result<(), String> {
    let trimmed = token.trim();
    if trimmed.is_empty() {
        return Err("Portal token cannot be empty.".to_string());
    }

    let entry = keyring_entry()?;
    entry
        .set_password(trimmed)
        .map_err(|e| format!("Failed to store portal token in Windows Credential Manager: {}", e))?;

    if let Ok(mut guard) = portal_token_cache().lock() {
        *guard = Some(Some(trimmed.to_string()));
    }

    Ok(())
}

fn clear_stored_portal_token() -> Result<(), String> {
    if let Ok(entry) = keyring_entry() {
        match entry.delete_credential() {
            Ok(_) | Err(keyring::Error::NoEntry) => {}
            Err(e) => {
                return Err(format!(
                    "Failed to remove portal token from Windows Credential Manager: {}",
                    e
                ));
            }
        }
    }

    if let Ok(mut guard) = portal_token_cache().lock() {
        *guard = Some(None);
    }

    Ok(())
}

fn resolve_effective_bearer_token_with_store(
    stored_token: Option<String>,
    explicit_token: Option<String>,
) -> Option<String> {
    if let Some(stored) = stored_token {
        let trimmed = stored.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }

    explicit_token.and_then(|t| {
        let trimmed = t.trim().to_string();
        if trimmed.is_empty() {
            None
        } else {
            Some(trimmed)
        }
    })
}

fn resolve_effective_bearer_token(explicit_token: Option<String>) -> Option<String> {
    resolve_effective_bearer_token_with_store(get_stored_portal_token(), explicit_token)
}

fn is_trusted_portal_auth_url(raw_url: &str) -> bool {
    let Ok(parsed) = reqwest::Url::parse(raw_url.trim()) else {
        return false;
    };
    let scheme = parsed.scheme();
    let Some(host) = parsed.host_str().map(|h| h.to_ascii_lowercase()) else {
        return false;
    };

    if scheme == "https"
        && (host == "globaltaskforceoverlord.org" || host.ends_with(".globaltaskforceoverlord.org"))
    {
        return true;
    }

    #[cfg(debug_assertions)]
    if (scheme == "https" || scheme == "http")
        && (host == "localhost" || host == "127.0.0.1" || host.ends_with(".test"))
    {
        return true;
    }

    false
}

fn resolve_bearer_token_for_url(url: &str, explicit_token: Option<String>) -> Option<String> {
    if !is_trusted_portal_auth_url(url) {
        return None;
    }
    resolve_effective_bearer_token(explicit_token)
}

fn validate_safe_single_segment(name: &str, field: &str) -> Result<String, String> {
    let trimmed = name.trim();
    if trimmed.is_empty() || trimmed == "." || trimmed == ".." {
        return Err(format!("Invalid {}: must be a non-empty file or folder name.", field));
    }
    if trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.contains(':')
        || trimmed.chars().any(|c| c.is_control())
    {
        return Err(format!(
            "Invalid {}: path separators, drive letters, and control characters are forbidden.",
            field
        ));
    }
    let stem = trimmed
        .split('.')
        .next()
        .unwrap_or(trimmed)
        .to_ascii_uppercase();
    if matches!(
        stem.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err(format!("Invalid {}: reserved Windows device name.", field));
    }
    Ok(trimmed.to_string())
}

fn validate_safe_relative_subpath(rel: &str, field: &str) -> Result<PathBuf, String> {
    let trimmed = rel.trim().trim_matches(|c| c == '/' || c == '\\');
    let mut out = PathBuf::new();
    for segment in trimmed.split(|c| c == '/' || c == '\\') {
        if segment.is_empty() {
            continue;
        }
        let safe = validate_safe_single_segment(segment, field)?;
        out.push(safe);
    }
    if out.as_os_str().is_empty() {
        return Err(format!("Invalid {}: relative path cannot be empty.", field));
    }
    Ok(out)
}

fn validate_github_repo(repo: &str) -> Result<String, String> {
    let trimmed = repo.trim();
    let mut parts = trimmed.split('/');
    let owner = parts.next().unwrap_or("");
    let name = parts.next().unwrap_or("");
    if parts.next().is_some() || owner.is_empty() || name.is_empty() {
        return Err(format!("Invalid GitHub repo identifier: {}", repo));
    }
    let is_valid = |s: &str| {
        s != "."
            && s != ".."
            && s.chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
    };
    if !is_valid(owner) || !is_valid(name) {
        return Err(format!("Invalid GitHub repo identifier: {}", repo));
    }
    Ok(trimmed.to_string())
}

fn validate_github_branch(branch: &str) -> Result<String, String> {
    let trimmed = branch.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('?')
        || trimmed.contains('#')
        || trimmed.contains('\\')
        || trimmed.chars().any(|c| c.is_whitespace() || c.is_control())
    {
        return Err(format!("Invalid GitHub branch name: {}", branch));
    }
    Ok(trimmed.to_string())
}

fn is_unc_path(raw: &str) -> bool {
    let trimmed = raw.trim();
    trimmed.starts_with("\\\\") || trimmed.starts_with("//")
}

fn validate_custom_viewer_executable(exe_path: &str) -> Result<String, String> {
    let trimmed = exe_path.trim();
    if trimmed.is_empty() {
        return Err("Viewer executable path is empty.".to_string());
    }
    if is_unc_path(trimmed) {
        return Err("UNC network paths are not permitted for external viewers.".to_string());
    }
    let exe = Path::new(trimmed);
    if exe
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("Parent directory traversal is not permitted in viewer path.".to_string());
    }
    let ext = exe
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if ext != "exe" {
        return Err("Configured external viewer must be a .exe executable.".to_string());
    }
    let file_name = exe
        .file_name()
        .and_then(|n| n.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if matches!(
        file_name.as_str(),
        "cmd.exe"
            | "powershell.exe"
            | "pwsh.exe"
            | "wscript.exe"
            | "cscript.exe"
            | "mshta.exe"
            | "rundll32.exe"
            | "regsvr32.exe"
            | "msiexec.exe"
            | "wsl.exe"
            | "bash.exe"
            | "explorer.exe"
            | "certutil.exe"
            | "bitsadmin.exe"
    ) {
        return Err(format!(
            "Executable '{}' is not permitted as a document viewer.",
            file_name
        ));
    }
    if !exe.is_file() {
        return Err(format!("Configured viewer executable not found: {}", trimmed));
    }
    Ok(trimmed.to_string())
}

fn validate_save_binary_target(target_path: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let trimmed = target_path.trim();
    if trimmed.is_empty() || is_unc_path(trimmed) {
        return Err("Invalid destination path: UNC and empty paths are forbidden.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if !path.is_absolute()
        || path
            .components()
            .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("Destination path must be absolute without '..' traversal.".to_string());
    }
    let lower = trimmed.replace('/', "\\").to_ascii_lowercase();
    for blocked in [
        "\\windows\\",
        "\\program files\\",
        "\\program files (x86)\\",
        "\\start menu\\programs\\startup\\",
    ] {
        if lower.contains(blocked) {
            return Err("Saving files into protected system or startup directories is forbidden.".to_string());
        }
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(
        ext.as_str(),
        "pdf" | "png" | "jpg" | "jpeg" | "webp" | "json" | "dtc" | "txt" | "csv" | "acmi" | "zip"
    ) {
        return Err(format!("Saving files with extension '.{}' is not permitted.", ext));
    }
    if ext == "pdf" && !bytes.starts_with(b"%PDF-") {
        return Err("Refused to save invalid PDF content (missing %PDF- header).".to_string());
    }
    Ok(path)
}

fn validate_open_local_path_target(raw_path: &str) -> Result<PathBuf, String> {
    let trimmed = raw_path.trim();
    if trimmed.is_empty() || is_unc_path(trimmed) {
        return Err("Invalid local path: empty or UNC paths are forbidden.".to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("http://")
        || lower.starts_with("https://")
        || lower.starts_with("file://")
    {
        return Err("URLs must be opened via open_external_url, not open_local_path.".to_string());
    }
    let path = PathBuf::from(trimmed);
    if path
        .components()
        .any(|c| matches!(c, std::path::Component::ParentDir))
    {
        return Err("Path traversal ('..') is forbidden in open_local_path.".to_string());
    }
    if !path.exists() {
        return Err(format!("Path does not exist: {}", trimmed));
    }
    if path.is_dir() {
        return Ok(path);
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    if !matches!(
        ext.as_str(),
        "pdf" | "png" | "jpg" | "jpeg" | "webp" | "txt" | "log" | "json" | "dtc" | "acmi"
    ) {
        return Err(format!(
            "Opening local files with extension '.{}' is not permitted.",
            ext
        ));
    }
    Ok(path)
}

fn normalize_companion_base_url(raw_url: &str) -> String {
    let mut trimmed = raw_url.trim().trim_end_matches('/').to_string();
    if trimmed.to_lowercase().ends_with("/manifest") {
        let new_len = trimmed.len().saturating_sub("/manifest".len());
        trimmed.truncate(new_len);
        trimmed = trimmed.trim_end_matches('/').to_string();
    }

    if trimmed.is_empty() {
        return "https://members.globaltaskforceoverlord.org/api/v1/companion".to_string();
    }

    if trimmed.contains("/api/v1/companion") {
        trimmed
    } else {
        format!("{}/api/v1/companion", trimmed)
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PortalAuthExchangeResult {
    pub has_token: bool,
    pub expires_at: Option<String>,
    pub tier: Option<String>,
    pub role_ids: Vec<String>,
    pub server_nickname: Option<String>,
    pub discord_id: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PortalTokenRefreshResult {
    pub has_token: bool,
    pub expires_at: Option<String>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct PortalTokenStatusResult {
    pub has_token: bool,
}

#[derive(Debug, Deserialize)]
struct GitTreeResponse {
    tree: Vec<GitTreeNode>,
}

#[derive(Debug, Deserialize)]
struct GitTreeNode {
    path: String,
    #[serde(rename = "type")]
    node_type: String,
    sha: String,
    size: Option<u64>,
}

static LEGACY_DATA_MIGRATED: OnceLock<()> = OnceLock::new();

const APP_DATA_DIR_NAME: &str = "org.globaltaskforceoverlord.companion-app";
const LEGACY_APP_DATA_DIR_NAME: &str = "GTFO_Companion_App";

fn move_file_if_dest_missing(src: &Path, dst: &Path) {
    if !src.is_file() || dst.exists() {
        return;
    }

    if let Some(parent) = dst.parent() {
        let _ = fs::create_dir_all(parent);
    }

    if fs::rename(src, dst).is_err() && fs::copy(src, dst).is_ok() {
        let _ = fs::remove_file(src);
    }
}

fn migrate_legacy_app_data_dir(legacy_dir: &Path, target_dir: &Path) {
    if !legacy_dir.is_dir() || legacy_dir == target_dir {
        return;
    }

    let _ = fs::create_dir_all(target_dir);

    for filename in [
        "installed_assets.json",
        "window_preferences.json",
        "cached_manifest.json",
    ] {
        move_file_if_dest_missing(&legacy_dir.join(filename), &target_dir.join(filename));
    }

    let legacy_logs_dir = legacy_dir.join("logs");
    if legacy_logs_dir.is_dir() {
        let target_logs_dir = target_dir.join("logs");
        let _ = fs::create_dir_all(&target_logs_dir);

        if let Ok(entries) = fs::read_dir(&legacy_logs_dir) {
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_file() {
                    if let Some(name) = path.file_name() {
                        move_file_if_dest_missing(&path, &target_logs_dir.join(name));
                    }
                }
            }
        }

        let _ = fs::remove_dir(&legacy_logs_dir);
    }

    if let Ok(entries) = fs::read_dir(legacy_dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() {
                if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
                    if name.ends_with(".tmp.zip") || name.ends_with(".manual.tmp") {
                        let _ = fs::remove_file(&path);
                    }
                }
            }
        }
    }

    let _ = fs::remove_dir(legacy_dir);
}

fn get_app_data_dir() -> PathBuf {
    let app_data_root = std::env::var("LOCALAPPDATA")
        .or_else(|_| std::env::var("APPDATA"))
        .map(PathBuf::from)
        .unwrap_or_else(|_| std::env::temp_dir());

    let base_dir = app_data_root.join(APP_DATA_DIR_NAME);
    let _ = fs::create_dir_all(&base_dir);

    LEGACY_DATA_MIGRATED.get_or_init(|| {
        if let Ok(exe_path) = std::env::current_exe() {
            if let Some(exe_dir) = exe_path.parent() {
                let portable_legacy_dir = exe_dir.join("gtfo_portable_data");
                if portable_legacy_dir.is_dir() {
                    for filename in ["installed_assets.json", "window_preferences.json"] {
                        let src = portable_legacy_dir.join(filename);
                        let dst = base_dir.join(filename);
                        if src.is_file() && !dst.exists() {
                            let _ = fs::copy(&src, &dst);
                        }
                    }
                }
            }
        }

        let legacy_app_data_dir = app_data_root.join(LEGACY_APP_DATA_DIR_NAME);
        migrate_legacy_app_data_dir(&legacy_app_data_dir, &base_dir);
    });

    base_dir
}

const CURRENT_LOG_FILE_NAME: &str = "gtfo-app.log";
const MAX_LOG_FILES: usize = 10;

struct AppLoggerState {
    logs_dir: PathBuf,
    current_log_path: PathBuf,
}

static APP_LOGGER: OnceLock<Mutex<AppLoggerState>> = OnceLock::new();

struct ArchivedLogEntry {
    path: PathBuf,
    date: String,
    seq: u32,
}

fn resolve_writable_logs_dir() -> PathBuf {
    let logs_dir = get_app_data_dir().join("logs");
    let _ = fs::create_dir_all(&logs_dir);
    logs_dir
}

fn parse_archived_log_name(file_name: &str) -> Option<(String, u32)> {
    let core = file_name.strip_prefix("gtfo-app-")?.strip_suffix(".log")?;
    let parts: Vec<&str> = core.split('-').collect();
    if parts.len() != 4 {
        return None;
    }
    if parts[0].len() != 4 || parts[1].len() != 2 || parts[2].len() != 2 || parts[3].is_empty() {
        return None;
    }
    if !parts.iter().all(|p| p.chars().all(|c| c.is_ascii_digit())) {
        return None;
    }
    let seq: u32 = parts[3].parse().ok()?;
    if seq == 0 {
        return None;
    }
    Some((format!("{}-{}-{}", parts[0], parts[1], parts[2]), seq))
}

fn list_archived_logs(logs_dir: &Path) -> Vec<ArchivedLogEntry> {
    let mut entries = Vec::new();
    let Ok(read_dir) = fs::read_dir(logs_dir) else {
        return entries;
    };
    for entry in read_dir.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        if let Some(name) = path.file_name().and_then(|n| n.to_str()) {
            if let Some((date, seq)) = parse_archived_log_name(name) {
                entries.push(ArchivedLogEntry { path, date, seq });
            }
        }
    }
    entries
}

fn rotate_and_prune_logs_in_dir(
    logs_dir: &Path,
    archive_date_override: Option<&str>,
    max_total_files: usize,
) -> io::Result<PathBuf> {
    fs::create_dir_all(logs_dir)?;
    let current_path = logs_dir.join(CURRENT_LOG_FILE_NAME);

    if current_path.exists() {
        let meta = fs::metadata(&current_path)?;
        if meta.len() > 0 {
            let archive_date = if let Some(d) = archive_date_override {
                d.to_string()
            } else {
                meta.modified()
                    .ok()
                    .map(|m| {
                        chrono::DateTime::<chrono::Local>::from(m)
                            .format("%Y-%m-%d")
                            .to_string()
                    })
                    .unwrap_or_else(|| chrono::Local::now().format("%Y-%m-%d").to_string())
            };

            let mut same_date: Vec<ArchivedLogEntry> = list_archived_logs(logs_dir)
                .into_iter()
                .filter(|e| e.date == archive_date)
                .collect();
            same_date.sort_by(|a, b| b.seq.cmp(&a.seq));

            for entry in same_date {
                let target_name = format!("gtfo-app-{}-{:02}.log", archive_date, entry.seq + 1);
                let _ = fs::rename(&entry.path, logs_dir.join(target_name));
            }

            let first_archive = logs_dir.join(format!("gtfo-app-{}-01.log", archive_date));
            fs::rename(&current_path, first_archive)?;
        }
    }

    File::create(&current_path)?;

    let mut all_archives = list_archived_logs(logs_dir);
    all_archives.sort_by(|a, b| b.date.cmp(&a.date).then_with(|| a.seq.cmp(&b.seq)));
    let max_archives = max_total_files.saturating_sub(1);
    for old in all_archives.into_iter().skip(max_archives) {
        let _ = fs::remove_file(&old.path);
    }

    Ok(current_path)
}

fn ensure_app_logger() -> &'static Mutex<AppLoggerState> {
    APP_LOGGER.get_or_init(|| {
        let logs_dir = resolve_writable_logs_dir();
        let current_log_path = rotate_and_prune_logs_in_dir(&logs_dir, None, MAX_LOG_FILES)
            .unwrap_or_else(|_| logs_dir.join(CURRENT_LOG_FILE_NAME));
        Mutex::new(AppLoggerState {
            logs_dir,
            current_log_path,
        })
    })
}

fn write_app_log_line(level: &str, source: &str, message: &str) -> Result<(), String> {
    let logger = ensure_app_logger();
    let state = logger.lock().map_err(|_| "Logger lock poisoned".to_string())?;
    let ts = chrono::Local::now().format("%Y-%m-%d %H:%M:%S");
    let lvl = if level.trim().is_empty() {
        "INFO".to_string()
    } else {
        level.trim().to_ascii_uppercase()
    };
    let src = if source.trim().is_empty() {
        "SYSTEM".to_string()
    } else {
        source.trim().to_ascii_uppercase()
    };
    let clean_msg = message.replace(['\r', '\n'], " ");

    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(&state.current_log_path)
        .map_err(|e| format!("Failed to open log file: {}", e))?;

    writeln!(file, "[{}] [{}] [{}] {}", ts, lvl, src, clean_msg)
        .map_err(|e| format!("Failed to write log line: {}", e))
}

fn init_app_logger() {
    let logs_dir_display = {
        let logger = ensure_app_logger();
        logger
            .lock()
            .map(|s| s.logs_dir.display().to_string())
            .unwrap_or_default()
    };
    let _ = write_app_log_line(
        "INFO",
        "SYSTEM",
        &format!(
            "=== GTFO Companion App v{} started (logs: {}) ===",
            env!("CARGO_PKG_VERSION"),
            logs_dir_display
        ),
    );
}

static INSTALLED_ASSETS_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

const MAX_ZIP_ENTRY_BYTES: u64 = 2 * 1024 * 1024 * 1024; // 2 GiB per file
const MAX_ZIP_TOTAL_BYTES: u64 = 8 * 1024 * 1024 * 1024; // 8 GiB total archive

fn installed_assets_lock() -> &'static Mutex<()> {
    INSTALLED_ASSETS_LOCK.get_or_init(|| Mutex::new(()))
}

fn verify_archive_checksum(expected_raw: &str, sha256_hex: &str, sha1_hex: &str) -> Result<(), String> {
    let expected = expected_raw.trim();
    if expected.is_empty() {
        return Ok(());
    }
    if !expected.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(format!(
            "Invalid asset checksum format (non-hex characters in {} char value).",
            expected.len()
        ));
    }
    if expected.len() == 64 {
        if !sha256_hex.eq_ignore_ascii_case(expected) {
            return Err(format!(
                "SHA-256 checksum mismatch! Expected {}, got {}",
                expected, sha256_hex
            ));
        }
        return Ok(());
    }
    if expected.len() == 40 {
        if !sha1_hex.eq_ignore_ascii_case(expected) {
            return Err(format!(
                "SHA-1 checksum mismatch! Expected {}, got {}",
                expected, sha1_hex
            ));
        }
        return Ok(());
    }
    Err(format!(
        "Invalid asset checksum length (expected 64-char SHA-256 or 40-char SHA-1, got {} chars).",
        expected.len()
    ))
}

fn matches_archive_subfolder(path_str: &str, prefix: &str) -> bool {
    if prefix.is_empty() {
        return true;
    }
    let prefix_with_slash = format!("{}/", prefix);
    path_str == prefix || path_str.starts_with(&prefix_with_slash)
}

fn copy_zip_entry_bounded<R: Read, W: Write>(
    reader: R,
    writer: &mut W,
    max_entry_bytes: u64,
    total_written: &mut u64,
    max_total_bytes: u64,
) -> Result<u64, String> {
    let mut limited = reader.take(max_entry_bytes.saturating_add(1));
    let copied = io::copy(&mut limited, writer).map_err(|e| e.to_string())?;
    if copied > max_entry_bytes {
        return Err(format!(
            "Archive entry exceeds safety limit ({} bytes).",
            max_entry_bytes
        ));
    }
    *total_written = total_written.saturating_add(copied);
    if *total_written > max_total_bytes {
        return Err(format!(
            "Archive extraction exceeds total safety limit ({} bytes).",
            max_total_bytes
        ));
    }
    Ok(copied)
}

fn get_installed_state_file() -> PathBuf {
    get_app_data_dir().join("installed_assets.json")
}

fn load_installed_records() -> Vec<InstalledAssetRecord> {
    let _guard = installed_assets_lock().lock().ok();
    let path = get_installed_state_file();
    if let Ok(data) = fs::read_to_string(path) {
        if let Ok(records) = serde_json::from_str::<Vec<InstalledAssetRecord>>(&data) {
            return records;
        }
    }
    Vec::new()
}

fn save_installed_records(records: &[InstalledAssetRecord]) -> Result<(), String> {
    let _guard = installed_assets_lock().lock().ok();
    let path = get_installed_state_file();
    if let Some(parent) = path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    let json = serde_json::to_string_pretty(records).map_err(|e| e.to_string())?;
    let tmp_path = path.with_extension("json.tmp");
    if fs::write(&tmp_path, &json).is_ok() {
        if fs::rename(&tmp_path, &path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    }
    fs::write(path, json).map_err(|e| e.to_string())
}

fn compute_git_blob_sha1(path: &Path, expected_size: u64) -> Option<String> {
    let metadata = fs::metadata(path).ok()?;
    if metadata.len() != expected_size {
        return None;
    }
    let mut file = File::open(path).ok()?;
    let mut hasher = Sha1::new();
    let header = format!("blob {}\0", expected_size);
    hasher.update(header.as_bytes());

    let mut buffer = [0u8; 65536];
    loop {
        let n = file.read(&mut buffer).ok()?;
        if n == 0 {
            break;
        }
        hasher.update(&buffer[..n]);
    }
    Some(hex::encode(hasher.finalize()))
}

#[tauri::command]
fn detect_dcs_paths(
    custom_override: Option<String>,
    custom_world_override: Option<String>,
) -> Result<DcsEnvironmentInfo, String> {
    let user_profile = std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\Users\\Default".into());
    let saved_games_root = PathBuf::from(&user_profile).join("Saved Games");

    let dcs_path = saved_games_root.join("DCS");
    let openbeta_path = saved_games_root.join("DCS.openbeta");

    let dcs_exists = dcs_path.exists();
    let openbeta_exists = openbeta_path.exists();

    let mut candidates = vec![
        DcsPathCandidate {
            label: "DCS (Saved Games)".to_string(),
            path: dcs_path.to_string_lossy().to_string(),
            exists: dcs_exists,
            variant: "release".to_string(),
        },
    ];

    if openbeta_exists {
        candidates.push(DcsPathCandidate {
            label: "DCS.openbeta (Legacy)".to_string(),
            path: openbeta_path.to_string_lossy().to_string(),
            exists: true,
            variant: "openbeta".to_string(),
        });
    }

    let active_path = if let Some(custom) = custom_override {
        if !custom.trim().is_empty() {
            custom
        } else if dcs_exists {
            dcs_path.to_string_lossy().to_string()
        } else if openbeta_exists {
            openbeta_path.to_string_lossy().to_string()
        } else {
            dcs_path.to_string_lossy().to_string()
        }
    } else if dcs_exists {
        dcs_path.to_string_lossy().to_string()
    } else if openbeta_exists {
        openbeta_path.to_string_lossy().to_string()
    } else {
        dcs_path.to_string_lossy().to_string()
    };

    // Detect DCS World Core / Root Installation Directories
    let potential_world_roots = [
        ("C:\\Program Files\\Eagle Dynamics\\DCS World", "DCS World (Standard)", "release"),
        ("C:\\Program Files\\Eagle Dynamics\\DCS World OpenBeta", "DCS World OpenBeta", "openbeta"),
        ("C:\\Program Files (x86)\\Steam\\steamapps\\common\\DCSWorld", "DCS World (Steam)", "release"),
        ("D:\\Program Files\\Eagle Dynamics\\DCS World", "DCS World (D: Program Files)", "release"),
        ("D:\\DCS World", "DCS World (D:\\DCS World)", "release"),
        ("D:\\DCS World OpenBeta", "DCS World OpenBeta (D:)", "openbeta"),
        ("D:\\DCSWorld", "DCS World (D:\\DCSWorld)", "release"),
        ("D:\\SteamLibrary\\steamapps\\common\\DCSWorld", "DCS World (Steam D:)", "release"),
        ("E:\\Program Files\\Eagle Dynamics\\DCS World", "DCS World (E: Program Files)", "release"),
        ("E:\\DCS World", "DCS World (E:\\DCS World)", "release"),
        ("E:\\DCS World OpenBeta", "DCS World OpenBeta (E:)", "openbeta"),
        ("E:\\DCSWorld", "DCS World (E:\\DCSWorld)", "release"),
        ("E:\\SteamLibrary\\steamapps\\common\\DCSWorld", "DCS World (Steam E:)", "release"),
        ("F:\\DCS World", "DCS World (F:\\DCS World)", "release"),
        ("F:\\DCSWorld", "DCS World (F:\\DCSWorld)", "release"),
        ("G:\\DCS World", "DCS World (G:\\DCS World)", "release"),
        ("G:\\DCSWorld", "DCS World (G:\\DCSWorld)", "release"),
    ];

    let mut world_candidates = Vec::new();
    let mut first_existing_world: Option<String> = None;

    for (cand_path, label, variant) in potential_world_roots.iter() {
        let p = PathBuf::from(cand_path);
        let exists = p.exists();
        if exists && first_existing_world.is_none() {
            first_existing_world = Some(cand_path.to_string());
        }
        if exists || cand_path.starts_with("C:\\Program Files") {
            world_candidates.push(DcsPathCandidate {
                label: label.to_string(),
                path: cand_path.to_string(),
                exists,
                variant: variant.to_string(),
            });
        }
    }

    let active_world = if let Some(custom_world) = custom_world_override {
        if !custom_world.trim().is_empty() {
            custom_world
        } else {
            first_existing_world.unwrap_or_else(|| "C:\\Program Files\\Eagle Dynamics\\DCS World".to_string())
        }
    } else {
        first_existing_world.unwrap_or_else(|| "C:\\Program Files\\Eagle Dynamics\\DCS World".to_string())
    };

    Ok(DcsEnvironmentInfo {
        active_saved_games_path: active_path,
        detected_candidates: candidates,
        saved_games_root: saved_games_root.to_string_lossy().to_string(),
        active_world_root_path: active_world,
        detected_world_candidates: world_candidates,
    })
}

fn is_local_dev_portal_url(endpoint_url: &str) -> bool {
    let trimmed = endpoint_url.trim();
    let without_scheme = trimmed
        .strip_prefix("https://")
        .or_else(|| trimmed.strip_prefix("http://"))
        .unwrap_or(trimmed);
    let authority = without_scheme.split('/').next().unwrap_or("");
    let host = authority
        .split(':')
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    host == "localhost" || host == "127.0.0.1" || host.ends_with(".test")
}

fn build_portal_http_client(endpoint_url: &str, timeout_secs: u64) -> Result<reqwest::Client, String> {
    let initial_host = reqwest::Url::parse(endpoint_url.trim())
        .ok()
        .and_then(|u| u.host_str().map(|h| h.to_ascii_lowercase()));

    let redirect_policy = reqwest::redirect::Policy::custom(move |attempt| {
        if attempt.previous().len() >= 5 {
            return attempt.error("Too many redirects");
        }
        let next_host = attempt.url().host_str().map(|h| h.to_ascii_lowercase());
        if initial_host.is_some() && next_host != initial_host {
            return attempt.stop();
        }
        attempt.follow()
    });

    let mut default_headers = reqwest::header::HeaderMap::new();
    default_headers.insert(
        reqwest::header::HeaderName::from_static("x-companion-client"),
        reqwest::header::HeaderValue::from_static("desktop"),
    );
    if let Ok(version_val) = reqwest::header::HeaderValue::from_str(env!("CARGO_PKG_VERSION")) {
        default_headers.insert(
            reqwest::header::HeaderName::from_static("x-companion-version"),
            version_val,
        );
    }
    if let Ok(platform_val) = reqwest::header::HeaderValue::from_str(std::env::consts::OS) {
        default_headers.insert(
            reqwest::header::HeaderName::from_static("x-companion-platform"),
            platform_val,
        );
    }

    let user_agent = format!(
        "GTFO-Companion-App/{} ({})",
        env!("CARGO_PKG_VERSION"),
        std::env::consts::OS
    );

    let builder = reqwest::Client::builder()
        .user_agent(user_agent)
        .default_headers(default_headers)
        .connect_timeout(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(timeout_secs))
        .redirect(redirect_policy);

    #[cfg(debug_assertions)]
    let builder = if is_local_dev_portal_url(endpoint_url) {
        builder.danger_accept_invalid_certs(true)
    } else {
        builder
    };

    #[cfg(not(debug_assertions))]
    let _ = endpoint_url;

    builder.build().map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_remote_manifest(
    manifest_url: String,
    access_token: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = build_portal_http_client(&manifest_url, 10)?;

    let mut req = client
        .get(&manifest_url)
        .header("Accept", "application/json");

    if let Some(token) = resolve_bearer_token_for_url(&manifest_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach manifest URL: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Manifest server returned HTTP {}", resp.status().as_u16()));
    }

    let manifest_json = resp
        .json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid manifest JSON response: {}", e))?;

    let cache_path = get_app_data_dir().join("cached_manifest.json");
    if let Ok(serialized) = serde_json::to_string_pretty(&manifest_json) {
        let _ = fs::write(cache_path, serialized);
    }

    Ok(manifest_json)
}

#[tauri::command]
async fn fetch_remote_member_profile(
    endpoint_url: String,
    access_token: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = build_portal_http_client(&endpoint_url, 10)?;

    let mut req = client
        .get(&endpoint_url)
        .header("Accept", "application/json");

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach member portal endpoint: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Member portal returned HTTP {}", resp.status().as_u16()));
    }

    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid member profile JSON: {}", e))
}

#[tauri::command]
fn get_installed_assets() -> Result<Vec<InstalledAssetRecord>, String> {
    Ok(load_installed_records())
}

fn collect_files_recursively(dir: &Path, out: &mut Vec<String>) {
    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                collect_files_recursively(&p, out);
            } else if p.is_file() {
                out.push(p.to_string_lossy().to_string());
            }
        }
    }
}

/// Scans the user's local DCS Saved Games directory against the manifest to detect
/// liveries and mods that were already installed (via install.bat, PowerShell scripts, or manually).
#[tauri::command]
fn scan_existing_installations(
    dcs_saved_games_path: String,
    assets: Vec<AssetItem>,
) -> Result<Vec<InstalledAssetRecord>, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    if !base_dcs.exists() {
        return Ok(load_installed_records());
    }

    let mut records = load_installed_records();

    // Prune any cached records whose folders were deleted or that are no longer in the live manifest
    records.retain(|rec| {
        let p = Path::new(&rec.installed_path);
        if !p.exists() {
            return false;
        }
        if let Some(matching_asset) = assets.iter().find(|a| a.id == rec.asset_id) {
            if let Some(det_path) = &matching_asset.detection_path {
                if !det_path.trim().is_empty() {
                    let clean_det = det_path.trim_matches(|c| c == '/' || c == '\\').replace('/', "\\");
                    return base_dcs.join(&clean_det).exists();
                }
            }
            if p.to_string_lossy().trim_end_matches(['/', '\\']).eq_ignore_ascii_case(
                base_dcs.to_string_lossy().trim_end_matches(['/', '\\'])
            ) {
                return false;
            }
            true
        } else {
            false
        }
    });

    for asset in assets {
        // Handle external tools with detection_path (e.g. DCS-SRS hook)
        if let Some(det_path) = &asset.detection_path {
            if !det_path.trim().is_empty() {
                let clean_det = det_path.trim_matches(|c| c == '/' || c == '\\').replace('/', "\\");
                let hook_file = base_dcs.join(&clean_det);
                if hook_file.exists() {
                    let installed_path = hook_file.to_string_lossy().to_string();
                    let found_files = vec![installed_path.clone()];
                    if let Some(existing_rec) = records.iter_mut().find(|r| r.asset_id == asset.id) {
                        existing_rec.installed_path = installed_path;
                        existing_rec.extracted_files = found_files;
                        existing_rec.installed_version = asset.version.clone();
                    } else {
                        records.push(InstalledAssetRecord {
                            asset_id: asset.id.clone(),
                            name: asset.name.clone(),
                            category: asset.category.clone(),
                            aircraft_or_module: asset.aircraft_or_module.clone(),
                            installed_version: asset.version.clone(),
                            target_folder: asset.target_folder.clone(),
                            install_folder_name: asset.install_folder_name.clone(),
                            installed_path,
                            installed_at: chrono::Utc::now().to_rfc3339(),
                            sha256: asset.sha256.clone(),
                            extracted_files: found_files,
                        });
                    }
                }
                continue;
            }
        }

        // Avoid checking root Saved Games\DCS when target_folder and install_folder_name are empty
        if asset.target_folder.trim().is_empty()
            && asset.install_folder_name.trim().is_empty()
            && asset.github_path_prefixes.is_none()
        {
            continue;
        }

        let target_rel = asset
            .target_folder
            .trim_matches(|c| c == '/' || c == '\\')
            .replace('/', "\\");
        let check_dir = if asset.install_folder_name.is_empty() {
            base_dcs.join(&target_rel)
        } else {
            base_dcs.join(&target_rel).join(&asset.install_folder_name)
        };

        if !check_dir.exists() {
            continue;
        }

        // For multi-prefix packs (or the full bundle), check that all prefixes exist locally
        if let Some(prefixes) = &asset.github_path_prefixes {
            if asset.install_folder_name.is_empty() {
                // Full bundle: only mark installed if the root Liveries/.gtfo-version exists
                // or if A-10CII, F-16C_50, FA-18C_hornet, and F-14A-135-GR all exist
                let has_bundle_marker = check_dir.join(".gtfo-version").exists();
                let has_core_folders = base_dcs.join("Liveries\\F-16C_50\\507thFS").exists()
                    && base_dcs.join("Liveries\\FA-18C_hornet\\449thTFS").exists()
                    && base_dcs.join("Liveries\\A-10CII\\191st Grey").exists()
                    && base_dcs.join("Liveries\\C-130J-30\\Global Task Force Overlord").exists();
                if !has_bundle_marker && !has_core_folders {
                    continue;
                }
            } else if prefixes.len() > 1 {
                let all_present = prefixes.iter().all(|pref| {
                    let rel = pref.trim_end_matches('/').replace('/', "\\");
                    base_dcs.join(rel).exists()
                });
                if !all_present {
                    continue;
                }
            }
        }

        // Collect existing files inside the asset folder
        let mut found_files = Vec::new();
        if let Some(prefixes) = &asset.github_path_prefixes {
            if prefixes.len() > 1 && !asset.install_folder_name.is_empty() {
                for pref in prefixes {
                    let rel = pref.trim_end_matches('/').replace('/', "\\");
                    collect_files_recursively(&base_dcs.join(rel), &mut found_files);
                }
            } else {
                collect_files_recursively(&check_dir, &mut found_files);
            }
        } else {
            collect_files_recursively(&check_dir, &mut found_files);
        }

        if found_files.is_empty() {
            continue;
        }

        // Read version from .gtfo-version or .gtfo-airfield-lighting-version if present
        let version_file_1 = check_dir.join(".gtfo-version");
        let version_file_2 = check_dir.join(".gtfo-airfield-lighting-version");
        let root_liveries_version = base_dcs.join("Liveries").join(".gtfo-version");

        let detected_version = if let Ok(v) = fs::read_to_string(&version_file_1) {
            v.trim().to_string()
        } else if let Ok(v) = fs::read_to_string(&version_file_2) {
            v.trim().to_string()
        } else if asset.category == "livery" && root_liveries_version.exists() {
            // If installed via install-gtfo-liveries.ps1 which writes Liveries\.gtfo-version
            if let Some(expected_count) = asset.file_count {
                if found_files.len() >= expected_count as usize {
                    asset.version.clone()
                } else {
                    "partial".to_string()
                }
            } else {
                asset.version.clone()
            }
        } else if let Some(expected_count) = asset.file_count {
            if found_files.len() >= expected_count as usize {
                asset.version.clone()
            } else {
                "outdated".to_string()
            }
        } else {
            asset.version.clone()
        };

        if let Some(existing_rec) = records.iter_mut().find(|r| r.asset_id == asset.id) {
            if existing_rec.extracted_files.len() < found_files.len() {
                existing_rec.extracted_files = found_files;
            }
            existing_rec.installed_path = check_dir.to_string_lossy().to_string();
        } else {
            records.push(InstalledAssetRecord {
                asset_id: asset.id.clone(),
                name: asset.name.clone(),
                category: asset.category.clone(),
                aircraft_or_module: asset.aircraft_or_module.clone(),
                installed_version: detected_version,
                target_folder: asset.target_folder.clone(),
                install_folder_name: asset.install_folder_name.clone(),
                installed_path: check_dir.to_string_lossy().to_string(),
                installed_at: chrono::Utc::now().to_rfc3339(),
                sha256: asset.sha256.clone(),
                extracted_files: found_files,
            });
        }
    }

    let _ = save_installed_records(&records);
    Ok(records)
}

#[tauri::command]
async fn install_asset(
    app: AppHandle,
    asset: AssetItem,
    dcs_saved_games_path: String,
    verify_hash: bool,
) -> Result<InstalledAssetRecord, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    let target_rel = validate_safe_relative_subpath(&asset.target_folder, "target_folder")?;
    let destination_dir = if asset.install_folder_name.trim().is_empty() {
        base_dcs.join(&target_rel)
    } else {
        let safe_install_name =
            validate_safe_single_segment(&asset.install_folder_name, "install_folder_name")?;
        base_dcs.join(&target_rel).join(safe_install_name)
    };

    fs::create_dir_all(&destination_dir)
        .map_err(|e| format!("Failed to create destination folder {:?}: {}", destination_dir, e))?;

    let mut extracted_files: Vec<String> = Vec::new();

    if let Some(repo_raw) = &asset.github_repo {
        let repo = validate_github_repo(repo_raw)?;
        let branch = validate_github_branch(
            asset.github_branch.as_deref().unwrap_or("main"),
        )?;
        let prefixes = asset.github_path_prefixes.clone().unwrap_or_default();

        let _ = app.emit(
            "asset-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: "connecting".into(),
                bytes_downloaded: 0,
                total_bytes: asset.file_size_bytes,
                percent: 2,
                message: format!("Querying GitHub tree for {} ({})...", repo, branch),
            },
        );

        let client = reqwest::Client::builder()
            .user_agent("GTFO-Companion-App")
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(300))
            .build()
            .map_err(|e| e.to_string())?;

        let tree_url = format!(
            "https://api.github.com/repos/{}/git/trees/{}?recursive=1",
            validate_github_repo(&repo)?,
            validate_github_branch(&branch)?
        );
        let tree_resp = client
            .get(&tree_url)
            .send()
            .await
            .map_err(|e| format!("Failed to query GitHub tree {}: {}", tree_url, e))?;

        if !tree_resp.status().is_success() {
            return Err(format!(
                "GitHub API returned HTTP {} for {}",
                tree_resp.status(),
                tree_url
            ));
        }

        let tree_data: GitTreeResponse = tree_resp
            .json()
            .await
            .map_err(|e| format!("Failed to parse GitHub tree JSON: {}", e))?;

        let matching_blobs: Vec<GitTreeNode> = tree_data
            .tree
            .into_iter()
            .filter(|node| {
                node.node_type == "blob"
                    && (prefixes.is_empty()
                        || prefixes.iter().any(|pref| node.path.starts_with(pref)))
            })
            .collect();

        if matching_blobs.is_empty() {
            return Err(format!("No matching files found in GitHub repository {}", repo));
        }

        let total_files = matching_blobs.len();
        let mut bytes_processed: u64 = 0;
        let total_bytes: u64 = matching_blobs
            .iter()
            .map(|b| b.size.unwrap_or(0))
            .sum::<u64>()
            .max(1);

        let mut skipped_count = 0usize;
        let mut downloaded_count = 0usize;

        for (idx, blob) in matching_blobs.iter().enumerate() {
            let safe_blob_rel = validate_safe_relative_subpath(&blob.path, "github blob path")?;
            let local_file_path = base_dcs.join(&safe_blob_rel);
            let file_size = blob.size.unwrap_or(0);

            let initial_pct = if total_bytes > 1 {
                (((bytes_processed as f64 / total_bytes as f64) * 95.0).min(95.0) as u8).max(5)
            } else {
                ((((idx + 1) as f64 / total_files as f64) * 95.0).min(95.0) as u8).max(5)
            };
            let short_name = blob.path.split('/').last().unwrap_or(&blob.path);

            let is_up_to_date = if verify_hash && local_file_path.exists() {
                compute_git_blob_sha1(&local_file_path, file_size)
                    .map(|h| h.eq_ignore_ascii_case(&blob.sha))
                    .unwrap_or(false)
            } else {
                false
            };

            if is_up_to_date {
                skipped_count += 1;
                bytes_processed += file_size;
                let skipped_pct = if total_bytes > 1 {
                    (((bytes_processed as f64 / total_bytes as f64) * 95.0).min(95.0) as u8).max(5)
                } else {
                    ((((idx + 1) as f64 / total_files as f64) * 95.0).min(95.0) as u8).max(5)
                };
                extracted_files.push(local_file_path.to_string_lossy().to_string());
                let _ = app.emit(
                    "asset-download-progress",
                    DownloadProgressEvent {
                        asset_id: asset.id.clone(),
                        stage: "verifying".into(),
                        bytes_downloaded: bytes_processed,
                        total_bytes,
                        percent: skipped_pct,
                        message: format!(
                            "[{}/{}] Up-to-date (SHA-1 verified): {}",
                            idx + 1,
                            total_files,
                            short_name
                        ),
                    },
                );
                continue;
            }

            let _ = app.emit(
                "asset-download-progress",
                DownloadProgressEvent {
                    asset_id: asset.id.clone(),
                    stage: "downloading".into(),
                    bytes_downloaded: bytes_processed,
                    total_bytes,
                    percent: initial_pct,
                    message: format!(
                        "[{}/{}] Downloading {} ({:.1} MB)...",
                        idx + 1,
                        total_files,
                        short_name,
                        file_size as f64 / 1_048_576.0
                    ),
                },
            );

            if let Some(parent) = local_file_path.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }

            let encoded_path = blob
                .path
                .split('/')
                .map(|seg| urlencoding::encode(seg).into_owned())
                .collect::<Vec<_>>()
                .join("/");

            let raw_url = format!(
                "https://raw.githubusercontent.com/{}/{}/{}",
                repo, branch, encoded_path
            );

            let file_resp = client
                .get(&raw_url)
                .send()
                .await
                .map_err(|e| format!("Failed downloading {}: {}", short_name, e))?;

            if !file_resp.status().is_success() {
                return Err(format!(
                    "HTTP {} downloading {}",
                    file_resp.status(),
                    raw_url
                ));
            }

            let part_file_path = local_file_path.with_extension("gtfo-part");
            let mut out_file = File::create(&part_file_path)
                .map_err(|e| format!("Failed to create {:?}: {}", part_file_path, e))?;

            let mut file_bytes: u64 = 0;
            let mut last_emit = Instant::now();
            let mut stream = file_resp.bytes_stream();
            while let Some(chunk_res) = stream.next().await {
                let chunk = match chunk_res {
                    Ok(c) => c,
                    Err(e) => {
                        drop(out_file);
                        let _ = fs::remove_file(&part_file_path);
                        return Err(e.to_string());
                    }
                };
                if let Err(e) = out_file.write_all(&chunk) {
                    drop(out_file);
                    let _ = fs::remove_file(&part_file_path);
                    return Err(e.to_string());
                }
                file_bytes += chunk.len() as u64;
                bytes_processed += chunk.len() as u64;

                if last_emit.elapsed() >= Duration::from_millis(120) {
                    let chunk_pct = if total_bytes > 1 {
                        (((bytes_processed as f64 / total_bytes as f64) * 95.0).min(95.0) as u8).max(5)
                    } else {
                        initial_pct
                    };
                    let msg = if file_size > 0 {
                        format!(
                            "[{}/{}] Downloading {} ({:.1} / {:.1} MB)...",
                            idx + 1,
                            total_files,
                            short_name,
                            file_bytes as f64 / 1_048_576.0,
                            file_size as f64 / 1_048_576.0
                        )
                    } else {
                        format!(
                            "[{}/{}] Downloading {} ({:.1} MB)...",
                            idx + 1,
                            total_files,
                            short_name,
                            file_bytes as f64 / 1_048_576.0
                        )
                    };
                    let _ = app.emit(
                        "asset-download-progress",
                        DownloadProgressEvent {
                            asset_id: asset.id.clone(),
                            stage: "downloading".into(),
                            bytes_downloaded: bytes_processed,
                            total_bytes,
                            percent: chunk_pct,
                            message: msg,
                        },
                    );
                    last_emit = Instant::now();
                }
            }
            out_file.flush().map_err(|e| e.to_string())?;
            drop(out_file);

            if verify_hash && blob.sha.len() == 40 && blob.sha.chars().all(|c| c.is_ascii_hexdigit()) {
                let computed = compute_git_blob_sha1(&part_file_path, file_bytes);
                if !computed
                    .as_deref()
                    .map(|h| h.eq_ignore_ascii_case(&blob.sha))
                    .unwrap_or(false)
                {
                    let _ = fs::remove_file(&part_file_path);
                    return Err(format!(
                        "Git blob SHA-1 mismatch for {}! Expected {}",
                        short_name, blob.sha
                    ));
                }
            }

            if fs::rename(&part_file_path, &local_file_path).is_err() {
                let _ = fs::remove_file(&local_file_path);
                fs::rename(&part_file_path, &local_file_path)
                    .map_err(|e| format!("Failed moving {:?} into place: {}", local_file_path, e))?;
            }
            downloaded_count += 1;
            extracted_files.push(local_file_path.to_string_lossy().to_string());
        }

        let version_marker = destination_dir.join(".gtfo-version");
        let _ = fs::write(&version_marker, &asset.version);
        extracted_files.push(version_marker.to_string_lossy().to_string());

        let _ = app.emit(
            "asset-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: "completed".into(),
                bytes_downloaded: total_bytes,
                total_bytes,
                percent: 100,
                message: format!(
                    "Sync complete: {} downloaded, {} already current.",
                    downloaded_count, skipped_count
                ),
            },
        );
    } else {
        let client = reqwest::Client::builder()
            .user_agent("GTFO-Companion-App/1.0 (Windows NT 10.0; Win64; x64)")
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(300))
            .redirect(reqwest::redirect::Policy::limited(10))
            .build()
            .unwrap_or_else(|_| reqwest::Client::new());
        let _ = app.emit(
            "asset-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: "connecting".into(),
                bytes_downloaded: 0,
                total_bytes: asset.file_size_bytes,
                percent: 2,
                message: format!("Connecting to download server for {}...", asset.name),
            },
        );

        let resp = client
            .get(&asset.download_url)
            .send()
            .await
            .map_err(|e| format!("Download request failed: {}", e))?;

        if !resp.status().is_success() {
            return Err(format!("Server returned HTTP {}", resp.status()));
        }

        let total_size = resp.content_length().unwrap_or(asset.file_size_bytes.max(1));
        let temp_zip_path = get_app_data_dir().join(format!("{}.tmp.zip", asset.id));

        let mut file = File::create(&temp_zip_path)
            .map_err(|e| format!("Failed to create temporary archive: {}", e))?;

        let mut downloaded: u64 = 0;
        let mut hasher = Sha256::new();
        let mut sha1_hasher = Sha1::new();
        let mut last_emit = Instant::now();
        let mut last_pct: u8 = 0;
        let mut stream = resp.bytes_stream();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| format!("Download stream error: {}", e))?;
            file.write_all(&chunk)
                .map_err(|e| format!("Disk write error: {}", e))?;
            hasher.update(&chunk);
            sha1_hasher.update(&chunk);
            downloaded += chunk.len() as u64;

            let pct = (((downloaded as f64 / total_size as f64) * 90.0).min(90.0) as u8).max(5);
            if pct != last_pct || last_emit.elapsed() >= Duration::from_millis(120) {
                let msg = if total_size > 1 {
                    format!(
                        "Downloading archive ({:.1} / {:.1} MB)...",
                        downloaded as f64 / 1_048_576.0,
                        total_size as f64 / 1_048_576.0
                    )
                } else {
                    format!(
                        "Downloading archive ({:.1} MB)...",
                        downloaded as f64 / 1_048_576.0
                    )
                };
                let _ = app.emit(
                    "asset-download-progress",
                    DownloadProgressEvent {
                        asset_id: asset.id.clone(),
                        stage: "downloading".into(),
                        bytes_downloaded: downloaded,
                        total_bytes: total_size,
                        percent: pct,
                        message: msg,
                    },
                );
                last_pct = pct;
                last_emit = Instant::now();
            }
        }
        file.flush().map_err(|e| e.to_string())?;
        drop(file);

        let computed_hash = hex::encode(hasher.finalize());
        let computed_sha1 = hex::encode(sha1_hasher.finalize());
        if verify_hash {
            let _ = app.emit(
                "asset-download-progress",
                DownloadProgressEvent {
                    asset_id: asset.id.clone(),
                    stage: "verifying".into(),
                    bytes_downloaded: downloaded,
                    total_bytes: total_size,
                    percent: 91,
                    message: "Verifying archive checksum...".into(),
                },
            );
            if let Err(msg) = verify_archive_checksum(&asset.sha256, &computed_hash, &computed_sha1) {
                let _ = fs::remove_file(&temp_zip_path);
                return Err(msg);
            }
        }

        let mut zip_file = File::open(&temp_zip_path).map_err(|e| e.to_string())?;
        let file_len = zip_file.metadata().map(|m| m.len()).unwrap_or(0);

        if file_len == 0 {
            let _ = fs::remove_file(&temp_zip_path);
            return Err("Downloaded archive is 0 bytes (empty file). Please verify the asset download URL.".to_string());
        }

        // Validate magic header bytes to give pilots actionable error messages
        let mut header = [0u8; 16];
        let bytes_read = zip_file.read(&mut header).unwrap_or(0);
        let _ = zip_file.seek(SeekFrom::Start(0));

        if bytes_read >= 4 && &header[0..4] == b"Rar!" {
            let _ = fs::remove_file(&temp_zip_path);
            return Err("The downloaded file is a RAR archive (.rar), not a ZIP archive. Please repackage the mod as a .zip.".to_string());
        }
        if bytes_read >= 6 && &header[0..6] == b"7z\xbc\xaf\x27\x1c" {
            let _ = fs::remove_file(&temp_zip_path);
            return Err("The downloaded file is a 7-Zip archive (.7z), not a ZIP archive. Please repackage the mod as a .zip.".to_string());
        }
        if bytes_read >= 1 && (header[0] == b'<' || header[0] == b'{') {
            let mut text_buf = vec![0u8; 256];
            let n = zip_file.read(&mut text_buf).unwrap_or(0);
            let snippet = String::from_utf8_lossy(&text_buf[..n]);
            let _ = fs::remove_file(&temp_zip_path);
            return Err(format!(
                "The server returned an HTML/API response instead of a ZIP file (size: {} bytes). Response: {}",
                file_len,
                snippet.trim().replace('\n', " ").chars().take(120).collect::<String>()
            ));
        }

        let mut archive =
            zip::ZipArchive::new(zip_file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;

        let explicit_prefix = asset.archive_subfolder.as_ref().map(|s| {
            s.trim_matches(|c| c == '/' || c == '\\').replace('\\', "/")
        });

        // 1. Detect if the zip archive is OvGME / DCS-Root formatted (direct or 1-level folder wrapped)
        let mut ovgme_strip_prefix: Option<String> = None;
        if explicit_prefix.is_none() {
            let dcs_roots = ["Mods/", "Liveries/", "Scripts/", "Bazar/", "Kneeboard/", "Config/"];
            for i in 0..archive.len() {
                if let Ok(entry) = archive.by_index(i) {
                    let Ok(entry_name) = entry.name() else {
                        continue;
                    };
                    let name = entry_name.replace('\\', "/");
                    // Direct layout: Mods/..., Liveries/..., etc.
                    if dcs_roots.iter().any(|r| name.starts_with(r)) {
                        ovgme_strip_prefix = Some(String::new());
                        break;
                    }
                    // 1-level wrapped layout: <ModNameFolder>/Mods/..., <ModNameFolder>/Liveries/..., etc.
                    for r in &dcs_roots {
                        let search = format!("/{}", r);
                        if let Some(pos) = name.find(&search) {
                            let prefix = &name[..=pos]; // includes the trailing slash
                            if prefix.trim_end_matches('/').chars().filter(|&c| c == '/').count() == 0 {
                                ovgme_strip_prefix = Some(prefix.to_string());
                                break;
                            }
                        }
                    }
                    if ovgme_strip_prefix.is_some() {
                        break;
                    }
                }
            }
        }

        // 2. Extract archive entries
        let total_entries = archive.len();
        let _ = app.emit(
            "asset-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: "extracting".into(),
                bytes_downloaded: downloaded,
                total_bytes: total_size,
                percent: 92,
                message: format!("Extracting {} archive entries...", total_entries),
            },
        );

        let mut total_extracted_bytes: u64 = 0;
        let mut last_extract_emit = Instant::now();
        for i in 0..total_entries {
            let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
            let Some(enclosed_path) = entry.enclosed_name().map(|p| p.to_owned()) else {
                continue;
            };

            let path_str = enclosed_path.to_string_lossy().replace('\\', "/");

            let outpath = if let Some(prefix) = &explicit_prefix {
                if !matches_archive_subfolder(&path_str, prefix) {
                    continue;
                }
                let rel = path_str[prefix.len()..].trim_start_matches('/').to_string();
                if rel.is_empty() {
                    continue;
                }
                destination_dir.join(rel)
            } else if let Some(strip_prefix) = &ovgme_strip_prefix {
                // If the archive has a top-level wrapper folder, strip it
                let dcs_rel_path = if strip_prefix.is_empty() {
                    path_str.clone()
                } else if path_str.starts_with(strip_prefix) {
                    path_str[strip_prefix.len()..].to_string()
                } else {
                    // Skip loose files outside the main mod folder
                    continue;
                };

                let is_dcs_content = dcs_rel_path.starts_with("Mods/")
                    || dcs_rel_path.starts_with("Liveries/")
                    || dcs_rel_path.starts_with("Scripts/")
                    || dcs_rel_path.starts_with("Bazar/")
                    || dcs_rel_path.starts_with("Kneeboard/")
                    || dcs_rel_path.starts_with("Config/");

                if !is_dcs_content {
                    // Skip loose root documentation files so they don't pollute Saved Games root
                    continue;
                }

                base_dcs.join(Path::new(&dcs_rel_path))
            } else {
                destination_dir.join(enclosed_path)
            };

            if entry.name().map_err(|e| e.to_string())?.ends_with('/') {
                fs::create_dir_all(&outpath).map_err(|e| e.to_string())?;
            } else {
                if let Some(parent) = outpath.parent() {
                    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }
                let mut outfile = File::create(&outpath).map_err(|e| e.to_string())?;
                copy_zip_entry_bounded(
                    &mut entry,
                    &mut outfile,
                    MAX_ZIP_ENTRY_BYTES,
                    &mut total_extracted_bytes,
                    MAX_ZIP_TOTAL_BYTES,
                )?;
                extracted_files.push(outpath.to_string_lossy().to_string());
            }

            if last_extract_emit.elapsed() >= Duration::from_millis(120) || i + 1 == total_entries {
                let extract_pct =
                    92 + (((i + 1) as f64 / total_entries.max(1) as f64) * 7.0).min(7.0) as u8;
                let _ = app.emit(
                    "asset-download-progress",
                    DownloadProgressEvent {
                        asset_id: asset.id.clone(),
                        stage: "extracting".into(),
                        bytes_downloaded: downloaded,
                        total_bytes: total_size,
                        percent: extract_pct,
                        message: format!("Extracting files ({}/{})...", i + 1, total_entries),
                    },
                );
                last_extract_emit = Instant::now();
            }
        }

        let _ = fs::remove_file(&temp_zip_path);

        let _ = app.emit(
            "asset-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: "completed".into(),
                bytes_downloaded: total_size,
                total_bytes: total_size,
                percent: 100,
                message: format!(
                    "Installed {} ({} files)",
                    asset.name,
                    extracted_files.len()
                ),
            },
        );
    }

    let actual_installed_path = if !asset.install_folder_name.is_empty() {
        destination_dir.clone()
    } else if let Some(first_file) = extracted_files.iter().find(|f| {
        f.contains("Mods\\aircraft\\") || f.contains("Mods/aircraft/")
            || f.contains("Mods\\tech\\") || f.contains("Mods/tech/")
    }) {
        let p = Path::new(first_file);
        let mut found = p.to_path_buf();
        let mut cursor = p;
        while let Some(parent) = cursor.parent() {
            if parent.ends_with("Mods\\aircraft") || parent.ends_with("Mods/aircraft")
                || parent.ends_with("Mods\\tech") || parent.ends_with("Mods/tech")
            {
                found = parent.join(cursor.file_name().unwrap_or_default());
                break;
            }
            cursor = parent;
        }
        found
    } else {
        destination_dir.clone()
    };

    let record = InstalledAssetRecord {
        asset_id: asset.id.clone(),
        name: asset.name.clone(),
        category: asset.category.clone(),
        aircraft_or_module: asset.aircraft_or_module.clone(),
        installed_version: asset.version.clone(),
        target_folder: asset.target_folder.clone(),
        install_folder_name: asset.install_folder_name.clone(),
        installed_path: actual_installed_path.to_string_lossy().to_string(),
        installed_at: chrono::Utc::now().to_rfc3339(),
        sha256: asset.sha256.clone(),
        extracted_files,
    };

    let mut existing = load_installed_records();
    existing.retain(|r| r.asset_id != asset.id);
    existing.push(record.clone());
    save_installed_records(&existing)?;

    Ok(record)
}

fn sanitize_manual_filename(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        if matches!(ch, '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*') || ch.is_control() {
            out.push('_');
        } else {
            out.push(ch);
        }
    }
    let trimmed = out.trim().trim_matches('.');
    if trimmed.is_empty() {
        "gtfo-asset".to_string()
    } else {
        trimmed.to_string()
    }
}

fn derive_archive_filename(asset: &AssetItem) -> String {
    let url_path = asset
        .download_url
        .split('?')
        .next()
        .unwrap_or("")
        .split('#')
        .next()
        .unwrap_or("");
    let url_ext = url_path
        .rsplit('/')
        .next()
        .and_then(|seg| {
            let lower = seg.to_lowercase();
            if lower.ends_with(".zip") {
                Some(".zip")
            } else if lower.ends_with(".7z") {
                Some(".7z")
            } else if lower.ends_with(".rar") {
                Some(".rar")
            } else {
                None
            }
        })
        .unwrap_or(".zip");

    let base = if !asset.install_folder_name.trim().is_empty() {
        sanitize_manual_filename(&asset.install_folder_name)
    } else {
        sanitize_manual_filename(&asset.name)
    };

    if base.to_lowercase().ends_with(url_ext) {
        base
    } else {
        format!("{}{}", base, url_ext)
    }
}

#[tauri::command]
fn get_default_download_dir() -> String {
    #[cfg(target_os = "windows")]
    {
        let user_profile =
            std::env::var("USERPROFILE").unwrap_or_else(|_| "C:\\Users\\Default".into());
        return PathBuf::from(user_profile)
            .join("Downloads")
            .to_string_lossy()
            .to_string();
    }
    #[cfg(not(target_os = "windows"))]
    {
        let home = std::env::var("HOME").unwrap_or_else(|_| "/tmp".into());
        PathBuf::from(home)
            .join("Downloads")
            .to_string_lossy()
            .to_string()
    }
}

#[cfg(target_os = "windows")]
fn pick_folder_windows(
    initial_path: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;

    #[repr(C)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHCreateItemFromParsingName(
            psz_path: *const u16,
            pbc: *mut c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const FOS_PICKFOLDERS: u32 = 0x0000_0020;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const HRESULT_CANCELLED: i32 = 0x8007_04C7u32 as i32;

    const CLSID_FILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xDC1C_5A9C,
        data2: 0xE88A,
        data3: 0x4DDE,
        data4: [0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7],
    };
    const IID_IFILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xD57C_7288,
        data2: 0xD4AD,
        data3: 0x4768,
        data4: [0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60],
    };
    const IID_ISHELL_ITEM: Guid = Guid {
        data1: 0x4382_6D1E,
        data2: 0xE718,
        data3: 0x42EE,
        data4: [0xBC, 0x55, 0xA1, 0xE2, 0x61, 0xC3, 0x7B, 0xFE],
    };

    std::thread::spawn(move || unsafe {
        let co_hr = CoInitializeEx(
            std::ptr::null_mut(),
            COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE,
        );
        let should_uninit = co_hr >= 0;

        let mut dialog_ptr: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &CLSID_FILE_OPEN_DIALOG,
            std::ptr::null_mut(),
            CLSCTX_INPROC_SERVER,
            &IID_IFILE_OPEN_DIALOG,
            &mut dialog_ptr,
        );
        if hr < 0 || dialog_ptr.is_null() {
            if should_uninit {
                CoUninitialize();
            }
            return Err(format!("Failed to initialize Windows folder picker (0x{:08X}).", hr as u32));
        }

        let vtable = *(dialog_ptr as *const *const *const c_void);
        let release_fn: unsafe extern "system" fn(*mut c_void) -> u32 =
            std::mem::transmute(*vtable.add(2));
        let show_fn: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(3));
        let set_options_fn: unsafe extern "system" fn(*mut c_void, u32) -> i32 =
            std::mem::transmute(*vtable.add(9));
        let get_options_fn: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32 =
            std::mem::transmute(*vtable.add(10));
        let set_folder_fn: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(12));
        let set_title_fn: unsafe extern "system" fn(*mut c_void, *const u16) -> i32 =
            std::mem::transmute(*vtable.add(17));
        let get_result_fn: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(20));

        let mut opts: u32 = 0;
        if get_options_fn(dialog_ptr, &mut opts) >= 0 {
            let _ = set_options_fn(
                dialog_ptr,
                opts | FOS_PICKFOLDERS | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST,
            );
        }

        if let Some(t) = title {
            if !t.trim().is_empty() {
                let wide: Vec<u16> = OsStr::new(t.trim())
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect();
                let _ = set_title_fn(dialog_ptr, wide.as_ptr());
            }
        }

        if let Some(init_dir) = initial_path {
            let trimmed = init_dir.trim();
            if !trimmed.is_empty() && Path::new(trimmed).exists() {
                let wide: Vec<u16> = OsStr::new(trimmed)
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect();
                let mut item_ptr: *mut c_void = std::ptr::null_mut();
                if SHCreateItemFromParsingName(
                    wide.as_ptr(),
                    std::ptr::null_mut(),
                    &IID_ISHELL_ITEM,
                    &mut item_ptr,
                ) >= 0
                    && !item_ptr.is_null()
                {
                    let _ = set_folder_fn(dialog_ptr, item_ptr);
                    let item_vt = *(item_ptr as *const *const *const c_void);
                    let item_release: unsafe extern "system" fn(*mut c_void) -> u32 =
                        std::mem::transmute(*item_vt.add(2));
                    item_release(item_ptr);
                }
            }
        }

        let show_hr = show_fn(dialog_ptr, std::ptr::null_mut());
        let result = if show_hr == HRESULT_CANCELLED {
            Ok(None)
        } else if show_hr < 0 {
            Err(format!("Folder picker failed (0x{:08X}).", show_hr as u32))
        } else {
            let mut result_item: *mut c_void = std::ptr::null_mut();
            let res_hr = get_result_fn(dialog_ptr, &mut result_item);
            if res_hr < 0 || result_item.is_null() {
                Err(format!("Failed to read selected folder (0x{:08X}).", res_hr as u32))
            } else {
                let item_vt = *(result_item as *const *const *const c_void);
                let item_release: unsafe extern "system" fn(*mut c_void) -> u32 =
                    std::mem::transmute(*item_vt.add(2));
                let get_display_name: unsafe extern "system" fn(
                    *mut c_void,
                    u32,
                    *mut *mut u16,
                ) -> i32 = std::mem::transmute(*item_vt.add(5));

                let mut name_ptr: *mut u16 = std::ptr::null_mut();
                let name_hr = get_display_name(result_item, SIGDN_FILESYSPATH, &mut name_ptr);
                item_release(result_item);

                if name_hr >= 0 && !name_ptr.is_null() {
                    let mut len = 0usize;
                    while *name_ptr.add(len) != 0 {
                        len += 1;
                    }
                    let slice = std::slice::from_raw_parts(name_ptr, len);
                    let path_string = String::from_utf16_lossy(slice);
                    CoTaskMemFree(name_ptr as *mut c_void);
                    Ok(Some(path_string))
                } else {
                    Err("Selected item does not have a filesystem path.".to_string())
                }
            }
        };

        release_fn(dialog_ptr);
        if should_uninit {
            CoUninitialize();
        }
        result
    })
    .join()
    .map_err(|_| "Folder picker thread panicked.".to_string())?
}

#[tauri::command]
async fn pick_folder(
    initial_path: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || pick_folder_windows(initial_path, title))
            .await
            .map_err(|e| format!("Folder picker task failed: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (initial_path, title);
        Err("Native folder picker is currently only supported on Windows.".to_string())
    }
}

#[cfg(target_os = "windows")]
fn pick_executable_file_windows(
    initial_path: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    use std::ffi::{c_void, OsStr};
    use std::os::windows::ffi::OsStrExt;

    #[repr(C)]
    struct Guid {
        data1: u32,
        data2: u16,
        data3: u16,
        data4: [u8; 8],
    }

    #[repr(C)]
    struct ComDlgFilterSpec {
        psz_name: *const u16,
        psz_spec: *const u16,
    }

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
        fn CoCreateInstance(
            rclsid: *const Guid,
            p_unk_outer: *mut c_void,
            dw_cls_context: u32,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
        fn CoTaskMemFree(pv: *mut c_void);
    }

    #[link(name = "shell32")]
    extern "system" {
        fn SHCreateItemFromParsingName(
            psz_path: *const u16,
            pbc: *mut c_void,
            riid: *const Guid,
            ppv: *mut *mut c_void,
        ) -> i32;
    }

    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const CLSCTX_INPROC_SERVER: u32 = 0x1;
    const FOS_FORCEFILESYSTEM: u32 = 0x0000_0040;
    const FOS_PATHMUSTEXIST: u32 = 0x0000_0800;
    const FOS_FILEMUSTEXIST: u32 = 0x0000_1000;
    const SIGDN_FILESYSPATH: u32 = 0x8005_8000;
    const HRESULT_CANCELLED: i32 = 0x8007_04C7u32 as i32;

    const CLSID_FILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xDC1C_5A9C,
        data2: 0xE88A,
        data3: 0x4DDE,
        data4: [0xA5, 0xA1, 0x60, 0xF8, 0x2A, 0x20, 0xAE, 0xF7],
    };
    const IID_IFILE_OPEN_DIALOG: Guid = Guid {
        data1: 0xD57C_7288,
        data2: 0xD4AD,
        data3: 0x4768,
        data4: [0xBE, 0x02, 0x9D, 0x96, 0x95, 0x32, 0xD9, 0x60],
    };
    const IID_ISHELL_ITEM: Guid = Guid {
        data1: 0x4382_6D1E,
        data2: 0xE718,
        data3: 0x42EE,
        data4: [0xBC, 0x55, 0xA1, 0xE2, 0x61, 0xC3, 0x7B, 0xFE],
    };

    std::thread::spawn(move || unsafe {
        let co_hr = CoInitializeEx(
            std::ptr::null_mut(),
            COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE,
        );
        let should_uninit = co_hr >= 0;

        let mut dialog_ptr: *mut c_void = std::ptr::null_mut();
        let hr = CoCreateInstance(
            &CLSID_FILE_OPEN_DIALOG,
            std::ptr::null_mut(),
            CLSCTX_INPROC_SERVER,
            &IID_IFILE_OPEN_DIALOG,
            &mut dialog_ptr,
        );
        if hr < 0 || dialog_ptr.is_null() {
            if should_uninit {
                CoUninitialize();
            }
            return Err(format!("Failed to initialize Windows file picker (0x{:08X}).", hr as u32));
        }

        let vtable = *(dialog_ptr as *const *const *const c_void);
        let release_fn: unsafe extern "system" fn(*mut c_void) -> u32 =
            std::mem::transmute(*vtable.add(2));
        let show_fn: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(3));
        let set_file_types_fn: unsafe extern "system" fn(*mut c_void, u32, *const ComDlgFilterSpec) -> i32 =
            std::mem::transmute(*vtable.add(4));
        let set_options_fn: unsafe extern "system" fn(*mut c_void, u32) -> i32 =
            std::mem::transmute(*vtable.add(9));
        let get_options_fn: unsafe extern "system" fn(*mut c_void, *mut u32) -> i32 =
            std::mem::transmute(*vtable.add(10));
        let set_folder_fn: unsafe extern "system" fn(*mut c_void, *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(12));
        let set_title_fn: unsafe extern "system" fn(*mut c_void, *const u16) -> i32 =
            std::mem::transmute(*vtable.add(17));
        let get_result_fn: unsafe extern "system" fn(*mut c_void, *mut *mut c_void) -> i32 =
            std::mem::transmute(*vtable.add(20));

        let mut opts: u32 = 0;
        if get_options_fn(dialog_ptr, &mut opts) >= 0 {
            let _ = set_options_fn(
                dialog_ptr,
                opts | FOS_FORCEFILESYSTEM | FOS_PATHMUSTEXIST | FOS_FILEMUSTEXIST,
            );
        }

        let exe_name: Vec<u16> = OsStr::new("Applications (*.exe)")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let exe_spec: Vec<u16> = OsStr::new("*.exe")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let all_name: Vec<u16> = OsStr::new("All Files (*.*)")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let all_spec: Vec<u16> = OsStr::new("*.*")
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let filters = [
            ComDlgFilterSpec {
                psz_name: exe_name.as_ptr(),
                psz_spec: exe_spec.as_ptr(),
            },
            ComDlgFilterSpec {
                psz_name: all_name.as_ptr(),
                psz_spec: all_spec.as_ptr(),
            },
        ];
        let _ = set_file_types_fn(dialog_ptr, filters.len() as u32, filters.as_ptr());

        if let Some(t) = title {
            if !t.trim().is_empty() {
                let wide: Vec<u16> = OsStr::new(t.trim())
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect();
                let _ = set_title_fn(dialog_ptr, wide.as_ptr());
            }
        }

        let resolved_initial_dir: Option<PathBuf> = initial_path
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .and_then(|s| {
                let p = Path::new(s);
                if p.is_dir() {
                    Some(p.to_path_buf())
                } else if p.is_file() {
                    p.parent().map(Path::to_path_buf)
                } else {
                    None
                }
            })
            .or_else(|| {
                std::env::var_os("ProgramFiles")
                    .map(PathBuf::from)
                    .filter(|p| p.is_dir())
            });

        if let Some(init_dir) = resolved_initial_dir {
            let wide: Vec<u16> = init_dir
                .as_os_str()
                .encode_wide()
                .chain(std::iter::once(0))
                .collect();
            let mut item_ptr: *mut c_void = std::ptr::null_mut();
            if SHCreateItemFromParsingName(
                wide.as_ptr(),
                std::ptr::null_mut(),
                &IID_ISHELL_ITEM,
                &mut item_ptr,
            ) >= 0
                && !item_ptr.is_null()
            {
                let _ = set_folder_fn(dialog_ptr, item_ptr);
                let item_vt = *(item_ptr as *const *const *const c_void);
                let item_release: unsafe extern "system" fn(*mut c_void) -> u32 =
                    std::mem::transmute(*item_vt.add(2));
                item_release(item_ptr);
            }
        }

        let show_hr = show_fn(dialog_ptr, std::ptr::null_mut());
        let result = if show_hr == HRESULT_CANCELLED {
            Ok(None)
        } else if show_hr < 0 {
            Err(format!("File picker failed (0x{:08X}).", show_hr as u32))
        } else {
            let mut result_item: *mut c_void = std::ptr::null_mut();
            let res_hr = get_result_fn(dialog_ptr, &mut result_item);
            if res_hr < 0 || result_item.is_null() {
                Err(format!("Failed to read selected file (0x{:08X}).", res_hr as u32))
            } else {
                let item_vt = *(result_item as *const *const *const c_void);
                let item_release: unsafe extern "system" fn(*mut c_void) -> u32 =
                    std::mem::transmute(*item_vt.add(2));
                let get_display_name: unsafe extern "system" fn(
                    *mut c_void,
                    u32,
                    *mut *mut u16,
                ) -> i32 = std::mem::transmute(*item_vt.add(5));

                let mut name_ptr: *mut u16 = std::ptr::null_mut();
                let name_hr = get_display_name(result_item, SIGDN_FILESYSPATH, &mut name_ptr);
                item_release(result_item);

                if name_hr >= 0 && !name_ptr.is_null() {
                    let mut len = 0usize;
                    while *name_ptr.add(len) != 0 {
                        len += 1;
                    }
                    let slice = std::slice::from_raw_parts(name_ptr, len);
                    let path_string = String::from_utf16_lossy(slice);
                    CoTaskMemFree(name_ptr as *mut c_void);
                    Ok(Some(path_string))
                } else {
                    Err("Selected item does not have a filesystem path.".to_string())
                }
            }
        };

        release_fn(dialog_ptr);
        if should_uninit {
            CoUninitialize();
        }
        result
    })
    .join()
    .map_err(|_| "File picker thread panicked.".to_string())?
}

#[tauri::command]
async fn pick_executable_file(
    initial_path: Option<String>,
    title: Option<String>,
) -> Result<Option<String>, String> {
    #[cfg(target_os = "windows")]
    {
        tokio::task::spawn_blocking(move || pick_executable_file_windows(initial_path, title))
            .await
            .map_err(|e| format!("File picker task failed: {}", e))?
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (initial_path, title);
        Err("Native executable picker is currently only supported on Windows.".to_string())
    }
}

#[tauri::command]
async fn manual_download_asset(
    app: AppHandle,
    asset: AssetItem,
    destination_dir: String,
    extract_archive: bool,
    verify_hash: bool,
) -> Result<ManualDownloadResult, String> {
    let trimmed_dest = destination_dir.trim();
    if trimmed_dest.is_empty() {
        return Err("Please choose a destination folder.".to_string());
    }

    let dest_root = PathBuf::from(trimmed_dest);
    fs::create_dir_all(&dest_root)
        .map_err(|e| format!("Failed to create destination folder {:?}: {}", dest_root, e))?;

    let emit_progress = |stage: &str, bytes_downloaded: u64, total_bytes: u64, percent: u8, message: String| {
        let _ = app.emit(
            "asset-manual-download-progress",
            DownloadProgressEvent {
                asset_id: asset.id.clone(),
                stage: stage.to_string(),
                bytes_downloaded,
                total_bytes,
                percent,
                message,
            },
        );
    };

    if let Some(repo) = &asset.github_repo {
        let branch = asset
            .github_branch
            .clone()
            .unwrap_or_else(|| "main".to_string());
        let prefixes = asset.github_path_prefixes.clone().unwrap_or_default();

        emit_progress(
            "connecting",
            0,
            asset.file_size_bytes,
            2,
            format!("Querying GitHub tree for {} ({})...", repo, branch),
        );

        let client = reqwest::Client::builder()
            .user_agent("GTFO-Companion-App")
            .connect_timeout(Duration::from_secs(15))
            .timeout(Duration::from_secs(300))
            .build()
            .map_err(|e| e.to_string())?;

        let tree_url = format!(
            "https://api.github.com/repos/{}/git/trees/{}?recursive=1",
            validate_github_repo(&repo)?,
            validate_github_branch(&branch)?
        );
        let tree_resp = client
            .get(&tree_url)
            .send()
            .await
            .map_err(|e| format!("Failed to query GitHub tree {}: {}", tree_url, e))?;

        if !tree_resp.status().is_success() {
            return Err(format!(
                "GitHub API returned HTTP {} for {}",
                tree_resp.status(),
                tree_url
            ));
        }

        let tree_data: GitTreeResponse = tree_resp
            .json()
            .await
            .map_err(|e| format!("Failed to parse GitHub tree JSON: {}", e))?;

        let matching_blobs: Vec<GitTreeNode> = tree_data
            .tree
            .into_iter()
            .filter(|node| {
                node.node_type == "blob"
                    && (prefixes.is_empty()
                        || prefixes.iter().any(|pref| node.path.starts_with(pref)))
            })
            .collect();

        if matching_blobs.is_empty() {
            return Err(format!("No matching files found in GitHub repository {}", repo));
        }

        let total_files = matching_blobs.len();
        let mut bytes_processed: u64 = 0;
        let total_bytes: u64 = matching_blobs
            .iter()
            .map(|b| b.size.unwrap_or(0))
            .sum::<u64>()
            .max(1);

        if extract_archive {
            for (idx, blob) in matching_blobs.iter().enumerate() {
                let safe_blob_rel = validate_safe_relative_subpath(&blob.path, "github blob path")?;
                let local_file_path = dest_root.join(&safe_blob_rel);
                let file_size = blob.size.unwrap_or(0);
                let pct = (((idx + 1) as f64 / total_files as f64) * 95.0).min(95.0) as u8;
                let short_name = blob.path.split('/').last().unwrap_or(&blob.path);

                emit_progress(
                    "downloading",
                    bytes_processed,
                    total_bytes,
                    pct.max(5),
                    format!(
                        "[{}/{}] Downloading {} ({:.1} MB)...",
                        idx + 1,
                        total_files,
                        short_name,
                        file_size as f64 / 1_048_576.0
                    ),
                );

                if let Some(parent) = local_file_path.parent() {
                    fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                }

                let encoded_path = blob
                    .path
                    .split('/')
                    .map(|seg| urlencoding::encode(seg).into_owned())
                    .collect::<Vec<_>>()
                    .join("/");

                let raw_url = format!(
                    "https://raw.githubusercontent.com/{}/{}/{}",
                    repo, branch, encoded_path
                );

                let file_resp = client
                    .get(&raw_url)
                    .send()
                    .await
                    .map_err(|e| format!("Failed downloading {}: {}", short_name, e))?;

                if !file_resp.status().is_success() {
                    return Err(format!("HTTP {} downloading {}", file_resp.status(), raw_url));
                }

                let part_file_path = local_file_path.with_extension("gtfo-part");
                let mut out_file = File::create(&part_file_path)
                    .map_err(|e| format!("Failed to create {:?}: {}", part_file_path, e))?;

                let mut file_bytes: u64 = 0;
                let mut stream = file_resp.bytes_stream();
                while let Some(chunk_res) = stream.next().await {
                    let chunk = match chunk_res {
                        Ok(c) => c,
                        Err(e) => {
                            drop(out_file);
                            let _ = fs::remove_file(&part_file_path);
                            return Err(e.to_string());
                        }
                    };
                    if let Err(e) = out_file.write_all(&chunk) {
                        drop(out_file);
                        let _ = fs::remove_file(&part_file_path);
                        return Err(e.to_string());
                    }
                    file_bytes += chunk.len() as u64;
                    bytes_processed += chunk.len() as u64;
                }
                out_file.flush().map_err(|e| e.to_string())?;
                drop(out_file);

                if verify_hash && blob.sha.len() == 40 && blob.sha.chars().all(|c| c.is_ascii_hexdigit()) {
                    let computed = compute_git_blob_sha1(&part_file_path, file_bytes);
                    if !computed
                        .as_deref()
                        .map(|h| h.eq_ignore_ascii_case(&blob.sha))
                        .unwrap_or(false)
                    {
                        let _ = fs::remove_file(&part_file_path);
                        return Err(format!(
                            "Git blob SHA-1 mismatch for {}! Expected {}",
                            short_name, blob.sha
                        ));
                    }
                }

                if fs::rename(&part_file_path, &local_file_path).is_err() {
                    let _ = fs::remove_file(&local_file_path);
                    fs::rename(&part_file_path, &local_file_path)
                        .map_err(|e| format!("Failed moving {:?} into place: {}", local_file_path, e))?;
                }
            }

            let out_str = dest_root.to_string_lossy().to_string();
            emit_progress(
                "completed",
                bytes_processed,
                total_bytes,
                100,
                format!("Downloaded {} file(s) to {}", total_files, out_str),
            );

            return Ok(ManualDownloadResult {
                output_path: out_str.clone(),
                open_folder_path: out_str,
                file_count: total_files,
                total_bytes: bytes_processed,
                saved_as_archive: false,
            });
        } else {
            let zip_name = format!("{}.zip", sanitize_manual_filename(&asset.name));
            let zip_path = dest_root.join(&zip_name);
            let zip_file = File::create(&zip_path)
                .map_err(|e| format!("Failed to create ZIP archive {:?}: {}", zip_path, e))?;
            let mut zip_writer = zip::ZipWriter::new(zip_file);
            let zip_options = zip::write::SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated);

            for (idx, blob) in matching_blobs.iter().enumerate() {
                let file_size = blob.size.unwrap_or(0);
                let pct = (((idx + 1) as f64 / total_files as f64) * 95.0).min(95.0) as u8;
                let short_name = blob.path.split('/').last().unwrap_or(&blob.path);

                emit_progress(
                    "downloading",
                    bytes_processed,
                    total_bytes,
                    pct.max(5),
                    format!(
                        "[{}/{}] Packaging {} ({:.1} MB)...",
                        idx + 1,
                        total_files,
                        short_name,
                        file_size as f64 / 1_048_576.0
                    ),
                );

                let encoded_path = blob
                    .path
                    .split('/')
                    .map(|seg| urlencoding::encode(seg).into_owned())
                    .collect::<Vec<_>>()
                    .join("/");

                let raw_url = format!(
                    "https://raw.githubusercontent.com/{}/{}/{}",
                    repo, branch, encoded_path
                );

                let file_resp = client
                    .get(&raw_url)
                    .send()
                    .await
                    .map_err(|e| format!("Failed downloading {}: {}", short_name, e))?;

                if !file_resp.status().is_success() {
                    return Err(format!("HTTP {} downloading {}", file_resp.status(), raw_url));
                }

                let mut blob_chunks: Vec<Vec<u8>> = Vec::new();
                let mut file_bytes: u64 = 0;
                let mut stream = file_resp.bytes_stream();
                while let Some(chunk_res) = stream.next().await {
                    let chunk = chunk_res.map_err(|e| e.to_string())?;
                    file_bytes += chunk.len() as u64;
                    bytes_processed += chunk.len() as u64;
                    blob_chunks.push(chunk.to_vec());
                }

                if verify_hash && blob.sha.len() == 40 && blob.sha.chars().all(|c| c.is_ascii_hexdigit()) {
                    let mut blob_hasher = Sha1::new();
                    blob_hasher.update(format!("blob {}\0", file_bytes).as_bytes());
                    for c in &blob_chunks {
                        blob_hasher.update(c);
                    }
                    let computed = hex::encode(blob_hasher.finalize());
                    if !computed.eq_ignore_ascii_case(&blob.sha) {
                        drop(zip_writer);
                        let _ = fs::remove_file(&zip_path);
                        return Err(format!(
                            "Git blob SHA-1 mismatch for {}! Expected {}",
                            short_name, blob.sha
                        ));
                    }
                }

                zip_writer
                    .start_file(&blob.path, zip_options)
                    .map_err(|e| format!("Failed adding {} to ZIP: {}", blob.path, e))?;

                for c in &blob_chunks {
                    zip_writer.write_all(c).map_err(|e| e.to_string())?;
                }
            }

            zip_writer
                .finish()
                .map_err(|e| format!("Failed to finalize ZIP archive: {}", e))?;

            let out_str = zip_path.to_string_lossy().to_string();
            let folder_str = dest_root.to_string_lossy().to_string();
            emit_progress(
                "completed",
                bytes_processed,
                total_bytes,
                100,
                format!("Saved ZIP archive ({} files) to {}", total_files, out_str),
            );

            return Ok(ManualDownloadResult {
                output_path: out_str,
                open_folder_path: folder_str,
                file_count: total_files,
                total_bytes: bytes_processed,
                saved_as_archive: true,
            });
        }
    }

    if asset.download_url.trim().is_empty() {
        return Err("This asset does not have a download URL.".to_string());
    }

    emit_progress(
        "connecting",
        0,
        asset.file_size_bytes,
        2,
        "Connecting to download server...".to_string(),
    );

    let client = reqwest::Client::builder()
        .user_agent("GTFO-Companion-App/1.0 (Windows NT 10.0; Win64; x64)")
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .redirect(reqwest::redirect::Policy::limited(10))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());

    let resp = client
        .get(&asset.download_url)
        .send()
        .await
        .map_err(|e| format!("Download request failed: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }

    let total_size = resp.content_length().unwrap_or(asset.file_size_bytes.max(1));
    let temp_zip_path = get_app_data_dir().join(format!("{}.manual.tmp", asset.id));

    let mut file = File::create(&temp_zip_path)
        .map_err(|e| format!("Failed to create temporary archive: {}", e))?;

    let mut downloaded: u64 = 0;
    let mut hasher = Sha256::new();
    let mut sha1_hasher = Sha1::new();
    let mut stream = resp.bytes_stream();

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Download stream error: {}", e))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Disk write error: {}", e))?;
        hasher.update(&chunk);
        sha1_hasher.update(&chunk);
        downloaded += chunk.len() as u64;

        let pct = ((downloaded as f64 / total_size as f64) * 90.0).min(90.0) as u8;
        emit_progress(
            "downloading",
            downloaded,
            total_size,
            pct.max(5),
            format!(
                "Downloading archive ({:.1} MB)...",
                downloaded as f64 / 1_048_576.0
            ),
        );
    }
    file.flush().map_err(|e| e.to_string())?;
    drop(file);

    let computed_hash = hex::encode(hasher.finalize());
    let computed_sha1 = hex::encode(sha1_hasher.finalize());
    if verify_hash {
        if let Err(msg) = verify_archive_checksum(&asset.sha256, &computed_hash, &computed_sha1) {
            let _ = fs::remove_file(&temp_zip_path);
            return Err(msg);
        }
    }

    let mut temp_file = File::open(&temp_zip_path).map_err(|e| e.to_string())?;
    let file_len = temp_file.metadata().map(|m| m.len()).unwrap_or(0);
    if file_len == 0 {
        let _ = fs::remove_file(&temp_zip_path);
        return Err("Downloaded archive is 0 bytes (empty file).".to_string());
    }

    let mut header = [0u8; 16];
    let bytes_read = temp_file.read(&mut header).unwrap_or(0);
    let _ = temp_file.seek(SeekFrom::Start(0));

    if bytes_read >= 1 && (header[0] == b'<' || header[0] == b'{') {
        let mut text_buf = vec![0u8; 256];
        let n = temp_file.read(&mut text_buf).unwrap_or(0);
        let snippet = String::from_utf8_lossy(&text_buf[..n]);
        let _ = fs::remove_file(&temp_zip_path);
        return Err(format!(
            "The server returned an HTML/API response instead of a downloadable archive (size: {} bytes). Response: {}",
            file_len,
            snippet
                .trim()
                .replace('\n', " ")
                .chars()
                .take(120)
                .collect::<String>()
        ));
    }

    if !extract_archive {
        drop(temp_file);
        let archive_name = derive_archive_filename(&asset);
        let final_path = dest_root.join(&archive_name);
        if fs::rename(&temp_zip_path, &final_path).is_err() {
            fs::copy(&temp_zip_path, &final_path)
                .map_err(|e| format!("Failed to save archive to {:?}: {}", final_path, e))?;
            let _ = fs::remove_file(&temp_zip_path);
        }
        let out_str = final_path.to_string_lossy().to_string();
        let folder_str = dest_root.to_string_lossy().to_string();
        emit_progress(
            "completed",
            file_len,
            file_len,
            100,
            format!("Saved archive to {}", out_str),
        );
        return Ok(ManualDownloadResult {
            output_path: out_str,
            open_folder_path: folder_str,
            file_count: 1,
            total_bytes: file_len,
            saved_as_archive: true,
        });
    }

    if bytes_read >= 4 && &header[0..4] == b"Rar!" {
        let _ = fs::remove_file(&temp_zip_path);
        return Err("The downloaded file is a RAR archive (.rar). Choose 'Save as ZIP / Archive' to save it without extracting.".to_string());
    }
    if bytes_read >= 6 && &header[0..6] == b"7z\xbc\xaf\x27\x1c" {
        let _ = fs::remove_file(&temp_zip_path);
        return Err("The downloaded file is a 7-Zip archive (.7z). Choose 'Save as ZIP / Archive' to save it without extracting.".to_string());
    }

    emit_progress(
        "extracting",
        downloaded,
        total_size,
        92,
        "Extracting archive files...".to_string(),
    );

    let mut archive =
        zip::ZipArchive::new(temp_file).map_err(|e| format!("Invalid ZIP archive: {}", e))?;

    let explicit_prefix = asset.archive_subfolder.as_ref().map(|s| {
        s.trim_matches(|c| c == '/' || c == '\\').replace('\\', "/")
    });

    let mut extracted_count: usize = 0;
    let mut total_extracted_bytes: u64 = 0;
    for i in 0..archive.len() {
        let mut entry = archive.by_index(i).map_err(|e| e.to_string())?;
        let Some(enclosed_path) = entry.enclosed_name().map(|p| p.to_owned()) else {
            continue;
        };

        let path_str = enclosed_path.to_string_lossy().replace('\\', "/");
        let outpath = if let Some(prefix) = &explicit_prefix {
            if !matches_archive_subfolder(&path_str, prefix) {
                continue;
            }
            let rel = path_str[prefix.len()..].trim_start_matches('/').to_string();
            if rel.is_empty() {
                continue;
            }
            dest_root.join(rel)
        } else {
            dest_root.join(enclosed_path)
        };

        if entry.name().map_err(|e| e.to_string())?.ends_with('/') {
            fs::create_dir_all(&outpath).map_err(|e| e.to_string())?;
        } else {
            if let Some(parent) = outpath.parent() {
                fs::create_dir_all(parent).map_err(|e| e.to_string())?;
            }
            let mut outfile = File::create(&outpath).map_err(|e| e.to_string())?;
            copy_zip_entry_bounded(
                &mut entry,
                &mut outfile,
                MAX_ZIP_ENTRY_BYTES,
                &mut total_extracted_bytes,
                MAX_ZIP_TOTAL_BYTES,
            )?;
            extracted_count += 1;
        }
    }

    let _ = fs::remove_file(&temp_zip_path);

    let out_str = dest_root.to_string_lossy().to_string();
    emit_progress(
        "completed",
        downloaded,
        total_size,
        100,
        format!("Extracted {} file(s) to {}", extracted_count, out_str),
    );

    Ok(ManualDownloadResult {
        output_path: out_str.clone(),
        open_folder_path: out_str,
        file_count: extracted_count,
        total_bytes: file_len,
        saved_as_archive: false,
    })
}

#[tauri::command]
fn uninstall_asset(
    asset_id: String,
    installed_path: String,
    dcs_saved_games_path: String,
) -> Result<(), String> {
    let base_dcs_raw = if dcs_saved_games_path.trim().is_empty() {
        detect_dcs_paths(None, None)?.active_saved_games_path
    } else {
        dcs_saved_games_path
    };
    let canonical_base = fs::canonicalize(&base_dcs_raw)
        .map_err(|e| format!("Invalid DCS Saved Games path: {}", e))?;

    let mut existing = load_installed_records();
    let Some(rec) = existing.iter().find(|r| r.asset_id == asset_id).cloned() else {
        return Err(format!("Asset '{}' is not registered as installed.", asset_id));
    };

    for f in &rec.extracted_files {
        if let Ok(canon) = fs::canonicalize(f) {
            if canon.starts_with(&canonical_base) && canon != canonical_base && canon.is_file() {
                let _ = fs::remove_file(&canon);
            }
        }
    }

    let target_candidate = if !rec.installed_path.trim().is_empty() {
        PathBuf::from(&rec.installed_path)
    } else {
        PathBuf::from(&installed_path)
    };
    if let Ok(canon_target) = fs::canonicalize(&target_candidate) {
        if canon_target.starts_with(&canonical_base) && canon_target != canonical_base {
            if canon_target.is_file() {
                let _ = fs::remove_file(&canon_target);
            } else if canon_target.is_dir()
                && canon_target
                    .file_name()
                    .and_then(|n| n.to_str())
                    .map(|s| {
                        !s.eq_ignore_ascii_case("Liveries")
                            && !s.eq_ignore_ascii_case("tech")
                            && !s.eq_ignore_ascii_case("aircraft")
                            && !s.eq_ignore_ascii_case("Mods")
                            && !s.eq_ignore_ascii_case("DCS")
                            && !s.eq_ignore_ascii_case("Scripts")
                            && !s.eq_ignore_ascii_case("Hooks")
                    })
                    .unwrap_or(false)
            {
                let _ = fs::remove_dir_all(&canon_target);
            }
        }
    }

    existing.retain(|r| r.asset_id != asset_id);
    save_installed_records(&existing)?;

    Ok(())
}

#[tauri::command]
async fn verify_asset_integrity(
    installed_path: String,
    extracted_files: Vec<String>,
    asset: Option<AssetItem>,
    dcs_saved_games_path: Option<String>,
) -> Result<IntegrityResult, String> {
    let base = Path::new(&installed_path);
    if !base.exists() {
        return Ok(IntegrityResult {
            valid: false,
            missing_files: vec![installed_path],
            modified_files: Vec::new(),
            checked_count: 0,
        });
    }

    if let (Some(asset_item), Some(dcs_root)) = (&asset, &dcs_saved_games_path) {
        if let Some(repo) = &asset_item.github_repo {
            if !repo.trim().is_empty() {
                let branch = asset_item
                    .github_branch
                    .clone()
                    .unwrap_or_else(|| "main".to_string());
                let prefixes = asset_item.github_path_prefixes.clone().unwrap_or_default();
                let tree_url = format!(
                    "https://api.github.com/repos/{}/git/trees/{}?recursive=1",
                    repo, branch
                );

                if let Ok(client) = reqwest::Client::builder()
                    .user_agent("GTFO-Companion-App")
                    .timeout(std::time::Duration::from_secs(10))
                    .build()
                {
                    if let Ok(resp) = client.get(&tree_url).send().await {
                        if resp.status().is_success() {
                            if let Ok(tree_data) = resp.json::<GitTreeResponse>().await {
                                let matching_blobs: Vec<GitTreeNode> = tree_data
                                    .tree
                                    .into_iter()
                                    .filter(|node| {
                                        node.node_type == "blob"
                                            && (prefixes.is_empty()
                                                || prefixes
                                                    .iter()
                                                    .any(|pref| node.path.starts_with(pref)))
                                    })
                                    .collect();

                                if !matching_blobs.is_empty() {
                                    let base_dcs = PathBuf::from(dcs_root);
                                    let mut missing = Vec::new();
                                    let mut modified = Vec::new();
                                    let mut canonical_files = Vec::new();

                                    for blob in &matching_blobs {
                                        let rel_windows = blob.path.replace('/', "\\");
                                        let local_file_path = base_dcs.join(&rel_windows);
                                        canonical_files
                                            .push(local_file_path.to_string_lossy().to_string());

                                        if !local_file_path.exists() {
                                            missing.push(blob.path.clone());
                                        } else {
                                            let expected_size = blob.size.unwrap_or(0);
                                            let matches_sha =
                                                compute_git_blob_sha1(&local_file_path, expected_size)
                                                    .map(|h| h.eq_ignore_ascii_case(&blob.sha))
                                                    .unwrap_or(false);
                                            if !matches_sha {
                                                modified.push(blob.path.clone());
                                            }
                                        }
                                    }

                                    let mut records = load_installed_records();
                                    if let Some(rec) =
                                        records.iter_mut().find(|r| r.asset_id == asset_item.id)
                                    {
                                        rec.extracted_files = canonical_files;
                                        let _ = save_installed_records(&records);
                                    }

                                    return Ok(IntegrityResult {
                                        valid: missing.is_empty() && modified.is_empty(),
                                        missing_files: missing,
                                        modified_files: modified,
                                        checked_count: matching_blobs.len(),
                                    });
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    let mut missing = Vec::new();
    for file_str in &extracted_files {
        if !Path::new(file_str).exists() {
            missing.push(file_str.clone());
        }
    }

    if let Some(asset_item) = &asset {
        if let Some(expected_count) = asset_item.file_count {
            let mut disk_files = Vec::new();
            collect_files_recursively(base, &mut disk_files);
            let actual_count = disk_files
                .iter()
                .filter(|f| {
                    !f.ends_with(".gtfo-version")
                        && !f.ends_with(".gtfo-airfield-lighting-version")
                })
                .count();
            if actual_count < expected_count as usize && missing.is_empty() {
                missing.push(format!(
                    "{} file(s) missing from package directory (found {}, expected {})",
                    expected_count as usize - actual_count,
                    actual_count,
                    expected_count
                ));
            }
        }
    }

    Ok(IntegrityResult {
        valid: missing.is_empty(),
        missing_files: missing,
        modified_files: Vec::new(),
        checked_count: extracted_files.len(),
    })
}

const LIVE_UPDATER_ENDPOINT: &str =
    "https://github.com/pschilly/gtfo-companion-app/releases/latest/download/latest.json";
const BETA_UPDATER_ENDPOINT: &str =
    "https://github.com/pschilly/gtfo-companion-app/releases/download/beta/latest.json";

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ChannelUpdateMetadata {
    rid: tauri::ResourceId,
    current_version: String,
    version: String,
    date_unix: Option<i64>,
    body: Option<String>,
    raw_json: serde_json::Value,
}

/// Checks the updater manifest for the selected release channel (`live` or `beta`).
/// The returned `rid` is stored in the calling webview's resource table, so the JS `Update`
/// class can download and install it. `allow_downgrade` allows cross-channel installs.
#[tauri::command]
async fn check_app_update_for_channel(
    webview: tauri::Webview,
    channel: String,
    allow_downgrade: bool,
) -> Result<Option<ChannelUpdateMetadata>, String> {
    use tauri_plugin_updater::UpdaterExt;

    let endpoint = if channel.eq_ignore_ascii_case("beta") {
        BETA_UPDATER_ENDPOINT
    } else {
        LIVE_UPDATER_ENDPOINT
    };
    let url: tauri::Url = endpoint.parse().map_err(|e| format!("Invalid updater endpoint: {e}"))?;

    let mut builder = webview
        .updater_builder()
        .endpoints(vec![url])
        .map_err(|e| e.to_string())?;
    if allow_downgrade {
        builder = builder.version_comparator(|current, update| update.version != current);
    }

    let update = builder
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;

    Ok(update.map(|update| ChannelUpdateMetadata {
        current_version: update.current_version.clone(),
        version: update.version.clone(),
        date_unix: update.date.map(|d| d.unix_timestamp()),
        body: update.body.clone(),
        raw_json: update.raw_json.clone(),
        rid: webview.resources_table().add(update),
    }))
}

#[tauri::command]
async fn verify_discord_token(
    access_token: String,
    guild_id: String,
    core_role_id: String,
    community_role_id: String,
) -> Result<DiscordUserSession, String> {
    fetch_discord_profile_and_guild(&access_token, &guild_id, &core_role_id, &community_role_id)
        .await
}

async fn fetch_discord_profile_and_guild(
    access_token: &str,
    guild_id: &str,
    core_role_id: &str,
    community_role_id: &str,
) -> Result<DiscordUserSession, String> {
    let client = reqwest::Client::new();

    let user_resp = client
        .get("https://discord.com/api/v10/users/@me")
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| format!("Discord API request failed: {}", e))?;

    if !user_resp.status().is_success() {
        return Err(format!(
            "Discord /users/@me returned HTTP {}",
            user_resp.status()
        ));
    }

    let user_json: serde_json::Value = user_resp.json().await.map_err(|e| e.to_string())?;
    let user_id = user_json["id"].as_str().unwrap_or_default().to_string();
    let username = user_json["username"]
        .as_str()
        .unwrap_or("pilot")
        .to_string();
    let global_name = user_json["global_name"]
        .as_str()
        .unwrap_or(&username)
        .to_string();
    let discriminator = user_json["discriminator"]
        .as_str()
        .unwrap_or("0")
        .to_string();
    let user_avatar_hash = user_json["avatar"]
        .as_str()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    let member_url = format!(
        "https://discord.com/api/v10/users/@me/guilds/{}/member",
        guild_id
    );
    let member_resp = client
        .get(&member_url)
        .bearer_auth(access_token)
        .send()
        .await
        .map_err(|e| format!("Discord guild member query failed: {}", e))?;

    let mut is_guild_member = false;
    let mut role_ids: Vec<String> = Vec::new();
    let mut server_nickname: Option<String> = None;
    let mut guild_avatar_hash: Option<String> = None;

    if member_resp.status().is_success() {
        is_guild_member = true;
        if let Ok(member_json) = member_resp.json::<serde_json::Value>().await {
            if let Some(nick) = member_json["nick"].as_str() {
                if !nick.trim().is_empty() {
                    server_nickname = Some(nick.trim().to_string());
                }
            }
            if let Some(guild_av) = member_json["avatar"].as_str() {
                let trimmed = guild_av.trim();
                if !trimmed.is_empty() {
                    guild_avatar_hash = Some(trimmed.to_string());
                }
            }
            if let Some(arr) = member_json["roles"].as_array() {
                for r in arr {
                    if let Some(s) = r.as_str() {
                        role_ids.push(s.to_string());
                    }
                }
            }
        }
    }

    let avatar_url = if let Some(hash) = user_avatar_hash {
        Some(format!(
            "https://cdn.discordapp.com/avatars/{}/{}.png?size=128",
            user_id, hash
        ))
    } else {
        guild_avatar_hash.map(|guild_hash| {
            format!(
                "https://cdn.discordapp.com/guilds/{}/users/{}/avatars/{}.png?size=128",
                guild_id, user_id, guild_hash
            )
        })
    };

    let has_core_role = role_ids.iter().any(|r| r == core_role_id);
    let has_community_role = role_ids.iter().any(|r| r == community_role_id);

    let tier = if has_core_role {
        "core"
    } else if has_community_role {
        "community"
    } else {
        "guest"
    };

    Ok(DiscordUserSession {
        id: user_id,
        username,
        global_name,
        discriminator,
        avatar_url,
        guild_id: guild_id.to_string(),
        is_guild_member,
        role_ids,
        tier: tier.to_string(),
        access_token: Some(access_token.to_string()),
        server_nickname,
        authenticated_at: chrono::Utc::now().to_rfc3339(),
    })
}

fn escape_html(input: &str) -> String {
    let mut escaped = String::with_capacity(input.len());
    for ch in input.chars() {
        match ch {
            '&' => escaped.push_str("&amp;"),
            '<' => escaped.push_str("&lt;"),
            '>' => escaped.push_str("&gt;"),
            '"' => escaped.push_str("&quot;"),
            '\'' => escaped.push_str("&#39;"),
            _ => escaped.push(ch),
        }
    }
    escaped
}

fn build_oauth_callback_html(success: bool, error_detail: Option<&str>) -> String {
    let state_class = if success { "state-success" } else { "state-error" };
    let badge_text = if success {
        "Clearance Verified"
    } else {
        "Authorization Incomplete"
    };
    let headline = if success {
        "Discord Sign-In Complete"
    } else {
        "Authentication Cancelled"
    };
    let body_copy = if success {
        "Your Discord identity and Global Task Force Overlord role clearance have been securely verified and handed off to the <strong class=\"highlight\">GTFO Companion App</strong>.".to_string()
    } else {
        let detail = error_detail
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Discord authorization was cancelled or did not return an authorization code. Return to the GTFO Companion App to try again.");
        escape_html(detail)
    };
    let handoff_value = if success { "SECURE" } else { "ABORTED" };
    let action_hint = if success {
        "You may now close this browser tab and return to the app."
    } else {
        "Close this tab and restart sign-in from the GTFO Companion App."
    };

    let status_icon_svg = if success {
        r##"<svg class="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
          <path class="check-path" d="m9 12 2 2 4-4"/>
        </svg>"##
    } else {
        r##"<svg class="status-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>
          <path d="M12 9v4"/>
          <path d="M12 17h.01"/>
        </svg>"##
    };

    r##"<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>GTFO Companion App // Auth Complete</title>
  <link rel="icon" type="image/png" href="https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@400;500;600;700&family=IBM+Plex+Sans:wght@400;500;600;700&display=swap" rel="stylesheet" />
  <style>
    *, *::before, *::after {
      box-sizing: border-box;
    }

    :root {
      color-scheme: dark;
      --bg-base: #0c0a09;
      --card-bg: rgba(24, 21, 19, 0.92);
      --card-footer: rgba(12, 10, 9, 0.94);
      --border-stone: rgba(68, 64, 60, 0.75);
      --text-primary: #f5f5f4;
      --text-secondary: #a8a29e;
      --text-muted: #78716c;
      --amber: #f59e0b;
      --amber-light: #fcd34d;
      --emerald: #34d399;
      --emerald-bg: rgba(16, 185, 129, 0.12);
      --emerald-border: rgba(52, 211, 153, 0.35);
      --danger: #f87171;
      --danger-bg: rgba(239, 68, 68, 0.12);
      --danger-border: rgba(248, 113, 113, 0.38);
    }

    html, body {
      margin: 0;
      padding: 0;
      min-height: 100vh;
      background-color: var(--bg-base);
      color: var(--text-primary);
      font-family: 'IBM Plex Sans', 'Segoe UI', system-ui, -apple-system, sans-serif;
      -webkit-font-smoothing: antialiased;
    }

    .page-shell {
      min-height: 100vh;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
      position: relative;
      overflow: hidden;
      background-color: #0c0a09;
      background-image:
        radial-gradient(circle at 85% 10%, rgba(245, 158, 11, 0.11), transparent 42%),
        radial-gradient(circle at 15% 85%, rgba(220, 38, 38, 0.08), transparent 45%),
        url('https://kb.globaltaskforceoverlord.org/_next/static/media/Topo-BG.42bcc957.jpg');
      background-size: cover;
      background-position: center;
      background-attachment: fixed;
    }

    .page-shell::before {
      content: '';
      position: fixed;
      inset: 0;
      background: radial-gradient(circle at center, rgba(12, 10, 9, 0.48) 0%, rgba(12, 10, 9, 0.9) 100%);
      pointer-events: none;
    }

    .ambient-glow {
      position: fixed;
      top: -150px;
      left: 50%;
      transform: translateX(-50%);
      width: 620px;
      height: 300px;
      border-radius: 9999px;
      background: rgba(245, 158, 11, 0.12);
      filter: blur(110px);
      pointer-events: none;
    }

    .card {
      position: relative;
      z-index: 10;
      width: 100%;
      max-width: 460px;
      border-radius: 18px;
      background: var(--card-bg);
      backdrop-filter: blur(18px);
      -webkit-backdrop-filter: blur(18px);
      border: 1px solid var(--border-stone);
      box-shadow: 0 28px 64px -16px rgba(0, 0, 0, 0.85), 0 0 0 1px rgba(255, 255, 255, 0.03) inset;
      overflow: hidden;
      animation: fadeSlideUp 0.38s cubic-bezier(0.16, 1, 0.3, 1) forwards;
    }

    .card-hairline {
      height: 2px;
      width: 100%;
    }

    .state-success .card-hairline {
      background: linear-gradient(90deg, transparent 0%, var(--emerald) 35%, var(--amber) 70%, transparent 100%);
    }

    .state-error .card-hairline {
      background: linear-gradient(90deg, transparent 0%, var(--danger) 40%, var(--amber) 75%, transparent 100%);
    }

    .corner-tick {
      position: absolute;
      width: 10px;
      height: 10px;
      border-color: rgba(245, 158, 11, 0.45);
      border-style: solid;
      pointer-events: none;
    }

    .tick-tl { top: 10px; left: 10px; border-width: 1.5px 0 0 1.5px; border-top-left-radius: 3px; }
    .tick-tr { top: 10px; right: 10px; border-width: 1.5px 1.5px 0 0; border-top-right-radius: 3px; }
    .tick-bl { bottom: 48px; left: 10px; border-width: 0 0 1.5px 1.5px; border-bottom-left-radius: 3px; }
    .tick-br { bottom: 48px; right: 10px; border-width: 0 1.5px 1.5px 0; border-bottom-right-radius: 3px; }

    .brand-header {
      padding: 28px 28px 22px;
      text-align: center;
      border-bottom: 1px solid rgba(41, 37, 36, 0.85);
      background: linear-gradient(180deg, rgba(12, 10, 9, 0.55) 0%, transparent 100%);
    }

    .logo-wrap {
      width: 84px;
      height: 84px;
      margin: 0 auto 14px;
      display: flex;
      align-items: center;
      justify-content: center;
      filter: drop-shadow(0 8px 20px rgba(245, 158, 11, 0.18));
    }

    .logo-wrap img {
      width: 100%;
      height: 100%;
      object-fit: contain;
    }

    .app-title {
      margin: 0;
      font-family: 'Barlow Semi Condensed', 'IBM Plex Sans', sans-serif;
      font-weight: 700;
      font-size: 26px;
      line-height: 1.15;
      letter-spacing: 0.03em;
      background: linear-gradient(90deg, #fde68a 0%, #fbbf24 50%, #fde68a 100%);
      -webkit-background-clip: text;
      background-clip: text;
      color: transparent;
    }

    .org-subtitle {
      margin-top: 5px;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.18em;
      text-transform: uppercase;
      color: #d6d3d1;
    }

    .card-body {
      padding: 24px 28px 26px;
      text-align: center;
    }

    .status-badge {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 12px;
      border-radius: 9999px;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      margin-bottom: 14px;
    }

    .state-success .status-badge {
      color: var(--emerald);
      background: var(--emerald-bg);
      border: 1px solid var(--emerald-border);
    }

    .state-error .status-badge {
      color: var(--danger);
      background: var(--danger-bg);
      border: 1px solid var(--danger-border);
    }

    .status-icon-circle {
      width: 52px;
      height: 52px;
      margin: 0 auto 14px;
      border-radius: 14px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .state-success .status-icon-circle {
      color: var(--emerald);
      background: rgba(16, 185, 129, 0.12);
      border: 1px solid rgba(52, 211, 153, 0.35);
      box-shadow: 0 0 28px rgba(16, 185, 129, 0.15);
    }

    .state-error .status-icon-circle {
      color: var(--danger);
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(248, 113, 113, 0.35);
      box-shadow: 0 0 28px rgba(239, 68, 68, 0.15);
    }

    .status-icon {
      width: 26px;
      height: 26px;
    }

    .check-path {
      stroke-dasharray: 16;
      stroke-dashoffset: 16;
      animation: drawCheck 0.45s 0.2s ease-out forwards;
    }

    .headline {
      margin: 0 0 8px;
      font-family: 'Barlow Semi Condensed', 'IBM Plex Sans', sans-serif;
      font-size: 20px;
      font-weight: 700;
      color: var(--text-primary);
      letter-spacing: 0.02em;
    }

    .message {
      margin: 0 0 18px;
      font-size: 13.5px;
      line-height: 1.6;
      color: var(--text-secondary);
    }

    .highlight {
      color: var(--text-primary);
      font-weight: 600;
    }

    .telemetry-strip {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 18px;
      padding: 10px 12px;
      border-radius: 12px;
      background: rgba(12, 10, 9, 0.72);
      border: 1px solid rgba(41, 37, 36, 0.9);
      font-family: 'IBM Plex Mono', monospace;
      font-size: 11px;
    }

    .telemetry-item {
      display: flex;
      flex-direction: column;
      gap: 2px;
      align-items: center;
    }

    .telemetry-label {
      color: var(--text-muted);
      font-size: 10px;
      letter-spacing: 0.08em;
    }

    .telemetry-value {
      color: #e7e5e4;
      font-weight: 600;
    }

    .state-success .telemetry-value.accent {
      color: var(--emerald);
    }

    .state-error .telemetry-value.accent {
      color: var(--danger);
    }

    .close-btn {
      width: 100%;
      padding: 12px 18px;
      border: none;
      border-radius: 12px;
      background: var(--amber);
      color: #0c0a09;
      font-family: 'Barlow Semi Condensed', 'IBM Plex Sans', sans-serif;
      font-size: 14px;
      font-weight: 700;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      cursor: pointer;
      transition: background-color 0.15s ease, transform 0.1s ease, box-shadow 0.15s ease;
      box-shadow: 0 10px 24px -8px rgba(245, 158, 11, 0.45);
    }

    .close-btn:hover {
      background: #fbbf24;
    }

    .close-btn:active {
      transform: translateY(1px);
    }

    .action-hint {
      margin: 10px 0 0;
      font-size: 12px;
      color: var(--text-muted);
      min-height: 16px;
    }

    .card-footer {
      padding: 13px 24px;
      background: var(--card-footer);
      border-top: 1px solid rgba(41, 37, 36, 0.85);
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-family: 'IBM Plex Mono', monospace;
      font-size: 10.5px;
      letter-spacing: 0.08em;
      color: var(--text-muted);
      text-transform: uppercase;
    }

    @keyframes fadeSlideUp {
      from {
        opacity: 0;
        transform: translateY(12px) scale(0.985);
      }
      to {
        opacity: 1;
        transform: translateY(0) scale(1);
      }
    }

    @keyframes drawCheck {
      to {
        stroke-dashoffset: 0;
      }
    }
  </style>
</head>
<body class="__STATE_CLASS__">
  <div class="page-shell">
    <div class="ambient-glow"></div>

    <main class="card" role="main">
      <div class="card-hairline"></div>
      <span class="corner-tick tick-tl"></span>
      <span class="corner-tick tick-tr"></span>
      <span class="corner-tick tick-bl"></span>
      <span class="corner-tick tick-br"></span>

      <header class="brand-header">
        <div class="logo-wrap">
          <img src="https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png" alt="Global Task Force Overlord" />
        </div>
        <h1 class="app-title">Companion App</h1>
        <div class="org-subtitle">GLOBAL TASK FORCE OVERLORD</div>
      </header>

      <section class="card-body">
        <div class="status-icon-circle">
          __STATUS_ICON__
        </div>

        <div class="status-badge">__STATUS_BADGE__</div>
        <h2 class="headline">__HEADLINE__</h2>
        <p class="message">__BODY_COPY__</p>

        <div class="telemetry-strip">
          <div class="telemetry-item">
            <span class="telemetry-label">PROTOCOL</span>
            <span class="telemetry-value">PKCE S256</span>
          </div>
          <div class="telemetry-item">
            <span class="telemetry-label">HANDOFF</span>
            <span class="telemetry-value accent">__HANDOFF_VALUE__</span>
          </div>
        </div>

        <button id="close-tab-btn" type="button" class="close-btn">Close Browser Tab</button>
        <p id="close-hint" class="action-hint">__ACTION_HINT__</p>
      </section>

      <footer class="card-footer">
        <span>GTFO COMPANION APP</span>
        <span>DISCORD OAUTH2 // PKCE</span>
      </footer>
    </main>
  </div>

  <script>
    (function () {
      try {
        if (window.history && window.history.replaceState) {
          window.history.replaceState({}, document.title, '/callback');
        }
      } catch (_) {}

      var btn = document.getElementById('close-tab-btn');
      var hint = document.getElementById('close-hint');
      if (btn) {
        btn.addEventListener('click', function () {
          window.close();
          window.setTimeout(function () {
            if (!window.closed && hint) {
              hint.textContent = 'Browser security prevented auto-close — please close this tab manually (Ctrl+W).';
            }
          }, 150);
        });
      }
    })();
  </script>
</body>
</html>"##
        .replace("__STATE_CLASS__", state_class)
        .replace("__STATUS_ICON__", status_icon_svg)
        .replace("__STATUS_BADGE__", badge_text)
        .replace("__HEADLINE__", headline)
        .replace("__BODY_COPY__", &body_copy)
        .replace("__HANDOFF_VALUE__", handoff_value)
        .replace("__ACTION_HINT__", action_hint)
}

#[tauri::command]
async fn start_discord_oauth(
    client_id: String,
    guild_id: String,
    core_role_id: String,
    community_role_id: String,
    redirect_port: u16,
) -> Result<DiscordUserSession, String> {
    let mut random_bytes = [0u8; 32];
    rand::rng().fill_bytes(&mut random_bytes);
    let code_verifier = URL_SAFE_NO_PAD.encode(random_bytes);

    let mut hasher = Sha256::new();
    hasher.update(code_verifier.as_bytes());
    let code_challenge = URL_SAFE_NO_PAD.encode(hasher.finalize());

    let mut state_bytes = [0u8; 16];
    rand::rng().fill_bytes(&mut state_bytes);
    let oauth_state = hex::encode(state_bytes);

    let redirect_uri = format!("http://127.0.0.1:{}/callback", redirect_port);
    let encoded_redirect = urlencoding::encode(&redirect_uri);

    let auth_url = format!(
        "https://discord.com/oauth2/authorize?client_id={}&response_type=code&state={}&redirect_uri={}&scope=identify%20guilds%20guilds.members.read&code_challenge={}&code_challenge_method=S256",
        client_id, oauth_state, encoded_redirect, code_challenge
    );

    let bind_addr = format!("127.0.0.1:{}", redirect_port);
    let listener = TcpListener::bind(&bind_addr).await.map_err(|e| {
        format!(
            "Failed to bind local OAuth callback port {}: {}",
            redirect_port, e
        )
    })?;

    open_in_default_app(&auth_url).map_err(|e| format!("Failed to open browser: {}", e))?;

    let deadline = Instant::now() + Duration::from_secs(120);
    let (mut callback_stream, code, returned_state, oauth_error, oauth_error_description) = loop {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return Err("Discord OAuth2 timed out waiting for browser callback.".to_string());
        }

        let (mut stream, _) = tokio::time::timeout(remaining, listener.accept())
            .await
            .map_err(|_| "Discord OAuth2 timed out waiting for browser callback.".to_string())?
            .map_err(|e| e.to_string())?;

        let mut buffer = [0u8; 4096];
        let bytes_read = match tokio::time::timeout(Duration::from_secs(5), stream.read(&mut buffer)).await {
            Ok(Ok(n)) if n > 0 => n,
            _ => continue,
        };
        let request_str = String::from_utf8_lossy(&buffer[..bytes_read]);
        let first_line = request_str.lines().next().unwrap_or("");
        let mut req_parts = first_line.split_whitespace();
        let method = req_parts.next().unwrap_or("");
        let target = req_parts.next().unwrap_or("");

        if method != "GET" || !target.starts_with("/callback") {
            let _ = stream
                .write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")
                .await;
            let _ = stream.flush().await;
            continue;
        }

        let query_str = target.split('?').nth(1).unwrap_or("");
        let mut parsed_code: Option<String> = None;
        let mut parsed_state: Option<String> = None;
        let mut parsed_error: Option<String> = None;
        let mut parsed_error_desc: Option<String> = None;

        for pair in query_str.split('&') {
            if pair.is_empty() {
                continue;
            }
            let mut kv = pair.splitn(2, '=');
            let key = kv.next().unwrap_or("");
            let raw_val = kv.next().unwrap_or("").replace('+', " ");
            let decoded_val = urlencoding::decode(&raw_val)
                .map(|cow| cow.into_owned())
                .unwrap_or(raw_val);

            match key {
                "code" if !decoded_val.is_empty() => parsed_code = Some(decoded_val),
                "state" if !decoded_val.is_empty() => parsed_state = Some(decoded_val),
                "error" if !decoded_val.is_empty() => parsed_error = Some(decoded_val),
                "error_description" if !decoded_val.is_empty() => {
                    parsed_error_desc = Some(decoded_val)
                }
                _ => {}
            }
        }

        if parsed_code.is_none() && parsed_error.is_none() {
            let _ = stream
                .write_all(b"HTTP/1.1 204 No Content\r\nConnection: close\r\n\r\n")
                .await;
            let _ = stream.flush().await;
            continue;
        }

        break (stream, parsed_code, parsed_state, parsed_error, parsed_error_desc);
    };

    if returned_state.as_deref() != Some(oauth_state.as_str()) {
        let html_body = build_oauth_callback_html(
            false,
            Some("OAuth state verification failed. Please retry signing in."),
        );
        let http_response = format!(
            "HTTP/1.1 400 Bad Request\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
            html_body.len(),
            html_body
        );
        let _ = callback_stream.write_all(http_response.as_bytes()).await;
        let _ = callback_stream.flush().await;
        return Err("Discord OAuth state mismatch (possible CSRF). Please try signing in again.".to_string());
    }

    let error_detail = oauth_error_description.or(oauth_error);
    let html_body = build_oauth_callback_html(code.is_some(), error_detail.as_deref());
    let http_response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
        html_body.len(),
        html_body
    );
    let _ = callback_stream.write_all(http_response.as_bytes()).await;
    let _ = callback_stream.flush().await;

    let auth_code = code.ok_or_else(|| match error_detail {
        Some(detail) => format!("Discord authorization failed: {}", detail),
        None => "No authorization code received from Discord callback.".to_string(),
    })?;

    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(30))
        .build()
        .unwrap_or_else(|_| reqwest::Client::new());
    let params = [
        ("client_id", client_id.as_str()),
        ("grant_type", "authorization_code"),
        ("code", auth_code.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("code_verifier", code_verifier.as_str()),
    ];

    let token_resp = client
        .post("https://discord.com/api/v10/oauth2/token")
        .form(&params)
        .send()
        .await
        .map_err(|e| format!("Token exchange request failed: {}", e))?;

    if !token_resp.status().is_success() {
        let body = token_resp.text().await.unwrap_or_default();
        return Err(format!(
            "Discord token exchange failed (Ensure http://127.0.0.1:{}/callback is added to Redirects in Discord Developer Portal): {}",
            redirect_port, body
        ));
    }

    let token_json: serde_json::Value = token_resp.json().await.map_err(|e| e.to_string())?;
    let access_token = token_json["access_token"]
        .as_str()
        .ok_or_else(|| "Missing access_token in Discord response".to_string())?;

    fetch_discord_profile_and_guild(access_token, &guild_id, &core_role_id, &community_role_id)
        .await
}

#[tauri::command]
async fn exchange_discord_token_for_portal_token(
    portal_base_url: String,
    discord_access_token: String,
    device_name: Option<String>,
    timezone: Option<String>,
) -> Result<PortalAuthExchangeResult, String> {
    let base = normalize_companion_base_url(&portal_base_url);
    let endpoint = format!("{}/auth/discord", base);

    let client = build_portal_http_client(&endpoint, 15)?;

    let mut payload = serde_json::json!({
        "discord_access_token": discord_access_token.trim(),
        "device_name": device_name.unwrap_or_else(|| "GTFO Companion Desktop".to_string()),
    });

    if let Some(tz) = timezone.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        payload["timezone"] = serde_json::Value::String(tz);
    }

    let resp = client
        .post(&endpoint)
        .header("Accept", "application/json")
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to reach portal auth endpoint: {}", e))?;

    let status = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read auth exchange response: {}", e))?;

    if !status.is_success() {
        let msg = serde_json::from_str::<serde_json::Value>(&body_text)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(|m| m.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| body_text.clone());
        return Err(format!("HTTP {}: {}", status.as_u16(), msg));
    }

    let json: serde_json::Value = serde_json::from_str(&body_text)
        .map_err(|e| format!("Invalid auth exchange JSON: {}", e))?;

    let token = json
        .get("token")
        .and_then(|t| t.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Portal auth response did not include a token.".to_string())?;

    set_stored_portal_token(&token)?;

    let user_obj = json.get("user");
    let role_ids = user_obj
        .and_then(|u| u.get("role_ids"))
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|v| v.as_str().map(|s| s.to_string()))
                .collect::<Vec<String>>()
        })
        .unwrap_or_default();

    Ok(PortalAuthExchangeResult {
        has_token: true,
        expires_at: json
            .get("expires_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        tier: user_obj
            .and_then(|u| u.get("tier"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        role_ids,
        server_nickname: user_obj
            .and_then(|u| u.get("server_nickname"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        discord_id: user_obj
            .and_then(|u| u.get("discord_id"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    })
}

#[tauri::command]
async fn refresh_portal_token(
    portal_base_url: String,
    timezone: Option<String>,
) -> Result<PortalTokenRefreshResult, String> {
    let current_token = get_stored_portal_token()
        .ok_or_else(|| "HTTP 401: No stored portal token available to refresh.".to_string())?;

    let base = normalize_companion_base_url(&portal_base_url);
    let endpoint = format!("{}/auth/refresh", base);

    let client = build_portal_http_client(&endpoint, 15)?;

    let mut req = client
        .post(&endpoint)
        .header("Accept", "application/json")
        .bearer_auth(&current_token);

    if let Some(tz) = timezone.map(|s| s.trim().to_string()).filter(|s| !s.is_empty()) {
        req = req.json(&serde_json::json!({ "timezone": tz }));
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach portal refresh endpoint: {}", e))?;

    let status = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read refresh response: {}", e))?;

    if !status.is_success() {
        if status == reqwest::StatusCode::UNAUTHORIZED {
            let _ = clear_stored_portal_token();
        }
        return Err(format!("HTTP {}: {}", status.as_u16(), body_text));
    }

    let json: serde_json::Value = serde_json::from_str(&body_text)
        .map_err(|e| format!("Invalid refresh JSON: {}", e))?;

    let token = json
        .get("token")
        .and_then(|t| t.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Portal refresh response did not include a token.".to_string())?;

    set_stored_portal_token(&token)?;

    Ok(PortalTokenRefreshResult {
        has_token: true,
        expires_at: json
            .get("expires_at")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
    })
}

#[tauri::command]
async fn logout_portal_session(portal_base_url: String) -> Result<(), String> {
    if let Some(current_token) = get_stored_portal_token() {
        let base = normalize_companion_base_url(&portal_base_url);
        let endpoint = format!("{}/auth/logout", base);
        if let Ok(client) = build_portal_http_client(&endpoint, 5) {
            let _ = client
                .post(&endpoint)
                .header("Accept", "application/json")
                .bearer_auth(&current_token)
                .send()
                .await;
        }
    }

    clear_stored_portal_token()
}

#[tauri::command]
fn get_portal_token_status() -> PortalTokenStatusResult {
    PortalTokenStatusResult {
        has_token: get_stored_portal_token().is_some(),
    }
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RoutePresetManifestInfo {
    pub file_path: String,
    pub exists: bool,
    pub preset_names: Vec<String>,
    pub raw_content: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RoutePresetMergeResult {
    pub file_path: String,
    pub action: String,
    pub preset_names: Vec<String>,
    pub raw_content: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct RoutePresetInstallResult {
    pub file_path: String,
    pub directory_path: String,
    pub action: String,
    pub theatre: String,
    pub preset_names: Vec<String>,
}

fn extract_top_level_preset_names(lua_content: &str) -> Vec<String> {
    let mut names = Vec::new();
    let mut depth: i32 = 0;

    for line in lua_content.lines() {
        let trimmed = line.trim();
        // At depth 0 (snippet alone) or depth 1 (inside presets = { ... }), look for `["Preset Name"] =`
        if (depth == 0 || depth == 1) && trimmed.starts_with("[\"") {
            if let Some(end_idx) = trimmed[2..].find("\"]") {
                let name = &trimmed[2..2 + end_idx];
                if !names.iter().any(|n| n == name) {
                    names.push(name.to_string());
                }
            }
        }
        for ch in trimmed.chars() {
            if ch == '{' {
                depth += 1;
            } else if ch == '}' {
                depth = (depth - 1).max(0);
            }
        }
    }

    names
}

fn prepend_lua_preset_into_manifest(
    existing_lua: Option<&str>,
    incoming_lua: &str,
) -> (String, String) {
    let clean_incoming = incoming_lua.trim();

    // Check if incoming is wrapped inside presets = { ... }
    let snippet_body = if clean_incoming.contains("presets") && clean_incoming.contains('{') {
        if let Some(first_brace) = clean_incoming.find('{') {
            if let Some(last_brace) = clean_incoming.rfind('}') {
                if last_brace > first_brace {
                    clean_incoming[first_brace + 1..last_brace].trim()
                } else {
                    clean_incoming
                }
            } else {
                clean_incoming
            }
        } else {
            clean_incoming
        }
    } else {
        clean_incoming
    };

    let detected_names = extract_top_level_preset_names(clean_incoming);
    let target_name = detected_names.first().cloned();

    let formatted_snippet: String = snippet_body
        .lines()
        .map(|l| format!("    {}", l.trim_end()))
        .collect::<Vec<_>>()
        .join("\n");

    let Some(raw) = existing_lua else {
        let created = format!(
            "presets = \n{{\n{}\n}} -- end of presets\n",
            formatted_snippet
        );
        return (created, "created".to_string());
    };

    if !raw.contains("presets") || !raw.contains('{') {
        let created = format!(
            "presets = \n{{\n{}\n}} -- end of presets\n",
            formatted_snippet
        );
        return (created, "created".to_string());
    }

    let mut lines: Vec<&str> = raw.lines().collect();

    // If target preset exists, remove old block so prepending replaces it at the top
    if let Some(ref name) = target_name {
        let target_key = format!("[\"{}\"]", name);
        let mut depth: i32 = 0;
        let mut block_start: Option<usize> = None;
        let mut block_end: Option<usize> = None;
        let mut block_brace_seen = false;

        for (idx, line) in lines.iter().enumerate() {
            let trimmed = line.trim();
            if block_start.is_none() && depth == 1 && trimmed.starts_with(&target_key) {
                block_start = Some(idx);
            }

            for ch in trimmed.chars() {
                if ch == '{' {
                    depth += 1;
                    if block_start.is_some() && depth >= 2 {
                        block_brace_seen = true;
                    }
                } else if ch == '}' {
                    depth = (depth - 1).max(0);
                    if block_start.is_some() && block_brace_seen && depth == 1 {
                        block_end = Some(idx);
                        break;
                    }
                }
            }

            if block_end.is_some() {
                break;
            }
        }

        if let (Some(start), Some(end)) = (block_start, block_end) {
            lines.drain(start..=end);
        }
    }

    // Find the first line containing `{` corresponding to `presets = {`
    let mut insert_idx = None;
    for (idx, line) in lines.iter().enumerate() {
        if line.contains('{') {
            insert_idx = Some(idx + 1);
            break;
        }
    }

    if let Some(pos) = insert_idx {
        let mut result_lines: Vec<String> = Vec::new();
        for l in &lines[..pos] {
            result_lines.push((*l).to_string());
        }
        result_lines.push(formatted_snippet);
        for l in &lines[pos..] {
            result_lines.push((*l).to_string());
        }
        return (result_lines.join("\n") + "\n", "prepended".to_string());
    }

    let fallback = format!(
        "presets = \n{{\n{}\n}} -- end of presets\n",
        formatted_snippet
    );
    (fallback, "created".to_string())
}

fn merge_lua_preset_into_manifest(
    existing_lua: Option<&str>,
    preset_name: &str,
    lua_snippet: &str,
) -> (String, String) {
    let formatted_snippet: String = lua_snippet
        .lines()
        .map(|l| format!("    {}", l))
        .collect::<Vec<_>>()
        .join("\n");

    let Some(raw) = existing_lua else {
        let created = format!(
            "presets = \n{{\n{}\n}} -- end of presets\n",
            formatted_snippet
        );
        return (created, "created".to_string());
    };

    if !raw.contains("presets") || !raw.contains('{') {
        let created = format!(
            "presets = \n{{\n{}\n}} -- end of presets\n",
            formatted_snippet
        );
        return (created, "created".to_string());
    }

    let target_key = format!("[\"{}\"]", preset_name);
    let lines: Vec<&str> = raw.lines().collect();

    // Check if preset_name already exists at top-level of `presets`
    let mut depth: i32 = 0;
    let mut block_start: Option<usize> = None;
    let mut block_end: Option<usize> = None;
    let mut block_brace_seen = false;

    for (idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim();
        if block_start.is_none() && depth == 1 && trimmed.starts_with(&target_key) {
            block_start = Some(idx);
        }

        for ch in trimmed.chars() {
            if ch == '{' {
                depth += 1;
                if block_start.is_some() && depth >= 2 {
                    block_brace_seen = true;
                }
            } else if ch == '}' {
                depth = (depth - 1).max(0);
                if block_start.is_some() && block_brace_seen && depth == 1 {
                    block_end = Some(idx);
                    break;
                }
            }
        }

        if block_end.is_some() {
            break;
        }
    }

    if let (Some(start), Some(end)) = (block_start, block_end) {
        let mut updated_lines: Vec<String> = Vec::new();
        for l in &lines[..start] {
            updated_lines.push((*l).to_string());
        }
        updated_lines.push(formatted_snippet);
        for l in &lines[end + 1..] {
            updated_lines.push((*l).to_string());
        }
        return (updated_lines.join("\n") + "\n", "updated".to_string());
    }

    // Otherwise append right before the final closing `}` of `presets`
    if let Some(last_close_idx) = lines.iter().rposition(|l| l.trim().starts_with('}')) {
        let mut appended_lines: Vec<String> = Vec::new();
        for l in &lines[..last_close_idx] {
            appended_lines.push((*l).to_string());
        }
        if let Some(prev_idx) = appended_lines.iter().rposition(|l| {
            let t = l.trim();
            !t.is_empty() && !t.starts_with("--")
        }) {
            let line = &appended_lines[prev_idx];
            let (code_part, comment_part) = match line.find("--") {
                Some(idx) => (&line[..idx], &line[idx..]),
                None => (line.as_str(), ""),
            };
            let code_trimmed = code_part.trim_end();
            if code_trimmed.ends_with('}') {
                let trailing_ws = &code_part[code_trimmed.len()..];
                appended_lines[prev_idx] = format!("{},{}{}", code_trimmed, trailing_ws, comment_part);
            }
        }
        appended_lines.push(formatted_snippet);
        for l in &lines[last_close_idx..] {
            appended_lines.push((*l).to_string());
        }
        return (appended_lines.join("\n") + "\n", "appended".to_string());
    }

    let fallback = format!(
        "presets = \n{{\n{}\n}} -- end of presets\n",
        formatted_snippet
    );
    (fallback, "created".to_string())
}

#[tauri::command]
fn install_dtc_file(
    dcs_saved_games_path: String,
    target_sub_folder: String,
    file_name: String,
    content: String,
) -> Result<String, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    let clean_sub = validate_safe_relative_subpath(&target_sub_folder, "target_sub_folder")?;
    let safe_file_name = validate_safe_single_segment(&file_name, "file_name")?;
    let target_dir = base_dcs.join(clean_sub);

    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create DTC directory {:?}: {}", target_dir, e))?;

    let target_file = target_dir.join(&safe_file_name);
    fs::write(&target_file, content.as_bytes())
        .map_err(|e| format!("Failed to write DTC file {:?}: {}", target_file, e))?;

    Ok(target_file.to_string_lossy().to_string())
}

#[tauri::command]
fn inspect_route_tool_presets(
    dcs_saved_games_path: String,
    theatre_file_name: String,
) -> Result<RoutePresetManifestInfo, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    let normalized_file_name = normalize_dcs_theatre_file_name(&theatre_file_name);
    let mut preset_file = base_dcs
        .join("Config")
        .join("RouteToolPresets")
        .join(&normalized_file_name);

    if !preset_file.exists() && normalized_file_name == "PersianGulf.lua" {
        let legacy = base_dcs.join("Config").join("RouteToolPresets").join("Persian Gulf.lua");
        if legacy.exists() {
            preset_file = legacy;
        }
    }

    if !preset_file.exists() {
        return Ok(RoutePresetManifestInfo {
            file_path: preset_file.to_string_lossy().to_string(),
            exists: false,
            preset_names: Vec::new(),
            raw_content: String::new(),
        });
    }

    let raw_content = fs::read_to_string(&preset_file)
        .map_err(|e| format!("Failed reading {:?}: {}", preset_file, e))?;
    let preset_names = extract_top_level_preset_names(&raw_content);

    Ok(RoutePresetManifestInfo {
        file_path: preset_file.to_string_lossy().to_string(),
        exists: true,
        preset_names,
        raw_content,
    })
}

#[tauri::command]
fn merge_route_tool_preset(
    dcs_saved_games_path: String,
    theatre_file_name: String,
    preset_name: String,
    lua_snippet: String,
) -> Result<RoutePresetMergeResult, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    let presets_dir = base_dcs.join("Config").join("RouteToolPresets");

    fs::create_dir_all(&presets_dir).map_err(|e| {
        format!(
            "Failed to create Config\\RouteToolPresets directory {:?}: {}",
            presets_dir, e
        )
    })?;

    let normalized_file_name = normalize_dcs_theatre_file_name(&theatre_file_name);
    let preset_file = presets_dir.join(&normalized_file_name);
    let legacy_file = if normalized_file_name == "PersianGulf.lua" {
        let legacy = presets_dir.join("Persian Gulf.lua");
        if legacy.exists() && !preset_file.exists() {
            Some(legacy)
        } else {
            None
        }
    } else {
        None
    };

    let existing_content = if preset_file.exists() {
        fs::read_to_string(&preset_file).ok()
    } else if let Some(ref leg) = legacy_file {
        fs::read_to_string(leg).ok()
    } else {
        None
    };

    let (merged_content, action) = merge_lua_preset_into_manifest(
        existing_content.as_deref(),
        &preset_name,
        &lua_snippet,
    );

    fs::write(&preset_file, merged_content.as_bytes()).map_err(|e| {
        format!(
            "Failed to write RouteToolPresets manifest {:?}: {}",
            preset_file, e
        )
    })?;

    let preset_names = extract_top_level_preset_names(&merged_content);

    Ok(RoutePresetMergeResult {
        file_path: preset_file.to_string_lossy().to_string(),
        action,
        preset_names,
        raw_content: merged_content,
    })
}

#[tauri::command]
fn install_atc_kneeboard(
    dcs_saved_games_path: String,
    target_folder: String,
    file_name: String,
    svg_content: String,
) -> Result<String, String> {
    let base_dcs = PathBuf::from(&dcs_saved_games_path);
    let clean_sub = validate_safe_relative_subpath(&target_folder, "target_folder")?;
    let safe_file_name = validate_safe_single_segment(&file_name, "file_name")?;
    let target_dir = base_dcs.join(clean_sub);

    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create Kneeboard directory {:?}: {}", target_dir, e))?;

    let target_file = target_dir.join(&safe_file_name);
    fs::write(&target_file, svg_content.as_bytes())
        .map_err(|e| format!("Failed to write Kneeboard file {:?}: {}", target_file, e))?;

    Ok(target_file.to_string_lossy().to_string())
}

#[cfg(target_os = "windows")]
fn shell_execute_error_description(code: isize) -> &'static str {
    match code {
        0 => "Out of memory or system resources",
        2 => "File not found or associated application executable is missing",
        3 => "Path not found",
        5 => "Access denied",
        8 => "Out of memory",
        26 => "Sharing violation",
        27 => "File association is incomplete or invalid",
        28 | 29 | 30 => "DDE transaction failed",
        31 => "No default application is associated with this file type",
        32 => "Required DLL not found",
        _ => "Windows ShellExecuteExW error",
    }
}

#[cfg(target_os = "windows")]
#[repr(C)]
struct ShellExecuteInfoW {
    cb_size: u32,
    f_mask: u32,
    hwnd: *mut std::ffi::c_void,
    lp_verb: *const u16,
    lp_file: *const u16,
    lp_parameters: *const u16,
    lp_directory: *const u16,
    n_show: i32,
    h_inst_app: *mut std::ffi::c_void,
    lp_id_list: *mut std::ffi::c_void,
    lp_class: *const u16,
    hkey_class: *mut std::ffi::c_void,
    dw_hot_key: u32,
    h_icon_or_monitor: *mut std::ffi::c_void,
    h_process: *mut std::ffi::c_void,
}

#[cfg(target_os = "windows")]
#[derive(Debug, Clone)]
struct ShellExecuteExError {
    last_error: u32,
    h_inst_app: isize,
    os_message: String,
}

#[cfg(target_os = "windows")]
fn normalize_windows_shell_target(target: &str) -> String {
    if target.starts_with("http://") || target.starts_with("https://") {
        return target.to_string();
    }
    let stripped = target.strip_prefix(r"\\?\").unwrap_or(target);
    stripped.replace('/', "\\")
}

#[cfg(target_os = "windows")]
fn run_shell_execute_ex_w(
    target: &str,
    verb: Option<&str>,
    flags: u32,
    co_init_flags: u32,
) -> Result<(), ShellExecuteExError> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;

    #[link(name = "ole32")]
    extern "system" {
        fn CoInitializeEx(pv_reserved: *mut std::ffi::c_void, dw_co_init: u32) -> i32;
        fn CoUninitialize();
    }

    #[link(name = "shell32")]
    extern "system" {
        fn ShellExecuteExW(p_exec_info: *mut ShellExecuteInfoW) -> i32;
    }

    const SW_SHOWNORMAL: i32 = 1;

    let target_wide: Vec<u16> = OsStr::new(target)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let verb_wide: Option<Vec<u16>> = verb.map(|v| {
        OsStr::new(v)
            .encode_wide()
            .chain(std::iter::once(0))
            .collect()
    });
    let dir_wide: Option<Vec<u16>> = if !target.starts_with("http://")
        && !target.starts_with("https://")
    {
        Path::new(target)
            .parent()
            .filter(|p| !p.as_os_str().is_empty() && p.exists())
            .map(|p| {
                p.as_os_str()
                    .encode_wide()
                    .chain(std::iter::once(0))
                    .collect()
            })
    } else {
        None
    };

    // Run on a dedicated OS thread with a clean STA COM apartment as recommended
    // by Microsoft's ShellExecuteExW documentation, using SEE_MASK_NOASYNC so
    // DDE / COM DelegateExecute handlers (such as Adobe Acrobat) finish before
    // CoUninitialize and thread teardown.
    std::thread::spawn(move || unsafe {
        let hr = CoInitializeEx(std::ptr::null_mut(), co_init_flags);
        let mut sei = ShellExecuteInfoW {
            cb_size: std::mem::size_of::<ShellExecuteInfoW>() as u32,
            f_mask: flags,
            hwnd: std::ptr::null_mut(),
            lp_verb: verb_wide
                .as_ref()
                .map(|v| v.as_ptr())
                .unwrap_or(std::ptr::null()),
            lp_file: target_wide.as_ptr(),
            lp_parameters: std::ptr::null(),
            lp_directory: dir_wide
                .as_ref()
                .map(|d| d.as_ptr())
                .unwrap_or(std::ptr::null()),
            n_show: SW_SHOWNORMAL,
            h_inst_app: std::ptr::null_mut(),
            lp_id_list: std::ptr::null_mut(),
            lp_class: std::ptr::null(),
            hkey_class: std::ptr::null_mut(),
            dw_hot_key: 0,
            h_icon_or_monitor: std::ptr::null_mut(),
            h_process: std::ptr::null_mut(),
        };

        let ok = ShellExecuteExW(&mut sei) != 0;
        let result = if ok {
            Ok(())
        } else {
            let io_err = std::io::Error::last_os_error();
            Err(ShellExecuteExError {
                last_error: io_err.raw_os_error().unwrap_or(0) as u32,
                h_inst_app: sei.h_inst_app as isize,
                os_message: io_err.to_string(),
            })
        };

        if hr >= 0 {
            CoUninitialize();
        }
        result
    })
    .join()
    .unwrap_or_else(|_| {
        Err(ShellExecuteExError {
            last_error: 0,
            h_inst_app: -1,
            os_message: "ShellExecuteExW worker thread panicked".to_string(),
        })
    })
}

#[cfg(target_os = "windows")]
fn spawn_explorer_open(target: &str) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(target)
        .spawn()
        .map(|_| ())
        .map_err(|e| e.to_string())
}

#[cfg(target_os = "windows")]
fn open_in_default_app(target: &str) -> Result<(), String> {
    const COINIT_APARTMENTTHREADED: u32 = 0x2;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x4;
    const SEE_MASK_NOASYNC: u32 = 0x0000_0100;
    const SEE_MASK_FLAG_NO_UI: u32 = 0x0000_0400;

    let normalized = normalize_windows_shell_target(target);
    let is_url = normalized.starts_with("http://") || normalized.starts_with("https://");
    let is_local_file = !is_url && Path::new(&normalized).is_file();

    let primary_flags = SEE_MASK_NOASYNC | SEE_MASK_FLAG_NO_UI;
    let primary_coinit = COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE;

    // 1. Try default verb (NULL) first, then explicit "open" verb via ShellExecuteExW.
    if run_shell_execute_ex_w(&normalized, None, primary_flags, primary_coinit).is_ok() {
        return Ok(());
    }
    let err = match run_shell_execute_ex_w(&normalized, Some("open"), primary_flags, primary_coinit)
    {
        Ok(()) => return Ok(()),
        Err(e) => e,
    };

    // 2. Some legacy DDE handlers (including older Adobe Acrobat associations) can reject
    //    COINIT_DISABLE_OLE1DDE; retry once with plain STA COM initialization.
    let is_access_or_dde = err.last_error == 5
        || matches!(err.h_inst_app, 5 | 28 | 29 | 30);
    if is_local_file
        && is_access_or_dde
        && run_shell_execute_ex_w(&normalized, Some("open"), primary_flags, COINIT_APARTMENTTHREADED)
            .is_ok()
    {
        let _ = write_app_log_line(
            "WARN",
            "SHELL",
            &format!(
                "ShellExecuteExW succeeded on STA-DDE retry for '{}' after initial Win32 error {} (hInstApp={})",
                normalized, err.last_error, err.h_inst_app
            ),
        );
        return Ok(());
    }

    // 3. If this is an existing local file and Windows reports no/broken file association
    //    (ERROR_FILE_NOT_FOUND=2, ERROR_PATH_NOT_FOUND=3, ERROR_NO_ASSOCIATION=1155, or
    //    legacy hInstApp 2/3/27/31), open the native Windows "Open with..." picker.
    let is_missing_association = matches!(err.last_error, 2 | 3 | 1155)
        || matches!(err.h_inst_app, 2 | 3 | 27 | 31);

    if is_local_file && is_missing_association {
        if run_shell_execute_ex_w(&normalized, Some("openas"), SEE_MASK_NOASYNC, primary_coinit)
            .is_ok()
        {
            return Ok(());
        }
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        if std::process::Command::new("rundll32.exe")
            .raw_arg(format!("shell32.dll,OpenAs_RunDLL {}", normalized))
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .is_ok()
        {
            return Ok(());
        }
    }

    // 4. For Access Denied (code 5), Elevation Required (740), MSIX/Store handlers,
    //    Adobe Acrobat Protected Mode / UAC integrity mismatches, or other ShellExecuteExW
    //    failures on an existing local file (or URL with code 5), delegate to explorer.exe.
    //    Explorer IPCs to the user's medium-integrity desktop shell, matching a native
    //    File Explorer double-click.
    if is_local_file || (is_url && (err.last_error == 5 || err.h_inst_app == 5)) {
        if spawn_explorer_open(&normalized).is_ok() {
            let _ = write_app_log_line(
                "WARN",
                "SHELL",
                &format!(
                    "ShellExecuteExW failed (win32={}, hInstApp={}: {}) for '{}'; delegated to explorer.exe",
                    err.last_error, err.h_inst_app, err.os_message, normalized
                ),
            );
            return Ok(());
        }
    }

    Err(format!(
        "Windows ShellExecuteExW failed (win32 {}: {}; hInstApp {}: {}) for '{}'",
        err.last_error,
        err.os_message,
        err.h_inst_app,
        shell_execute_error_description(err.h_inst_app),
        normalized
    ))
}

#[cfg(not(target_os = "windows"))]
fn open_in_default_app(target: &str) -> Result<(), String> {
    open::that(target).map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("http://") && !url.starts_with("https://") {
        return Err("Only http/https URLs are permitted.".to_string());
    }
    open_in_default_app(&url).map_err(|e| format!("Failed to open browser for {}: {}", url, e))
}

pub fn normalize_dcs_theatre_file_name(theatre: &str) -> String {
    let clean = theatre.trim();
    let without_ext = if clean.to_lowercase().ends_with(".lua") {
        &clean[..clean.len() - 4]
    } else {
        clean
    };

    let normalized = without_ext.to_lowercase().replace([' ', '_', '-'], "");
    match normalized.as_str() {
        "persiangulf" => "PersianGulf.lua".to_string(),
        "syria" => "Syria.lua".to_string(),
        "caucasus" => "Caucasus.lua".to_string(),
        "nevada" => "Nevada.lua".to_string(),
        "sinai" | "sinaimap" => "SinaiMap.lua".to_string(),
        "marianas" | "marianaislands" => "MarianaIslands.lua".to_string(),
        "kola" => "Kola.lua".to_string(),
        "southatlantic" => "SouthAtlantic.lua".to_string(),
        "afghanistan" => "Afghanistan.lua".to_string(),
        "iraq" => "Iraq.lua".to_string(),
        "normandy" => "Normandy.lua".to_string(),
        _ => {
            let safe_stem: String = without_ext
                .replace(' ', "")
                .chars()
                .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.'))
                .collect();
            let safe_stem = safe_stem.replace("..", "");
            if safe_stem.is_empty() {
                "Default.lua".to_string()
            } else {
                format!("{}.lua", safe_stem)
            }
        }
    }
}

#[tauri::command]
fn install_dcs_route_preset(
    theatre: String,
    lua_content: String,
    custom_dcs_path: Option<String>,
) -> Result<RoutePresetInstallResult, String> {
    let base_dcs = match custom_dcs_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_saved_games_path)
        }
    };

    let presets_dir = base_dcs.join("Config").join("RouteToolPresets");
    fs::create_dir_all(&presets_dir).map_err(|e| {
        format!(
            "Failed to create Config\\RouteToolPresets directory {:?}: {}",
            presets_dir, e
        )
    })?;

    let theatre_file_name = normalize_dcs_theatre_file_name(&theatre);
    let preset_file = presets_dir.join(&theatre_file_name);

    // If migrating from legacy "Persian Gulf.lua" with a space, read from it if PersianGulf.lua doesn't exist yet
    let legacy_file = if theatre_file_name == "PersianGulf.lua" {
        let legacy = presets_dir.join("Persian Gulf.lua");
        if legacy.exists() && !preset_file.exists() {
            Some(legacy)
        } else {
            None
        }
    } else {
        None
    };

    let existing_content = if preset_file.exists() {
        fs::read_to_string(&preset_file).ok()
    } else if let Some(ref leg) = legacy_file {
        fs::read_to_string(leg).ok()
    } else {
        None
    };

    let (merged_content, action) = prepend_lua_preset_into_manifest(
        existing_content.as_deref(),
        &lua_content,
    );

    fs::write(&preset_file, merged_content.as_bytes()).map_err(|e| {
        format!(
            "Failed to write RouteToolPresets manifest {:?}: {}",
            preset_file, e
        )
    })?;

    let preset_names = extract_top_level_preset_names(&merged_content);

    Ok(RoutePresetInstallResult {
        file_path: preset_file.to_string_lossy().to_string(),
        directory_path: presets_dir.to_string_lossy().to_string(),
        action,
        theatre: theatre_file_name,
        preset_names,
    })
}

#[tauri::command]
fn get_dcs_route_presets_path(custom_dcs_path: Option<String>) -> Result<String, String> {
    let base_dcs = match custom_dcs_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_saved_games_path)
        }
    };
    let presets_dir = base_dcs.join("Config").join("RouteToolPresets");
    Ok(presets_dir.to_string_lossy().to_string())
}

#[tauri::command]
fn install_dtc_cartridge(
    dcs_saved_games_path: Option<String>,
    file_name: String,
    content: String,
    subfolder: Option<String>,
) -> Result<String, String> {
    let base_dcs = match dcs_saved_games_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_saved_games_path)
        }
    };
    let clean_sub = validate_safe_relative_subpath(
        subfolder.as_deref().unwrap_or("DTC"),
        "subfolder",
    )?;
    let safe_file_name = validate_safe_single_segment(&file_name, "file_name")?;
    let target_dir = base_dcs.join(clean_sub);
    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create DTC directory {:?}: {}", target_dir, e))?;

    let target_file = target_dir.join(&safe_file_name);
    fs::write(&target_file, content.as_bytes())
        .map_err(|e| format!("Failed to write DTC file {:?}: {}", target_file, e))?;

    Ok(target_file.to_string_lossy().to_string())
}

#[derive(Debug, Serialize, Clone)]
#[serde(rename_all = "camelCase")]
struct DetectedPdfViewer {
    id: String,
    name: String,
    path: String,
    kind: String,
}

#[tauri::command]
fn detect_installed_pdf_viewers() -> Vec<DetectedPdfViewer> {
    #[cfg(target_os = "windows")]
    {
        let mut results: Vec<DetectedPdfViewer> = Vec::new();
        let mut seen_paths: std::collections::HashSet<String> = std::collections::HashSet::new();

        let pf = std::env::var_os("ProgramFiles").map(PathBuf::from);
        let pf86 = std::env::var_os("ProgramFiles(x86)").map(PathBuf::from);
        let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);

        let bases: Vec<PathBuf> = [pf, pf86, local_app_data].into_iter().flatten().collect();

        let candidates: &[(&str, &str, &str, &[&str])] = &[
            (
                "msedge",
                "Microsoft Edge",
                "browser",
                &[r"Microsoft\Edge\Application\msedge.exe"],
            ),
            (
                "chrome",
                "Google Chrome",
                "browser",
                &[r"Google\Chrome\Application\chrome.exe"],
            ),
            (
                "firefox",
                "Mozilla Firefox",
                "browser",
                &[r"Mozilla Firefox\firefox.exe"],
            ),
            (
                "brave",
                "Brave Browser",
                "browser",
                &[r"BraveSoftware\Brave-Browser\Application\brave.exe"],
            ),
            (
                "sumatrapdf",
                "SumatraPDF",
                "viewer",
                &[r"SumatraPDF\SumatraPDF.exe"],
            ),
            (
                "foxit",
                "Foxit PDF Reader / Editor",
                "viewer",
                &[
                    r"Foxit Software\Foxit PDF Reader\FoxitPDFReader.exe",
                    r"Foxit Software\Foxit Reader\FoxitReader.exe",
                    r"Foxit Software\Foxit PDF Editor\FoxitPDFEditor.exe",
                ],
            ),
            (
                "pdfxchange",
                "PDF-XChange Editor",
                "viewer",
                &[r"Tracker Software\PDF Editor\PDFXEdit.exe"],
            ),
            (
                "acrobat",
                "Adobe Acrobat",
                "viewer",
                &[
                    r"Adobe\Acrobat DC\Acrobat\Acrobat.exe",
                    r"Adobe\Acrobat\Acrobat\Acrobat.exe",
                    r"Adobe\Acrobat Reader DC\Reader\AcroRd32.exe",
                ],
            ),
        ];

        for (id, name, kind, rel_paths) in candidates {
            'candidate: for rel in *rel_paths {
                for base in &bases {
                    let full = base.join(rel);
                    if full.is_file() {
                        let path_str = full.to_string_lossy().to_string();
                        let key = path_str.to_lowercase();
                        if seen_paths.insert(key) {
                            results.push(DetectedPdfViewer {
                                id: (*id).to_string(),
                                name: (*name).to_string(),
                                path: path_str,
                                kind: (*kind).to_string(),
                            });
                            break 'candidate;
                        }
                    }
                }
            }
        }

        results
    }
    #[cfg(not(target_os = "windows"))]
    {
        Vec::new()
    }
}

fn open_with_specific_app(executable_path: &str, target_file: &str) -> Result<(), String> {
    let validated_exe = validate_custom_viewer_executable(executable_path)?;
    let exe = Path::new(&validated_exe);

    let mut cmd = std::process::Command::new(exe);
    cmd.arg(target_file);
    if let Some(parent) = Path::new(target_file).parent() {
        if parent.is_dir() {
            cmd.current_dir(parent);
        }
    }
    cmd.spawn()
        .map(|_| ())
        .map_err(|e| format!("Failed to launch '{}': {}", validated_exe, e))
}

fn open_pdf_file_with_preference(
    path_str: &str,
    viewer_path: Option<&str>,
) -> Result<(), String> {
    if let Some(raw_viewer) = viewer_path.map(str::trim).filter(|s| !s.is_empty()) {
        if Path::new(raw_viewer).is_file() {
            return open_with_specific_app(raw_viewer, path_str);
        }
        let _ = write_app_log_line(
            "WARN",
            "SHELL",
            &format!(
                "Configured PDF viewer '{}' no longer exists on disk; falling back to system default viewer",
                raw_viewer
            ),
        );
    }
    open_in_default_app(path_str)
}

fn sanitize_pdf_temp_filename(file_name: Option<String>) -> String {
    let raw_name = file_name.unwrap_or_else(|| "flight_plan.pdf".to_string());
    let sanitized_name: String = raw_name
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();
    let target_name = if sanitized_name.trim().is_empty() {
        "flight_plan.pdf".to_string()
    } else {
        sanitized_name
    };
    if target_name.to_lowercase().ends_with(".pdf") {
        target_name
    } else {
        format!("{}.pdf", target_name)
    }
}

fn temp_pdf_cache_dir() -> PathBuf {
    std::env::temp_dir().join("gtfo_companion").join("kneeboards")
}

fn write_temp_pdf_file(bytes: &[u8], file_name: Option<String>) -> Result<PathBuf, String> {
    let clean_name = sanitize_pdf_temp_filename(file_name);
    let temp_dir = temp_pdf_cache_dir();
    fs::create_dir_all(&temp_dir)
        .map_err(|e| format!("Failed to create temp directory for PDF: {}", e))?;
    // Auto-prune stale temp PDFs older than 3 days before writing a new one
    let _ = prune_temp_pdf_cache_in_dir(&temp_dir, Some(3));
    let target_path = temp_dir.join(&clean_name);

    if let Err(first_err) = fs::write(&target_path, bytes) {
        // If the previous PDF is locked open by an external viewer (e.g. Adobe Acrobat),
        // write to a uniquely named copy instead of failing.
        let stem = Path::new(&clean_name)
            .file_stem()
            .and_then(|s| s.to_str())
            .unwrap_or("flight_plan");
        let ts = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_millis())
            .unwrap_or(0);
        let fallback_path = temp_dir.join(format!("{}_{}.pdf", stem, ts));
        fs::write(&fallback_path, bytes)
            .map_err(|_| format!("Failed to save PDF to temp file: {}", first_err))?;
        return Ok(fallback_path);
    }

    Ok(target_path)
}

#[tauri::command]
async fn open_pdf_kneeboard(
    pdf_url: String,
    file_name: Option<String>,
    access_token: Option<String>,
    viewer_path: Option<String>,
) -> Result<String, String> {
    let target_path = if pdf_url.starts_with("http://") || pdf_url.starts_with("https://") {
        let client = build_portal_http_client(&pdf_url, 30)?;

        let mut req = client.get(&pdf_url);
        if let Some(token) = resolve_bearer_token_for_url(&pdf_url, access_token) {
            req = req.bearer_auth(token);
        }

        let resp = req.send().await.map_err(|e| format!("Failed to fetch PDF: {}", e))?;
        if !resp.status().is_success() {
            return Err(format!("Server returned HTTP {} for PDF download", resp.status().as_u16()));
        }

        let bytes = resp.bytes().await.map_err(|e| format!("Failed to read PDF bytes: {}", e))?;
        write_temp_pdf_file(&bytes, file_name)?
    } else {
        if is_unc_path(&pdf_url) {
            return Err("UNC network paths are not permitted for PDF files.".to_string());
        }
        let local_path = PathBuf::from(&pdf_url);
        let is_pdf = local_path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("pdf"))
            .unwrap_or(false);
        if local_path.is_file() && is_pdf {
            let path_str = local_path.to_string_lossy().to_string();
            open_pdf_file_with_preference(&path_str, viewer_path.as_deref())
                .map_err(|e| format!("Failed to open PDF viewer: {}", e))?;
            return Ok(path_str);
        }
        return Err(format!("Invalid PDF URL or file path: {}", pdf_url));
    };

    let path_str = target_path.to_string_lossy().to_string();
    open_pdf_file_with_preference(&path_str, viewer_path.as_deref())
        .map_err(|e| format!("Failed to open PDF viewer: {}", e))?;
    Ok(path_str)
}

#[tauri::command]
fn open_pdf_bytes(
    pdf_base64: String,
    file_name: Option<String>,
    viewer_path: Option<String>,
) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&pdf_base64)
        .map_err(|e| format!("Base64 decode failed: {}", e))?;
    let target_path = write_temp_pdf_file(&bytes, file_name)?;
    let path_str = target_path.to_string_lossy().to_string();
    open_pdf_file_with_preference(&path_str, viewer_path.as_deref())
        .map_err(|e| format!("Failed to open PDF viewer: {}", e))?;
    Ok(path_str)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct TacviewDetectionResult {
    installed: bool,
    executable_path: Option<String>,
    version_label: Option<String>,
    default_replay_dir: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ReplayDownloadResult {
    file_path: String,
    file_name: String,
    bytes_written: u64,
    launched_tacview: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ReplayCacheStats {
    cache_dir: String,
    file_count: u64,
    total_bytes: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ClearReplayCacheResult {
    deleted_files: u64,
    freed_bytes: u64,
    remaining_files: u64,
}

fn replay_cache_dir() -> PathBuf {
    std::env::temp_dir().join("gtfo_companion").join("replays")
}

fn default_tacview_documents_dir() -> String {
    if let Some(profile) = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")) {
        let tacview_docs = PathBuf::from(profile).join("Documents").join("Tacview");
        if tacview_docs.is_dir() {
            return tacview_docs.to_string_lossy().to_string();
        }
    }
    get_default_download_dir()
}

fn find_tacview_executable() -> Option<(String, String)> {
    #[cfg(target_os = "windows")]
    {
        let mut candidates: Vec<(PathBuf, &str)> = Vec::new();

        let bases: Vec<PathBuf> = [
            std::env::var_os("ProgramFiles").map(PathBuf::from),
            std::env::var_os("ProgramFiles(x86)").map(PathBuf::from),
            std::env::var_os("LOCALAPPDATA").map(PathBuf::from),
        ]
        .into_iter()
        .flatten()
        .collect();

        for base in &bases {
            candidates.push((base.join(r"Tacview\Tacview64.exe"), "Tacview (64-bit)"));
            candidates.push((base.join(r"Tacview\Tacview.exe"), "Tacview"));
            candidates.push((
                base.join(r"Steam\steamapps\common\Tacview\Tacview64.exe"),
                "Tacview (Steam 64-bit)",
            ));
            candidates.push((
                base.join(r"Steam\steamapps\common\Tacview\Tacview.exe"),
                "Tacview (Steam)",
            ));
        }

        for drive in ["C", "D", "E", "F", "G"] {
            candidates.push((
                PathBuf::from(format!(r"{}:\SteamLibrary\steamapps\common\Tacview\Tacview64.exe", drive)),
                "Tacview (Steam 64-bit)",
            ));
            candidates.push((
                PathBuf::from(format!(r"{}:\SteamLibrary\steamapps\common\Tacview\Tacview.exe", drive)),
                "Tacview (Steam)",
            ));
            candidates.push((
                PathBuf::from(format!(r"{}:\Program Files (x86)\Tacview\Tacview64.exe", drive)),
                "Tacview (64-bit)",
            ));
            candidates.push((
                PathBuf::from(format!(r"{}:\Program Files\Tacview\Tacview64.exe", drive)),
                "Tacview (64-bit)",
            ));
        }

        for (path, label) in candidates {
            if path.is_file() {
                return Some((path.to_string_lossy().to_string(), label.to_string()));
            }
        }

        // Fallback: check Windows Registry (.acmi / Tacview open command) without flashing a console window
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x08000000;
        let reg_queries = [
            r"HKCR\Tacview.ACMI\shell\open\command",
            r"HKLM\SOFTWARE\Classes\Tacview.ACMI\shell\open\command",
            r"HKCU\SOFTWARE\Classes\Tacview.ACMI\shell\open\command",
        ];

        for key in reg_queries {
            if let Ok(output) = std::process::Command::new("reg")
                .args(["query", key, "/ve"])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
            {
                if output.status.success() {
                    let stdout = String::from_utf8_lossy(&output.stdout);
                    for line in stdout.lines() {
                        if let Some(pos) = line.to_lowercase().find("tacview") {
                            let slice = &line[..];
                            // Extract quoted path if present
                            if let Some(first_q) = slice.find('"') {
                                if let Some(rest) = slice.get(first_q + 1..) {
                                    if let Some(second_q) = rest.find('"') {
                                        let exe = rest[..second_q].trim();
                                        if Path::new(exe).is_file() {
                                            return Some((exe.to_string(), "Tacview (Registry)".to_string()));
                                        }
                                    }
                                }
                            } else {
                                let _ = pos;
                            }
                        }
                    }
                }
            }
        }

        None
    }

    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

fn sanitize_acmi_filename(raw_name: &str) -> String {
    let base = raw_name
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or(raw_name)
        .trim();

    let sanitized: String = base
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            _ => c,
        })
        .collect();

    let trimmed = sanitized.trim();
    let target = if trimmed.is_empty() {
        "Tacview-replay.zip.acmi".to_string()
    } else {
        trimmed.to_string()
    };

    if target.to_lowercase().ends_with(".acmi") {
        target
    } else {
        format!("{}.acmi", target)
    }
}

async fn stream_replay_to_dir(
    download_url: &str,
    file_name: Option<String>,
    dest_dir: &Path,
    access_token: Option<String>,
) -> Result<(PathBuf, String, u64), String> {
    if !(download_url.starts_with("http://") || download_url.starts_with("https://")) {
        return Err("Invalid replay download URL".to_string());
    }

    fs::create_dir_all(dest_dir)
        .map_err(|e| format!("Failed to create replay directory '{}': {}", dest_dir.display(), e))?;

    let client = build_portal_http_client(download_url, 180)?;
    let mut req = client.get(download_url);
    if let Some(token) = resolve_bearer_token_for_url(download_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to download Tacview replay: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!(
            "Portal returned HTTP {} for replay download",
            resp.status().as_u16()
        ));
    }

    let header_name = resp
        .headers()
        .get("content-disposition")
        .and_then(|h| h.to_str().ok())
        .and_then(|cd| {
            for part in cd.split(';') {
                let p = part.trim();
                if p.to_lowercase().starts_with("filename=") {
                    let raw = p[9..].trim_matches('"').trim_matches('\'').trim();
                    if !raw.is_empty() {
                        return Some(raw.to_string());
                    }
                }
            }
            None
        });

    let resolved_name = sanitize_acmi_filename(
        file_name
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .or(header_name.as_deref())
            .unwrap_or("Tacview-replay.zip.acmi"),
    );

    let mut target_path = dest_dir.join(&resolved_name);
    let mut file = match File::create(&target_path) {
        Ok(f) => f,
        Err(_) => {
            let ts = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map(|d| d.as_millis())
                .unwrap_or(0);
            let fallback_name = format!("{}_{}", ts, resolved_name);
            target_path = dest_dir.join(&fallback_name);
            File::create(&target_path)
                .map_err(|e| format!("Failed to create replay file '{}': {}", target_path.display(), e))?
        }
    };

    let mut bytes_written: u64 = 0;
    let mut stream = resp.bytes_stream();
    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(|e| format!("Error reading replay stream: {}", e))?;
        file.write_all(&chunk)
            .map_err(|e| format!("Error writing replay to disk: {}", e))?;
        bytes_written += chunk.len() as u64;
    }

    file.flush()
        .map_err(|e| format!("Failed to flush replay file: {}", e))?;

    let final_name = target_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or(&resolved_name)
        .to_string();

    Ok((target_path, final_name, bytes_written))
}

#[tauri::command]
fn detect_tacview_installation() -> TacviewDetectionResult {
    let default_replay_dir = default_tacview_documents_dir();
    match find_tacview_executable() {
        Some((exe_path, label)) => TacviewDetectionResult {
            installed: true,
            executable_path: Some(exe_path),
            version_label: Some(label),
            default_replay_dir,
        },
        None => TacviewDetectionResult {
            installed: false,
            executable_path: None,
            version_label: None,
            default_replay_dir,
        },
    }
}

#[tauri::command]
async fn download_replay_file(
    download_url: String,
    file_name: Option<String>,
    destination_dir: Option<String>,
    access_token: Option<String>,
) -> Result<ReplayDownloadResult, String> {
    let dir = destination_dir
        .map(|d| d.trim().to_string())
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(default_tacview_documents_dir()));

    let (path, final_name, bytes_written) =
        stream_replay_to_dir(&download_url, file_name, &dir, access_token).await?;

    Ok(ReplayDownloadResult {
        file_path: path.to_string_lossy().to_string(),
        file_name: final_name,
        bytes_written,
        launched_tacview: false,
    })
}

#[tauri::command]
async fn open_replay_in_tacview(
    download_url: String,
    file_name: Option<String>,
    access_token: Option<String>,
    tacview_path: Option<String>,
    destination_dir: Option<String>,
) -> Result<ReplayDownloadResult, String> {
    let dir = destination_dir
        .map(|d| d.trim().to_string())
        .filter(|d| !d.is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(replay_cache_dir);

    let (path, final_name, bytes_written) =
        stream_replay_to_dir(&download_url, file_name, &dir, access_token).await?;

    let path_str = path.to_string_lossy().to_string();

    let explicit_exe = tacview_path
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty() && Path::new(p).is_file());

    let resolved_exe = explicit_exe.or_else(|| find_tacview_executable().map(|(p, _)| p));

    if let Some(exe) = resolved_exe {
        open_with_specific_app(&exe, &path_str)
            .map_err(|e| format!("Failed to launch Tacview: {}", e))?;
    } else {
        open_in_default_app(&path_str)
            .map_err(|e| format!("Tacview executable was not found and system default handler failed: {}", e))?;
    }

    Ok(ReplayDownloadResult {
        file_path: path_str,
        file_name: final_name,
        bytes_written,
        launched_tacview: true,
    })
}

#[tauri::command]
fn get_replay_cache_stats() -> ReplayCacheStats {
    let dir = replay_cache_dir();
    let mut file_count: u64 = 0;
    let mut total_bytes: u64 = 0;

    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    file_count += 1;
                    total_bytes += meta.len();
                }
            }
        }
    }

    ReplayCacheStats {
        cache_dir: dir.to_string_lossy().to_string(),
        file_count,
        total_bytes,
    }
}

#[tauri::command]
fn clear_replay_cache() -> Result<ClearReplayCacheResult, String> {
    let dir = replay_cache_dir();
    let mut deleted_files: u64 = 0;
    let mut freed_bytes: u64 = 0;
    let mut remaining_files: u64 = 0;

    if !dir.exists() {
        return Ok(ClearReplayCacheResult {
            deleted_files: 0,
            freed_bytes: 0,
            remaining_files: 0,
        });
    }

    let entries = fs::read_dir(&dir)
        .map_err(|e| format!("Failed to read replay cache directory: {}", e))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if let Ok(meta) = entry.metadata() {
            if meta.is_file() {
                let len = meta.len();
                match fs::remove_file(&path) {
                    Ok(_) => {
                        deleted_files += 1;
                        freed_bytes += len;
                    }
                    Err(_) => {
                        // File may currently be locked open in Tacview
                        remaining_files += 1;
                    }
                }
            }
        }
    }

    Ok(ClearReplayCacheResult {
        deleted_files,
        freed_bytes,
        remaining_files,
    })
}

#[tauri::command]
fn save_binary_file(
    target_path: String,
    base64_content: String,
) -> Result<String, String> {
    use base64::Engine;
    let bytes = base64::engine::general_purpose::STANDARD
        .decode(&base64_content)
        .map_err(|e| format!("Base64 decode failed: {}", e))?;
    let path = validate_save_binary_target(&target_path, &bytes)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {}", e))?;
    }
    fs::write(&path, &bytes).map_err(|e| format!("Failed to write file {:?}: {}", path, e))?;
    Ok(path.to_string_lossy().to_string())
}

#[tauri::command]
fn resolve_aircraft_kneeboard_dir(
    dcs_saved_games_path: Option<String>,
    aircraft_folder: String,
) -> Result<String, String> {
    let base_dcs = match dcs_saved_games_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_saved_games_path)
        }
    };

    let target_dir = if aircraft_folder.trim().is_empty() || aircraft_folder.trim() == "ALL" {
        base_dcs.join("Kneeboard")
    } else {
        let safe_aircraft = validate_safe_single_segment(&aircraft_folder, "aircraft_folder")?;
        base_dcs.join("Kneeboard").join(safe_aircraft)
    };

    Ok(target_dir.to_string_lossy().to_string())
}

#[tauri::command]
fn install_aircraft_kneeboard_page(
    dcs_saved_games_path: Option<String>,
    aircraft_folder: String,
    file_name: String,
    content_or_base64: String,
    is_binary: bool,
    custom_target_dir: Option<String>,
) -> Result<String, String> {
    let target_dir = match custom_target_dir {
        Some(ref custom_dir) if !custom_dir.trim().is_empty() => PathBuf::from(custom_dir.trim()),
        _ => PathBuf::from(resolve_aircraft_kneeboard_dir(
            dcs_saved_games_path,
            aircraft_folder,
        )?),
    };

    fs::create_dir_all(&target_dir).map_err(|e| {
        format!("Failed to create aircraft kneeboard directory {:?}: {}", target_dir, e)
    })?;

    let safe_file_name = validate_safe_single_segment(&file_name, "file_name")?;
    let target_file = target_dir.join(&safe_file_name);
    if is_binary {
        use base64::Engine;
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(&content_or_base64)
            .map_err(|e| format!("Failed decoding image base64: {}", e))?;
        fs::write(&target_file, &bytes).map_err(|e| format!("Failed to write kneeboard image: {}", e))?;
    } else {
        fs::write(&target_file, content_or_base64.as_bytes())
            .map_err(|e| format!("Failed to write kneeboard file: {}", e))?;
    }

    record_exported_kneeboard_path_in_ledger(&target_file, &kneeboard_exports_ledger_path());

    Ok(target_file.to_string_lossy().to_string())
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct KneeboardExportFileEntry {
    path: String,
    file_name: String,
    folder: String,
    folder_label: String,
    plan_prefix: String,
    extension: String,
    size_bytes: u64,
    modified_ms: u64,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct KneeboardExportStats {
    kneeboard_root: String,
    export_file_count: u64,
    export_plan_count: u64,
    export_total_bytes: u64,
    temp_pdf_dir: String,
    temp_pdf_count: u64,
    temp_pdf_bytes: u64,
    files: Vec<KneeboardExportFileEntry>,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
struct ClearKneeboardExportsResult {
    deleted_files: u64,
    freed_bytes: u64,
    remaining_files: u64,
    deleted_temp_pdfs: u64,
    freed_temp_bytes: u64,
}

fn kneeboard_exports_ledger_path() -> PathBuf {
    get_app_data_dir().join("kneeboard_exports.json")
}

fn is_gtfo_flight_plan_export_file(path: &Path) -> bool {
    if !path.is_file() {
        return false;
    }
    let file_name = match path.file_name().and_then(|s| s.to_str()) {
        Some(name) => name.trim(),
        None => return false,
    };
    let lower_name = file_name.to_lowercase();
    if !lower_name.starts_with("fp-") {
        return false;
    }
    match path.extension().and_then(|s| s.to_str()).map(|s| s.to_lowercase()) {
        Some(ext) if ext == "png" || ext == "pdf" || ext == "svg" => true,
        _ => false,
    }
}

fn extract_plan_prefix_from_filename(file_name: &str) -> String {
    let stem = Path::new(file_name)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or(file_name)
        .trim();
    let lower = stem.to_lowercase();
    let markers = [" - page ", " - dark", " (pages ", " ("];
    let cut_idx = markers
        .iter()
        .filter_map(|m| lower.find(m))
        .min()
        .unwrap_or(stem.len());
    stem[..cut_idx].trim().to_string()
}

fn normalize_path_dedup_key(path: &Path) -> String {
    let s = path.to_string_lossy().replace('/', "\\");
    if cfg!(target_os = "windows") {
        s.to_lowercase()
    } else {
        s
    }
}

fn load_kneeboard_ledger(ledger_path: &Path) -> Vec<String> {
    if let Ok(raw) = fs::read_to_string(ledger_path) {
        if let Ok(list) = serde_json::from_str::<Vec<String>>(&raw) {
            return list;
        }
    }
    Vec::new()
}

fn save_kneeboard_ledger(ledger_path: &Path, paths: &[String]) {
    if let Some(parent) = ledger_path.parent() {
        let _ = fs::create_dir_all(parent);
    }
    if let Ok(json) = serde_json::to_string_pretty(paths) {
        let _ = fs::write(ledger_path, json);
    }
}

fn record_exported_kneeboard_path_in_ledger(path: &Path, ledger_path: &Path) {
    if !is_gtfo_flight_plan_export_file(path) {
        return;
    }
    let mut seen = std::collections::HashSet::new();
    let mut cleaned: Vec<String> = Vec::new();
    for existing in load_kneeboard_ledger(ledger_path) {
        let p = PathBuf::from(&existing);
        if is_gtfo_flight_plan_export_file(&p) {
            let key = normalize_path_dedup_key(&p);
            if seen.insert(key) {
                cleaned.push(p.to_string_lossy().to_string());
            }
        }
    }
    let target_key = normalize_path_dedup_key(path);
    if seen.insert(target_key) {
        cleaned.push(path.to_string_lossy().to_string());
    }
    save_kneeboard_ledger(ledger_path, &cleaned);
}

fn modified_ms_from_metadata(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok())
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn now_epoch_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn prune_temp_pdf_cache_in_dir(dir: &Path, older_than_days: Option<u64>) -> (u64, u64, u64) {
    if !dir.exists() {
        return (0, 0, 0);
    }
    let cutoff_ms = older_than_days.map(|days| {
        now_epoch_ms().saturating_sub(days.saturating_mul(86_400_000))
    });
    let mut deleted: u64 = 0;
    let mut freed: u64 = 0;
    let mut remaining: u64 = 0;

    if let Ok(entries) = fs::read_dir(dir) {
        for entry in entries.flatten() {
            let path = entry.path();
            if let Ok(meta) = entry.metadata() {
                if !meta.is_file() {
                    continue;
                }
                let is_pdf = path
                    .extension()
                    .and_then(|s| s.to_str())
                    .map(|s| s.eq_ignore_ascii_case("pdf"))
                    .unwrap_or(false);
                if !is_pdf {
                    continue;
                }
                if let Some(cutoff) = cutoff_ms {
                    let mod_ms = modified_ms_from_metadata(&meta);
                    if mod_ms >= cutoff {
                        continue;
                    }
                }
                let len = meta.len();
                match fs::remove_file(&path) {
                    Ok(_) => {
                        deleted += 1;
                        freed += len;
                    }
                    Err(_) => {
                        remaining += 1;
                    }
                }
            }
        }
    }

    (deleted, freed, remaining)
}

fn push_kneeboard_export_entry(
    file_path: &Path,
    folder_label: String,
    seen_keys: &mut std::collections::HashSet<String>,
    out_files: &mut Vec<KneeboardExportFileEntry>,
) {
    if !is_gtfo_flight_plan_export_file(file_path) {
        return;
    }
    let dedup_key = normalize_path_dedup_key(file_path);
    if !seen_keys.insert(dedup_key) {
        return;
    }
    let meta = match fs::metadata(file_path) {
        Ok(m) => m,
        Err(_) => return,
    };
    let file_name = file_path
        .file_name()
        .and_then(|s| s.to_str())
        .unwrap_or_default()
        .to_string();
    let folder = file_path
        .parent()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default();
    let extension = file_path
        .extension()
        .and_then(|s| s.to_str())
        .map(|s| s.to_lowercase())
        .unwrap_or_default();
    let plan_prefix = extract_plan_prefix_from_filename(&file_name);

    out_files.push(KneeboardExportFileEntry {
        path: file_path.to_string_lossy().to_string(),
        file_name,
        folder,
        folder_label,
        plan_prefix,
        extension,
        size_bytes: meta.len(),
        modified_ms: modified_ms_from_metadata(&meta),
    });
}

fn scan_kneeboard_exports_in_dirs(
    kneeboard_root: Option<&Path>,
    target_dir: Option<&Path>,
    ledger_path: &Path,
    temp_dir: &Path,
) -> KneeboardExportStats {
    let mut seen_keys = std::collections::HashSet::new();
    let mut files: Vec<KneeboardExportFileEntry> = Vec::new();

    if let Some(dir) = target_dir {
        let label = dir
            .file_name()
            .and_then(|s| s.to_str())
            .unwrap_or("Target Folder")
            .to_string();
        if let Ok(entries) = fs::read_dir(dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_file() {
                    push_kneeboard_export_entry(&p, label.clone(), &mut seen_keys, &mut files);
                }
            }
        }
    } else {
        if let Some(root) = kneeboard_root {
            if root.is_dir() {
                if let Ok(entries) = fs::read_dir(root) {
                    for entry in entries.flatten() {
                        let p = entry.path();
                        if p.is_file() {
                            push_kneeboard_export_entry(
                                &p,
                                "General Kneeboard".to_string(),
                                &mut seen_keys,
                                &mut files,
                            );
                        } else if p.is_dir() {
                            let child_label = p
                                .file_name()
                                .and_then(|s| s.to_str())
                                .unwrap_or("Aircraft")
                                .to_string();
                            if let Ok(sub_entries) = fs::read_dir(&p) {
                                for sub in sub_entries.flatten() {
                                    let sp = sub.path();
                                    if sp.is_file() {
                                        push_kneeboard_export_entry(
                                            &sp,
                                            child_label.clone(),
                                            &mut seen_keys,
                                            &mut files,
                                        );
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Also scan custom-folder exports tracked in the JSON ledger and prune missing files
        let ledger_entries = load_kneeboard_ledger(ledger_path);
        if !ledger_entries.is_empty() {
            let mut pruned_ledger = Vec::new();
            let mut ledger_changed = false;
            for raw_path in ledger_entries {
                let p = PathBuf::from(&raw_path);
                if is_gtfo_flight_plan_export_file(&p) {
                    let label = p
                        .parent()
                        .and_then(|par| par.file_name())
                        .and_then(|s| s.to_str())
                        .unwrap_or("Custom Folder")
                        .to_string();
                    push_kneeboard_export_entry(&p, label, &mut seen_keys, &mut files);
                    pruned_ledger.push(raw_path);
                } else {
                    ledger_changed = true;
                }
            }
            if ledger_changed {
                save_kneeboard_ledger(ledger_path, &pruned_ledger);
            }
        }
    }

    files.sort_by(|a, b| b.modified_ms.cmp(&a.modified_ms));

    let export_file_count = files.len() as u64;
    let export_total_bytes: u64 = files.iter().map(|f| f.size_bytes).sum();
    let distinct_plans: std::collections::HashSet<(String, String)> = files
        .iter()
        .map(|f| (f.folder.to_lowercase(), f.plan_prefix.to_lowercase()))
        .collect();
    let export_plan_count = distinct_plans.len() as u64;

    let mut temp_pdf_count: u64 = 0;
    let mut temp_pdf_bytes: u64 = 0;
    if temp_dir.is_dir() {
        if let Ok(entries) = fs::read_dir(temp_dir) {
            for entry in entries.flatten() {
                let p = entry.path();
                if let Ok(meta) = entry.metadata() {
                    if meta.is_file()
                        && p.extension()
                            .and_then(|s| s.to_str())
                            .map(|s| s.eq_ignore_ascii_case("pdf"))
                            .unwrap_or(false)
                    {
                        temp_pdf_count += 1;
                        temp_pdf_bytes += meta.len();
                    }
                }
            }
        }
    }

    KneeboardExportStats {
        kneeboard_root: kneeboard_root
            .map(|p| p.to_string_lossy().to_string())
            .unwrap_or_default(),
        export_file_count,
        export_plan_count,
        export_total_bytes,
        temp_pdf_dir: temp_dir.to_string_lossy().to_string(),
        temp_pdf_count,
        temp_pdf_bytes,
        files,
    }
}

#[allow(clippy::too_many_arguments)]
fn clear_kneeboard_exports_in_dirs(
    kneeboard_root: Option<&Path>,
    target_dir: Option<&Path>,
    ledger_path: &Path,
    temp_dir: &Path,
    plan_prefix: Option<&str>,
    extensions: Option<&[String]>,
    older_than_days: Option<u64>,
    clear_exports: bool,
    include_temp_pdfs: bool,
) -> ClearKneeboardExportsResult {
    let mut deleted_files: u64 = 0;
    let mut freed_bytes: u64 = 0;
    let mut remaining_files: u64 = 0;
    let mut deleted_temp_pdfs: u64 = 0;
    let mut freed_temp_bytes: u64 = 0;

    if clear_exports {
        let stats = scan_kneeboard_exports_in_dirs(kneeboard_root, target_dir, ledger_path, temp_dir);
        let cutoff_ms = older_than_days.map(|days| {
            now_epoch_ms().saturating_sub(days.saturating_mul(86_400_000))
        });
        let prefix_filter = plan_prefix
            .map(|s| s.trim().to_lowercase())
            .filter(|s| !s.is_empty());
        let ext_filter: Option<Vec<String>> = extensions.map(|list| {
            list.iter()
                .map(|e| e.trim().trim_start_matches('.').to_lowercase())
                .filter(|e| !e.is_empty())
                .collect()
        });

        for entry in stats.files {
            if let Some(ref wanted_prefix) = prefix_filter {
                if entry.plan_prefix.to_lowercase() != *wanted_prefix {
                    continue;
                }
            }
            if let Some(ref wanted_exts) = ext_filter {
                if !wanted_exts.iter().any(|e| *e == entry.extension) {
                    continue;
                }
            }
            if let Some(cutoff) = cutoff_ms {
                if entry.modified_ms >= cutoff {
                    continue;
                }
            }

            let path = PathBuf::from(&entry.path);
            if !is_gtfo_flight_plan_export_file(&path) {
                continue;
            }
            match fs::remove_file(&path) {
                Ok(_) => {
                    deleted_files += 1;
                    freed_bytes += entry.size_bytes;
                }
                Err(_) => {
                    remaining_files += 1;
                }
            }
        }

        // Prune removed / missing files out of ledger
        let existing_ledger = load_kneeboard_ledger(ledger_path);
        if !existing_ledger.is_empty() {
            let kept: Vec<String> = existing_ledger
                .into_iter()
                .filter(|raw| is_gtfo_flight_plan_export_file(Path::new(raw)))
                .collect();
            save_kneeboard_ledger(ledger_path, &kept);
        }
    }

    if include_temp_pdfs {
        let (del_temp, freed_temp, rem_temp) =
            prune_temp_pdf_cache_in_dir(temp_dir, older_than_days);
        deleted_temp_pdfs = del_temp;
        freed_temp_bytes = freed_temp;
        remaining_files += rem_temp;
    }

    ClearKneeboardExportsResult {
        deleted_files,
        freed_bytes,
        remaining_files,
        deleted_temp_pdfs,
        freed_temp_bytes,
    }
}

fn resolve_optional_kneeboard_root(dcs_saved_games_path: Option<String>) -> Option<PathBuf> {
    resolve_aircraft_kneeboard_dir(dcs_saved_games_path, "ALL".to_string())
        .ok()
        .map(PathBuf::from)
}

#[tauri::command]
fn get_kneeboard_export_stats(
    dcs_saved_games_path: Option<String>,
    target_dir: Option<String>,
) -> Result<KneeboardExportStats, String> {
    let root = resolve_optional_kneeboard_root(dcs_saved_games_path);
    let target = target_dir
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    Ok(scan_kneeboard_exports_in_dirs(
        root.as_deref(),
        target.as_deref(),
        &kneeboard_exports_ledger_path(),
        &temp_pdf_cache_dir(),
    ))
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
fn clear_kneeboard_exports(
    dcs_saved_games_path: Option<String>,
    target_dir: Option<String>,
    plan_prefix: Option<String>,
    extensions: Option<Vec<String>>,
    older_than_days: Option<u64>,
    clear_exports: Option<bool>,
    include_temp_pdfs: Option<bool>,
) -> Result<ClearKneeboardExportsResult, String> {
    let root = resolve_optional_kneeboard_root(dcs_saved_games_path);
    let target = target_dir
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from);
    Ok(clear_kneeboard_exports_in_dirs(
        root.as_deref(),
        target.as_deref(),
        &kneeboard_exports_ledger_path(),
        &temp_pdf_cache_dir(),
        plan_prefix.as_deref(),
        extensions.as_deref(),
        older_than_days,
        clear_exports.unwrap_or(true),
        include_temp_pdfs.unwrap_or(false),
    ))
}

#[tauri::command]
fn track_kneeboard_export_file(file_path: String) -> Result<(), String> {
    let trimmed = file_path.trim();
    if !trimmed.is_empty() {
        record_exported_kneeboard_path_in_ledger(
            Path::new(trimmed),
            &kneeboard_exports_ledger_path(),
        );
    }
    Ok(())
}

#[tauri::command]
fn install_jf17_custom_airspace(
    dcs_world_root_path: Option<String>,
    file_name: String,
    content: String,
) -> Result<String, String> {
    let base_root = match dcs_world_root_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_world_root_path)
        }
    };

    let target_dir = base_root
        .join("Mods")
        .join("aircraft")
        .join("JF-17")
        .join("Customization")
        .join("airspace");

    fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Failed to create JF-17 Custom Airspace directory {:?}: {}", target_dir, e))?;

    let clean_file_name = if file_name.trim().is_empty() {
        "Custom_AirSpace_Syria.lua".to_string()
    } else {
        validate_safe_single_segment(&file_name, "file_name")?
    };

    let target_file = target_dir.join(&clean_file_name);
    fs::write(&target_file, content.as_bytes())
        .map_err(|e| format!("Failed to write JF-17 Custom Airspace file {:?}: {}", target_file, e))?;

    Ok(target_file.to_string_lossy().to_string())
}

#[tauri::command]
fn get_jf17_custom_airspace_path(dcs_world_root_path: Option<String>) -> Result<String, String> {
    let base_root = match dcs_world_root_path {
        Some(ref p) if !p.trim().is_empty() => PathBuf::from(p.trim()),
        _ => {
            let env = detect_dcs_paths(None, None)?;
            PathBuf::from(env.active_world_root_path)
        }
    };

    let target_dir = base_root
        .join("Mods")
        .join("aircraft")
        .join("JF-17")
        .join("Customization")
        .join("airspace");

    Ok(target_dir.to_string_lossy().to_string())
}

#[tauri::command]
async fn fetch_portal_api(
    endpoint_url: String,
    access_token: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = build_portal_http_client(&endpoint_url, 15)?;

    let mut req = client
        .get(&endpoint_url)
        .header("Accept", "application/json");

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach portal endpoint: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Portal returned HTTP {}", resp.status().as_u16()));
    }

    resp.json::<serde_json::Value>().await.map_err(|e| format!("Failed to parse JSON response: {}", e))
}

#[tauri::command]
async fn send_portal_api_request(
    endpoint_url: String,
    method: Option<String>,
    body: Option<serde_json::Value>,
    access_token: Option<String>,
) -> Result<serde_json::Value, String> {
    let client = build_portal_http_client(&endpoint_url, 20)?;

    let method_str = method.unwrap_or_else(|| "GET".to_string()).to_uppercase();
    let http_method = match method_str.as_str() {
        "POST" => reqwest::Method::POST,
        "PATCH" => reqwest::Method::PATCH,
        "PUT" => reqwest::Method::PUT,
        "DELETE" => reqwest::Method::DELETE,
        _ => reqwest::Method::GET,
    };

    let mut req = client
        .request(http_method, &endpoint_url)
        .header("Accept", "application/json");

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    if let Some(b) = body {
        req = req.json(&b);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to reach portal endpoint: {}", e))?;

    let status = resp.status();
    let body_text = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {}", e))?;

    if !status.is_success() {
        let extracted_msg = serde_json::from_str::<serde_json::Value>(&body_text)
            .ok()
            .and_then(|err_json| {
                err_json
                    .get("message")
                    .or_else(|| err_json.get("error"))
                    .and_then(|m| m.as_str())
                    .map(|s| s.to_string())
            });

        if status == reqwest::StatusCode::UNAUTHORIZED {
            return Err(format!(
                "HTTP 401: {}",
                extracted_msg.unwrap_or_else(|| body_text.clone())
            ));
        }

        if let Some(msg) = extracted_msg {
            return Err(msg);
        }

        return Err(format!("Portal returned HTTP {}: {}", status.as_u16(), body_text));
    }

    if body_text.trim().is_empty() {
        return Ok(serde_json::json!({ "success": true }));
    }

    serde_json::from_str::<serde_json::Value>(&body_text)
        .map_err(|e| format!("Failed to parse JSON response: {}", e))
}

#[tauri::command]
async fn fetch_portal_text(
    endpoint_url: String,
    access_token: Option<String>,
) -> Result<String, String> {
    let client = build_portal_http_client(&endpoint_url, 15)?;

    let mut req = client.get(&endpoint_url);

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to fetch portal text: {}", e))?;

    let status = resp.status();
    if status == reqwest::StatusCode::UNPROCESSABLE_ENTITY {
        let reason = resp
            .json::<serde_json::Value>()
            .await
            .ok()
            .and_then(|body| body.get("error").and_then(|e| e.as_str()).map(str::to_string));
        return Err(reason.unwrap_or_else(|| "Portal returned HTTP 422".to_string()));
    }

    if !status.is_success() {
        return Err(format!("Portal returned HTTP {}", status.as_u16()));
    }

    resp.text().await.map_err(|e| format!("Failed to read response body: {}", e))
}

#[derive(serde::Serialize, serde::Deserialize, Clone, Debug)]
pub struct PortalDownloadResponse {
    pub content: String,
    pub filename: Option<String>,
}

#[tauri::command]
async fn fetch_portal_download(
    endpoint_url: String,
    access_token: Option<String>,
) -> Result<PortalDownloadResponse, String> {
    let client = build_portal_http_client(&endpoint_url, 20)?;

    let mut req = client.get(&endpoint_url);

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to fetch download from portal: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Portal returned HTTP {}", resp.status().as_u16()));
    }

    let filename = resp
        .headers()
        .get("content-disposition")
        .and_then(|h| h.to_str().ok())
        .and_then(|cd| {
            for part in cd.split(';') {
                let p = part.trim();
                if p.starts_with("filename=") {
                    let raw = p.trim_start_matches("filename=").trim_matches('"').trim_matches('\'').trim();
                    if !raw.is_empty() {
                        return Some(raw.to_string());
                    }
                }
            }
            None
        });

    let content = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read response body: {}", e))?;

    Ok(PortalDownloadResponse { content, filename })
}

#[tauri::command]
async fn fetch_portal_binary(
    endpoint_url: String,
    access_token: Option<String>,
) -> Result<String, String> {
    let client = build_portal_http_client(&endpoint_url, 30)?;

    let mut req = client.get(&endpoint_url);

    if let Some(token) = resolve_bearer_token_for_url(&endpoint_url, access_token) {
        req = req.bearer_auth(token);
    }

    let resp = req
        .send()
        .await
        .map_err(|e| format!("Failed to fetch binary data: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Portal returned HTTP {}", resp.status().as_u16()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read response body bytes: {}", e))?;

    use base64::Engine;
    Ok(base64::engine::general_purpose::STANDARD.encode(&bytes))
}

#[tauri::command]
fn open_local_path(path: String) -> Result<(), String> {
    let safe_path = validate_open_local_path_target(&path)?;
    open_in_default_app(&safe_path.to_string_lossy())
        .map_err(|e| format!("Failed to open path: {}", e))
}

#[derive(Debug, Serialize, Deserialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct DcsNicknameInfo {
    pub current_nickname: Option<String>,
    pub nicknames: Vec<String>,
    pub file_path: String,
    pub file_exists: bool,
}

fn parse_nicknames_lua(content: &str) -> Vec<(usize, String)> {
    let mut entries = Vec::new();
    for line in content.lines() {
        let trimmed = line.trim();
        if !trimmed.starts_with('[') {
            continue;
        }
        if let Some(close_bracket) = trimmed.find(']') {
            let idx_str = trimmed[1..close_bracket].trim();
            if let Ok(idx) = idx_str.parse::<usize>() {
                if let Some(eq_pos) = trimmed[close_bracket..].find('=') {
                    let after_eq = trimmed[close_bracket + eq_pos + 1..].trim();
                    let quote_char = if after_eq.starts_with('"') {
                        Some('"')
                    } else if after_eq.starts_with('\'') {
                        Some('\'')
                    } else {
                        None
                    };
                    if let Some(q) = quote_char {
                        let rest = &after_eq[1..];
                        if let Some(end_quote) = rest.find(q) {
                            let name = &rest[..end_quote];
                            entries.push((idx, name.to_string()));
                        }
                    }
                }
            }
        }
    }
    entries.sort_by_key(|&(idx, _)| idx);
    entries
}

fn serialize_nicknames_lua(names: &[String]) -> String {
    let mut out = String::from("nicknames = \r\n{\r\n");
    for (i, name) in names.iter().enumerate() {
        let safe_name = name
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('\r', "\\r")
            .replace('\n', "\\n");
        out.push_str(&format!("\t[{}] = \"{}\",\r\n", i + 1, safe_name));
    }
    out.push_str("} -- end of nicknames\r\n");
    out
}

fn resolve_nicknames_file(dcs_saved_games_path: &str) -> (PathBuf, Option<PathBuf>) {
    let base_dcs = PathBuf::from(dcs_saved_games_path);
    let config_file = base_dcs.join("Config").join("nicknames.lua");
    let mission_file = base_dcs.join("MissionEditor").join("nicknames.lua");

    if config_file.exists() && mission_file.exists() {
        (config_file, Some(mission_file))
    } else if config_file.exists() {
        (config_file, None)
    } else if mission_file.exists() {
        (mission_file, None)
    } else {
        (config_file, None)
    }
}

#[tauri::command]
fn get_dcs_nickname(dcs_saved_games_path: String) -> Result<DcsNicknameInfo, String> {
    let (primary_path, _) = resolve_nicknames_file(&dcs_saved_games_path);
    if !primary_path.exists() {
        return Ok(DcsNicknameInfo {
            current_nickname: None,
            nicknames: Vec::new(),
            file_path: primary_path.to_string_lossy().to_string(),
            file_exists: false,
        });
    }

    let content = fs::read_to_string(&primary_path)
        .map_err(|e| format!("Failed to read {:?}: {}", primary_path, e))?;

    let entries = parse_nicknames_lua(&content);
    let nicknames: Vec<String> = entries.into_iter().map(|(_, n)| n).collect();
    let current_nickname = nicknames.first().cloned();

    Ok(DcsNicknameInfo {
        current_nickname,
        nicknames,
        file_path: primary_path.to_string_lossy().to_string(),
        file_exists: true,
    })
}

#[tauri::command]
fn update_dcs_nickname(
    dcs_saved_games_path: String,
    new_nickname: String,
) -> Result<DcsNicknameInfo, String> {
    let trimmed = new_nickname.trim();
    if trimmed.is_empty() {
        return Err("Nickname cannot be empty.".to_string());
    }

    let (primary_path, secondary_path) = resolve_nicknames_file(&dcs_saved_games_path);

    let mut existing_nicknames = Vec::new();
    if primary_path.exists() {
        if let Ok(content) = fs::read_to_string(&primary_path) {
            let entries = parse_nicknames_lua(&content);
            existing_nicknames = entries.into_iter().map(|(_, n)| n).collect();
        }
    }

    // Remove any existing occurrences of trimmed to avoid duplicates
    existing_nicknames.retain(|n| n != trimmed);

    // Prepend to slot 1
    existing_nicknames.insert(0, trimmed.to_string());

    let formatted_lua = serialize_nicknames_lua(&existing_nicknames);

    if let Some(parent) = primary_path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create directory {:?}: {}", parent, e))?;
    }
    fs::write(&primary_path, formatted_lua.as_bytes())
        .map_err(|e| format!("Failed to write to {:?}: {}", primary_path, e))?;

    if let Some(sec) = secondary_path {
        if let Some(parent) = sec.parent() {
            let _ = fs::create_dir_all(parent);
        }
        let _ = fs::write(&sec, formatted_lua.as_bytes());
    }

    Ok(DcsNicknameInfo {
        current_nickname: Some(trimmed.to_string()),
        nicknames: existing_nicknames,
        file_path: primary_path.to_string_lossy().to_string(),
        file_exists: true,
    })
}

const DCS_CONNECT_HOOK_PORT: u16 = 12348;
const DCS_CONNECT_HOOK_FILENAME: &str = "GTFO-Companion-Connect.lua";
static DCS_LAUNCH_GENERATION: AtomicU64 = AtomicU64::new(0);

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DcsExecutableInfo {
    pub found: bool,
    pub executable_path: Option<String>,
    pub resolved_root: String,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DcsLaunchResult {
    pub executable_path: String,
    pub server_address: String,
    pub used_password: bool,
    pub pid: Option<u32>,
    pub mode: String,
    pub hook_path: String,
    pub launcher_bypassed_in_options: bool,
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DcsLaunchStatusEvent {
    pub server_name: Option<String>,
    pub server_address: String,
    pub stage: String,
    pub message: String,
    pub pid: Option<u32>,
}

fn emit_dcs_launch_status(
    app: &AppHandle,
    server_name: Option<&str>,
    server_address: &str,
    stage: &str,
    message: impl Into<String>,
    pid: Option<u32>,
) {
    let _ = app.emit(
        "dcs-launch-status",
        DcsLaunchStatusEvent {
            server_name: server_name.map(|s| s.to_string()),
            server_address: server_address.to_string(),
            stage: stage.to_string(),
            message: message.into(),
            pid,
        },
    );
}

fn build_dcs_connect_hook_lua() -> &'static str {
    r#"-- ==============================================================================
-- GTFO-Companion-Connect.lua
-- Auto-managed by GTFO Companion App. Do not edit manually.
-- Listens on localhost UDP 12348 inside the DCS GUI environment to trigger
-- net.start_client(addr, pass).
-- ==============================================================================

package.path  = package.path .. ";.\\LuaSocket\\?.lua;.\\Scripts\\?.lua"
package.cpath = package.cpath .. ";.\\LuaSocket\\?.dll"

local socket = nil
pcall(function()
    socket = require("socket")
end)

local UpdateManager = nil
pcall(function()
    UpdateManager = require("UpdateManager")
end)

local lfs = nil
pcall(function()
    lfs = require("lfs")
end)

local hookSocket = nil
local lastRequestId = nil
local hook = {}

local function loadHookAuthToken()
    if not lfs or not lfs.writedir then
        return nil
    end
    local keyPath = lfs.writedir() .. "Config/GTFO-Companion-Hook.key"
    local f = io.open(keyPath, "r")
    if not f then
        return nil
    end
    local content = f:read("*a")
    f:close()
    if type(content) ~= "string" then
        return nil
    end
    local trimmed = content:gsub("^%s+", ""):gsub("%s+$", "")
    if trimmed == "" then
        return nil
    end
    return trimmed
end

local function loadConfiguredNickname()
    if not lfs or not lfs.writedir then
        return nil
    end
    local candidates = {
        lfs.writedir() .. "Config/nicknames.lua",
        lfs.writedir() .. "MissionEditor/nicknames.lua",
    }
    for _, path in ipairs(candidates) do
        local attr = lfs.attributes(path)
        if attr and attr.mode == "file" then
            local chunk = loadfile(path)
            if chunk then
                local env = {}
                setfenv(chunk, env)
                local ok = pcall(chunk)
                if ok and type(env.nicknames) == "table" and type(env.nicknames[1]) == "string" and env.nicknames[1] ~= "" then
                    return env.nicknames[1]
                end
            end
        end
    end
    return nil
end

local function initSocket()
    if not socket then
        pcall(function()
            socket = require("socket")
        end)
    end

    if socket and not hookSocket then
        pcall(function()
            local s = socket.udp()
            local ok, err = s:setsockname("127.0.0.1", 12348)
            if ok then
                s:settimeout(0)
                hookSocket = s
                log.write('GTFO-Companion', log.INFO, 'UDP Connect Hook Listener started on 127.0.0.1:12348')
            else
                pcall(function() s:close() end)
                log.write('GTFO-Companion', log.WARNING, 'Failed to bind UDP Connect Hook on 127.0.0.1:12348: ' .. tostring(err))
            end
        end)
    end
end

local function parseConnectPayload(data)
    local payload = {
        id = "",
        addr = "",
        pass = "",
        token = ""
    }
    local firstLine = true
    for line in (data .. "\n"):gmatch("([^\r\n]*)\r?\n") do
        if firstLine then
            firstLine = false
            if line ~= "CONNECT_V1" then
                return nil
            end
        elseif line ~= "" then
            local k, v = line:match("^([^=]+)=(.*)$")
            if k then
                payload[k] = v or ""
            end
        end
    end
    if payload.addr == "" then
        return nil
    end
    return payload
end

local function handlePacket(data, ip, port)
    if ip ~= "127.0.0.1" then
        return
    end

    if data == "PING" then
        if hookSocket and port then
            pcall(function()
                hookSocket:sendto("PONG:GTFO-COMPANION", ip, port)
            end)
        end
        return
    end

    if data:sub(1, 10) == "CONNECT_V1" then
        local payload = parseConnectPayload(data)
        if not payload then
            log.write('GTFO-Companion', log.WARNING, 'Ignored malformed CONNECT_V1 packet.')
            return
        end

        local expectedToken = loadHookAuthToken()
        if expectedToken and payload.token ~= expectedToken then
            log.write('GTFO-Companion', log.WARNING, 'Rejected unauthenticated CONNECT_V1 packet.')
            return
        end

        local reqId = payload.id or ""
        if hookSocket and port then
            pcall(function()
                hookSocket:sendto("ACK:" .. reqId, ip, port)
            end)
        end

        if reqId ~= "" and reqId == lastRequestId then
            return
        end
        if reqId ~= "" then
            lastRequestId = reqId
        end

        local ok, err = pcall(function()
            local configuredNick = loadConfiguredNickname()
            if configuredNick and net and net.set_name then
                net.set_name(configuredNick)
                log.write('GTFO-Companion', log.INFO, 'Loaded nickname from nicknames.lua: ' .. tostring(configuredNick))
            end
            log.write('GTFO-Companion', log.INFO, 'Connecting to multiplayer server: ' .. tostring(payload.addr))
            if net and net.start_client then
                net.start_client(payload.addr, payload.pass or "")
            else
                error('net.start_client is unavailable in current Lua state')
            end
        end)

        if not ok then
            log.write('GTFO-Companion', log.ERROR, 'Failed to execute connect command: ' .. tostring(err))
        end
    end
end

local function processCommands()
    if not hookSocket then
        initSocket()
    end

    if hookSocket then
        for _ = 1, 8 do
            local data, ip, port = hookSocket:receivefrom()
            if not data then
                break
            end
            handlePacket(data, ip, port)
        end
    end
    return false
end

if UpdateManager and UpdateManager.add then
    UpdateManager.add(processCommands)
end

function hook.onMissionLoadEnd()
    initSocket()
end

function hook.onSimulationStart()
    initSocket()
end

function hook.onSimulationFrame()
    processCommands()
end

function hook.onSimulationStop()
    initSocket()
end

initSocket()
if DCS and DCS.setUserCallbacks then
    DCS.setUserCallbacks(hook)
    log.write('GTFO-Companion', log.INFO, 'GTFO Companion Connect Hook registered with DCS.setUserCallbacks.')
end
"#
}

const DCS_CONNECT_HOOK_KEY_FILENAME: &str = "GTFO-Companion-Hook.key";

fn ensure_dcs_connect_hook_key(
    saved_games_dir: &Path,
    preferred_key: Option<&str>,
) -> Result<String, String> {
    let config_dir = saved_games_dir.join("Config");
    fs::create_dir_all(&config_dir).map_err(|e| {
        format!(
            "Failed to create DCS Config directory '{}': {}",
            config_dir.display(),
            e
        )
    })?;
    let key_path = config_dir.join(DCS_CONNECT_HOOK_KEY_FILENAME);

    if let Some(preferred) = preferred_key.map(str::trim).filter(|k| k.len() >= 16) {
        let needs_write = fs::read_to_string(&key_path)
            .map(|existing| existing.trim() != preferred)
            .unwrap_or(true);
        if needs_write {
            fs::write(&key_path, preferred.as_bytes()).map_err(|e| {
                format!(
                    "Failed to write DCS connect hook key '{}': {}",
                    key_path.display(),
                    e
                )
            })?;
        }
        return Ok(preferred.to_string());
    }

    if let Ok(existing) = fs::read_to_string(&key_path) {
        let trimmed = existing.trim();
        if trimmed.len() >= 16 && trimmed.chars().all(|c| c.is_ascii_hexdigit()) {
            return Ok(trimmed.to_string());
        }
    }

    let mut raw = [0u8; 16];
    rand::rng().fill_bytes(&mut raw);
    let key = hex::encode(raw);
    fs::write(&key_path, key.as_bytes()).map_err(|e| {
        format!(
            "Failed to write DCS connect hook key '{}': {}",
            key_path.display(),
            e
        )
    })?;
    Ok(key)
}

fn install_dcs_connect_hook_in_dir(saved_games_dir: &Path) -> Result<PathBuf, String> {
    let hooks_dir = saved_games_dir.join("Scripts").join("Hooks");
    fs::create_dir_all(&hooks_dir).map_err(|e| {
        format!(
            "Failed to create DCS Scripts\\Hooks directory '{}': {}",
            hooks_dir.display(),
            e
        )
    })?;

    let _ = ensure_dcs_connect_hook_key(saved_games_dir, None)?;
    let hook_path = hooks_dir.join(DCS_CONNECT_HOOK_FILENAME);
    let expected = build_dcs_connect_hook_lua();

    let needs_write = match fs::read_to_string(&hook_path) {
        Ok(existing) => existing != expected,
        Err(_) => true,
    };

    if needs_write {
        fs::write(&hook_path, expected.as_bytes()).map_err(|e| {
            format!(
                "Failed to write DCS connect hook '{}': {}",
                hook_path.display(),
                e
            )
        })?;
    }

    Ok(hook_path)
}

fn resolve_dcs_saved_games_dirs(
    custom_saved_games_path: Option<String>,
) -> Result<(PathBuf, Vec<PathBuf>), String> {
    let env_info = detect_dcs_paths(custom_saved_games_path.clone(), None)?;
    let primary = if let Some(custom) = custom_saved_games_path {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            PathBuf::from(trimmed)
        } else {
            PathBuf::from(&env_info.active_saved_games_path)
        }
    } else {
        PathBuf::from(&env_info.active_saved_games_path)
    };

    let mut dirs = vec![primary.clone()];
    for cand in env_info.detected_candidates {
        if cand.exists {
            let cand_path = PathBuf::from(&cand.path);
            let already = dirs.iter().any(|existing| {
                existing
                    .to_string_lossy()
                    .eq_ignore_ascii_case(&cand_path.to_string_lossy())
            });
            if !already {
                dirs.push(cand_path);
            }
        }
    }

    Ok((primary, dirs))
}

fn format_dcs_connect_payload_with_token(
    request_id: &str,
    server_address: &str,
    password: Option<&str>,
    hook_token: Option<&str>,
) -> Result<String, String> {
    let addr = server_address.trim();
    if addr.is_empty() {
        return Err("Server address cannot be empty.".to_string());
    }
    if addr.contains('\r') || addr.contains('\n') || addr.contains('\0') {
        return Err("Server address contains invalid control characters.".to_string());
    }

    let clean_pass = match password {
        Some(raw) => {
            if raw.contains('\r') || raw.contains('\n') || raw.contains('\0') {
                return Err("Server password contains invalid control characters.".to_string());
            }
            if raw.trim().is_empty() {
                ""
            } else {
                raw
            }
        }
        None => "",
    };

    let mut payload = format!(
        "CONNECT_V1\nid={}\naddr={}\npass={}",
        request_id, addr, clean_pass
    );

    if let Some(tok) = hook_token.map(str::trim).filter(|s| !s.is_empty()) {
        if tok.contains('\r') || tok.contains('\n') || tok.contains('\0') {
            return Err("Hook token contains invalid control characters.".to_string());
        }
        payload.push_str(&format!("\ntoken={}", tok));
    }

    Ok(payload)
}

fn format_dcs_connect_payload(
    request_id: &str,
    server_address: &str,
    password: Option<&str>,
) -> Result<String, String> {
    format_dcs_connect_payload_with_token(request_id, server_address, password, None)
}

fn set_dcs_options_launcher_value(content: &str, value: bool) -> Option<String> {
    let target_token = if value { "true" } else { "false" };
    let line_ending = if content.contains("\r\n") { "\r\n" } else { "\n" };
    let has_trailing_newline = content.ends_with('\n');
    let mut lines: Vec<String> = content.lines().map(|l| l.to_string()).collect();

    for line in &mut lines {
        let trimmed = line.trim_start();
        if trimmed.starts_with("[\"launcher\"]") {
            if let Some(eq_idx) = line.find('=') {
                let after_eq = line[eq_idx + 1..].trim();
                let val_token = after_eq.trim_end_matches(',').trim();
                if val_token == target_token {
                    return None;
                }
                if val_token == "true" || val_token == "false" {
                    let prefix = &line[..eq_idx + 1];
                    let has_comma = after_eq.ends_with(',');
                    *line = if has_comma {
                        format!("{} {},", prefix, target_token)
                    } else {
                        format!("{} {}", prefix, target_token)
                    };
                    let mut out = lines.join(line_ending);
                    if has_trailing_newline {
                        out.push_str(line_ending);
                    }
                    return Some(out);
                }
            }
        }
    }

    let mut misc_idx: Option<usize> = None;
    for (idx, line) in lines.iter().enumerate() {
        let trimmed = line.trim_start();
        if trimmed.starts_with("[\"miscellaneous\"]") {
            misc_idx = Some(idx);
            break;
        }
    }

    let start_idx = misc_idx?;
    let mut brace_line_idx: Option<usize> = None;
    for idx in start_idx..lines.len().min(start_idx + 4) {
        let line = &lines[idx];
        if line.contains('{') && !line.contains('}') {
            brace_line_idx = Some(idx);
            break;
        }
    }

    let insert_after = brace_line_idx?;
    lines.insert(
        insert_after + 1,
        format!("\t\t[\"launcher\"] = {},", target_token),
    );
    let mut out = lines.join(line_ending);
    if has_trailing_newline {
        out.push_str(line_ending);
    }
    Some(out)
}

fn set_dcs_options_launcher_disabled(content: &str) -> Option<String> {
    set_dcs_options_launcher_value(content, false)
}

fn remove_dcs_options_launcher_line(content: &str) -> Option<String> {
    let line_ending = if content.contains("\r\n") { "\r\n" } else { "\n" };
    let has_trailing_newline = content.ends_with('\n');
    let mut lines: Vec<String> = content.lines().map(|l| l.to_string()).collect();
    let before = lines.len();
    lines.retain(|line| {
        let trimmed = line.trim_start();
        if !trimmed.starts_with("[\"launcher\"]") {
            return true;
        }
        if let Some(eq_idx) = line.find('=') {
            let val_token = line[eq_idx + 1..].trim().trim_end_matches(',').trim();
            return val_token != "false";
        }
        true
    });
    if lines.len() == before {
        return None;
    }
    let mut out = lines.join(line_ending);
    if has_trailing_newline {
        out.push_str(line_ending);
    }
    Some(out)
}

struct OptionsLauncherGuard {
    path: PathBuf,
    backup_path: PathBuf,
    original: String,
    modified: String,
    had_launcher_true: bool,
    restored: std::sync::atomic::AtomicBool,
}

impl OptionsLauncherGuard {
    fn apply(saved_games_dir: &Path) -> Option<Self> {
        let options_path = saved_games_dir.join("Config").join("options.lua");
        let backup_path = saved_games_dir.join("Config").join("options.lua.gtfo-bak");

        // Recover original options.lua if a prior run crashed before restoring it.
        if let Ok(stale_backup) = fs::read_to_string(&backup_path) {
            if !stale_backup.trim().is_empty() {
                let _ = fs::write(&options_path, stale_backup.as_bytes());
            }
            let _ = fs::remove_file(&backup_path);
        }

        let original = fs::read_to_string(&options_path).ok()?;
        let had_launcher_true = original.lines().any(|line| {
            let trimmed = line.trim_start();
            if !trimmed.starts_with("[\"launcher\"]") {
                return false;
            }
            line.find('=')
                .map(|eq_idx| line[eq_idx + 1..].trim().trim_end_matches(',').trim() == "true")
                .unwrap_or(false)
        });
        let modified = set_dcs_options_launcher_disabled(&original)?;
        let _ = fs::write(&backup_path, original.as_bytes());
        if fs::write(&options_path, modified.as_bytes()).is_err() {
            let _ = fs::remove_file(&backup_path);
            return None;
        }
        Some(Self {
            path: options_path,
            backup_path,
            original,
            modified,
            had_launcher_true,
            restored: std::sync::atomic::AtomicBool::new(false),
        })
    }

    fn restore(&self) {
        if self.restored.swap(true, Ordering::SeqCst) {
            return;
        }
        if let Ok(current) = fs::read_to_string(&self.path) {
            if current == self.modified {
                let _ = fs::write(&self.path, self.original.as_bytes());
                let _ = fs::remove_file(&self.backup_path);
                return;
            }
            // Even if DCS rewrote other lines in options.lua, revert the launcher flag we bypassed.
            let reverted = if self.had_launcher_true {
                set_dcs_options_launcher_value(&current, true)
            } else {
                remove_dcs_options_launcher_line(&current)
            };
            if let Some(updated) = reverted {
                let _ = fs::write(&self.path, updated.as_bytes());
            }
        }
        let _ = fs::remove_file(&self.backup_path);
    }
}

impl Drop for OptionsLauncherGuard {
    fn drop(&mut self) {
        self.restore();
    }
}

fn is_dcs_process_running() -> bool {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        if let Ok(output) = std::process::Command::new("tasklist")
            .args(["/FI", "IMAGENAME eq DCS.exe", "/NH"])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
        {
            let stdout = String::from_utf8_lossy(&output.stdout).to_ascii_lowercase();
            return stdout.contains("dcs.exe");
        }
        false
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

async fn udp_ping_dcs_hook(timeout_ms: u64) -> bool {
    let Ok(sock) = tokio::net::UdpSocket::bind("127.0.0.1:0").await else {
        return false;
    };
    if sock
        .send_to(b"PING", ("127.0.0.1", DCS_CONNECT_HOOK_PORT))
        .await
        .is_err()
    {
        return false;
    }

    let mut buf = [0u8; 128];
    match tokio::time::timeout(Duration::from_millis(timeout_ms), sock.recv_from(&mut buf)).await
    {
        Ok(Ok((len, _))) => {
            let reply = String::from_utf8_lossy(&buf[..len]);
            reply.starts_with("PONG:GTFO-COMPANION")
        }
        _ => false,
    }
}

async fn udp_send_connect_with_ack(
    request_id: &str,
    payload: &str,
    attempts: usize,
) -> Result<(), String> {
    let sock = tokio::net::UdpSocket::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("Failed to bind local UDP socket: {}", e))?;
    let expected_ack = format!("ACK:{}", request_id);
    let mut buf = [0u8; 256];

    for attempt in 1..=attempts {
        if let Err(e) = sock
            .send_to(payload.as_bytes(), ("127.0.0.1", DCS_CONNECT_HOOK_PORT))
            .await
        {
            if attempt == attempts {
                return Err(format!("Failed sending UDP connect command: {}", e));
            }
            tokio::time::sleep(Duration::from_millis(750)).await;
            continue;
        }

        if let Ok(Ok((len, _))) =
            tokio::time::timeout(Duration::from_millis(750), sock.recv_from(&mut buf)).await
        {
            let reply = String::from_utf8_lossy(&buf[..len]);
            if reply.trim() == expected_ack {
                return Ok(());
            }
        }

        if attempt < attempts {
            tokio::time::sleep(Duration::from_millis(750)).await;
        }
    }

    Err("Timed out waiting for DCS auto-connect hook acknowledgment on UDP 127.0.0.1:12348.".to_string())
}

fn read_new_dcs_log_chunk(log_path: &Path, cursor: &mut u64) -> String {
    let Ok(mut file) = fs::File::open(log_path) else {
        return String::new();
    };
    let Ok(meta) = file.metadata() else {
        return String::new();
    };
    let len = meta.len();
    if len < *cursor {
        *cursor = 0;
    }
    if len == *cursor {
        return String::new();
    }
    if file.seek(SeekFrom::Start(*cursor)).is_err() {
        return String::new();
    }
    let mut buf = Vec::new();
    if file.read_to_end(&mut buf).is_ok() {
        *cursor += buf.len() as u64;
        String::from_utf8_lossy(&buf).to_string()
    } else {
        String::new()
    }
}

fn resolve_dcs_exe_path_from_root(root: &Path) -> Option<PathBuf> {
    if root.is_file() {
        if let Some(file_name) = root.file_name().and_then(|n| n.to_str()) {
            if file_name.eq_ignore_ascii_case("DCS.exe") {
                return Some(root.to_path_buf());
            }
        }
    }

    let bin_exe = root.join("bin").join("DCS.exe");
    if bin_exe.is_file() {
        return Some(bin_exe);
    }

    let bin_mt_exe = root.join("bin-mt").join("DCS.exe");
    if bin_mt_exe.is_file() {
        return Some(bin_mt_exe);
    }

    None
}

fn resolve_effective_dcs_world_root(dcs_world_root_path: Option<String>) -> Result<PathBuf, String> {
    if let Some(custom) = dcs_world_root_path {
        let trimmed = custom.trim();
        if !trimmed.is_empty() {
            return Ok(PathBuf::from(trimmed));
        }
    }

    let env_info = detect_dcs_paths(None, None)?;
    Ok(PathBuf::from(env_info.active_world_root_path))
}

#[tauri::command]
fn resolve_dcs_executable(dcs_world_root_path: Option<String>) -> Result<DcsExecutableInfo, String> {
    let root = resolve_effective_dcs_world_root(dcs_world_root_path)?;
    let exe_path = resolve_dcs_exe_path_from_root(&root);

    Ok(DcsExecutableInfo {
        found: exe_path.is_some(),
        executable_path: exe_path.map(|p| p.to_string_lossy().to_string()),
        resolved_root: root.to_string_lossy().to_string(),
    })
}

#[tauri::command]
async fn launch_dcs_and_connect(
    app: AppHandle,
    dcs_world_root_path: Option<String>,
    dcs_saved_games_path: Option<String>,
    server_address: String,
    password: Option<String>,
    server_name: Option<String>,
) -> Result<DcsLaunchResult, String> {
    let my_gen = DCS_LAUNCH_GENERATION.fetch_add(1, Ordering::SeqCst) + 1;
    let now_nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let request_id = format!("{}-{}", now_nanos, my_gen);

    let _ = format_dcs_connect_payload(&request_id, &server_address, password.as_deref())?;
    let clean_addr = server_address.trim().to_string();
    let used_password = password
        .as_deref()
        .map(|p| !p.trim().is_empty())
        .unwrap_or(false);
    let server_label = server_name
        .as_deref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .unwrap_or(&clean_addr)
        .to_string();

    let root = resolve_effective_dcs_world_root(dcs_world_root_path)?;
    let exe_path = resolve_dcs_exe_path_from_root(&root).ok_or_else(|| {
        format!(
            "Could not locate DCS.exe under '{}'. Please configure your DCS World Core Installation Directory in Settings -> DCS Paths.",
            root.display()
        )
    })?;
    let exe_display = exe_path.to_string_lossy().to_string();

    emit_dcs_launch_status(
        &app,
        server_name.as_deref(),
        &clean_addr,
        "installing_hook",
        format!("Preparing DCS auto-connect hook for {}...", server_label),
        None,
    );

    let (primary_saved_games, all_saved_games) =
        resolve_dcs_saved_games_dirs(dcs_saved_games_path)?;
    let primary_hook_path = install_dcs_connect_hook_in_dir(&primary_saved_games)?;
    let hook_key = ensure_dcs_connect_hook_key(&primary_saved_games, None)?;
    for extra_dir in all_saved_games.iter().skip(1) {
        let _ = install_dcs_connect_hook_in_dir(extra_dir);
        let _ = ensure_dcs_connect_hook_key(extra_dir, Some(&hook_key));
    }
    let payload = format_dcs_connect_payload_with_token(
        &request_id,
        &server_address,
        password.as_deref(),
        Some(&hook_key),
    )?;
    let hook_display = primary_hook_path.to_string_lossy().to_string();

    if udp_ping_dcs_hook(350).await {
        emit_dcs_launch_status(
            &app,
            server_name.as_deref(),
            &clean_addr,
            "connecting",
            format!(
                "DCS World is already running — sending connect command to {} ({})...",
                server_label, clean_addr
            ),
            None,
        );

        udp_send_connect_with_ack(&request_id, &payload, 4).await?;

        let msg = format!(
            "Connect command sent to running DCS World instance. Joining {} ({}).",
            server_label, clean_addr
        );
        emit_dcs_launch_status(
            &app,
            server_name.as_deref(),
            &clean_addr,
            "connected",
            msg,
            None,
        );
        let _ = write_app_log_line(
            "INFO",
            "DCS",
            &format!(
                "Sent UDP connect command to running DCS World for {} ({}, password: {})",
                server_label, clean_addr, used_password
            ),
        );

        return Ok(DcsLaunchResult {
            executable_path: exe_display,
            server_address: clean_addr,
            used_password,
            pid: None,
            mode: "connected_running".to_string(),
            hook_path: hook_display,
            launcher_bypassed_in_options: false,
        });
    }

    if is_dcs_process_running() {
        return Err("DCS World is already running, but the GTFO Companion auto-connect hook was just installed and requires a DCS restart to load. Please close DCS World and click Launch DCS & Connect again.".to_string());
    }

    let options_guard = OptionsLauncherGuard::apply(&primary_saved_games);
    let launcher_bypassed_in_options = options_guard.is_some();

    let dcs_log_path = primary_saved_games.join("Logs").join("dcs.log");
    let initial_log_cursor = fs::metadata(&dcs_log_path).map(|m| m.len()).unwrap_or(0);

    let working_dir = exe_path
        .parent()
        .and_then(|parent| {
            let dir_name = parent.file_name().and_then(|n| n.to_str()).unwrap_or("");
            if dir_name.eq_ignore_ascii_case("bin") || dir_name.eq_ignore_ascii_case("bin-mt") {
                parent.parent().or(Some(parent))
            } else {
                Some(parent)
            }
        })
        .unwrap_or_else(|| root.as_path());

    emit_dcs_launch_status(
        &app,
        server_name.as_deref(),
        &clean_addr,
        "launching",
        format!("Launching DCS World for {}...", server_label),
        None,
    );

    let mut cmd = std::process::Command::new(&exe_path);
    cmd.arg("--no-launcher").current_dir(working_dir);

    let child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            if let Some(guard) = &options_guard {
                guard.restore();
            }
            return Err(format!("Failed to launch DCS.exe ({}): {}", exe_path.display(), e));
        }
    };

    let pid = child.id();
    let _ = write_app_log_line(
        "INFO",
        "DCS",
        &format!(
            "Launched DCS.exe ({}) for {} ({}, password: {}, options_launcher_bypass: {}) [pid={}]",
            exe_display, server_label, clean_addr, used_password, launcher_bypassed_in_options, pid
        ),
    );

    emit_dcs_launch_status(
        &app,
        server_name.as_deref(),
        &clean_addr,
        "waiting_for_dcs",
        format!(
            "DCS World launched [PID {}] — waiting for DCS main menu before connecting to {}...",
            pid, server_label
        ),
        Some(pid),
    );

    let app_bg = app.clone();
    let addr_bg = clean_addr.clone();
    let server_name_bg = server_name.clone();
    let label_bg = server_label.clone();

    tokio::spawn(async move {
        let mut child = child;
        let mut log_cursor = initial_log_cursor;
        let mut gui_init_done = false;
        let mut hook_ready = false;
        let mut first_pong_at: Option<Instant> = None;
        let deadline = Instant::now() + Duration::from_secs(180);

        while Instant::now() < deadline {
            if DCS_LAUNCH_GENERATION.load(Ordering::SeqCst) != my_gen {
                if let Some(guard) = &options_guard {
                    guard.restore();
                }
                return;
            }

            if let Ok(Some(status)) = child.try_wait() {
                if let Some(guard) = &options_guard {
                    guard.restore();
                }
                let err_msg = format!(
                    "DCS World exited before reaching the main menu ({}).",
                    status
                );
                emit_dcs_launch_status(
                    &app_bg,
                    server_name_bg.as_deref(),
                    &addr_bg,
                    "error",
                    err_msg.clone(),
                    Some(pid),
                );
                let _ = write_app_log_line("WARN", "DCS", &err_msg);
                return;
            }

            let chunk = read_new_dcs_log_chunk(&dcs_log_path, &mut log_cursor);
            if !chunk.is_empty() && chunk.contains("END OF INIT") {
                gui_init_done = true;
            }

            if udp_ping_dcs_hook(250).await {
                hook_ready = true;
                if first_pong_at.is_none() {
                    first_pong_at = Some(Instant::now());
                }
            }

            if hook_ready
                && (gui_init_done
                    || first_pong_at
                        .map(|t| t.elapsed() >= Duration::from_secs(8))
                        .unwrap_or(false))
            {
                break;
            }

            tokio::time::sleep(Duration::from_secs(1)).await;
        }

        if let Some(guard) = &options_guard {
            guard.restore();
        }

        if DCS_LAUNCH_GENERATION.load(Ordering::SeqCst) != my_gen {
            return;
        }

        if !hook_ready {
            let err_msg = "Timed out waiting for DCS World GUI & auto-connect hook. Verify DCS launched past the splash screen and check Saved Games\\DCS\\Logs\\dcs.log.".to_string();
            emit_dcs_launch_status(
                &app_bg,
                server_name_bg.as_deref(),
                &addr_bg,
                "error",
                err_msg.clone(),
                Some(pid),
            );
            let _ = write_app_log_line("WARN", "DCS", &err_msg);
            return;
        }

        emit_dcs_launch_status(
            &app_bg,
            server_name_bg.as_deref(),
            &addr_bg,
            "warming_up",
            format!(
                "DCS World main menu ready — waiting 3s before connecting to {}...",
                label_bg
            ),
            Some(pid),
        );

        for _ in 0..3 {
            tokio::time::sleep(Duration::from_secs(1)).await;
            if DCS_LAUNCH_GENERATION.load(Ordering::SeqCst) != my_gen {
                return;
            }
            if let Ok(Some(status)) = child.try_wait() {
                let err_msg = format!("DCS World exited before connecting ({}).", status);
                emit_dcs_launch_status(
                    &app_bg,
                    server_name_bg.as_deref(),
                    &addr_bg,
                    "error",
                    err_msg.clone(),
                    Some(pid),
                );
                let _ = write_app_log_line("WARN", "DCS", &err_msg);
                return;
            }
        }

        emit_dcs_launch_status(
            &app_bg,
            server_name_bg.as_deref(),
            &addr_bg,
            "connecting",
            format!("Sending server connection command to DCS World ({})...", addr_bg),
            Some(pid),
        );

        match udp_send_connect_with_ack(&request_id, &payload, 6).await {
            Ok(()) => {
                let ok_msg = format!(
                    "DCS World accepted the connect command and is joining {} ({}).",
                    label_bg, addr_bg
                );
                emit_dcs_launch_status(
                    &app_bg,
                    server_name_bg.as_deref(),
                    &addr_bg,
                    "connected",
                    ok_msg.clone(),
                    Some(pid),
                );
                let _ = write_app_log_line("INFO", "DCS", &ok_msg);
            }
            Err(e) => {
                let err_msg = format!("DCS World launched, but auto-connect failed: {}", e);
                emit_dcs_launch_status(
                    &app_bg,
                    server_name_bg.as_deref(),
                    &addr_bg,
                    "error",
                    err_msg.clone(),
                    Some(pid),
                );
                let _ = write_app_log_line("WARN", "DCS", &err_msg);
            }
        }
    });

    Ok(DcsLaunchResult {
        executable_path: exe_display,
        server_address: clean_addr,
        used_password,
        pid: Some(pid),
        mode: "launched".to_string(),
        hook_path: hook_display,
        launcher_bypassed_in_options,
    })
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase", default)]
pub struct WindowPreferences {
    pub start_minimized: bool,
    pub minimize_to_tray: bool,
    pub close_to_tray: bool,
}

impl Default for WindowPreferences {
    fn default() -> Self {
        Self {
            start_minimized: false,
            minimize_to_tray: true,
            close_to_tray: false,
        }
    }
}

fn get_window_prefs_file() -> PathBuf {
    get_app_data_dir().join("window_preferences.json")
}

fn load_window_preferences() -> WindowPreferences {
    let p = get_window_prefs_file();
    if let Ok(data) = fs::read_to_string(p) {
        if let Ok(prefs) = serde_json::from_str::<WindowPreferences>(&data) {
            return prefs;
        }
    }
    WindowPreferences::default()
}

fn save_window_preferences_file(prefs: &WindowPreferences) -> Result<(), String> {
    let p = get_window_prefs_file();
    let data = serde_json::to_string_pretty(prefs).map_err(|e| e.to_string())?;
    fs::write(p, data).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn get_window_preferences() -> Result<WindowPreferences, String> {
    Ok(load_window_preferences())
}

#[tauri::command]
fn set_window_preferences(preferences: WindowPreferences) -> Result<(), String> {
    save_window_preferences_file(&preferences)
}

#[tauri::command]
fn show_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    Ok(())
}

#[tauri::command]
fn hide_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.hide();
    }
    Ok(())
}

#[tauri::command]
fn minimize_main_window(app: AppHandle) -> Result<(), String> {
    if let Some(window) = app.get_webview_window("main") {
        let prefs = load_window_preferences();
        if prefs.minimize_to_tray {
            let _ = window.hide();
        } else {
            let _ = window.minimize();
        }
    }
    Ok(())
}

fn create_badged_tray_icon(base: &tauri::image::Image) -> tauri::image::Image<'static> {
    let mut rgba = base.rgba().to_vec();
    let width = base.width();
    let height = base.height();

    // Scale badge radius and position to icon dimensions
    let r = (width as f32 * 0.22).round() as i32;
    let cx = width as i32 - r - 1;
    let cy = r + 1;

    for y in (cy - r - 2)..=(cy + r + 2) {
        for x in (cx - r - 2)..=(cx + r + 2) {
            if x >= 0 && x < width as i32 && y >= 0 && y < height as i32 {
                let dist_sq = (x - cx) * (x - cx) + (y - cy) * (y - cy);
                let idx = ((y as usize * width as usize) + x as usize) * 4;
                if dist_sq <= r * r {
                    // Vibrant Amber notification badge: #F59E0B (245, 158, 11)
                    rgba[idx] = 245;
                    rgba[idx + 1] = 158;
                    rgba[idx + 2] = 11;
                    rgba[idx + 3] = 255;
                } else if dist_sq <= (r + 2) * (r + 2) {
                    // Contrast border: #0C0A09 (12, 10, 9)
                    rgba[idx] = 12;
                    rgba[idx + 1] = 10;
                    rgba[idx + 2] = 9;
                    rgba[idx + 3] = 255;
                }
            }
        }
    }

    tauri::image::Image::new_owned(rgba, width, height)
}

#[tauri::command]
fn update_tray_notification_badge(app: AppHandle, unread_count: u32) -> Result<(), String> {
    if let Some(tray) = app.tray_by_id("main-tray") {
        if unread_count > 0 {
            // Set informative tooltip
            let tooltip_text = format!(
                "GTFO Companion App ({} unread notification{})",
                unread_count,
                if unread_count > 1 { "s" } else { "" }
            );
            let _ = tray.set_tooltip(Some(tooltip_text));

            // Set badged tray icon
            if let Some(default_icon) = app.default_window_icon() {
                let badged = create_badged_tray_icon(default_icon);
                let _ = tray.set_icon(Some(badged));
            }

            // Rebuild context menu with prominent notification item at top
            let notif_label = format!(
                "🔔 {} New Notification{}",
                unread_count,
                if unread_count > 1 { "s" } else { "" }
            );
            let notif_i = MenuItem::with_id(&app, "open_notifications", &notif_label, true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let show_i = MenuItem::with_id(&app, "show", "Show GTFO Companion App", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let updates_i = MenuItem::with_id(&app, "check_updates", "Check for Updates...", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let quit_i = MenuItem::with_id(&app, "quit", "Quit", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let menu = Menu::with_items(&app, &[&notif_i, &show_i, &updates_i, &quit_i])
                .map_err(|e| e.to_string())?;
            let _ = tray.set_menu(Some(menu));
        } else {
            // Reset tooltip
            let _ = tray.set_tooltip(Some("GTFO Companion App"));

            // Reset icon
            if let Some(default_icon) = app.default_window_icon() {
                let _ = tray.set_icon(Some(default_icon.clone()));
            }

            // Standard menu
            let show_i = MenuItem::with_id(&app, "show", "Show GTFO Companion App", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let updates_i = MenuItem::with_id(&app, "check_updates", "Check for Updates...", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let quit_i = MenuItem::with_id(&app, "quit", "Quit", true, None::<&str>)
                .map_err(|e| e.to_string())?;
            let menu = Menu::with_items(&app, &[&show_i, &updates_i, &quit_i])
                .map_err(|e| e.to_string())?;
            let _ = tray.set_menu(Some(menu));
        }
    }
    Ok(())
}

#[tauri::command]
fn append_app_log(level: String, source: String, message: String) -> Result<(), String> {
    write_app_log_line(&level, &source, &message)
}

#[derive(Debug, Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct AppLogSnapshot {
    pub file_name: String,
    pub file_path: String,
    pub content: String,
    pub total_bytes: u64,
    pub line_count: usize,
    pub truncated: bool,
}

#[tauri::command]
fn get_app_logs_dir() -> Result<String, String> {
    let logger = ensure_app_logger();
    let state = logger.lock().map_err(|_| "Logger lock poisoned".to_string())?;
    Ok(state.logs_dir.to_string_lossy().to_string())
}

#[tauri::command]
fn read_app_log(max_bytes: Option<usize>) -> Result<AppLogSnapshot, String> {
    let logger = ensure_app_logger();
    let log_path = {
        let state = logger.lock().map_err(|_| "Logger lock poisoned".to_string())?;
        state.current_log_path.clone()
    };

    let file_name = log_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| CURRENT_LOG_FILE_NAME.to_string());
    let file_path = log_path.to_string_lossy().to_string();

    if !log_path.exists() {
        return Ok(AppLogSnapshot {
            file_name,
            file_path,
            content: String::new(),
            total_bytes: 0,
            line_count: 0,
            truncated: false,
        });
    }

    let mut file = File::open(&log_path).map_err(|e| format!("Failed to open log file: {}", e))?;
    let total_bytes = file
        .metadata()
        .map_err(|e| format!("Failed to stat log file: {}", e))?
        .len();
    let limit = max_bytes.unwrap_or(120_000).clamp(4_096, 240_000);
    let truncated = total_bytes > limit as u64;

    if truncated {
        file.seek(SeekFrom::End(-(limit as i64)))
            .map_err(|e| format!("Failed to seek log file: {}", e))?;
    }

    let mut bytes = Vec::with_capacity(limit.min(total_bytes as usize));
    file.take(limit as u64)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("Failed to read log file: {}", e))?;

    let mut content = String::from_utf8_lossy(&bytes).to_string();
    if truncated {
        if let Some(newline_idx) = content.find('\n') {
            if newline_idx < 512 {
                content = content[newline_idx + 1..].to_string();
            }
        }
    }

    let line_count = content.lines().count();

    Ok(AppLogSnapshot {
        file_name,
        file_path,
        content,
        total_bytes,
        line_count,
        truncated,
    })
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(desktop)]
    let builder = tauri::Builder::default().plugin(tauri_plugin_single_instance::init(
        |app, argv, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
                if let Some(deep_link) = argv
                    .iter()
                    .find(|arg| arg.to_ascii_lowercase().starts_with("gtfo://"))
                {
                    let _ = window.emit("deep-link-url", deep_link.clone());
                }
            }
        },
    ));
    #[cfg(not(desktop))]
    let builder = tauri::Builder::default();

    builder
        .manage(srs::SrsManager::new())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            init_app_logger();

            #[cfg(any(target_os = "windows", target_os = "linux"))]
            {
                let _ = app.deep_link().register_all();
            }

            let show_i = MenuItem::with_id(app, "show", "Show GTFO Companion App", true, None::<&str>)?;
            let updates_i = MenuItem::with_id(app, "check_updates", "Check for Updates...", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show_i, &updates_i, &quit_i])?;

            let mut tray_builder = TrayIconBuilder::with_id("main-tray")
                .tooltip("GTFO Companion App")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| {
                    match event.id.as_ref() {
                        "open_notifications" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                                let _ = window.emit("open-notifications", ());
                            }
                        }
                        "show" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                                let _ = window.emit("window-restored", ());
                            }
                        }
                        "check_updates" => {
                            if let Some(window) = app.get_webview_window("main") {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                                let _ = window.emit("trigger-check-updates", ());
                            }
                        }
                        "quit" => {
                            let _ = write_app_log_line("INFO", "SYSTEM", "Application exiting via tray menu.");
                            app.exit(0);
                        }
                        _ => {}
                    }
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) && !window.is_minimized().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.unminimize();
                                let _ = window.set_focus();
                                let _ = window.emit("window-restored", ());
                            }
                        }
                    }
                });

            if let Some(icon) = app.default_window_icon() {
                tray_builder = tray_builder.icon(icon.clone());
            }

            let _tray = tray_builder.build(app)?;

            let prefs = load_window_preferences();
            if let Some(window) = app.get_webview_window("main") {
                if prefs.start_minimized {
                    if prefs.minimize_to_tray {
                        let _ = window.hide();
                    } else {
                        let _ = window.minimize();
                    }
                }

                let window_clone = window.clone();
                window.on_window_event(move |event| {
                    match event {
                        tauri::WindowEvent::CloseRequested { api, .. } => {
                            let current_prefs = load_window_preferences();
                            if current_prefs.close_to_tray {
                                api.prevent_close();
                                let _ = window_clone.hide();
                            }
                        }
                        tauri::WindowEvent::Resized(_) => {
                            let current_prefs = load_window_preferences();
                            if current_prefs.minimize_to_tray && window_clone.is_minimized().unwrap_or(false) {
                                let _ = window_clone.hide();
                            }
                        }
                        tauri::WindowEvent::Focused(focused) => {
                            if !focused {
                                let current_prefs = load_window_preferences();
                                if current_prefs.minimize_to_tray && window_clone.is_minimized().unwrap_or(false) {
                                    let _ = window_clone.hide();
                                }
                            }
                        }
                        _ => {}
                    }
                });
            }

            let heartbeat_handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut ticker = tokio::time::interval(std::time::Duration::from_secs(60));
                ticker.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);
                // Skip the immediate first tick; frontend runs startup sync on mount
                ticker.tick().await;
                loop {
                    ticker.tick().await;
                    let _ = heartbeat_handle.emit("background-heartbeat", ());
                }
            });

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            detect_dcs_paths,
            fetch_remote_manifest,
            fetch_remote_member_profile,
            get_installed_assets,
            scan_existing_installations,
            install_asset,
            manual_download_asset,
            get_default_download_dir,
            pick_folder,
            uninstall_asset,
            verify_asset_integrity,
            start_discord_oauth,
            verify_discord_token,
            check_app_update_for_channel,
            exchange_discord_token_for_portal_token,
            refresh_portal_token,
            logout_portal_session,
            get_portal_token_status,
            install_dtc_file,
            install_dtc_cartridge,
            inspect_route_tool_presets,
            merge_route_tool_preset,
            install_dcs_route_preset,
            get_dcs_route_presets_path,
            install_atc_kneeboard,
            resolve_aircraft_kneeboard_dir,
            install_aircraft_kneeboard_page,
            install_jf17_custom_airspace,
            get_jf17_custom_airspace_path,
            open_pdf_kneeboard,
            open_pdf_bytes,
            get_kneeboard_export_stats,
            clear_kneeboard_exports,
            track_kneeboard_export_file,
            save_binary_file,
            fetch_portal_api,
            send_portal_api_request,
            fetch_portal_text,
            fetch_portal_download,
            fetch_portal_binary,
            open_external_url,
            open_local_path,
            pick_executable_file,
            detect_installed_pdf_viewers,
            detect_tacview_installation,
            download_replay_file,
            open_replay_in_tacview,
            get_replay_cache_stats,
            clear_replay_cache,
            get_dcs_nickname,
            update_dcs_nickname,
            resolve_dcs_executable,
            launch_dcs_and_connect,
            get_window_preferences,
            set_window_preferences,
            show_main_window,
            hide_main_window,
            minimize_main_window,
            update_tray_notification_badge,
            append_app_log,
            get_app_logs_dir,
            read_app_log,
            srs::srs_list_output_devices,
            srs::srs_start_monitoring,
            srs::srs_stop_monitoring,
            srs::srs_update_servers,
            srs::srs_update_presets,
            srs::srs_set_audio_config,
            srs::srs_set_eam_password,
            srs::srs_has_eam_password,
            srs::srs_get_state
        ])
        .run(tauri::generate_context!())
        .expect("error while running GTFO Companion App");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_parse_nicknames_lua() {
        let sample = r#"
nicknames = 
{
	[1] = "GTFO | Schilly",
	[2] = "GTFO | Test",
	[3] = "Logan 2 | GTFO | Schilly",
} -- end of nicknames
"#;
        let entries = parse_nicknames_lua(sample);
        assert_eq!(entries.len(), 3);
        assert_eq!(entries[0], (1, "GTFO | Schilly".to_string()));
        assert_eq!(entries[1], (2, "GTFO | Test".to_string()));
        assert_eq!(entries[2], (3, "Logan 2 | GTFO | Schilly".to_string()));
    }

    #[test]
    fn test_serialize_nicknames_lua() {
        let names = vec![
            "GTFO | Schilly".to_string(),
            "GTFO | Test".to_string(),
            "Logan 2 | GTFO | Schilly".to_string(),
        ];
        let out = serialize_nicknames_lua(&names);
        assert!(out.starts_with("nicknames = \r\n{\r\n"));
        assert!(out.contains("\t[1] = \"GTFO | Schilly\",\r\n"));
        assert!(out.contains("\t[2] = \"GTFO | Test\",\r\n"));
        assert!(out.contains("\t[3] = \"Logan 2 | GTFO | Schilly\",\r\n"));
        assert!(out.ends_with("} -- end of nicknames\r\n"));
    }

    #[test]
    fn test_prepend_and_deduplicate_nickname() {
        let mut list = vec![
            "GTFO | Test".to_string(),
            "GTFO | Schilly".to_string(),
            "Wank | Schilly".to_string(),
        ];
        let new_nick = "GTFO | Schilly";
        list.retain(|n| n != new_nick);
        list.insert(0, new_nick.to_string());

        assert_eq!(list[0], "GTFO | Schilly");
        assert_eq!(list[1], "GTFO | Test");
        assert_eq!(list[2], "Wank | Schilly");
        assert_eq!(list.len(), 3);
    }

    #[test]
    fn test_prepend_lua_preset_created() {
        let snippet = r#"["VIPER 1-1"] = 
{
    [1] = { ["name"] = "WP1" },
}, -- end of ["VIPER 1-1"]"#;
        let (res, action) = prepend_lua_preset_into_manifest(None, snippet);
        assert_eq!(action, "created");
        assert!(res.starts_with("presets = \n{\n"));
        assert!(res.contains("[\"VIPER 1-1\"] ="));
        assert!(res.ends_with("} -- end of presets\n"));
    }

    #[test]
    fn test_prepend_lua_preset_into_existing() {
        let existing = r#"presets = 
{
    ["HAWK 2-1"] = 
    {
        [1] = { ["name"] = "WP1" },
    }, -- end of ["HAWK 2-1"]
} -- end of presets
"#;
        let snippet = r#"["VIPER 1-1"] = 
{
    [1] = { ["name"] = "VIPER_WP1" },
}, -- end of ["VIPER 1-1"]"#;

        let (res, action) = prepend_lua_preset_into_manifest(Some(existing), snippet);
        assert_eq!(action, "prepended");
        let viper_pos = res.find("[\"VIPER 1-1\"]").unwrap();
        let hawk_pos = res.find("[\"HAWK 2-1\"]").unwrap();
        assert!(viper_pos < hawk_pos, "VIPER 1-1 should be prepended before HAWK 2-1");
    }

    #[test]
    fn test_prepend_lua_preset_replaces_old() {
        let existing = r#"presets = 
{
    ["HAWK 2-1"] = 
    {
        [1] = { ["name"] = "WP1" },
    }, -- end of ["HAWK 2-1"]
    ["VIPER 1-1"] = 
    {
        [1] = { ["name"] = "OLD_WP" },
    }, -- end of ["VIPER 1-1"]
} -- end of presets
"#;
        let snippet = r#"["VIPER 1-1"] = 
{
    [1] = { ["name"] = "NEW_WP" },
}, -- end of ["VIPER 1-1"]"#;

        let (res, action) = prepend_lua_preset_into_manifest(Some(existing), snippet);
        assert_eq!(action, "prepended");
        assert!(!res.contains("OLD_WP"));
        assert!(res.contains("NEW_WP"));
        let viper_pos = res.find("[\"VIPER 1-1\"]").unwrap();
        let hawk_pos = res.find("[\"HAWK 2-1\"]").unwrap();
        assert!(viper_pos < hawk_pos, "VIPER 1-1 should now be prepended before HAWK 2-1");
    }

    #[test]
    fn test_normalize_dcs_theatre_file_name() {
        assert_eq!(normalize_dcs_theatre_file_name("Persian Gulf"), "PersianGulf.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Persian Gulf.lua"), "PersianGulf.lua");
        assert_eq!(normalize_dcs_theatre_file_name("persian gulf"), "PersianGulf.lua");
        assert_eq!(normalize_dcs_theatre_file_name("PersianGulf"), "PersianGulf.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Syria"), "Syria.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Nevada"), "Nevada.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Caucasus"), "Caucasus.lua");
        assert_eq!(normalize_dcs_theatre_file_name("South Atlantic"), "SouthAtlantic.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Mariana Islands"), "MarianaIslands.lua");
    }

    #[test]
    fn test_parse_archived_log_name() {
        assert_eq!(
            parse_archived_log_name("gtfo-app-2026-12-04-01.log"),
            Some(("2026-12-04".to_string(), 1))
        );
        assert_eq!(
            parse_archived_log_name("gtfo-app-2026-12-04-10.log"),
            Some(("2026-12-04".to_string(), 10))
        );
        assert_eq!(parse_archived_log_name("gtfo-app.log"), None);
        assert_eq!(parse_archived_log_name("gtfo-app-2026-12-04-00.log"), None);
        assert_eq!(parse_archived_log_name("gtfo-app-26-12-04-01.log"), None);
        assert_eq!(parse_archived_log_name("other-2026-12-04-01.log"), None);
    }

    #[test]
    fn test_log_rotation_ordering_and_retention() {
        let test_dir = std::env::temp_dir().join(format!("gtfo_log_rotation_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&test_dir);
        fs::create_dir_all(&test_dir).unwrap();

        // Simulate 12 startups across two dates (6 on 2026-12-04, 6 on 2026-12-05)
        for i in 1..=12 {
            let date = if i <= 6 { "2026-12-04" } else { "2026-12-05" };
            let current = rotate_and_prune_logs_in_dir(&test_dir, Some(date), 10).unwrap();
            fs::write(&current, format!("session-{}", i)).unwrap();
        }

        // Current log holds the latest active session
        let current_content = fs::read_to_string(test_dir.join("gtfo-app.log")).unwrap();
        assert_eq!(current_content, "session-12");

        // On 2026-12-05 (sessions 6..11 archived as -06..-01), -01 is most recent (session-11) and -02 is next older (session-10)
        assert_eq!(
            fs::read_to_string(test_dir.join("gtfo-app-2026-12-05-01.log")).unwrap(),
            "session-11"
        );
        assert_eq!(
            fs::read_to_string(test_dir.join("gtfo-app-2026-12-05-02.log")).unwrap(),
            "session-10"
        );

        // Total log files in directory must be capped at 10 (gtfo-app.log + 9 archives)
        let mut files: Vec<String> = fs::read_dir(&test_dir)
            .unwrap()
            .flatten()
            .filter_map(|e| e.file_name().into_string().ok())
            .collect();
        files.sort();
        assert_eq!(files.len(), 10);

        // With 6 archives on 2026-12-05 (-01..-06), only the 3 newest 2026-12-04 archives (-01..-03) remain
        assert!(files.contains(&"gtfo-app-2026-12-05-06.log".to_string()));
        assert!(files.contains(&"gtfo-app-2026-12-04-01.log".to_string()));
        assert!(files.contains(&"gtfo-app-2026-12-04-03.log".to_string()));
        assert!(!files.contains(&"gtfo-app-2026-12-04-04.log".to_string()));
        assert!(!files.contains(&"gtfo-app-2026-12-04-05.log".to_string()));

        let _ = fs::remove_dir_all(&test_dir);
    }

    #[test]
    fn test_resolve_effective_bearer_token_with_store_precedence() {
        assert_eq!(
            resolve_effective_bearer_token_with_store(
                Some("  gtfo_stored_token  ".to_string()),
                Some("discord_fallback_token".to_string())
            ),
            Some("gtfo_stored_token".to_string())
        );

        assert_eq!(
            resolve_effective_bearer_token_with_store(
                Some("   ".to_string()),
                Some("  explicit_token ".to_string())
            ),
            Some("explicit_token".to_string())
        );

        assert_eq!(
            resolve_effective_bearer_token_with_store(None, Some("   ".to_string())),
            None
        );

        assert_eq!(resolve_effective_bearer_token_with_store(None, None), None);
    }

    #[test]
    fn test_normalize_companion_base_url() {
        assert_eq!(
            normalize_companion_base_url("https://members.globaltaskforceoverlord.org/"),
            "https://members.globaltaskforceoverlord.org/api/v1/companion"
        );
        assert_eq!(
            normalize_companion_base_url("https://members.globaltaskforceoverlord.org/api/v1/companion/manifest/"),
            "https://members.globaltaskforceoverlord.org/api/v1/companion"
        );
        assert_eq!(
            normalize_companion_base_url("https://members.globaltaskforceoverlord.org/api/v1/companion/"),
            "https://members.globaltaskforceoverlord.org/api/v1/companion"
        );
        assert_eq!(
            normalize_companion_base_url("   "),
            "https://members.globaltaskforceoverlord.org/api/v1/companion"
        );
    }

    #[cfg(target_os = "windows")]
    #[test]
    fn test_windows_shell_execute_info_layout_and_target_normalization() {
        #[cfg(target_pointer_width = "64")]
        assert_eq!(std::mem::size_of::<ShellExecuteInfoW>(), 112);
        #[cfg(target_pointer_width = "32")]
        assert_eq!(std::mem::size_of::<ShellExecuteInfoW>(), 60);

        assert_eq!(
            normalize_windows_shell_target(r"\\?\C:\Users\Cameron\AppData\Local\Temp/kneeboards/test.pdf"),
            r"C:\Users\Cameron\AppData\Local\Temp\kneeboards\test.pdf"
        );
        assert_eq!(
            normalize_windows_shell_target("https://example.com/path/to/file.pdf"),
            "https://example.com/path/to/file.pdf"
        );
    }

    #[test]
    fn test_resolve_dcs_exe_path_from_root_prefers_bin_over_bin_mt() {
        let base = std::env::temp_dir().join(format!(
            "gtfo_dcs_exe_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let bin_dir = base.join("bin");
        let bin_mt_dir = base.join("bin-mt");
        fs::create_dir_all(&bin_dir).unwrap();
        fs::create_dir_all(&bin_mt_dir).unwrap();

        let bin_mt_exe = bin_mt_dir.join("DCS.exe");
        fs::write(&bin_mt_exe, b"mt").unwrap();
        assert_eq!(resolve_dcs_exe_path_from_root(&base), Some(bin_mt_exe.clone()));

        let bin_exe = bin_dir.join("DCS.exe");
        fs::write(&bin_exe, b"bin").unwrap();
        assert_eq!(resolve_dcs_exe_path_from_root(&base), Some(bin_exe.clone()));
        assert_eq!(resolve_dcs_exe_path_from_root(&bin_exe), Some(bin_exe));

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_format_dcs_connect_payload_and_validation() {
        let no_pw = format_dcs_connect_payload(
            "req-1",
            " 123.45.67.89:10308 ",
            None,
        )
        .unwrap();
        assert_eq!(
            no_pw,
            "CONNECT_V1\nid=req-1\naddr=123.45.67.89:10308\npass="
        );

        let blank_pw = format_dcs_connect_payload(
            "req-2",
            "123.45.67.89:10308",
            Some("   "),
        )
        .unwrap();
        assert_eq!(
            blank_pw,
            "CONNECT_V1\nid=req-2\naddr=123.45.67.89:10308\npass="
        );

        let special_pw = format_dcs_connect_payload(
            "req-3",
            "123.45.67.89:10308",
            Some("My,Pass=\"123\"!@#$%"),
        )
        .unwrap();
        assert_eq!(
            special_pw,
            "CONNECT_V1\nid=req-3\naddr=123.45.67.89:10308\npass=My,Pass=\"123\"!@#$%"
        );

        assert!(format_dcs_connect_payload("req-4", "   ", None).is_err());
        assert!(format_dcs_connect_payload("req-5", "127.0.0.1:10308\n--bad", None).is_err());
        assert!(format_dcs_connect_payload("req-6", "127.0.0.1:10308", Some("bad\rpw")).is_err());
    }

    #[test]
    fn test_set_dcs_options_launcher_disabled() {
        let with_true = "options = {\r\n\t[\"miscellaneous\"] = {\r\n\t\t[\"launcher\"] = true,\r\n\t},\r\n}\r\n";
        let updated_true = set_dcs_options_launcher_disabled(with_true).unwrap();
        assert!(updated_true.contains("[\"launcher\"] = false,\r\n"));
        assert!(!updated_true.contains("[\"launcher\"] = true"));

        let with_false = "options = {\n\t[\"miscellaneous\"] = {\n\t\t[\"launcher\"] = false,\n\t},\n}\n";
        assert!(set_dcs_options_launcher_disabled(with_false).is_none());

        let missing_launcher = "options = \r\n{\r\n\t[\"miscellaneous\"] = \r\n\t{\r\n\t\t[\"headmove\"] = false,\r\n\t},\r\n}\r\n";
        let inserted = set_dcs_options_launcher_disabled(missing_launcher).unwrap();
        assert!(inserted.contains("\t{\r\n\t\t[\"launcher\"] = false,\r\n\t\t[\"headmove\"] = false,"));
    }

    #[test]
    fn test_install_dcs_connect_hook_in_dir() {
        let base = std::env::temp_dir().join(format!(
            "gtfo_dcs_hook_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&base);
        fs::create_dir_all(&base).unwrap();

        let hook_path = install_dcs_connect_hook_in_dir(&base).unwrap();
        assert!(hook_path.exists());
        assert!(hook_path.ends_with(Path::new("Scripts").join("Hooks").join(DCS_CONNECT_HOOK_FILENAME)));

        let content = fs::read_to_string(&hook_path).unwrap();
        assert!(content.contains("12348"));
        assert!(content.contains("CONNECT_V1"));
        assert!(content.contains("Config/nicknames.lua"));
        assert!(content.contains("loadConfiguredNickname"));
        assert!(content.contains("net.set_name"));
        assert!(content.contains("net.start_client"));
        assert!(!content.contains("payload.name"));

        // Second call is idempotent
        let hook_path_2 = install_dcs_connect_hook_in_dir(&base).unwrap();
        assert_eq!(hook_path, hook_path_2);

        let _ = fs::remove_dir_all(&base);
    }

    #[test]
    fn test_migrate_legacy_app_data_dir_moves_files_and_cleans_up() {
        let root = std::env::temp_dir().join(format!(
            "gtfo_appdata_migration_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&root);

        let legacy = root.join(LEGACY_APP_DATA_DIR_NAME);
        let target = root.join(APP_DATA_DIR_NAME);

        fs::create_dir_all(legacy.join("logs")).unwrap();
        fs::write(legacy.join("installed_assets.json"), r#"[{"id":"a1"}]"#).unwrap();
        fs::write(legacy.join("window_preferences.json"), r#"{"minimizeToTray":true}"#).unwrap();
        fs::write(legacy.join("cached_manifest.json"), r#"{"assets":[]}"#).unwrap();
        fs::write(legacy.join("logs").join("gtfo-app.log"), "boot ok\n").unwrap();
        fs::write(legacy.join("asset.tmp.zip"), "partial").unwrap();

        migrate_legacy_app_data_dir(&legacy, &target);

        assert_eq!(
            fs::read_to_string(target.join("installed_assets.json")).unwrap(),
            r#"[{"id":"a1"}]"#
        );
        assert_eq!(
            fs::read_to_string(target.join("window_preferences.json")).unwrap(),
            r#"{"minimizeToTray":true}"#
        );
        assert_eq!(
            fs::read_to_string(target.join("cached_manifest.json")).unwrap(),
            r#"{"assets":[]}"#
        );
        assert_eq!(
            fs::read_to_string(target.join("logs").join("gtfo-app.log")).unwrap(),
            "boot ok\n"
        );
        assert!(!legacy.exists());

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_migrate_legacy_app_data_dir_preserves_existing_target_files() {
        let root = std::env::temp_dir().join(format!(
            "gtfo_appdata_preserve_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&root);

        let legacy = root.join(LEGACY_APP_DATA_DIR_NAME);
        let target = root.join(APP_DATA_DIR_NAME);

        fs::create_dir_all(&legacy).unwrap();
        fs::create_dir_all(&target).unwrap();
        fs::write(legacy.join("installed_assets.json"), r#"["old"]"#).unwrap();
        fs::write(target.join("installed_assets.json"), r#"["new"]"#).unwrap();

        migrate_legacy_app_data_dir(&legacy, &target);

        assert_eq!(
            fs::read_to_string(target.join("installed_assets.json")).unwrap(),
            r#"["new"]"#
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_sanitize_pdf_temp_filename_and_write_temp_pdf_file() {
        assert_eq!(sanitize_pdf_temp_filename(None), "flight_plan.pdf");
        assert_eq!(sanitize_pdf_temp_filename(Some("   ".to_string())), "flight_plan.pdf");
        assert_eq!(
            sanitize_pdf_temp_filename(Some("VIPER:1-1/Dark*Pages".to_string())),
            "VIPER_1-1_Dark_Pages.pdf"
        );
        assert_eq!(
            sanitize_pdf_temp_filename(Some("brief_p1-2.PDF".to_string())),
            "brief_p1-2.PDF"
        );

        let unique_name = format!(
            "gtfo_pdf_temp_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        );
        let sample_bytes = b"%PDF-1.4\n%test\n%%EOF\n";
        let written_path = write_temp_pdf_file(sample_bytes, Some(unique_name.clone())).unwrap();
        assert!(written_path.exists());
        assert_eq!(
            written_path.file_name().and_then(|s| s.to_str()).unwrap(),
            format!("{}.pdf", unique_name)
        );
        assert_eq!(fs::read(&written_path).unwrap(), sample_bytes);

        let _ = fs::remove_file(&written_path);
    }

    #[test]
    fn test_is_gtfo_flight_plan_export_file_and_prefix_extraction() {
        let root = std::env::temp_dir().join(format!(
            "gtfo_kb_prefix_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(&root).unwrap();

        let valid_png = root.join("FP-VIPER 1-1 - Page 1.png");
        let valid_pdf = root.join("fp-tarcap - Dark (Pages 1-2).pdf");
        let personal_png = root.join("MyChecklist.png");
        let chart_pdf = root.join("Syria_Charts.pdf");
        let notes_txt = root.join("FP-NOTES.txt");

        fs::write(&valid_png, b"png").unwrap();
        fs::write(&valid_pdf, b"pdf").unwrap();
        fs::write(&personal_png, b"png").unwrap();
        fs::write(&chart_pdf, b"pdf").unwrap();
        fs::write(&notes_txt, b"txt").unwrap();

        assert!(is_gtfo_flight_plan_export_file(&valid_png));
        assert!(is_gtfo_flight_plan_export_file(&valid_pdf));
        assert!(!is_gtfo_flight_plan_export_file(&personal_png));
        assert!(!is_gtfo_flight_plan_export_file(&chart_pdf));
        assert!(!is_gtfo_flight_plan_export_file(&notes_txt));

        assert_eq!(
            extract_plan_prefix_from_filename("FP-VIPER 1-1 - Page 1.png"),
            "FP-VIPER 1-1"
        );
        assert_eq!(
            extract_plan_prefix_from_filename("FP-VIPER 1-1 - Dark (Pages 1-3, 5).pdf"),
            "FP-VIPER 1-1"
        );
        assert_eq!(
            extract_plan_prefix_from_filename("FP-TARCAP (Pages 2).pdf"),
            "FP-TARCAP"
        );

        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn test_scan_and_clear_kneeboard_exports_preserves_personal_files() {
        let root = std::env::temp_dir().join(format!(
            "gtfo_kb_cleanup_test_{}",
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        let _ = fs::remove_dir_all(&root);

        let kb_root = root.join("DCS").join("Kneeboard");
        let hornet_dir = kb_root.join("FA-18C_hornet");
        let custom_dir = root.join("CustomExports");
        let temp_dir = root.join("TempPdfs");
        let ledger_path = root.join("kneeboard_exports.json");

        fs::create_dir_all(&hornet_dir).unwrap();
        fs::create_dir_all(&custom_dir).unwrap();
        fs::create_dir_all(&temp_dir).unwrap();

        let viper_p1 = hornet_dir.join("FP-VIPER - Page 1.png");
        let viper_p2 = hornet_dir.join("FP-VIPER - Page 2.png");
        let viper_pdf = hornet_dir.join("FP-VIPER - Dark.pdf");
        let old_p1 = hornet_dir.join("FP-OLD - Page 1.png");
        let personal_checklist = hornet_dir.join("MyChecklist.png");
        let personal_chart = hornet_dir.join("AirportChart.pdf");
        let custom_pdf = custom_dir.join("FP-CUSTOM - Dark.pdf");
        let temp_pdf = temp_dir.join("VIPER_Kneeboard.pdf");

        fs::write(&viper_p1, b"111").unwrap();
        fs::write(&viper_p2, b"2222").unwrap();
        fs::write(&viper_pdf, b"33333").unwrap();
        fs::write(&old_p1, b"44").unwrap();
        fs::write(&personal_checklist, b"keep-png").unwrap();
        fs::write(&personal_chart, b"keep-pdf").unwrap();
        fs::write(&custom_pdf, b"555555").unwrap();
        fs::write(&temp_pdf, b"6666666").unwrap();

        record_exported_kneeboard_path_in_ledger(&custom_pdf, &ledger_path);

        // Scan full kneeboard root + ledger + temp
        let initial_stats = scan_kneeboard_exports_in_dirs(
            Some(&kb_root),
            None,
            &ledger_path,
            &temp_dir,
        );
        assert_eq!(initial_stats.export_file_count, 5);
        assert_eq!(initial_stats.export_plan_count, 3);
        assert_eq!(initial_stats.temp_pdf_count, 1);

        // 1. Same-plan PNG clear removes ONLY FP-VIPER PNGs
        let exts = vec!["png".to_string()];
        let same_plan_res = clear_kneeboard_exports_in_dirs(
            Some(&kb_root),
            Some(&hornet_dir),
            &ledger_path,
            &temp_dir,
            Some("FP-VIPER"),
            Some(&exts),
            None,
            true,
            false,
        );
        assert_eq!(same_plan_res.deleted_files, 2);
        assert!(!viper_p1.exists());
        assert!(!viper_p2.exists());
        assert!(viper_pdf.exists());
        assert!(old_p1.exists());
        assert!(personal_checklist.exists());
        assert!(personal_chart.exists());
        assert!(custom_pdf.exists());
        assert!(temp_pdf.exists());

        // 2. Full clear removes remaining FP-* exports across Hornet + custom ledger + temp PDFs,
        // while never touching personal files
        let full_res = clear_kneeboard_exports_in_dirs(
            Some(&kb_root),
            None,
            &ledger_path,
            &temp_dir,
            None,
            None,
            None,
            true,
            true,
        );
        assert_eq!(full_res.deleted_files, 3);
        assert_eq!(full_res.deleted_temp_pdfs, 1);
        assert!(!viper_pdf.exists());
        assert!(!old_p1.exists());
        assert!(!custom_pdf.exists());
        assert!(!temp_pdf.exists());
        assert!(personal_checklist.exists());
        assert!(personal_chart.exists());

        let _ = fs::remove_dir_all(&root);
    }
}

#[cfg(test)]
mod phase1_security_tests {
    use super::*;

    #[test]
    fn trusted_portal_auth_url_allows_only_gtfo_https_in_release_and_local_in_debug() {
        assert!(is_trusted_portal_auth_url("https://members.globaltaskforceoverlord.org/api/v1/companion/manifest"));
        assert!(is_trusted_portal_auth_url("https://globaltaskforceoverlord.org/api/test"));
        assert!(!is_trusted_portal_auth_url("https://evil.example.com/api/steal"));
        assert!(!is_trusted_portal_auth_url("http://members.globaltaskforceoverlord.org/api/v1/companion"));
        assert!(!is_trusted_portal_auth_url("https://globaltaskforceoverlord.org.evil.com/x"));
        assert!(resolve_bearer_token_for_url("https://evil.example.com/x.pdf", Some("tok".into())).is_none());
    }

    #[test]
    fn path_segment_and_theatre_name_block_traversal() {
        assert!(validate_safe_single_segment("Syria.lua", "file_name").is_ok());
        assert!(validate_safe_single_segment("../../Scripts/Hooks/evil.lua", "file_name").is_err());
        assert!(validate_safe_single_segment("CON.lua", "file_name").is_err());
        assert_eq!(normalize_dcs_theatre_file_name("../../Scripts/Hooks/exploit.lua"), "ScriptsHooksexploit.lua");
        assert_eq!(normalize_dcs_theatre_file_name("Persian Gulf"), "PersianGulf.lua");
        assert!(validate_safe_relative_subpath("Mods/aircraft/JF-17", "target").is_ok());
        assert!(validate_safe_relative_subpath("../outside/evil", "target").is_err());
        assert!(validate_github_repo("pschilly/gtfo-companion-app").is_ok());
        assert!(validate_github_repo("pschilly/repo?evil=1").is_err());
    }

    #[test]
    fn save_binary_file_and_viewer_validation() {
        let valid_pdf = b"%PDF-1.7 test";
        assert!(validate_save_binary_target(r"C:\Users\Pilot\Saved Games\DCS\Kneeboard\test.pdf", valid_pdf).is_ok());
        assert!(validate_save_binary_target(r"C:\Users\Pilot\Saved Games\DCS\Kneeboard\fake.pdf", b"not-a-pdf").is_err());
        assert!(validate_save_binary_target(r"C:\Users\Pilot\evil.exe", b"MZ").is_err());
        assert!(validate_save_binary_target(r"\\attacker\share\file.pdf", valid_pdf).is_err());
        assert!(validate_save_binary_target(r"C:\Users\Pilot\AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup\evil.pdf", valid_pdf).is_err());
        assert!(validate_custom_viewer_executable(r"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe").is_err());
        assert!(validate_custom_viewer_executable(r"\\attacker\share\viewer.exe").is_err());
    }
}

#[cfg(test)]
mod phase2_stabilization_tests {
    use super::*;

    #[test]
    fn verify_archive_checksum_handles_sha256_sha1_and_invalid_lengths() {
        let sha256 = "a".repeat(64);
        let sha1 = "b".repeat(40);

        assert!(verify_archive_checksum("", &sha256, &sha1).is_ok());
        assert!(verify_archive_checksum(&sha256, &sha256, &sha1).is_ok());
        assert!(verify_archive_checksum(&sha256.to_uppercase(), &sha256, &sha1).is_ok());
        assert!(verify_archive_checksum(&sha1, &sha256, &sha1).is_ok());
        assert!(verify_archive_checksum(&"c".repeat(64), &sha256, &sha1).is_err());
        assert!(verify_archive_checksum(&"d".repeat(40), &sha256, &sha1).is_err());
        assert!(verify_archive_checksum("deadbeef", &sha256, &sha1).is_err());
        assert!(verify_archive_checksum(&"z".repeat(64), &sha256, &sha1).is_err());
    }

    #[test]
    fn copy_zip_entry_bounded_enforces_entry_and_total_limits() {
        let data = vec![b'x'; 32];
        let mut out = Vec::new();
        let mut total = 0u64;
        assert!(copy_zip_entry_bounded(data.as_slice(), &mut out, 32, &mut total, 64).is_ok());
        assert_eq!(total, 32);

        let mut out2 = Vec::new();
        let mut total2 = 0u64;
        assert!(copy_zip_entry_bounded(data.as_slice(), &mut out2, 16, &mut total2, 64).is_err());

        let mut out3 = Vec::new();
        assert!(copy_zip_entry_bounded(data.as_slice(), &mut out3, 64, &mut total, 48).is_err());
    }

    #[test]
    fn serialize_nicknames_lua_escapes_newlines_and_quotes() {
        let names = vec!["Call\"sign\r\nEvil".to_string()];
        let lua = serialize_nicknames_lua(&names);
        assert!(lua.contains(r#"[1] = "Call\"sign\r\nEvil""#));
        assert!(!lua.contains("Evil\"\r\n\t"));
    }

    #[test]
    fn merge_lua_preset_into_manifest_inserts_missing_trailing_comma() {
        let existing = "presets = \n{\n    [\"Alpha\"] = \n    {\n        [1] = {},\n    } -- end of [\"Alpha\"]\n} -- end of presets\n";
        let snippet = "[\"Bravo\"] = \n{\n    [1] = {},\n},";
        let (merged, action) = merge_lua_preset_into_manifest(Some(existing), "Bravo", snippet);
        assert_eq!(action, "appended");
        assert!(merged.contains("    }, -- end of [\"Alpha\"]"));
        assert!(merged.contains("[\"Bravo\"]"));
    }

    #[test]
    fn dcs_connect_hook_generates_key_and_includes_token() {
        let tmp = std::env::temp_dir().join(format!("gtfo-hook-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        let key = ensure_dcs_connect_hook_key(&tmp, None).unwrap();
        assert_eq!(key.len(), 32);
        assert!(key.chars().all(|c| c.is_ascii_hexdigit()));

        let same_key = ensure_dcs_connect_hook_key(&tmp, None).unwrap();
        assert_eq!(same_key, key);

        let lua = build_dcs_connect_hook_lua();
        assert!(lua.contains("GTFO-Companion-Hook.key"));
        assert!(lua.contains("payload.token ~= expectedToken"));

        let payload = format_dcs_connect_payload_with_token("req-1", "127.0.0.1:10308", Some("pw"), Some(&key)).unwrap();
        assert!(payload.contains(&format!("\ntoken={}", key)));

        let _ = fs::remove_dir_all(&tmp);
    }
}

#[cfg(test)]
mod phase3_hardening_tests {
    use super::*;

    #[test]
    fn matches_archive_subfolder_enforces_directory_boundary() {
        assert!(matches_archive_subfolder("Mods/aircraft/FA-18C/entry.lua", "Mods/aircraft"));
        assert!(matches_archive_subfolder("Mods/aircraft", "Mods/aircraft"));
        assert!(!matches_archive_subfolder("Mods/aircraft_extra/foo.lua", "Mods/aircraft"));
        assert!(!matches_archive_subfolder("Mods/aircraft2/entry.lua", "Mods/aircraft"));
        assert!(matches_archive_subfolder("anything/file.lua", ""));
    }
}
