use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{SampleFormat, Stream, StreamConfig};
use opus_decoder::OpusDecoder;
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

/// Standard SRS Opus decode sample rate (mono 48 kHz).
pub const OPUS_SAMPLE_RATE: u32 = 48_000;

/// Maximum buffered PCM samples in the output ring buffer (~300ms at 48 kHz mono).
const MAX_RING_SAMPLES: usize = (OPUS_SAMPLE_RATE as usize) * 3 / 10;

/// Idle decoder timeout before releasing per-sender decoder memory.
const DECODER_IDLE_TIMEOUT: Duration = Duration::from_secs(6);

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SrsAudioDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SrsAudioConfig {
    pub output_device_id: Option<String>,
    pub master_volume: f32,
    pub master_muted: bool,
    pub radio_fx_enabled: bool,
    pub radio_fx_intensity: f32,
}

impl Default for SrsAudioConfig {
    fn default() -> Self {
        Self {
            output_device_id: None,
            master_volume: 1.0,
            master_muted: false,
            radio_fx_enabled: true,
            radio_fx_intensity: 0.65,
        }
    }
}

/// Aviation VHF/UHF radio DSP: 2-stage bandpass (440 Hz – 2.75 kHz), mid-band
/// presence resonance, soft compression/drive, and subtle band-limited carrier hiss.
struct VoiceFxState {
    hp1_prev_in: f32,
    hp1_prev_out: f32,
    hp2_prev_in: f32,
    hp2_prev_out: f32,
    lp1_prev_out: f32,
    lp2_prev_out: f32,
    // Simple state-variable-like mid-band emphasis around ~1.4 kHz
    mid_lp: f32,
    mid_bp: f32,
    // Band-limited noise filter state
    noise_hp_in: f32,
    noise_hp_out: f32,
    noise_lp_out: f32,
    rng: u32,
}

impl VoiceFxState {
    fn new(seed: u32) -> Self {
        Self {
            hp1_prev_in: 0.0,
            hp1_prev_out: 0.0,
            hp2_prev_in: 0.0,
            hp2_prev_out: 0.0,
            lp1_prev_out: 0.0,
            lp2_prev_out: 0.0,
            mid_lp: 0.0,
            mid_bp: 0.0,
            noise_hp_in: 0.0,
            noise_hp_out: 0.0,
            noise_lp_out: 0.0,
            rng: seed.max(0x9E37_79B9),
        }
    }

    fn next_noise(&mut self) -> f32 {
        // Fast xorshift32 PRNG mapped to [-1.0, 1.0]
        let mut x = self.rng;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        self.rng = x;
        ((x as f32) / (u32::MAX as f32)) * 2.0 - 1.0
    }

    /// Apply authentic VHF/UHF radio tone shaping, gentle compression/drive, and band-limited hiss.
    fn process(&mut self, samples: &mut [f32], intensity: f32) {
        let amt = intensity.clamp(0.0, 1.0);
        if amt <= 0.001 {
            return;
        }
        // Cascaded 1st-order sections (~12 dB/oct total) at 48 kHz:
        // HP ~440 Hz (cuts chesty low end), LP ~2.75 kHz (cuts hi-fi air/sibilance).
        let hp_alpha = 0.9455f32;
        let lp_alpha = 0.2647f32;
        // Chamberlin SVF coefficient for ~1.4 kHz presence peak at 48 kHz
        let f_mid = 0.183f32;
        let q_damp = 0.65f32;

        // Reach 100% band-limited wet voice by 0.50 intensity so saved low defaults still sound like radio.
        let wet_mix = (amt * 2.0).clamp(0.0, 1.0);
        let drive = 1.15 + 2.1 * amt;
        let drive_norm = drive.tanh().max(0.75);
        let mid_boost = 0.35 + 0.55 * amt;
        let hiss_amp = 0.012 * amt;

        for s in samples.iter_mut() {
            let dry = *s;

            // Two-stage high-pass (~440 Hz)
            let hp1 = hp_alpha * (self.hp1_prev_out + dry - self.hp1_prev_in);
            self.hp1_prev_in = dry;
            self.hp1_prev_out = hp1;

            let hp2 = hp_alpha * (self.hp2_prev_out + hp1 - self.hp2_prev_in);
            self.hp2_prev_in = hp1;
            self.hp2_prev_out = hp2;

            // Two-stage low-pass (~2.75 kHz)
            let lp1 = self.lp1_prev_out + lp_alpha * (hp2 - self.lp1_prev_out);
            self.lp1_prev_out = lp1;

            let lp2 = self.lp2_prev_out + lp_alpha * (lp1 - self.lp2_prev_out);
            self.lp2_prev_out = lp2;

            // Mid-range presence emphasis (~1.4 kHz cockpit headset/speaker character)
            let mid_hp = lp2 - self.mid_lp - q_damp * self.mid_bp;
            self.mid_bp += f_mid * mid_hp;
            self.mid_lp += f_mid * self.mid_bp;
            let shaped = lp2 + self.mid_bp * mid_boost;

            // Soft AGC-style saturation/drive typical of AM/VHF transceivers
            let wet = ((shaped * drive).tanh() / drive_norm) * 0.92;

            // Band-limited radio carrier hiss
            let raw_noise = self.next_noise();
            let n_hp = 0.93 * (self.noise_hp_out + raw_noise - self.noise_hp_in);
            self.noise_hp_in = raw_noise;
            self.noise_hp_out = n_hp;
            let n_lp = self.noise_lp_out + 0.25 * (n_hp - self.noise_lp_out);
            self.noise_lp_out = n_lp;

            let blended = dry * (1.0 - wet_mix) + wet * wet_mix;
            *s = soft_clip(blended + n_lp * hiss_amp);
        }
    }
}

struct SenderDecoder {
    decoder: OpusDecoder,
    fx: VoiceFxState,
    last_used: Instant,
}

/// Shared PCM mixing buffer consumed by the `cpal` audio callback thread.
pub struct AudioMixer {
    decoders: Mutex<HashMap<String, SenderDecoder>>,
    ring: Arc<Mutex<VecDeque<f32>>>,
    output_sample_rate: Arc<Mutex<u32>>,
    config: Arc<Mutex<SrsAudioConfig>>,
    stream: Mutex<Option<Stream>>,
}

// `cpal::Stream` is kept behind a `Mutex` and only accessed from the host thread / manager lifecycle.
unsafe impl Send for AudioMixer {}
unsafe impl Sync for AudioMixer {}

impl AudioMixer {
    pub fn new() -> Self {
        Self {
            decoders: Mutex::new(HashMap::new()),
            ring: Arc::new(Mutex::new(VecDeque::with_capacity(MAX_RING_SAMPLES))),
            output_sample_rate: Arc::new(Mutex::new(OPUS_SAMPLE_RATE)),
            config: Arc::new(Mutex::new(SrsAudioConfig::default())),
            stream: Mutex::new(None),
        }
    }

    pub fn set_config(&self, config: SrsAudioConfig) -> Result<(), String> {
        let device_changed = {
            let mut guard = self.config.lock().map_err(|_| "Audio config lock poisoned")?;
            let changed = guard.output_device_id != config.output_device_id;
            *guard = SrsAudioConfig {
                output_device_id: config.output_device_id,
                master_volume: config.master_volume.clamp(0.0, 2.0),
                master_muted: config.master_muted,
                radio_fx_enabled: config.radio_fx_enabled,
                radio_fx_intensity: config.radio_fx_intensity.clamp(0.0, 1.0),
            };
            changed
        };

        if device_changed && self.is_running() {
            self.start_output()?;
        }

        Ok(())
    }

    pub fn is_running(&self) -> bool {
        self.stream
            .lock()
            .map(|guard| guard.is_some())
            .unwrap_or(false)
    }

    pub fn start_output(&self) -> Result<(), String> {
        let preferred_id = self
            .config
            .lock()
            .ok()
            .and_then(|c| c.output_device_id.clone());

        let host = cpal::default_host();
        let device = if let Some(ref id) = preferred_id {
            find_device_by_name(&host, id)
                .or_else(|| host.default_output_device())
                .ok_or_else(|| "No audio output device available".to_string())?
        } else {
            host.default_output_device()
                .ok_or_else(|| "No default audio output device found".to_string())?
        };

        let supported = device
            .default_output_config()
            .map_err(|e| format!("Failed to query default output config: {}", e))?;

        let sample_rate = supported.sample_rate().0;
        let channels = supported.channels() as usize;
        let sample_format = supported.sample_format();
        let stream_config: StreamConfig = supported.into();

        if let Ok(mut sr) = self.output_sample_rate.lock() {
            *sr = sample_rate;
        }

        let ring = Arc::clone(&self.ring);
        let config = Arc::clone(&self.config);
        let err_fn = |err| {
            eprintln!("[SRS Audio] output stream error: {}", err);
        };

        let stream = match sample_format {
            SampleFormat::F32 => device.build_output_stream(
                &stream_config,
                move |data: &mut [f32], _| {
                    fill_f32_output(data, channels, &ring, &config);
                },
                err_fn,
                None,
            ),
            SampleFormat::I16 => device.build_output_stream(
                &stream_config,
                move |data: &mut [i16], _| {
                    let mut tmp = vec![0.0f32; data.len()];
                    fill_f32_output(&mut tmp, channels, &ring, &config);
                    for (dst, src) in data.iter_mut().zip(tmp.iter()) {
                        *dst = (src.clamp(-1.0, 1.0) * i16::MAX as f32) as i16;
                    }
                },
                err_fn,
                None,
            ),
            SampleFormat::U16 => device.build_output_stream(
                &stream_config,
                move |data: &mut [u16], _| {
                    let mut tmp = vec![0.0f32; data.len()];
                    fill_f32_output(&mut tmp, channels, &ring, &config);
                    for (dst, src) in data.iter_mut().zip(tmp.iter()) {
                        let s = (src.clamp(-1.0, 1.0) * 0.5 + 0.5) * u16::MAX as f32;
                        *dst = s as u16;
                    }
                },
                err_fn,
                None,
            ),
            other => {
                return Err(format!("Unsupported audio sample format: {:?}", other));
            }
        }
        .map_err(|e| format!("Failed to build audio output stream: {}", e))?;

        stream
            .play()
            .map_err(|e| format!("Failed to start audio output stream: {}", e))?;

        if let Ok(mut guard) = self.stream.lock() {
            *guard = Some(stream);
        }

        Ok(())
    }

    pub fn stop_output(&self) {
        if let Ok(mut guard) = self.stream.lock() {
            *guard = None;
        }
        if let Ok(mut ring) = self.ring.lock() {
            ring.clear();
        }
        if let Ok(mut decoders) = self.decoders.lock() {
            decoders.clear();
        }
    }

    /// Emit a subtle, non-overbearing squelch click when a transmission starts or ends.
    pub fn trigger_squelch_click(&self, is_start: bool, gain: f32) {
        let (fx_enabled, intensity) = self
            .config
            .lock()
            .map(|c| (c.radio_fx_enabled, c.radio_fx_intensity))
            .unwrap_or((true, 0.35));

        if !fx_enabled || intensity <= 0.01 || gain <= 0.001 {
            return;
        }

        let out_rate = self
            .output_sample_rate
            .lock()
            .map(|r| *r)
            .unwrap_or(OPUS_SAMPLE_RATE);

        let click = generate_squelch_click(out_rate, is_start, intensity);
        if let Ok(mut ring) = self.ring.lock() {
            mix_into_ring(&mut ring, &click, gain, MAX_RING_SAMPLES);
        }
    }

    /// Decode an incoming Opus frame for `stream_key` and mix it into the output ring buffer.
    pub fn push_opus_frame(&self, stream_key: &str, opus_bytes: &[u8], gain: f32) {
        if opus_bytes.is_empty() || gain <= 0.001 {
            return;
        }

        let (fx_enabled, fx_intensity) = self
            .config
            .lock()
            .map(|c| (c.radio_fx_enabled, c.radio_fx_intensity))
            .unwrap_or((true, 0.35));

        let mut pcm = vec![0.0f32; 5760]; // max 120ms frame at 48 kHz mono
        let decoded_len = {
            let Ok(mut decoders) = self.decoders.lock() else {
                return;
            };

            let now = Instant::now();
            decoders.retain(|_, entry| now.duration_since(entry.last_used) < DECODER_IDLE_TIMEOUT);

            let entry = decoders.entry(stream_key.to_string()).or_insert_with(|| {
                let decoder = OpusDecoder::new(OPUS_SAMPLE_RATE, 1)
                    .expect("48kHz mono OpusDecoder must initialize");
                let seed = stream_key
                    .bytes()
                    .fold(0x1357_9BDFu32, |acc, b| acc.wrapping_mul(33).wrapping_add(b as u32));
                SenderDecoder {
                    decoder,
                    fx: VoiceFxState::new(seed),
                    last_used: now,
                }
            });
            entry.last_used = now;

            match entry.decoder.decode_float(opus_bytes, &mut pcm, false) {
                Ok(n) if n > 0 => {
                    if fx_enabled && fx_intensity > 0.01 {
                        entry.fx.process(&mut pcm[..n], fx_intensity);
                    }
                    n
                }
                _ => return,
            }
        };

        let out_rate = self
            .output_sample_rate
            .lock()
            .map(|r| *r)
            .unwrap_or(OPUS_SAMPLE_RATE);

        let samples = resample_linear(&pcm[..decoded_len], OPUS_SAMPLE_RATE, out_rate);

        if let Ok(mut ring) = self.ring.lock() {
            mix_into_ring(&mut ring, &samples, gain, MAX_RING_SAMPLES);
        }
    }
}

/// Enumerate available Windows output audio devices.
pub fn list_output_devices() -> Result<Vec<SrsAudioDevice>, String> {
    let host = cpal::default_host();
    let default_name = host.default_output_device().and_then(|d| d.name().ok());

    let devices = host
        .output_devices()
        .map_err(|e| format!("Failed to enumerate output devices: {}", e))?;

    let mut out = Vec::new();
    for dev in devices {
        if let Ok(name) = dev.name() {
            let is_default = default_name.as_deref() == Some(name.as_str());
            out.push(SrsAudioDevice {
                id: name.clone(),
                name,
                is_default,
            });
        }
    }

    Ok(out)
}

fn find_device_by_name(host: &cpal::Host, target: &str) -> Option<cpal::Device> {
    let devices = host.output_devices().ok()?;
    for dev in devices {
        if dev.name().ok().as_deref() == Some(target) {
            return Some(dev);
        }
    }
    None
}

fn fill_f32_output(
    data: &mut [f32],
    channels: usize,
    ring: &Arc<Mutex<VecDeque<f32>>>,
    config: &Arc<Mutex<SrsAudioConfig>>,
) {
    let (gain, muted) = config
        .lock()
        .map(|c| (c.master_volume, c.master_muted))
        .unwrap_or((1.0, false));

    let Ok(mut guard) = ring.lock() else {
        data.fill(0.0);
        return;
    };

    let ch = channels.max(1);
    for frame in data.chunks_mut(ch) {
        let sample = guard.pop_front().unwrap_or(0.0);
        let out = if muted {
            0.0
        } else {
            soft_clip(sample * gain)
        };
        for slot in frame.iter_mut() {
            *slot = out;
        }
    }
}

/// Mix `samples * gain` into the front of `ring`, appending beyond the current tail.
pub fn mix_into_ring(ring: &mut VecDeque<f32>, samples: &[f32], gain: f32, max_len: usize) {
    for (i, &s) in samples.iter().enumerate() {
        let scaled = s * gain;
        if i < ring.len() {
            ring[i] = soft_clip(ring[i] + scaled);
        } else if ring.len() < max_len {
            ring.push_back(soft_clip(scaled));
        } else {
            break;
        }
    }
}

/// Simple linear resampler for matching 48 kHz mono Opus output to arbitrary device rates.
pub fn resample_linear(input: &[f32], src_rate: u32, dst_rate: u32) -> Vec<f32> {
    if input.is_empty() || src_rate == dst_rate || src_rate == 0 || dst_rate == 0 {
        return input.to_vec();
    }

    let ratio = src_rate as f64 / dst_rate as f64;
    let out_len = ((input.len() as f64) / ratio).round().max(1.0) as usize;
    let mut out = Vec::with_capacity(out_len);

    for i in 0..out_len {
        let src_pos = (i as f64) * ratio;
        let idx = src_pos.floor() as usize;
        let frac = (src_pos - idx as f64) as f32;
        let a = input[idx.min(input.len() - 1)];
        let b = input[(idx + 1).min(input.len() - 1)];
        out.push(a + (b - a) * frac);
    }

    out
}

/// Synthesize a short, subtle SRS-style mic click / squelch tail.
pub fn generate_squelch_click(sample_rate: u32, is_start: bool, intensity: f32) -> Vec<f32> {
    let amt = intensity.clamp(0.0, 1.0);
    let dur_ms = if is_start { 16.0 } else { 26.0 };
    let len = ((sample_rate as f32) * dur_ms / 1000.0).round().max(16.0) as usize;
    let peak = if is_start { 0.065 * amt } else { 0.055 * amt };

    let mut out = Vec::with_capacity(len);
    let mut rng: u32 = if is_start { 0xA5A5_1357 } else { 0x5A5A_2468 };
    let mut lp = 0.0f32;

    for i in 0..len {
        let t = i as f32 / len as f32;
        // Smooth fast attack, gentle decay envelope
        let env = if is_start {
            (t * 6.0).min(1.0) * (1.0 - t).powf(1.8)
        } else {
            (t * 4.0).min(1.0) * (1.0 - t).powf(1.4)
        };
        rng ^= rng << 13;
        rng ^= rng >> 17;
        rng ^= rng << 5;
        let noise = ((rng as f32) / (u32::MAX as f32)) * 2.0 - 1.0;
        // Soft low-pass so it sounds like a radio squelch burst, never harsh static
        lp += 0.28 * (noise - lp);
        let tick = if is_start && i < len / 3 {
            (2.0 * std::f32::consts::PI * 1250.0 * (i as f32 / sample_rate as f32)).sin() * 0.25
        } else {
            0.0
        };
        out.push(soft_clip((lp + tick) * env * peak));
    }

    out
}

/// Soft limiter keeping summed voice transmissions within `[-1.0, 1.0]`.
pub fn soft_clip(x: f32) -> f32 {
    if x.abs() <= 0.9 {
        x
    } else {
        x.tanh()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn mixer_sums_and_soft_clips() {
        let mut ring = VecDeque::new();
        mix_into_ring(&mut ring, &[0.5, 0.8, -0.5], 1.0, 100);
        mix_into_ring(&mut ring, &[0.5, 0.8, -0.8], 1.0, 100);
        assert_eq!(ring.len(), 3);
        assert!(ring[0] > 0.7 && ring[0] <= 1.0);
        assert!(ring[1] > 0.9 && ring[1] <= 1.0);
        assert!(ring[2] < -0.8 && ring[2] >= -1.0);
    }

    #[test]
    fn resampler_handles_identity_and_scaling() {
        let src = vec![0.0f32, 0.5, 1.0, 0.5];
        assert_eq!(resample_linear(&src, 48_000, 48_000), src);
        let down = resample_linear(&src, 48_000, 24_000);
        assert_eq!(down.len(), 2);
    }

    #[test]
    fn voice_fx_attenuates_bass_and_treble_relative_to_midband() {
        fn sine_rms_after_fx(freq_hz: f32, intensity: f32) -> f32 {
            let mut fx = VoiceFxState::new(0x1234_5678);
            let mut buf: Vec<f32> = (0..4800)
                .map(|i| {
                    (2.0 * std::f32::consts::PI * freq_hz * (i as f32) / (OPUS_SAMPLE_RATE as f32))
                        .sin()
                        * 0.5
                })
                .collect();
            fx.process(&mut buf, intensity);
            let tail = &buf[2400..];
            (tail.iter().map(|s| s * s).sum::<f32>() / (tail.len() as f32)).sqrt()
        }

        let bass = sine_rms_after_fx(100.0, 0.65);
        let mid = sine_rms_after_fx(1400.0, 0.65);
        let treble = sine_rms_after_fx(10_000.0, 0.65);
        assert!(mid > bass * 4.0, "expected mid ({mid}) >> bass ({bass})");
        assert!(mid > treble * 4.0, "expected mid ({mid}) >> treble ({treble})");
    }
}
