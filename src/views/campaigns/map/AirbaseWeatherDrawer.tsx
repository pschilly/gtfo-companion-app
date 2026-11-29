import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowsClockwise,
  Binoculars,
  Check,
  Cloud,
  CloudArrowDown,
  CloudArrowUp,
  Compass,
  Copy,
  Gauge,
  Thermometer,
  TrendDown,
  WarningCircle,
  Wind,
} from '@phosphor-icons/react';
import { fetchCampaignAirbaseWeather } from '../../../services/campaignMapService';
import {
  AirbaseAtisData,
  AirbaseAtisPressure,
  CampaignMapAirbase,
  CampaignMapAirbaseWeatherReport,
} from '../../../types';
import { FloatingToolWindow } from './FloatingToolWindow';

interface AirbaseWeatherDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  zIndex?: number;
  onFocus?: () => void;
  apiBaseUrl: string;
  campaignIdOrSlug: string | number;
  airbase: CampaignMapAirbase | null;
  airbases: CampaignMapAirbase[];
  onSelectAirbase: (airbase: CampaignMapAirbase) => void;
  discordId?: string | null;
  token?: string | null;
}

function toFiniteNumber(val: unknown): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? n : null;
}

function formatPressureBlock(
  title: string,
  pressure: AirbaseAtisPressure,
  copiedKey: string | null,
  onCopy: (key: string, text: string) => void,
  copyKey: string
): React.ReactNode {
  const inHgNum = toFiniteNumber(pressure.pressureIN);
  const hpaNum = toFiniteNumber(pressure.pressureHPA);
  const mmHgNum = toFiniteNumber(pressure.pressureMM);

  const inHgStr = inHgNum !== null ? inHgNum.toFixed(2) : '—';
  const hpaStr = hpaNum !== null ? String(Math.ceil(hpaNum)) : '—';
  const mmHgStr = mmHgNum !== null ? mmHgNum.toFixed(1) : null;
  const summaryText = `${title}: ${inHgStr} inHg / ${hpaStr} hPa`;

  return (
    <div className="rounded-xl bg-stone-900/75 border border-stone-800 p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-stone-300">
          <Gauge className="w-3.5 h-3.5 text-cyan-400" weight="duotone" />
          <span>{title}</span>
        </div>
        <button
          type="button"
          onClick={() => onCopy(copyKey, summaryText)}
          className="px-2.5 py-1 rounded-md bg-stone-800 hover:bg-stone-700 border border-stone-700 text-[11px] font-medium text-stone-300 flex items-center gap-1 cursor-pointer"
          title={`Copy ${title}`}
        >
          {copiedKey === copyKey ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3 text-stone-400" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className={`grid gap-2.5 ${mmHgStr ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <div className="rounded-lg bg-stone-950/75 border border-stone-800/80 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            inHg
          </div>
          <div className="font-mono font-bold text-base text-stone-100 tabular-nums whitespace-nowrap mt-0.5">
            {inHgStr}
          </div>
        </div>
        <div className="rounded-lg bg-stone-950/75 border border-stone-800/80 px-3 py-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
            hPa
          </div>
          <div className="font-mono font-bold text-base text-stone-100 tabular-nums whitespace-nowrap mt-0.5">
            {hpaStr}
          </div>
        </div>
        {mmHgStr && (
          <div className="rounded-lg bg-stone-950/75 border border-stone-800/80 px-3 py-2">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-stone-500">
              mmHg
            </div>
            <div className="font-mono font-bold text-base text-stone-100 tabular-nums whitespace-nowrap mt-0.5">
              {mmHgStr}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export const AirbaseWeatherDrawer: React.FC<AirbaseWeatherDrawerProps> = ({
  isOpen,
  onClose,
  zIndex = 1130,
  onFocus,
  apiBaseUrl,
  campaignIdOrSlug,
  airbase,
  airbases,
  onSelectAirbase,
  discordId,
  token,
}) => {
  const [report, setReport] = useState<CampaignMapAirbaseWeatherReport | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [presetImageFailed, setPresetImageFailed] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyText = useCallback((key: string, text: string) => {
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedKey(key);
        if (copyTimerRef.current) {
          window.clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedKey(null);
        }, 1800);
      })
      .catch(() => {});
  }, []);

  const loadWeather = useCallback(
    async (forceRefresh = false, signal?: { cancelled: boolean }) => {
      if (!airbase?.name) return;
      setIsLoading(true);
      setErrorMsg(null);
      if (forceRefresh) {
        setPresetImageFailed(false);
      }
      try {
        const res = await fetchCampaignAirbaseWeather(
          apiBaseUrl,
          campaignIdOrSlug,
          airbase.name,
          {
            discordId,
            token,
            refresh: forceRefresh,
          }
        );
        if (signal?.cancelled) return;
        setReport(res);
        setPresetImageFailed(false);
      } catch (err: unknown) {
        if (signal?.cancelled) return;
        const msg =
          err instanceof Error
            ? err.message
            : 'Unable to fetch airbase weather report.';
        setErrorMsg(msg);
      } finally {
        if (!signal?.cancelled) {
          setIsLoading(false);
        }
      }
    },
    [apiBaseUrl, campaignIdOrSlug, airbase?.name, discordId, token]
  );

  useEffect(() => {
    if (!isOpen || !airbase?.name) return;
    const signal = { cancelled: false };
    setReport(null);
    setPresetImageFailed(false);
    void loadWeather(false, signal);
    return () => {
      signal.cancelled = true;
    };
  }, [isOpen, airbase?.name, loadWeather]);

  const sortedAirbases = useMemo(
    () => [...airbases].sort((a, b) => a.name.localeCompare(b.name)),
    [airbases]
  );

  const atis: AirbaseAtisData | null = report?.available ? report.atis || null : null;

  const windAloftEntries = useMemo(() => {
    if (!atis?.weather?.wind) return [];
    const rank = (key: string) => {
      if (key === 'at8000') return 0;
      if (key === 'at2000') return 1;
      if (key === 'atGround') return 999;
      return 2;
    };
    return Object.entries(atis.weather.wind).sort(
      ([aKey], [bKey]) => rank(aKey) - rank(bKey)
    );
  }, [atis?.weather?.wind]);

  const cloudLayers = useMemo(() => {
    const layers =
      typeof atis?.clouds?.preset === 'object' && atis?.clouds?.preset
        ? atis.clouds.preset.layers
        : typeof atis?.preset === 'object' && atis?.preset
          ? atis.preset.layers
          : null;
    return Array.isArray(layers) ? layers : [];
  }, [atis?.clouds?.preset, atis?.preset]);

  if (!isOpen) return null;

  const tempC = atis ? Math.round(toFiniteNumber(atis.temp) ?? 0) : 0;
  const tempF = Math.round((tempC * 9) / 5 + 32);

  const windDir = atis ? Math.round(toFiniteNumber(atis.wind?.dir) ?? 0) : 0;
  const windSpeedMs = atis ? toFiniteNumber(atis.wind?.speed) ?? 0 : 0;
  const windKnots = Math.ceil(windSpeedMs * 1.94384);

  const rawTurb = Array.isArray(atis?.turbulence)
    ? atis?.turbulence[0]
    : atis?.turbulence;
  const turbNum = toFiniteNumber(rawTurb);
  const turbLabel =
    turbNum !== null
      ? turbNum.toFixed(1)
      : String(rawTurb ?? '0').replace(/\s*m\/s$/i, '');

  const visMeters =
    toFiniteNumber(atis?.visibility) ??
    toFiniteNumber(atis?.weather?.visibility?.distance) ??
    0;
  const visKm = (visMeters / 1000).toFixed(1);
  const visNm = Math.round(visMeters / 1852);

  const cloudBaseM =
    toFiniteNumber(atis?.clouds?.base) ??
    toFiniteNumber(atis?.weather?.clouds?.base) ??
    0;
  const cloudBaseFt = Math.round(cloudBaseM * 3.28084);
  const cloudDensity =
    toFiniteNumber(atis?.clouds?.density) ??
    toFiniteNumber(atis?.weather?.clouds?.density) ??
    0;
  const cloudThicknessM =
    toFiniteNumber(atis?.clouds?.thickness) ??
    toFiniteNumber(atis?.clouds?.thickenss) ??
    0;

  const rawPreset = atis?.preset ?? atis?.clouds?.preset;
  const presetReadableRaw =
    typeof rawPreset === 'string'
      ? rawPreset
      : rawPreset?.readableName || null;
  const presetReadable = presetReadableRaw
    ? presetReadableRaw.replace(/^\d+\s*##\s*/, '').trim()
    : null;

  const activeRunways = Array.isArray(atis?.active_runways)
    ? atis.active_runways.filter(Boolean)
    : [];

  const buildAtisSummary = (): string => {
    if (!atis) return '';
    const abLabel = `${airbase?.name || report?.airbase || 'Airbase'}${
      airbase?.icao ? ` (${airbase.icao})` : ''
    }`;
    const parts: string[] = [`${abLabel} ATIS`];
    if (activeRunways.length > 0) {
      parts.push(`RWY ${activeRunways.join(', ')}`);
    }
    parts.push(
      `Wind ${String(windDir).padStart(3, '0')}° @ ${windKnots} kts (${windSpeedMs.toFixed(1)} m/s)`
    );
    if (atis.qnh) {
      const qnhIn = toFiniteNumber(atis.qnh.pressureIN)?.toFixed(2) ?? '—';
      const qnhHpa =
        toFiniteNumber(atis.qnh.pressureHPA) !== null
          ? Math.ceil(toFiniteNumber(atis.qnh.pressureHPA)!)
          : '—';
      parts.push(`QNH ${qnhIn} inHg / ${qnhHpa} hPa`);
    }
    if (atis.qfe) {
      const qfeIn = toFiniteNumber(atis.qfe.pressureIN)?.toFixed(2) ?? '—';
      const qfeHpa =
        toFiniteNumber(atis.qfe.pressureHPA) !== null
          ? Math.ceil(toFiniteNumber(atis.qfe.pressureHPA)!)
          : '—';
      parts.push(`QFE ${qfeIn} inHg / ${qfeHpa} hPa`);
    }
    parts.push(`Temp ${tempC}°C (${tempF}°F)`);
    parts.push(`Vis ${visKm} km (${visNm} nm)`);
    parts.push(`Clouds Base ${cloudBaseFt} ft (${cloudDensity}/8)`);
    return parts.join(' | ');
  };

  const subtitle =
    atis?.weather?.name ||
    (report?.server ? `Server: ${report.server}` : 'Live DCS ATIS Weather Report');

  return (
    <FloatingToolWindow
      title={`${airbase?.name || 'Airbase'} Weather Report`}
      titleClassName="text-cyan-300"
      subtitle={subtitle}
      icon={<Wind className="w-4 h-4 text-cyan-400" weight="duotone" />}
      badge={
        airbase?.icao ? (
          <span className="px-2 py-0.5 rounded-md bg-stone-900 border border-stone-700 text-[10px] font-mono font-bold tracking-wider text-stone-200">
            {airbase.icao}
          </span>
        ) : undefined
      }
      headerActions={
        <button
          type="button"
          disabled={isLoading || !airbase?.name}
          onClick={() => void loadWeather(true)}
          title="Refresh live ATIS report"
          className="px-2.5 py-1 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-cyan-300 flex items-center gap-1 disabled:opacity-50 cursor-pointer"
        >
          <ArrowsClockwise
            className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
          />
          <span>Refresh</span>
        </button>
      }
      isOpen={isOpen}
      onClose={onClose}
      initialPos={{ x: 340, y: 80 }}
      widthClass="w-[600px] max-w-[94vw]"
      zIndex={zIndex}
      onFocus={onFocus}
    >
      {/* Pinned Top Airbase Switcher */}
      {sortedAirbases.length > 0 && (
        <div className="shrink-0 px-4 py-3 bg-stone-950/60 border-b border-stone-800/80 flex items-center gap-2.5">
          <select
            value={airbase?.name || ''}
            onChange={(e) => {
              const nextAb = sortedAirbases.find(
                (ab) => ab.name === e.target.value
              );
              if (nextAb) onSelectAirbase(nextAb);
            }}
            aria-label="Select airbase for weather report"
            className="flex-1 px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-cyan-500/60"
          >
            {sortedAirbases.map((ab) => (
              <option key={`${ab.name}-${ab.icao || ''}`} value={ab.name}>
                {ab.icao ? `${ab.icao} — ${ab.name}` : ab.name}
              </option>
            ))}
          </select>
          {report?.cached !== undefined && !isLoading && (
            <span
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono shrink-0 ${
                report.available
                  ? 'bg-cyan-500/10 border-cyan-500/30 text-cyan-300'
                  : 'bg-stone-900 border-stone-800 text-stone-400'
              }`}
            >
              {report.cached ? 'Cached' : 'Live'}
            </span>
          )}
        </div>
      )}

      {/* Scrollable Main Content Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
        {/* Loading State */}
        {isLoading && (
          <div className="p-8 rounded-xl bg-stone-900/70 border border-stone-800 flex flex-col items-center justify-center gap-2.5 text-xs text-stone-300">
            <ArrowsClockwise className="w-6 h-6 text-cyan-400 animate-spin" />
            <span>Pulling live ATIS telemetry for {airbase?.name}…</span>
          </div>
        )}

        {/* Request Error */}
        {!isLoading && errorMsg && (
          <div className="p-4 rounded-xl bg-rose-950/30 border border-rose-500/40 space-y-2.5">
            <div className="flex items-start gap-2 text-xs text-rose-200">
              <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => void loadWeather(true)}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-200 cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Unavailable ATIS + Fallback METAR */}
        {!isLoading && !errorMsg && report && !report.available && (
          <div className="p-4 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3">
            <div className="flex items-start gap-2 text-xs text-stone-300">
              <WarningCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-stone-100">
                  Live ATIS telemetry unavailable
                </div>
                <div className="text-stone-400 mt-0.5">
                  {report.reason ||
                    'ATIS live weather data is currently unavailable for this airbase.'}
                </div>
              </div>
            </div>

            {report.fallback_metar && (
              <div className="p-3 rounded-lg bg-stone-950 border border-stone-800 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  Mission Briefing Weather / METAR
                </div>
                <div className="font-mono text-xs text-stone-200 whitespace-pre-wrap break-words">
                  {report.fallback_metar}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void loadWeather(true)}
              className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 cursor-pointer"
            >
              Retry Live ATIS
            </button>
          </div>
        )}

        {/* Full Live ATIS Report */}
        {!isLoading && !errorMsg && atis && (
          <div className="space-y-4">
            {/* Cloud Preset Banner */}
            {(report?.preset_thumbnail_url || presetReadable) && (
              <div className="relative rounded-xl overflow-hidden border border-stone-800 bg-stone-900">
                {report?.preset_thumbnail_url && !presetImageFailed ? (
                  <img
                    src={report.preset_thumbnail_url}
                    alt={presetReadable || 'Cloud Preset'}
                    onError={() => setPresetImageFailed(true)}
                    className="w-full h-36 object-cover"
                  />
                ) : (
                  <div className="h-14 flex items-center justify-center bg-stone-900/90 text-cyan-300">
                    <Cloud className="w-6 h-6 mr-2" weight="duotone" />
                  </div>
                )}
                {presetReadable && (
                  <div className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-stone-950/85 border border-stone-700/80 text-stone-100 px-3 py-1 rounded-lg text-xs font-mono font-medium whitespace-nowrap max-w-[92%] truncate">
                    {presetReadable}
                  </div>
                )}
              </div>
            )}

            {/* Active Runways Banner */}
            {activeRunways.length > 0 && (
              <div className="px-3.5 py-2.5 rounded-xl bg-cyan-950/50 border border-cyan-700/60 flex items-center justify-between gap-2 text-xs">
                <span className="text-cyan-300 font-bold uppercase tracking-wider flex items-center gap-1.5">
                  <AirplaneTakeoff className="w-4 h-4 text-cyan-400" />
                  <span>Active Runways</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {activeRunways.map((rwy) => (
                    <span
                      key={rwy}
                      className="px-2 py-0.5 rounded bg-cyan-900/70 text-cyan-200 border border-cyan-600/60 font-mono font-bold"
                    >
                      RWY {rwy}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Core 6-Card Telemetry Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-amber-300">
                  <Thermometer className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {tempC}°C <span className="text-stone-600">|</span> {tempF}°F
                  </div>
                  <div className="text-[11px] text-stone-400">Temperature</div>
                </div>
              </div>

              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-cyan-300">
                  <Wind className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {String(windDir).padStart(3, '0')}° @ {windKnots}{' '}
                    <span className="text-stone-400 font-normal">kts</span>
                  </div>
                  <div className="text-[11px] text-stone-400 tabular-nums">
                    Surface Wind · {windSpeedMs.toFixed(1)} m/s
                  </div>
                </div>
              </div>

              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-sky-300">
                  <TrendDown className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {turbLabel}{' '}
                    <span className="text-stone-400 font-normal">m/s</span>
                  </div>
                  <div className="text-[11px] text-stone-400">Turbulence</div>
                </div>
              </div>

              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-emerald-300">
                  <Binoculars className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {visKm} <span className="text-stone-400 font-normal">km</span>{' '}
                    <span className="text-stone-600">|</span> {visNm}{' '}
                    <span className="text-stone-400 font-normal">nm</span>
                  </div>
                  <div className="text-[11px] text-stone-400">Visibility</div>
                </div>
              </div>

              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-indigo-300">
                  <CloudArrowDown className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {Math.round(cloudBaseM)}{' '}
                    <span className="text-stone-400 font-normal">m</span>{' '}
                    <span className="text-stone-600">|</span> {cloudBaseFt}{' '}
                    <span className="text-stone-400 font-normal">ft</span>
                  </div>
                  <div className="text-[11px] text-stone-400">Cloud Base</div>
                </div>
              </div>

              <div className="flex rounded-xl overflow-hidden border border-stone-800 bg-stone-900/75">
                <div className="w-12 shrink-0 flex items-center justify-center bg-slate-800/80 border-r border-stone-800/80 text-stone-300">
                  <Cloud className="w-6 h-6" weight="duotone" />
                </div>
                <div className="flex-1 px-3.5 py-3 min-w-0 flex flex-col justify-center gap-0.5">
                  <div className="font-mono font-bold text-sm text-stone-100 tabular-nums whitespace-nowrap">
                    {cloudDensity} / 8
                  </div>
                  <div className="text-[11px] text-stone-400 tabular-nums">
                    Cloud Density
                    {cloudThicknessM > 0
                      ? ` · ${Math.round(cloudThicknessM)}m thick`
                      : ''}
                  </div>
                </div>
              </div>
            </div>

            {/* Barometric Pressure (QNH & QFE) */}
            {atis.qnh &&
              formatPressureBlock(
                'Barometric Pressure - QNH',
                atis.qnh,
                copiedKey,
                handleCopyText,
                'qnh'
              )}
            {atis.qfe &&
              formatPressureBlock(
                'Barometric Pressure - QFE',
                atis.qfe,
                copiedKey,
                handleCopyText,
                'qfe'
              )}

            {/* Wind Aloft Layers */}
            {windAloftEntries.length > 0 && (
              <div className="rounded-xl bg-stone-900/75 border border-stone-800 p-3.5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-300 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-sky-400" weight="duotone" />
                  <span>Wind Aloft Layers</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {windAloftEntries.map(([level, val]) => {
                    const altM =
                      level === 'at8000'
                        ? 8000
                        : level === 'at2000'
                          ? 2000
                          : level === 'atGround'
                            ? 0
                            : Number(level.replace(/\D/g, '')) || 0;
                    const altFt = Math.round((altM * 3.28084) / 1000) * 1000;
                    const dir = Math.round(toFiniteNumber(val?.dir) ?? 0);
                    const spd = toFiniteNumber(val?.speed) ?? 0;
                    const kts = (spd * 1.94384).toFixed(1);
                    return (
                      <div
                        key={level}
                        className="flex rounded-lg border border-stone-800 bg-stone-950/70 overflow-hidden"
                      >
                        <div className="w-14 shrink-0 bg-slate-800/90 flex flex-col items-center justify-center p-2">
                          <Compass
                            className="w-4 h-4 text-sky-400"
                            weight="duotone"
                          />
                          <span className="font-mono font-bold text-[11px] text-stone-100 tabular-nums whitespace-nowrap mt-0.5">
                            {String(dir).padStart(3, '0')}°
                          </span>
                        </div>
                        <div className="flex-1 px-3 py-2 min-w-0">
                          <div className="font-mono font-semibold text-xs text-stone-100 tabular-nums whitespace-nowrap">
                            {spd.toFixed(1)}{' '}
                            <span className="text-stone-400 font-normal">m/s</span>{' '}
                            <span className="text-stone-600">|</span> {kts}{' '}
                            <span className="text-stone-400 font-normal">kts</span>
                          </div>
                          <div className="text-[11px] font-mono text-stone-400 tabular-nums whitespace-nowrap mt-0.5">
                            @ {altM}m / {altFt}ft
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Cloud Layers */}
            {cloudLayers.length > 0 && (
              <div className="rounded-xl bg-stone-900/75 border border-stone-800 p-3.5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-stone-300 flex items-center gap-1.5">
                  <Cloud className="w-3.5 h-3.5 text-sky-400" weight="duotone" />
                  <span>Cloud Layers</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {cloudLayers.map((layer, idx) => (
                    <div
                      key={idx}
                      className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-stone-800 bg-stone-950/70 text-xs font-mono text-stone-200 tabular-nums whitespace-nowrap"
                    >
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <CloudArrowDown className="w-3.5 h-3.5 text-stone-400" />
                        {layer.altitudeMin ?? 0} ft
                      </span>
                      <span className="text-stone-600">–</span>
                      <span className="flex items-center gap-1 whitespace-nowrap">
                        <CloudArrowUp className="w-3.5 h-3.5 text-stone-400" />
                        {layer.altitudeMax ?? 0} ft
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Pinned Bottom Footer */}
      {!isLoading && !errorMsg && atis && (
        <div className="shrink-0 px-4 py-3 bg-stone-950/70 border-t border-stone-800/80 flex items-center justify-between gap-3">
          {report?.fetched_at ? (
            <span className="text-[11px] font-mono text-stone-500">
              Updated{' '}
              {new Date(report.fetched_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={() => handleCopyText('summary', buildAtisSummary())}
            className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-xs font-semibold text-cyan-200 flex items-center gap-1.5 cursor-pointer"
          >
            {copiedKey === 'summary' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied ATIS Summary</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy ATIS Summary</span>
              </>
            )}
          </button>
        </div>
      )}
    </FloatingToolWindow>
  );
};
