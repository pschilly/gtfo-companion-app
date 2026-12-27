use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine as _};
use rand::Rng;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

/// Default DCS-SRS server TCP/UDP port.
pub const DEFAULT_SRS_PORT: u16 = 5002;

/// Protocol version advertised to SRS server (SRS 2.5 compatible).
pub const SRS_PROTOCOL_VERSION: &str = "2.5.0.0";

/// Length of an SRS short GUID (URL-safe base64-encoded 16 random bytes without padding).
pub const SRS_GUID_LEN: usize = 22;

/// SRS modulation byte values matching DCS-SimpleRadioStandalone `Modulation` enum.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum SrsModulation {
    Am,
    Fm,
}

impl SrsModulation {
    pub fn to_srs_byte(self) -> u8 {
        match self {
            SrsModulation::Am => 0,
            SrsModulation::Fm => 1,
        }
    }

    pub fn from_srs_byte(value: u8) -> Option<Self> {
        match value {
            0 => Some(SrsModulation::Am),
            1 => Some(SrsModulation::Fm),
            _ => None,
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            SrsModulation::Am => "AM",
            SrsModulation::Fm => "FM",
        }
    }
}

/// Coalition values matching DCS-SimpleRadioStandalone (`0` = Spectator, `1` = Red, `2` = Blue).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum SrsCoalition {
    Spectator,
    Red,
    Blue,
}

impl SrsCoalition {
    pub fn to_srs_code(self) -> u8 {
        match self {
            SrsCoalition::Spectator => 0,
            SrsCoalition::Red => 1,
            SrsCoalition::Blue => 2,
        }
    }
}

/// SRS TCP `MessageType` integer values matching `DCS-SR-Common/Network/Models/NetworkMessage.cs`.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SrsMessageType {
    Update = 0,
    Ping = 1,
    Sync = 2,
    RadioUpdate = 3,
    ServerSettings = 4,
    ClientDisconnect = 5,
    VersionMismatch = 6,
    ExternalAwacsModePassword = 7,
    ExternalAwacsModeDisconnect = 8,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SrsRadioInfo {
    #[serde(alias = "freq")]
    pub freq: f64,
    #[serde(alias = "modulation")]
    pub modulation: u8,
    #[serde(alias = "secFreq")]
    pub sec_freq: f64,
    #[serde(alias = "volume")]
    pub volume: f32,
    #[serde(alias = "name")]
    pub name: String,
    #[serde(alias = "freqMode")]
    pub freq_mode: u8,
    #[serde(alias = "volMode")]
    pub vol_mode: u8,
    #[serde(alias = "expansion")]
    pub expansion: bool,
    #[serde(alias = "channel")]
    pub channel: i32,
    #[serde(alias = "simul")]
    pub simul: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SrsRadioUnitState {
    #[serde(alias = "Radios")]
    pub radios: Vec<SrsRadioInfo>,
    #[serde(alias = "Name")]
    pub name: String,
    #[serde(alias = "Ptt", alias = "PTT")]
    pub ptt: bool,
    #[serde(alias = "UnitId")]
    pub unit_id: u32,
    #[serde(alias = "Selected")]
    pub selected: i16,
    #[serde(alias = "Control")]
    pub control: u8,
    #[serde(alias = "SimultaneousTransmission")]
    pub simultaneous_transmission: bool,
    #[serde(alias = "SimultaneousTransmissionControl")]
    pub simultaneous_transmission_control: u8,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct SrsLatLngPosition {
    #[serde(alias = "Lat")]
    pub lat: f64,
    #[serde(alias = "Lng")]
    pub lng: f64,
    #[serde(alias = "Alt")]
    pub alt: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct SrsClientInfo {
    #[serde(rename = "ClientGuid", alias = "clientGuid")]
    pub client_guid: String,
    #[serde(rename = "Name", alias = "name")]
    pub name: String,
    #[serde(rename = "Coalition", alias = "coalition")]
    pub coalition: u8,
    #[serde(rename = "AllowRecord", alias = "allowRecord")]
    pub allow_record: bool,
    #[serde(rename = "RadioInfo", alias = "radioInfo", skip_serializing_if = "Option::is_none")]
    pub radio_info: Option<SrsRadioUnitState>,
    #[serde(rename = "LatLngPosition", alias = "latLngPosition")]
    pub lat_lng_position: SrsLatLngPosition,
    #[serde(rename = "Seat", alias = "seat")]
    pub seat: i32,
}

/// Wire JSON envelope exchanged over SRS TCP port 5002 (newline-delimited).
#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default)]
pub struct SrsNetworkMessage {
    #[serde(rename = "Client", alias = "client")]
    pub client: Option<SrsClientInfo>,
    #[serde(rename = "MsgType", alias = "msgType")]
    pub msg_type: u8,
    #[serde(rename = "Clients", alias = "clients", skip_serializing_if = "Option::is_none")]
    pub clients: Option<Vec<SrsClientInfo>>,
    #[serde(
        rename = "ServerSettings",
        alias = "serverSettings",
        skip_serializing_if = "Option::is_none"
    )]
    pub server_settings: Option<HashMap<String, serde_json::Value>>,
    #[serde(
        rename = "ExternalAWACSModePassword",
        alias = "externalAWACSModePassword",
        skip_serializing_if = "Option::is_none"
    )]
    pub external_awacs_mode_password: Option<String>,
    #[serde(rename = "Version", alias = "version", skip_serializing_if = "Option::is_none")]
    pub version: Option<String>,
}

/// Decoded frequency slot entry inside an SRS `UDPVoicePacket`.
#[derive(Debug, Clone, PartialEq)]
pub struct UdpRadioFrequency {
    pub freq_hz: f64,
    pub modulation: u8,
    pub encryption: u8,
}

/// Decoded SRS `UDPVoicePacket` received over UDP port 5002.
#[derive(Debug, Clone)]
pub struct DecodedUdpVoicePacket {
    pub audio_bytes: Vec<u8>,
    pub frequencies: Vec<UdpRadioFrequency>,
    pub unit_id: u32,
    #[allow(dead_code)]
    pub packet_id: u64,
    #[allow(dead_code)]
    pub retransmission_count: u8,
    pub original_client_guid: String,
    pub client_guid: String,
}

/// Generate a 22-character URL-safe base64 SRS short GUID.
pub fn generate_srs_guid() -> String {
    let mut bytes = [0u8; 16];
    rand::rng().fill_bytes(&mut bytes);
    URL_SAFE_NO_PAD.encode(bytes)
}

/// Parse an SRS address string (`host` or `host:port`) into `(host, port)`.
pub fn parse_srs_address(raw: &str) -> Result<(String, u16), String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("SRS address is empty".to_string());
    }

    if let Some((host, port_str)) = trimmed.rsplit_once(':') {
        let host_clean = host.trim().trim_matches(|c| c == '[' || c == ']');
        if host_clean.is_empty() {
            return Err(format!("Invalid SRS host in '{}'", trimmed));
        }
        let port = port_str
            .trim()
            .parse::<u16>()
            .map_err(|_| format!("Invalid SRS port '{}' in '{}'", port_str, trimmed))?;
        Ok((host_clean.to_string(), port))
    } else {
        Ok((trimmed.to_string(), DEFAULT_SRS_PORT))
    }
}

/// Build the SRS radio array representing all enabled presets for a listener.
/// Always includes a dummy disabled intercom slot at index 0 to match SRS expectations.
pub fn build_radio_infos(presets: &[(String, f64, SrsModulation)]) -> Vec<SrsRadioInfo> {
    let mut radios = Vec::with_capacity(presets.len() + 1);
    radios.push(SrsRadioInfo {
        freq: 0.0,
        modulation: 3, // DISABLED
        sec_freq: 0.0,
        volume: 0.0,
        name: "Intercom".to_string(),
        freq_mode: 0,
        vol_mode: 0,
        expansion: false,
        channel: -1,
        simul: false,
    });

    for (name, freq_hz, modulation) in presets {
        radios.push(SrsRadioInfo {
            freq: *freq_hz,
            modulation: modulation.to_srs_byte(),
            sec_freq: 0.0,
            volume: 1.0,
            name: name.clone(),
            freq_mode: 1, // Overlay / EAM manual tuning
            vol_mode: 1,
            expansion: false,
            channel: -1,
            simul: false,
        });
    }

    radios
}

/// Construct the initial TCP `SYNC` message.
pub fn build_sync_message(
    client_guid: &str,
    callsign: &str,
    coalition: SrsCoalition,
    presets: &[(String, f64, SrsModulation)],
) -> SrsNetworkMessage {
    let radios = build_radio_infos(presets);
    SrsNetworkMessage {
        client: Some(SrsClientInfo {
            client_guid: client_guid.to_string(),
            name: callsign.to_string(),
            coalition: coalition.to_srs_code(),
            allow_record: false,
            radio_info: Some(SrsRadioUnitState {
                radios,
                name: "GTFO Radio Scanner".to_string(),
                ptt: false,
                unit_id: 1_000_000,
                selected: 0,
                control: 0,
                simultaneous_transmission: false,
                simultaneous_transmission_control: 0,
            }),
            lat_lng_position: SrsLatLngPosition::default(),
            seat: 0,
        }),
        msg_type: SrsMessageType::Sync as u8,
        clients: None,
        server_settings: None,
        external_awacs_mode_password: None,
        version: Some(SRS_PROTOCOL_VERSION.to_string()),
    }
}

/// Construct the TCP `EXTERNAL_AWACS_MODE_PASSWORD` authentication message.
pub fn build_eam_password_message(
    client_guid: &str,
    callsign: &str,
    password: &str,
) -> SrsNetworkMessage {
    SrsNetworkMessage {
        client: Some(SrsClientInfo {
            client_guid: client_guid.to_string(),
            name: callsign.to_string(),
            coalition: 0,
            allow_record: false,
            radio_info: None,
            lat_lng_position: SrsLatLngPosition::default(),
            seat: 0,
        }),
        msg_type: SrsMessageType::ExternalAwacsModePassword as u8,
        clients: None,
        server_settings: None,
        external_awacs_mode_password: Some(password.to_string()),
        version: Some(SRS_PROTOCOL_VERSION.to_string()),
    }
}

/// Construct a TCP `RADIO_UPDATE` message when the user changes monitored presets live.
pub fn build_radio_update_message(
    client_guid: &str,
    callsign: &str,
    coalition: SrsCoalition,
    presets: &[(String, f64, SrsModulation)],
) -> SrsNetworkMessage {
    SrsNetworkMessage {
        client: Some(SrsClientInfo {
            client_guid: client_guid.to_string(),
            name: callsign.to_string(),
            coalition: coalition.to_srs_code(),
            allow_record: false,
            radio_info: Some(SrsRadioUnitState {
                radios: build_radio_infos(presets),
                name: "GTFO Radio Scanner".to_string(),
                ptt: false,
                unit_id: 1_000_000,
                selected: 0,
                control: 0,
                simultaneous_transmission: false,
                simultaneous_transmission_control: 0,
            }),
            lat_lng_position: SrsLatLngPosition::default(),
            seat: 0,
        }),
        msg_type: SrsMessageType::RadioUpdate as u8,
        clients: None,
        server_settings: None,
        external_awacs_mode_password: None,
        version: Some(SRS_PROTOCOL_VERSION.to_string()),
    }
}

/// Serialize a `SrsNetworkMessage` as a single newline-terminated JSON string.
pub fn encode_tcp_message(msg: &SrsNetworkMessage) -> Result<String, String> {
    let mut json = serde_json::to_string(msg)
        .map_err(|e| format!("Failed to serialize SRS message: {}", e))?;
    json.push('\n');
    Ok(json)
}

/// Parse a `SrsNetworkMessage` from a single line of TCP JSON.
pub fn decode_tcp_message(line: &str) -> Result<SrsNetworkMessage, String> {
    serde_json::from_str::<SrsNetworkMessage>(line.trim())
        .map_err(|e| format!("Failed to parse SRS message: {}", e))
}

/// Decode a binary SRS `UDPVoicePacket` according to `DCS-SR-Common/UDPVoicePacket.cs`.
///
/// Header layout (all multi-byte numbers little-endian):
/// - `[0..2]` `packet_length: u16`
/// - `[2..4]` `audio_part_len: u16`
/// - `[4..6]` `freq_part_len: u16` (bytes, multiple of 10: `f64 freq + u8 mod + u8 enc`)
/// - `audio_bytes[audio_part_len]`
/// - `frequencies[freq_part_len / 10]`
/// - `unit_id: u32`
/// - `packet_id: u64`
/// - `retransmission_count: u8`
/// - `original_client_guid: [u8; 22]` (optional on legacy packets)
/// - `client_guid: [u8; 22]` (optional on legacy packets)
pub fn decode_udp_voice_packet(buf: &[u8]) -> Option<DecodedUdpVoicePacket> {
    if buf.len() < 6 {
        return None;
    }

    let _packet_len = u16::from_le_bytes([buf[0], buf[1]]) as usize;
    let audio_len = u16::from_le_bytes([buf[2], buf[3]]) as usize;
    let freq_len = u16::from_le_bytes([buf[4], buf[5]]) as usize;

    let mut offset = 6usize;
    let audio_end = offset.checked_add(audio_len)?;
    if audio_end > buf.len() {
        return None;
    }
    let audio_bytes = buf[offset..audio_end].to_vec();
    offset = audio_end;

    let freq_end = offset.checked_add(freq_len)?;
    if freq_end > buf.len() || freq_len % 10 != 0 {
        return None;
    }

    let freq_count = freq_len / 10;
    let mut frequencies = Vec::with_capacity(freq_count);
    for i in 0..freq_count {
        let base = offset + i * 10;
        let freq_hz = f64::from_le_bytes([
            buf[base],
            buf[base + 1],
            buf[base + 2],
            buf[base + 3],
            buf[base + 4],
            buf[base + 5],
            buf[base + 6],
            buf[base + 7],
        ]);
        frequencies.push(UdpRadioFrequency {
            freq_hz,
            modulation: buf[base + 8],
            encryption: buf[base + 9],
        });
    }
    offset = freq_end;

    let unit_id = if offset + 4 <= buf.len() {
        let val = u32::from_le_bytes([
            buf[offset],
            buf[offset + 1],
            buf[offset + 2],
            buf[offset + 3],
        ]);
        offset += 4;
        val
    } else {
        0
    };

    let packet_id = if offset + 8 <= buf.len() {
        let val = u64::from_le_bytes([
            buf[offset],
            buf[offset + 1],
            buf[offset + 2],
            buf[offset + 3],
            buf[offset + 4],
            buf[offset + 5],
            buf[offset + 6],
            buf[offset + 7],
        ]);
        offset += 8;
        val
    } else {
        0
    };

    let retransmission_count = if offset < buf.len() {
        let val = buf[offset];
        offset += 1;
        val
    } else {
        0
    };

    let original_client_guid = if offset + SRS_GUID_LEN <= buf.len() {
        let guid = String::from_utf8_lossy(&buf[offset..offset + SRS_GUID_LEN]).to_string();
        offset += SRS_GUID_LEN;
        guid
    } else {
        String::new()
    };

    let client_guid = if offset + SRS_GUID_LEN <= buf.len() {
        String::from_utf8_lossy(&buf[offset..offset + SRS_GUID_LEN]).to_string()
    } else {
        original_client_guid.clone()
    };

    Some(DecodedUdpVoicePacket {
        audio_bytes,
        frequencies,
        unit_id,
        packet_id,
        retransmission_count,
        original_client_guid,
        client_guid,
    })
}

/// Frequency matching helper (`±500 Hz` tolerance to avoid floating point drift).
pub fn freq_matches(a_hz: f64, b_hz: f64) -> bool {
    (a_hz - b_hz).abs() <= 500.0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_srs_address_with_and_without_port() {
        assert_eq!(
            parse_srs_address("srs.globaltaskforceoverlord.org:5002").unwrap(),
            ("srs.globaltaskforceoverlord.org".to_string(), 5002)
        );
        assert_eq!(
            parse_srs_address("srs.example.com").unwrap(),
            ("srs.example.com".to_string(), 5002)
        );
        assert!(parse_srs_address("").is_err());
        assert!(parse_srs_address("host:notaport").is_err());
    }

    #[test]
    fn generates_22_char_guid() {
        let guid = generate_srs_guid();
        assert_eq!(guid.len(), SRS_GUID_LEN);
    }

    #[test]
    fn roundtrips_sync_and_eam_messages() {
        let sync = build_sync_message(
            "ABCDEFGHIJKLMNOPQRSTUV",
            "GTFO-Listener",
            SrsCoalition::Blue,
            &[("Strike Net".to_string(), 250_800_000.0, SrsModulation::Am)],
        );
        let wire = encode_tcp_message(&sync).unwrap();
        assert!(wire.ends_with('\n'));
        let decoded = decode_tcp_message(&wire).unwrap();
        assert_eq!(decoded.msg_type, SrsMessageType::Sync as u8);
        assert_eq!(decoded.client.as_ref().unwrap().coalition, 2);
        assert_eq!(
            decoded
                .client
                .as_ref()
                .unwrap()
                .radio_info
                .as_ref()
                .unwrap()
                .radios
                .len(),
            2
        );

        let eam = build_eam_password_message("ABCDEFGHIJKLMNOPQRSTUV", "GTFO-Listener", "secret");
        let eam_wire = encode_tcp_message(&eam).unwrap();
        let eam_decoded = decode_tcp_message(&eam_wire).unwrap();
        assert_eq!(
            eam_decoded.msg_type,
            SrsMessageType::ExternalAwacsModePassword as u8
        );
        assert_eq!(eam_decoded.external_awacs_mode_password.as_deref(), Some("secret"));
    }

    #[test]
    fn decodes_valid_udp_voice_packet() {
        let audio = vec![0x01u8, 0x02, 0x03, 0x04];
        let freq_hz = 250_800_000.0f64;
        let orig_guid = b"1111111111111111111111";
        let curr_guid = b"2222222222222222222222";

        let mut buf = Vec::new();
        let total_len = 6 + audio.len() + 10 + 4 + 8 + 1 + 22 + 22;
        buf.extend_from_slice(&(total_len as u16).to_le_bytes());
        buf.extend_from_slice(&(audio.len() as u16).to_le_bytes());
        buf.extend_from_slice(&(10u16).to_le_bytes());
        buf.extend_from_slice(&audio);
        buf.extend_from_slice(&freq_hz.to_le_bytes());
        buf.push(0); // AM
        buf.push(0); // unencrypted
        buf.extend_from_slice(&42u32.to_le_bytes());
        buf.extend_from_slice(&99u64.to_le_bytes());
        buf.push(1);
        buf.extend_from_slice(orig_guid);
        buf.extend_from_slice(curr_guid);

        let decoded = decode_udp_voice_packet(&buf).expect("valid packet should decode");
        assert_eq!(decoded.audio_bytes, audio);
        assert_eq!(decoded.frequencies.len(), 1);
        assert!(freq_matches(decoded.frequencies[0].freq_hz, 250_800_000.0));
        assert_eq!(decoded.frequencies[0].modulation, 0);
        assert_eq!(decoded.unit_id, 42);
        assert_eq!(decoded.packet_id, 99);
        assert_eq!(decoded.retransmission_count, 1);
        assert_eq!(decoded.original_client_guid, "1111111111111111111111");
        assert_eq!(decoded.client_guid, "2222222222222222222222");
    }

    #[test]
    fn parses_pascal_case_server_tcp_messages() {
        let eam_reply = r#"{"Client":{"ClientGuid":"AbCdEfGhIjKlMnOpQrStUv","Name":"GTFO-Listen-AbCd","Coalition":2,"LatLngPosition":{"Lat":0.0,"Lng":0.0,"Alt":0.0},"Seat":0},"MsgType":7,"Version":"2.1.0.0"}"#;
        let msg = decode_tcp_message(eam_reply).expect("PascalCase EAM reply must parse");
        assert_eq!(msg.msg_type, SrsMessageType::ExternalAwacsModePassword as u8);
        let client = msg.client.expect("Client should be present");
        assert_eq!(client.client_guid, "AbCdEfGhIjKlMnOpQrStUv");
        assert_eq!(client.coalition, 2);

        let sync_reply = r#"{"Clients":[{"ClientGuid":"1111111111111111111111","Name":"Viper 1-1","Coalition":2}],"MsgType":2,"Version":"2.1.0.0"}"#;
        let sync = decode_tcp_message(sync_reply).expect("PascalCase SYNC reply must parse");
        assert_eq!(sync.clients.unwrap()[0].name, "Viper 1-1");
    }

    #[test]
    fn rejects_truncated_udp_packet() {
        assert!(decode_udp_voice_packet(&[0, 1, 2]).is_none());
        let bad = vec![20, 0, 50, 0, 10, 0, 1, 2, 3];
        assert!(decode_udp_voice_packet(&bad).is_none());
    }
}
