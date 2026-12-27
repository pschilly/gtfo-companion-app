pub mod audio;
pub mod protocol;
pub mod session;

use audio::{AudioMixer, SrsAudioConfig, SrsAudioDevice};
use keyring::Entry;
use protocol::{SrsCoalition, SrsModulation};
use serde::{Deserialize, Serialize};
use session::run_server_session;
use std::collections::HashMap;
use std::sync::{Arc, Mutex, RwLock};
use tauri::{async_runtime::JoinHandle, AppHandle, State};
use tokio::sync::watch;

const KEYRING_SERVICE: &str = "gtfo-companion-app.srs-eam";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsServerTarget {
    pub server_key: String,
    pub label: String,
    pub address: String,
    pub enabled: bool,
    pub coalition: SrsCoalition,
    pub use_eam: bool,
    /// Optional EAM password supplied from the authenticated Laravel API response.
    /// When omitted, the backend checks Windows Credential Manager (`keyring`).
    #[serde(default)]
    pub eam_password: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsFreqPreset {
    pub id: String,
    pub label: String,
    pub freq_hz: f64,
    pub modulation: SrsModulation,
    pub enabled: bool,
    pub volume: f32,
    pub muted: bool,
    pub solo: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsMonitorConfig {
    pub servers: Vec<SrsServerTarget>,
    pub presets: Vec<SrsFreqPreset>,
    pub audio: SrsAudioConfig,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsServerStatusEvent {
    pub server_key: String,
    pub label: String,
    pub address: String,
    pub state: String,
    pub error: Option<String>,
    pub eam_authenticated: Option<bool>,
    #[serde(default)]
    pub diag: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsRxActivityEvent {
    pub server_key: String,
    pub server_label: String,
    pub preset_id: Option<String>,
    pub freq_hz: f64,
    pub modulation: String,
    pub sender_guid: String,
    pub sender_name: String,
    pub is_active: bool,
    pub timestamp_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsRuntimeSnapshot {
    pub is_monitoring: bool,
    pub active_server_keys: Vec<String>,
}

struct RunningSession {
    stop_tx: watch::Sender<bool>,
    handle: JoinHandle<()>,
}

pub struct SrsManager {
    sessions: Mutex<HashMap<String, RunningSession>>,
    presets: Arc<RwLock<Vec<SrsFreqPreset>>>,
    mixer: Arc<AudioMixer>,
    preset_notify_tx: watch::Sender<u64>,
    preset_notify_rx: watch::Receiver<u64>,
    is_monitoring: Mutex<bool>,
}

impl SrsManager {
    pub fn new() -> Self {
        let (tx, rx) = watch::channel(0u64);
        Self {
            sessions: Mutex::new(HashMap::new()),
            presets: Arc::new(RwLock::new(Vec::new())),
            mixer: Arc::new(AudioMixer::new()),
            preset_notify_tx: tx,
            preset_notify_rx: rx,
            is_monitoring: Mutex::new(false),
        }
    }

    fn bump_presets(&self) {
        let next = self.preset_notify_tx.borrow().wrapping_add(1);
        let _ = self.preset_notify_tx.send(next);
    }

    fn resolve_eam_password(server: &SrsServerTarget) -> Option<String> {
        if let Some(ref api_pw) = server.eam_password {
            if !api_pw.trim().is_empty() {
                return Some(api_pw.clone());
            }
        }
        Entry::new(KEYRING_SERVICE, &server.server_key)
            .ok()
            .and_then(|e| e.get_password().ok())
            .filter(|s| !s.trim().is_empty())
    }

    fn stop_all_internal(&self) {
        if let Ok(mut flag) = self.is_monitoring.lock() {
            *flag = false;
        }
        if let Ok(mut sessions) = self.sessions.lock() {
            for (_, session) in sessions.drain() {
                let _ = session.stop_tx.send(true);
                session.handle.abort();
            }
        }
        self.mixer.stop_output();
    }

    fn sync_servers_internal(&self, app: &AppHandle, servers: Vec<SrsServerTarget>) {
        let enabled_map: HashMap<String, SrsServerTarget> = servers
            .into_iter()
            .filter(|s| s.enabled && !s.address.trim().is_empty())
            .map(|s| (s.server_key.clone(), s))
            .collect();

        let Ok(mut sessions) = self.sessions.lock() else {
            return;
        };

        let to_remove: Vec<String> = sessions
            .keys()
            .filter(|k| !enabled_map.contains_key(*k))
            .cloned()
            .collect();
        for key in to_remove {
            if let Some(session) = sessions.remove(&key) {
                let _ = session.stop_tx.send(true);
                session.handle.abort();
            }
        }

        for (key, server) in enabled_map {
            if sessions.contains_key(&key) {
                continue;
            }
            let (stop_tx, stop_rx) = watch::channel(false);
            let eam_password = Self::resolve_eam_password(&server);
            let presets = Arc::clone(&self.presets);
            let mixer = Arc::clone(&self.mixer);
            let preset_rx = self.preset_notify_rx.clone();
            let app_clone = app.clone();

            let handle = tauri::async_runtime::spawn(async move {
                run_server_session(
                    app_clone,
                    server,
                    eam_password,
                    presets,
                    mixer,
                    stop_rx,
                    preset_rx,
                )
                .await;
            });

            sessions.insert(key, RunningSession { stop_tx, handle });
        }
    }
}

#[tauri::command]
pub fn srs_list_output_devices() -> Result<Vec<SrsAudioDevice>, String> {
    audio::list_output_devices()
}

#[tauri::command]
pub fn srs_start_monitoring(
    app: AppHandle,
    state: State<'_, SrsManager>,
    config: SrsMonitorConfig,
) -> Result<(), String> {
    state.mixer.set_config(config.audio)?;
    if !state.mixer.is_running() {
        state.mixer.start_output()?;
    }

    if let Ok(mut guard) = state.presets.write() {
        *guard = config.presets;
    }
    state.bump_presets();

    if let Ok(mut flag) = state.is_monitoring.lock() {
        *flag = true;
    }

    state.sync_servers_internal(&app, config.servers);
    Ok(())
}

#[tauri::command]
pub fn srs_stop_monitoring(state: State<'_, SrsManager>) -> Result<(), String> {
    state.stop_all_internal();
    Ok(())
}

#[tauri::command]
pub fn srs_update_servers(
    app: AppHandle,
    state: State<'_, SrsManager>,
    servers: Vec<SrsServerTarget>,
) -> Result<(), String> {
    let running = state
        .is_monitoring
        .lock()
        .map(|f| *f)
        .unwrap_or(false);
    if running {
        state.sync_servers_internal(&app, servers);
    }
    Ok(())
}

#[tauri::command]
pub fn srs_update_presets(
    state: State<'_, SrsManager>,
    presets: Vec<SrsFreqPreset>,
) -> Result<(), String> {
    if let Ok(mut guard) = state.presets.write() {
        *guard = presets;
    }
    state.bump_presets();
    Ok(())
}

#[tauri::command]
pub fn srs_set_audio_config(
    state: State<'_, SrsManager>,
    config: SrsAudioConfig,
) -> Result<(), String> {
    state.mixer.set_config(config)
}

#[tauri::command]
pub fn srs_set_eam_password(server_key: String, password: String) -> Result<(), String> {
    let entry = Entry::new(KEYRING_SERVICE, &server_key)
        .map_err(|e| format!("Failed to open keyring entry: {}", e))?;
    if password.trim().is_empty() {
        let _ = entry.delete_credential();
    } else {
        entry
            .set_password(&password)
            .map_err(|e| format!("Failed to store EAM password: {}", e))?;
    }
    Ok(())
}

#[tauri::command]
pub fn srs_has_eam_password(server_key: String) -> bool {
    Entry::new(KEYRING_SERVICE, &server_key)
        .ok()
        .and_then(|e| e.get_password().ok())
        .map(|s| !s.trim().is_empty())
        .unwrap_or(false)
}

#[tauri::command]
pub fn srs_get_state(state: State<'_, SrsManager>) -> SrsRuntimeSnapshot {
    let is_monitoring = state
        .is_monitoring
        .lock()
        .map(|f| *f)
        .unwrap_or(false);
    let active_server_keys = state
        .sessions
        .lock()
        .map(|s| s.keys().cloned().collect())
        .unwrap_or_default();

    SrsRuntimeSnapshot {
        is_monitoring,
        active_server_keys,
    }
}
