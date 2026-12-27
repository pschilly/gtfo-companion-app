use super::audio::AudioMixer;
use super::protocol::{
    build_eam_password_message, build_radio_update_message, build_sync_message,
    decode_tcp_message, decode_udp_voice_packet, encode_tcp_message, freq_matches,
    generate_srs_guid, parse_srs_address, SrsCoalition, SrsMessageType, SrsModulation,
};
use super::{SrsFreqPreset, SrsRxActivityEvent, SrsServerStatusEvent, SrsServerTarget};
use chrono::Utc;
use std::collections::HashMap;
use std::sync::{Arc, RwLock};
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::net::{TcpStream, UdpSocket};
use tokio::sync::watch;

const KEEPALIVE_INTERVAL: Duration = Duration::from_secs(12);
const RX_TIMEOUT: Duration = Duration::from_millis(450);

struct ActiveSender {
    freq_hz: f64,
    modulation: String,
    sender_name: String,
    last_packet: Instant,
}

fn emit_status(
    app: &AppHandle,
    server: &SrsServerTarget,
    state: &str,
    error: Option<String>,
    eam_authenticated: Option<bool>,
    diag: Option<String>,
) {
    let payload = SrsServerStatusEvent {
        server_key: server.server_key.clone(),
        label: server.label.clone(),
        address: server.address.clone(),
        state: state.to_string(),
        error,
        eam_authenticated,
        diag,
    };
    let _ = app.emit("srs:server-status", payload);
}

fn emit_rx(
    app: &AppHandle,
    server: &SrsServerTarget,
    preset: Option<&SrsFreqPreset>,
    freq_hz: f64,
    modulation: &str,
    sender_guid: &str,
    sender_name: &str,
    is_active: bool,
) {
    let payload = SrsRxActivityEvent {
        server_key: server.server_key.clone(),
        server_label: server.label.clone(),
        preset_id: preset.map(|p| p.id.clone()),
        freq_hz,
        modulation: modulation.to_string(),
        sender_guid: sender_guid.to_string(),
        sender_name: sender_name.to_string(),
        is_active,
        timestamp_ms: Utc::now().timestamp_millis(),
    };
    let _ = app.emit("srs:rx-activity", payload);
}

fn build_preset_tuples(presets: &[SrsFreqPreset]) -> Vec<(String, f64, SrsModulation)> {
    presets
        .iter()
        .filter(|p| p.enabled)
        .map(|p| (p.label.clone(), p.freq_hz, p.modulation))
        .collect()
}

fn compute_effective_gain(preset: &SrsFreqPreset, any_solo: bool) -> f32 {
    if preset.muted {
        return 0.0;
    }
    if any_solo && !preset.solo {
        return 0.0;
    }
    preset.volume.clamp(0.0, 2.0)
}

pub async fn run_server_session(
    app: AppHandle,
    server: SrsServerTarget,
    eam_password: Option<String>,
    presets: Arc<RwLock<Vec<SrsFreqPreset>>>,
    mixer: Arc<AudioMixer>,
    mut stop_rx: watch::Receiver<bool>,
    mut preset_notify_rx: watch::Receiver<u64>,
) {
    let mut backoff = Duration::from_secs(1);

    loop {
        if *stop_rx.borrow() {
            break;
        }

        emit_status(&app, &server, "connecting", None, None, None);

        match connect_and_listen(
            &app,
            &server,
            eam_password.as_deref(),
            &presets,
            &mixer,
            &mut stop_rx,
            &mut preset_notify_rx,
        )
        .await
        {
            Ok(()) => {
                // Clean shutdown requested
                break;
            }
            Err(err) => {
                if *stop_rx.borrow() {
                    break;
                }
                emit_status(&app, &server, "error", Some(err), None, None);
                tokio::select! {
                    _ = tokio::time::sleep(backoff) => {}
                    _ = stop_rx.changed() => {
                        if *stop_rx.borrow() {
                            break;
                        }
                    }
                }
                backoff = (backoff * 2).min(Duration::from_secs(30));
            }
        }
    }

    emit_status(&app, &server, "stopped", None, None, None);
}

async fn connect_and_listen(
    app: &AppHandle,
    server: &SrsServerTarget,
    eam_password: Option<&str>,
    presets: &Arc<RwLock<Vec<SrsFreqPreset>>>,
    mixer: &Arc<AudioMixer>,
    stop_rx: &mut watch::Receiver<bool>,
    preset_notify_rx: &mut watch::Receiver<u64>,
) -> Result<(), String> {
    let (host, port) = parse_srs_address(&server.address)?;
    let addr = format!("{}:{}", host, port);
    let client_guid = generate_srs_guid();
    let callsign = format!("GTFO-Listen-{}", &client_guid[..4]);

    let tcp = tokio::time::timeout(Duration::from_secs(10), TcpStream::connect(&addr))
        .await
        .map_err(|_| format!("Connection timed out to {}", addr))?
        .map_err(|e| format!("TCP connect failed to {}: {}", addr, e))?;

    let (tcp_read, mut tcp_write) = tcp.into_split();
    let mut tcp_lines = BufReader::new(tcp_read).lines();

    let current_presets = presets
        .read()
        .map(|p| build_preset_tuples(&p))
        .unwrap_or_default();

    let initial_coalition = if server.use_eam {
        SrsCoalition::Spectator
    } else {
        server.coalition
    };

    let sync_msg = build_sync_message(&client_guid, &callsign, initial_coalition, &current_presets);
    let sync_wire = encode_tcp_message(&sync_msg)?;
    tcp_write
        .write_all(sync_wire.as_bytes())
        .await
        .map_err(|e| format!("Failed to send SYNC: {}", e))?;

    let initial_eam_authed: Option<bool> = if server.use_eam
        && eam_password.filter(|s| !s.trim().is_empty()).is_some()
    {
        let eam_msg = build_eam_password_message(
            &client_guid,
            &callsign,
            eam_password.unwrap_or_default(),
        );
        let eam_wire = encode_tcp_message(&eam_msg)?;
        tcp_write
            .write_all(eam_wire.as_bytes())
            .await
            .map_err(|e| format!("Failed to send EAM auth: {}", e))?;
        Some(false)
    } else {
        None
    };

    let udp = UdpSocket::bind("0.0.0.0:0")
        .await
        .map_err(|e| format!("Failed to bind UDP socket: {}", e))?;
    udp.connect(&addr)
        .await
        .map_err(|e| format!("UDP connect failed to {}: {}", addr, e))?;

    // Register UDP return address with SRS server using the 22-byte client GUID.
    let _ = udp.send(client_guid.as_bytes()).await;

    emit_status(
        app,
        server,
        "connected",
        None,
        initial_eam_authed,
        Some("TCP open · waiting for server reply...".to_string()),
    );

    let mut udp_buf = vec![0u8; 4096];
    let mut keepalive = tokio::time::interval(KEEPALIVE_INTERVAL);
    let mut rx_gc = tokio::time::interval(Duration::from_millis(200));
    let mut diag_tick = tokio::time::interval(Duration::from_secs(2));
    let mut client_names: HashMap<String, String> = HashMap::new();
    let mut active_senders: HashMap<String, ActiveSender> = HashMap::new();
    let mut server_assigned_coalition: Option<SrsCoalition> = None;
    let mut eam_authed_state: Option<bool> = initial_eam_authed;
    let mut udp_rx_count: u64 = 0;
    let mut udp_decode_fail_count: u64 = 0;
    let mut udp_unmatched_count: u64 = 0;
    let mut udp_matched_count: u64 = 0;
    let mut last_tcp_msg: Option<u8> = None;
    let mut last_unmatched_freq: Option<String> = None;

    loop {
        tokio::select! {
            _ = stop_rx.changed() => {
                if *stop_rx.borrow() {
                    for (guid, sender) in active_senders.drain() {
                        emit_rx(
                            app,
                            server,
                            None,
                            sender.freq_hz,
                            &sender.modulation,
                            &guid,
                            &sender.sender_name,
                            false,
                        );
                    }
                    return Ok(());
                }
            }
            changed = preset_notify_rx.changed() => {
                if changed.is_ok() {
                    let updated = presets
                        .read()
                        .map(|p| build_preset_tuples(&p))
                        .unwrap_or_default();
                    let update_msg = build_radio_update_message(
                        &client_guid,
                        &callsign,
                        server_assigned_coalition.unwrap_or(initial_coalition),
                        &updated,
                    );
                    if let Ok(wire) = encode_tcp_message(&update_msg) {
                        let _ = tcp_write.write_all(wire.as_bytes()).await;
                    }
                }
            }
            _ = keepalive.tick() => {
                let _ = udp.send(client_guid.as_bytes()).await;
            }
            _ = diag_tick.tick() => {
                let tcp_label = last_tcp_msg
                    .map(|m| format!("tcp={}", m))
                    .unwrap_or_else(|| "tcp=none".to_string());
                let co_label = match server_assigned_coalition {
                    Some(SrsCoalition::Blue) => "co=B",
                    Some(SrsCoalition::Red) => "co=R",
                    Some(SrsCoalition::Spectator) => "co=S",
                    None => "co=?",
                };
                let extra = last_unmatched_freq
                    .as_deref()
                    .map(|f| format!(" last={}", f))
                    .unwrap_or_default();
                let diag = format!(
                    "{} {} udp={} ok={} skip={} bad={}{}",
                    tcp_label,
                    co_label,
                    udp_rx_count,
                    udp_matched_count,
                    udp_unmatched_count,
                    udp_decode_fail_count,
                    extra
                );
                emit_status(app, server, "connected", None, eam_authed_state, Some(diag));
            }
            _ = rx_gc.tick() => {
                let now = Instant::now();
                let mut expired = Vec::new();
                for (guid, sender) in active_senders.iter() {
                    if now.duration_since(sender.last_packet) >= RX_TIMEOUT {
                        expired.push(guid.clone());
                    }
                }
                for guid in expired {
                    if let Some(sender) = active_senders.remove(&guid) {
                        mixer.trigger_squelch_click(false, 0.85);
                        emit_rx(
                            app,
                            server,
                            None,
                            sender.freq_hz,
                            &sender.modulation,
                            &guid,
                            &sender.sender_name,
                            false,
                        );
                    }
                }
            }
            line_res = tcp_lines.next_line() => {
                match line_res {
                    Ok(Some(line)) => {
                        match decode_tcp_message(&line) {
                            Ok(msg) => {
                                last_tcp_msg = Some(msg.msg_type);
                                if msg.msg_type == SrsMessageType::VersionMismatch as u8 {
                                    let srv_ver = msg.version.unwrap_or_else(|| "unknown".to_string());
                                    return Err(format!(
                                        "SRS version mismatch (server expects {})",
                                        srv_ver
                                    ));
                                } else if msg.msg_type == SrsMessageType::ServerSettings as u8 {
                                    if let Some(settings) = msg.server_settings.as_ref() {
                                        let eam_enabled = settings
                                            .get("EXTERNAL_AWACS_MODE")
                                            .and_then(|v| v.as_str())
                                            .map(|s| s.eq_ignore_ascii_case("true"));
                                        if server.use_eam && eam_enabled == Some(false) {
                                            emit_status(
                                                app,
                                                server,
                                                "connected",
                                                Some("Server has EXTERNAL_AWACS_MODE disabled".to_string()),
                                                Some(false),
                                                None,
                                            );
                                        }
                                    }
                                } else if msg.msg_type == SrsMessageType::ExternalAwacsModePassword as u8 {
                                    if let Some(client) = msg.client.as_ref() {
                                        let authed = client.coalition != 0;
                                        eam_authed_state = Some(authed);
                                        let assigned = match client.coalition {
                                            1 => Some(SrsCoalition::Red),
                                            2 => Some(SrsCoalition::Blue),
                                            _ => None,
                                        };
                                        server_assigned_coalition = assigned;
                                        eprintln!(
                                            "[SRS {}] EAM reply: coalition={} authed={}",
                                            server.label, client.coalition, authed
                                        );
                                        emit_status(
                                            app,
                                            server,
                                            "connected",
                                            if authed {
                                                None
                                            } else {
                                                Some("EAM password rejected by SRS server".to_string())
                                            },
                                            Some(authed),
                                            None,
                                        );
                                        if let Some(co) = assigned {
                                            let updated = presets
                                                .read()
                                                .map(|p| build_preset_tuples(&p))
                                                .unwrap_or_default();
                                            let update_msg = build_radio_update_message(
                                                &client_guid,
                                                &callsign,
                                                co,
                                                &updated,
                                            );
                                            if let Ok(wire) = encode_tcp_message(&update_msg) {
                                                let _ = tcp_write.write_all(wire.as_bytes()).await;
                                            }
                                            // Re-ping UDP after coalition assignment so routing table updates immediately.
                                            let _ = udp.send(client_guid.as_bytes()).await;
                                        }
                                    }
                                } else if let Some(client) = msg.client.as_ref() {
                                    if !client.client_guid.is_empty() && !client.name.is_empty() {
                                        client_names.insert(client.client_guid.clone(), client.name.clone());
                                    }
                                }
                                if let Some(clients) = msg.clients.as_ref() {
                                    for c in clients {
                                        if !c.client_guid.is_empty() && !c.name.is_empty() {
                                            client_names.insert(c.client_guid.clone(), c.name.clone());
                                        }
                                    }
                                }
                            }
                            Err(e) => {
                                eprintln!(
                                    "[SRS {}] TCP JSON parse failed: {} | raw={}",
                                    server.label,
                                    e,
                                    line.chars().take(240).collect::<String>()
                                );
                            }
                        }
                    }
                    Ok(None) => return Err("SRS server closed TCP connection".to_string()),
                    Err(e) => return Err(format!("TCP read error: {}", e)),
                }
            }
            udp_res = udp.recv(&mut udp_buf) => {
                match udp_res {
                    Ok(n) if n > 0 => {
                        udp_rx_count += 1;
                        let Some(packet) = decode_udp_voice_packet(&udp_buf[..n]) else {
                            udp_decode_fail_count += 1;
                            if udp_decode_fail_count <= 5 {
                                eprintln!(
                                    "[SRS {}] UDP decode failed len={} (total rx={})",
                                    server.label, n, udp_rx_count
                                );
                            }
                            continue;
                        };
                        if packet.audio_bytes.is_empty() {
                            continue;
                        }

                        let (matched_preset, matched_freq, gain) = {
                            let Ok(guard) = presets.read() else {
                                continue;
                            };
                            let any_solo = guard.iter().any(|p| p.enabled && p.solo);
                            let mut found = None;
                            for p in guard.iter().filter(|p| p.enabled) {
                                if let Some(rf) = packet.frequencies.iter().find(|rf| {
                                    freq_matches(rf.freq_hz, p.freq_hz)
                                        && SrsModulation::from_srs_byte(rf.modulation) == Some(p.modulation)
                                }) {
                                    found = Some((
                                        p.clone(),
                                        rf.freq_hz,
                                        compute_effective_gain(p, any_solo),
                                    ));
                                    break;
                                }
                            }
                            match found {
                                Some(tuple) => tuple,
                                None => {
                                    udp_unmatched_count += 1;
                                    if let Some(first_rf) = packet.frequencies.first() {
                                        last_unmatched_freq = Some(format!(
                                            "{:.3}m{}",
                                            first_rf.freq_hz / 1_000_000.0,
                                            first_rf.modulation
                                        ));
                                    }
                                    if udp_unmatched_count <= 5 {
                                        eprintln!(
                                            "[SRS {}] UDP packet did not match enabled presets: {:?}",
                                            server.label, packet.frequencies
                                        );
                                    }
                                    continue;
                                }
                            }
                        };

                        udp_matched_count += 1;

                        let sender_guid = if !packet.original_client_guid.is_empty() {
                            packet.original_client_guid.clone()
                        } else {
                            packet.client_guid.clone()
                        };
                        let sender_name = client_names
                            .get(&sender_guid)
                            .cloned()
                            .unwrap_or_else(|| format!("Unit {}", packet.unit_id));

                        let stream_key = format!("{}::{}", server.server_key, sender_guid);
                        mixer.push_opus_frame(&stream_key, &packet.audio_bytes, gain);

                        let is_new = !active_senders.contains_key(&sender_guid);
                        if is_new {
                            mixer.trigger_squelch_click(true, gain);
                        }
                        active_senders.insert(
                            sender_guid.clone(),
                            ActiveSender {
                                freq_hz: matched_freq,
                                modulation: matched_preset.modulation.as_str().to_string(),
                                sender_name: sender_name.clone(),
                                last_packet: Instant::now(),
                            },
                        );

                        if is_new {
                            emit_rx(
                                app,
                                server,
                                Some(&matched_preset),
                                matched_freq,
                                matched_preset.modulation.as_str(),
                                &sender_guid,
                                &sender_name,
                                true,
                            );
                        }
                    }
                    Ok(_) => {}
                    Err(e) => return Err(format!("UDP receive error: {}", e)),
                }
            }
        }
    }
}
