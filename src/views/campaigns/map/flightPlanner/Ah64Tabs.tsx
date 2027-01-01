import React, { useEffect, useMemo, useState } from 'react';
import {
  Broadcast,
  CaretDown,
  CaretUp,
  Crosshair,
  Eraser,
  LineSegments,
  MapPinArea,
  PencilSimpleLine,
  Plus,
  ShieldCheck,
  Trash,
  Warning,
  X,
} from '@phosphor-icons/react';
import { CampaignMapPayload, FlightPlanDetail } from '../../../../types';
import { AH64_RLWR_THREATS, AH64_STANDARD_MESSAGES } from './ah64Lists';
import {
  AH64_ADF_FREQUENCY,
  AH64_AREA_GROUPS,
  AH64_DEFAULTS,
  AH64_DEFAULT_LASER_CODES,
  AH64_IFF_DEFAULTS,
  AH64_LASER_LETTERS,
  AH64_LINE_TYPES,
  AH64_MAX_FRONT_LINES,
  AH64_MAX_LINES,
  AH64_MAX_SHAPE_POINTS,
  AH64_NO_MISSILE_CHANNEL,
  AH64_PERFORMANCE_FIELDS,
  AH64_PHASE_LINE_TYPE,
  AH64_PRIMARY_RADIOS,
  Ah64AdfPreset,
  Ah64AreaGroup,
  Ah64IffMode,
  Ah64IffModeKey,
  Ah64MapPoint,
  Ah64Message,
  Ah64Settings,
  cleanAh64Text,
  getAh64Settings,
  isValidLaserCode,
  reduceToFourCorners,
  updateAh64Settings,
} from './ah64';
import {
  AvionicsDrawTarget,
  avionicsDrawTargetsEqual,
  getAvailableAorPresetsFromMapData,
} from './helpers';

type MutatePlan = (updater: (prev: FlightPlanDetail) => FlightPlanDetail) => void;

interface Ah64TabProps {
  plan: FlightPlanDetail;
  canEdit: boolean;
  onMutatePlan: MutatePlan;
}

const INPUT_CLASS =
  'w-full bg-stone-950 border border-stone-700 rounded px-1.5 py-1 text-xs text-stone-200 focus:border-amber-400 focus:outline-none disabled:opacity-60';
const PANEL_CLASS = 'p-3 rounded-lg bg-stone-900/90 border border-stone-800 space-y-2.5';
const LABEL_CLASS = 'text-[11px] font-bold uppercase tracking-wider text-stone-400 block';

/** Text input that keeps what is being typed until it loses focus, so an autosave cannot trim it mid-word. */
export const Ah64TextInput: React.FC<{
  value: string;
  ariaLabel: string;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  clean: (value: string) => string;
  onCommit: (value: string) => void;
}> = ({ value, ariaLabel, disabled, placeholder, className, clean, onCommit }) => {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="text"
      aria-label={ariaLabel}
      disabled={disabled}
      placeholder={placeholder}
      value={draft ?? value}
      onFocus={() => setDraft(value)}
      onChange={(e) => {
        const next = clean(e.target.value);
        setDraft(next);
        onCommit(next);
      }}
      onBlur={() => setDraft(null)}
      onMouseDown={(e) => e.stopPropagation()}
      className={className || INPUT_CLASS}
    />
  );
};

const OptionSelect: React.FC<{
  label: string;
  value: number;
  options: Array<{ value: number; label: string; disabled?: boolean }>;
  disabled?: boolean;
  onChange: (value: number) => void;
}> = ({ label, value, options, disabled, onChange }) => (
  <label className="space-y-0.5 block min-w-0">
    <span className={LABEL_CLASS}>{label}</span>
    <select
      disabled={disabled}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className={INPUT_CLASS}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} disabled={o.disabled}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

/** The cartridge holds ten nets, ten messages and ten ADF presets. */
const SLOT_COUNT = 10;
const SLOTS = Array.from({ length: SLOT_COUNT }, (_, i) => i + 1);

const numbered = (labels: string[]) => labels.map((label, i) => ({ value: i + 1, label }));

const TabHeader: React.FC<{
  icon: React.ReactNode;
  title: string;
  badge: string;
  description: string;
}> = ({ icon, title, badge, description }) => (
  <div className="flex items-center gap-2">
    <div className="p-2 rounded bg-lime-950/80 text-lime-400 border border-lime-800/60">{icon}</div>
    <div>
      <h4 className="text-xs font-bold text-stone-100 flex items-center gap-2 flex-wrap">
        <span>{title}</span>
        <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-lime-500/20 text-lime-300 border border-lime-500/30">
          {badge}
        </span>
      </h4>
      <p className="text-xs text-stone-400 mt-0.5">{description}</p>
    </div>
  </div>
);

// ============================================================================
// LINES AND AREAS
// ============================================================================

interface Ah64LinesTabProps extends Ah64TabProps {
  mapData: CampaignMapPayload;
  activeDrawTarget: AvionicsDrawTarget | null;
  onSetDrawTarget: (target: AvionicsDrawTarget | null) => void;
  onCenterMap: (lat: number, lng: number, zoom?: number) => void;
  onNotify: (level: 'info' | 'success' | 'warning' | 'error', msg: string) => void;
}

interface ShapeRowProps {
  badge: string;
  color: string;
  points: Ah64MapPoint[];
  minPoints: number;
  pointNoun: string;
  canEdit: boolean;
  isDrawing: boolean;
  notice?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  onToggleDraw: () => void;
  onClear: () => void;
  onDelete: () => void;
  onCenter: () => void;
}

const ShapeRow: React.FC<ShapeRowProps> = ({
  badge,
  color,
  points,
  minPoints,
  pointNoun,
  canEdit,
  isDrawing,
  notice,
  children,
  actions,
  onToggleDraw,
  onClear,
  onDelete,
  onCenter,
}) => {
  const isIncomplete = points.length > 0 && points.length < minPoints;
  const isFull = points.length >= AH64_MAX_SHAPE_POINTS;
  return (
    <div className="p-2 rounded-lg bg-stone-950/60 border border-stone-800 space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="font-mono text-[11px] font-bold shrink-0 w-12" style={{ color }}>
          {badge}
        </span>
        {children}
      </div>
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className={`text-[11px] font-mono tabular-nums ${isIncomplete ? 'text-amber-400' : 'text-stone-400'}`}
        >
          {points.length} / {AH64_MAX_SHAPE_POINTS} {pointNoun}
          {isIncomplete && ` (needs ${minPoints} to export)`}
        </span>
        <div className="flex items-center gap-1.5 flex-wrap">
          {actions}
          {points.length > 0 && (
            <button
              type="button"
              onClick={onCenter}
              title="View on map"
              aria-label={`View ${badge} on map`}
              className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-sky-400 cursor-pointer"
            >
              <MapPinArea className="size-3.5" weight="duotone" />
            </button>
          )}
          {canEdit && (
            <>
              <button
                type="button"
                disabled={isFull && !isDrawing}
                onClick={onToggleDraw}
                className={`px-2 py-1 rounded text-xs font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isDrawing
                    ? 'bg-amber-500 text-stone-950'
                    : 'bg-stone-800 hover:bg-stone-700 text-lime-400 border border-lime-500/30'
                }`}
              >
                <PencilSimpleLine className="size-3.5" weight="duotone" />
                <span>{isDrawing ? 'Stop Draw' : 'Draw on Map'}</span>
              </button>
              <button
                type="button"
                onClick={onClear}
                title="Clear points"
                aria-label={`Clear points of ${badge}`}
                className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-stone-200 cursor-pointer"
              >
                <Eraser className="size-3.5" weight="duotone" />
              </button>
              <button
                type="button"
                onClick={onDelete}
                title="Delete"
                aria-label={`Delete ${badge}`}
                className="p-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-400 hover:text-red-400 cursor-pointer"
              >
                <Trash className="size-3.5" weight="duotone" />
              </button>
            </>
          )}
        </div>
      </div>
      {notice && (
        <p className="text-xs text-amber-300 flex items-start gap-1.5">
          <Warning className="size-3.5 shrink-0 mt-0.5" weight="duotone" />
          <span>{notice}</span>
        </p>
      )}
    </div>
  );
};

export const Ah64LinesTab: React.FC<Ah64LinesTabProps> = ({
  plan,
  mapData,
  canEdit,
  activeDrawTarget,
  onSetDrawTarget,
  onMutatePlan,
  onCenterMap,
  onNotify,
}) => {
  const settings = useMemo(() => getAh64Settings(plan), [plan]);
  const aorPresets = useMemo(() => getAvailableAorPresetsFromMapData(mapData), [mapData]);
  const [notices, setNotices] = useState<Record<string, string>>({});

  useEffect(() => setNotices({}), [plan.id]);

  const update = (fn: (s: Ah64Settings) => Ah64Settings) =>
    onMutatePlan((p) => updateAh64Settings(p, fn));

  const exportedLines = settings.lines.filter((l) => l.points.length > 0).length;
  const frontLineRoom = Math.max(0, Math.min(AH64_MAX_FRONT_LINES, AH64_MAX_LINES - exportedLines));

  const centerOn = (points: Ah64MapPoint[]) => {
    const sum = points.reduce((t, p) => ({ lat: t.lat + p.lat, lng: t.lng + p.lng }), { lat: 0, lng: 0 });
    onCenterMap(sum.lat / points.length, sum.lng / points.length);
  };

  const addLine = () => {
    update((s) => ({
      ...s,
      lines: [...s.lines, { type: AH64_PHASE_LINE_TYPE, text: '', name: '', points: [] }],
    }));
    onSetDrawTarget({ kind: 'ah64_shape', group: 'lines', index: settings.lines.length });
  };

  const patchLine = (index: number, patch: Partial<Ah64Settings['lines'][number]>) =>
    update((s) => ({ ...s, lines: s.lines.map((l, i) => (i === index ? { ...l, ...patch } : l)) }));

  const patchArea = (group: Ah64AreaGroup, index: number, patch: Partial<Ah64Settings['areas'][number]>) =>
    update((s) => ({ ...s, [group]: s[group].map((a, i) => (i === index ? { ...a, ...patch } : a)) }));

  const deleteShape = (group: 'lines' | Ah64AreaGroup, index: number) => {
    onSetDrawTarget(null);
    setNotices({});
    update((s) => ({ ...s, [group]: (s[group] as unknown[]).filter((_, i) => i !== index) }));
  };

  const setNotice = (key: string, text: string) =>
    setNotices((prev) => {
      const next = { ...prev };
      if (text) next[key] = text;
      else delete next[key];
      return next;
    });

  const importPreset = (group: Ah64AreaGroup, index: number, presetId: string) => {
    const preset = aorPresets.find((p) => p.id === presetId);
    if (!preset) return;
    const corners = reduceToFourCorners(preset.points);
    if (!corners) {
      onNotify('warning', `${preset.name} is a line, so it cannot be used as an area.`);
      return;
    }
    onSetDrawTarget(null);
    const currentName = settings[group][index]?.name;
    patchArea(group, index, { points: corners, name: currentName || preset.name.slice(0, 44) });
    setNotice(
      `${group}-${index}`,
      preset.points.length > AH64_MAX_SHAPE_POINTS
        ? `${preset.name} has ${preset.points.length} points and the Apache holds four, so its shape was simplified. Check it on the map and drag the corners if needed.`
        : ''
    );
  };

  return (
    <div className="space-y-3">
      <div className={PANEL_CLASS}>
        <TabHeader
          icon={<LineSegments className="size-5" weight="duotone" />}
          title="Apache Lines and Areas"
          badge={`${exportedLines + (settings.front_line ? frontLineRoom : 0)} of ${AH64_MAX_LINES} lines used at most`}
          description="Lines hold 2 to 4 points. Areas and zones need exactly 4 corners. Drag points on the map to move them, or Alt+click to remove one."
        />
        <label className="flex items-start gap-2 text-xs text-stone-300 cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={settings.front_line}
            onChange={(e) => update((s) => ({ ...s, front_line: e.target.checked }))}
            className="rounded border-stone-700 bg-stone-900 size-3.5 mt-0.5"
          />
          <span>
            Include the campaign front line, split across up to {AH64_MAX_FRONT_LINES} FLOT lines.
            {settings.front_line && frontLineRoom < AH64_MAX_FRONT_LINES && (
              <span className="text-amber-300">
                {' '}
                {frontLineRoom === 0
                  ? 'No lines are left for it, so it will not be exported.'
                  : `Only ${frontLineRoom} ${frontLineRoom === 1 ? 'line is' : 'lines are'} left for it, so it will be less detailed.`}
              </span>
            )}
          </span>
        </label>
      </div>

      <div className={PANEL_CLASS}>
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold text-stone-100">
            Lines{' '}
            <span className="font-mono text-stone-400 tabular-nums">
              ({settings.lines.length} / {AH64_MAX_LINES})
            </span>
          </h4>
          {canEdit && (
            <button
              type="button"
              disabled={settings.lines.length >= AH64_MAX_LINES}
              onClick={addLine}
              className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-lime-400 border border-lime-500/30 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Plus className="size-3.5" weight="bold" />
              <span>Add Line</span>
            </button>
          )}
        </div>
        {settings.lines.length === 0 && (
          <p className="text-xs text-stone-500">No lines drawn. Add one, then click the map to place its points.</p>
        )}
        {settings.lines.map((line, index) => {
          const type = AH64_LINE_TYPES[line.type];
          const target: AvionicsDrawTarget = { kind: 'ah64_shape', group: 'lines', index };
          const isDrawing = avionicsDrawTargetsEqual(activeDrawTarget, target);
          return (
            <ShapeRow
              key={index}
              badge={`${type.code} ${index + 1}`}
              color={type.color}
              points={line.points}
              minPoints={2}
              pointNoun="points"
              canEdit={canEdit}
              isDrawing={isDrawing}
              onToggleDraw={() => onSetDrawTarget(isDrawing ? null : target)}
              onClear={() => patchLine(index, { points: [] })}
              onDelete={() => deleteShape('lines', index)}
              onCenter={() => centerOn(line.points)}
            >
              <select
                aria-label={`Type of line ${index + 1}`}
                disabled={!canEdit}
                value={line.type}
                onChange={(e) => patchLine(index, { type: Number(e.target.value) })}
                className={`${INPUT_CLASS} !w-44`}
              >
                {Object.entries(AH64_LINE_TYPES).map(([id, t]) => (
                  <option key={id} value={id}>
                    {t.code} - {t.label}
                  </option>
                ))}
              </select>
              {line.type === AH64_PHASE_LINE_TYPE && (
                <Ah64TextInput
                  ariaLabel={`Ident of phase line ${index + 1}`}
                  disabled={!canEdit}
                  value={line.text}
                  placeholder="ID"
                  clean={(v) => cleanAh64Text(v, 3)}
                  onCommit={(text) => patchLine(index, { text })}
                  className={`${INPUT_CLASS} !w-14 font-mono text-center`}
                />
              )}
              <Ah64TextInput
                ariaLabel={`Note for line ${index + 1}`}
                disabled={!canEdit}
                value={line.name}
                placeholder="Note"
                clean={(v) => v.slice(0, 40)}
                onCommit={(name) => patchLine(index, { name })}
                className={`${INPUT_CLASS} !w-auto flex-1 min-w-[100px]`}
              />
            </ShapeRow>
          );
        })}
      </div>

      {(Object.keys(AH64_AREA_GROUPS) as Ah64AreaGroup[]).map((group) => {
        const info = AH64_AREA_GROUPS[group];
        const items = settings[group];
        return (
          <div key={group} className={PANEL_CLASS}>
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="text-xs font-bold text-stone-100">
                  {info.title}{' '}
                  <span className="font-mono text-stone-400 tabular-nums">
                    ({items.length} / {info.max})
                  </span>
                </h4>
                <p className="text-xs text-stone-400">{info.description}</p>
              </div>
              {canEdit && (
                <button
                  type="button"
                  disabled={items.length >= info.max}
                  onClick={() => {
                    update((s) => ({ ...s, [group]: [...s[group], { name: '', points: [] }] }));
                    onSetDrawTarget({ kind: 'ah64_shape', group, index: items.length });
                  }}
                  className="px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-lime-400 border border-lime-500/30 text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Plus className="size-3.5" weight="bold" />
                  <span>Add {info.code}</span>
                </button>
              )}
            </div>
            {items.map((area, index) => {
              const target: AvionicsDrawTarget = { kind: 'ah64_shape', group, index };
              const isDrawing = avionicsDrawTargetsEqual(activeDrawTarget, target);
              return (
                <ShapeRow
                  key={index}
                  badge={`${info.code} ${index + 1}`}
                  color={info.color}
                  points={area.points}
                  minPoints={4}
                  pointNoun="corners"
                  canEdit={canEdit}
                  isDrawing={isDrawing}
                  notice={area.points.length > 0 ? notices[`${group}-${index}`] : undefined}
                  onToggleDraw={() => onSetDrawTarget(isDrawing ? null : target)}
                  onClear={() => {
                    patchArea(group, index, { points: [] });
                    setNotice(`${group}-${index}`, '');
                  }}
                  onDelete={() => deleteShape(group, index)}
                  onCenter={() => centerOn(area.points)}
                  actions={
                    canEdit && aorPresets.length > 0 ? (
                      <select
                        aria-label={`Load an AOR into ${info.item.toLowerCase()} ${index + 1}`}
                        value=""
                        onChange={(e) => importPreset(group, index, e.target.value)}
                        className="bg-stone-950 border border-stone-700 rounded px-2 py-1 text-[11px] text-stone-200 max-w-[160px]"
                      >
                        <option value="">Load AOR...</option>
                        {aorPresets.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.points.length} pts)
                          </option>
                        ))}
                      </select>
                    ) : undefined
                  }
                >
                  <Ah64TextInput
                    ariaLabel={`Note for ${info.item.toLowerCase()} ${index + 1}`}
                    disabled={!canEdit}
                    value={area.name}
                    placeholder="Note"
                    clean={(v) => v.slice(0, 44)}
                    onCommit={(name) => patchArea(group, index, { name })}
                    className={`${INPUT_CLASS} !w-auto flex-1 min-w-[140px]`}
                  />
                </ShapeRow>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};

// ============================================================================
// WEAPONS
// ============================================================================

const LaserCodeInput: React.FC<{
  letter: string;
  value: string;
  disabled: boolean;
  onCommit: (code: string) => void;
}> = ({ letter, value, disabled, onCommit }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const isInvalid = draft !== null && !isValidLaserCode(draft);
  return (
    <label className="flex items-center gap-1.5">
      <span className="font-mono text-xs font-bold text-amber-400 w-3">{letter}</span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Laser code ${letter}`}
        aria-invalid={isInvalid}
        disabled={disabled}
        value={shown}
        onFocus={(e) => {
          setDraft(value);
          e.currentTarget.select();
        }}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, '').slice(0, 4);
          setDraft(next);
          if (isValidLaserCode(next)) onCommit(next);
        }}
        onBlur={() => setDraft(null)}
        className={`${INPUT_CLASS} font-mono text-center ${isInvalid ? '!border-red-500' : ''}`}
      />
    </label>
  );
};

/** Number input that limits the value when it loses focus. */
const NumberInput: React.FC<{
  value: number;
  min: number;
  max: number;
  decimals?: number;
  disabled: boolean;
  ariaLabel: string;
  onCommit: (value: number) => void;
}> = ({ value, min, max, decimals = 0, disabled, ariaLabel, onCommit }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = decimals > 0 ? value.toFixed(decimals) : String(value);
  return (
    <input
      type="text"
      inputMode={decimals > 0 ? 'decimal' : 'numeric'}
      aria-label={ariaLabel}
      disabled={disabled}
      value={draft ?? shown}
      onFocus={() => setDraft(shown)}
      onChange={(e) => setDraft(e.target.value.replace(/[^0-9.-]/g, '').slice(0, 7))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      onBlur={() => {
        const typed = Number(draft);
        if (draft?.trim() && Number.isFinite(typed)) {
          const next = Number(Math.min(max, Math.max(min, typed)).toFixed(decimals));
          if (next !== value) onCommit(next);
        }
        setDraft(null);
      }}
      className={`${INPUT_CLASS} font-mono`}
    />
  );
};

const GUN_BURSTS = numbered(['10', '20', '50', '100', 'All']);
const ROCKET_QUANTITIES = numbered(['1', '2', '4', '8', '12', '24', 'All']);

export const Ah64WeaponsTab: React.FC<Ah64TabProps> = ({ plan, canEdit, onMutatePlan }) => {
  const settings = useMemo(() => getAh64Settings(plan), [plan]);
  const update = (fn: (s: Ah64Settings) => Ah64Settings) =>
    onMutatePlan((p) => updateAh64Settings(p, fn));

  const codeFor = (letter: string) =>
    settings.laser.codes[letter] || AH64_DEFAULT_LASER_CODES[letter];
  const letterOptions = AH64_LASER_LETTERS.map((letter, i) => ({
    value: i + 1,
    label: `${letter} (${codeFor(letter)})`,
  }));

  const devices = { ...AH64_DEFAULTS.devices, ...settings.laser.devices };
  const channels = { ...AH64_DEFAULTS.channels, ...settings.weapon.channels };
  const selected = { ...AH64_DEFAULTS.selected, ...settings.weapon.selected };
  if (selected.Priority === AH64_NO_MISSILE_CHANNEL || selected.Alternate === selected.Priority) {
    selected.Alternate = AH64_NO_MISSILE_CHANNEL;
  }

  const setDevice = (key: string, value: number) =>
    update((s) => ({ ...s, laser: { ...s.laser, devices: { ...s.laser.devices, [key]: value } } }));
  const setWeapon = (group: 'channels' | 'selected' | 'plt' | 'cpg', key: string, value: number | boolean) =>
    update((s) => ({ ...s, weapon: { ...s.weapon, [group]: { ...s.weapon[group], [key]: value } } }));

  return (
    <div className="space-y-3">
      <div className={PANEL_CLASS}>
        <TabHeader
          icon={<Crosshair className="size-5" weight="duotone" />}
          title="Laser Codes"
          badge="16 codes"
          description="First digit 1, 2, 4 or 5. Second digit 1 to 7. Third and fourth digits 1 to 8."
        />
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {AH64_LASER_LETTERS.map((letter) => (
            <LaserCodeInput
              key={letter}
              letter={letter}
              value={codeFor(letter)}
              disabled={!canEdit}
              onCommit={(code) =>
                update((s) => ({
                  ...s,
                  laser: { ...s.laser, codes: { ...s.laser.codes, [letter]: code } },
                }))
              }
            />
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2 pt-1 border-t border-stone-800">
          <OptionSelect label="LRFD code" value={devices.LRFD_Code} options={letterOptions} disabled={!canEdit} onChange={(v) => setDevice('LRFD_Code', v)} />
          <OptionSelect label="LST code" value={devices.LST_Code} options={letterOptions} disabled={!canEdit} onChange={(v) => setDevice('LST_Code', v)} />
          <OptionSelect label="LRFD mode" value={devices.LRFD_Mode} options={numbered(['First', 'Last'])} disabled={!canEdit} onChange={(v) => setDevice('LRFD_Mode', v)} />
        </div>
      </div>

      <div className={PANEL_CLASS}>
        <h4 className="text-xs font-bold text-stone-100">Hellfire Channels</h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {[1, 2, 3, 4].map((n) => (
            <OptionSelect
              key={n}
              label={`Channel ${n}`}
              value={channels[`Ch${n}`]}
              options={letterOptions}
              disabled={!canEdit}
              onChange={(v) => setWeapon('channels', `Ch${n}`, v)}
            />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <OptionSelect
            label="Priority channel"
            value={selected.Priority}
            options={numbered(['1', '2', '3', '4', 'None'])}
            disabled={!canEdit}
            onChange={(v) => setWeapon('selected', 'Priority', v)}
          />
          <OptionSelect
            label="Alternate channel"
            value={selected.Alternate}
            options={numbered(['1', '2', '3', '4', 'None']).map((o) => ({
              ...o,
              disabled: o.value !== AH64_NO_MISSILE_CHANNEL && o.value === selected.Priority,
            }))}
            disabled={!canEdit || selected.Priority === AH64_NO_MISSILE_CHANNEL}
            onChange={(v) => setWeapon('selected', 'Alternate', v)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(['plt', 'cpg'] as const).map((seat) => {
          const values = { ...AH64_DEFAULTS[seat], ...settings.weapon[seat] };
          const isPilot = seat === 'plt';
          const select = (label: string, key: string, options: Array<{ value: number; label: string }>) => (
            <OptionSelect
              label={label}
              value={Number(values[key])}
              options={options}
              disabled={!canEdit}
              onChange={(v) => setWeapon(seat, key, v)}
            />
          );
          return (
            <div key={seat} className={PANEL_CLASS}>
              <h4 className="text-xs font-bold text-stone-100">{isPilot ? 'Pilot' : 'Copilot / Gunner'}</h4>
              <div className="grid grid-cols-2 gap-2">
                {select('Gun mode', 'GunMode', numbered(['Normal', 'Fixed']))}
                {select('Gun burst', 'GunBurstLimit', GUN_BURSTS)}
                {select('Rocket quantity', 'RocketSalvoQuantity', ROCKET_QUANTITIES)}
                <label className="space-y-0.5 block">
                  <span className={LABEL_CLASS}>Manual range (m)</span>
                  <NumberInput
                    min={100}
                    max={50000}
                    ariaLabel={`${isPilot ? 'Pilot' : 'Gunner'} manual range in metres`}
                    value={Number(values.ManualRange)}
                    disabled={!canEdit}
                    onCommit={(v) => setWeapon(seat, 'ManualRange', v)}
                  />
                </label>
                {select(
                  'Acquisition source',
                  'ACQ_Selection',
                  numbered([isPilot ? 'GHS' : 'PHS', 'RFI', 'FCR', 'FXD', 'TADS'])
                )}
                {isPilot && (
                  <label className="flex items-end gap-2 pb-1.5 text-xs text-stone-300 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={!canEdit}
                      checked={Boolean(values.ACQ_Cueing)}
                      onChange={(e) => setWeapon('plt', 'ACQ_Cueing', e.target.checked)}
                      className="rounded border-stone-700 bg-stone-900 size-3.5"
                    />
                    <span>Cueing on</span>
                  </label>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// ASE
// ============================================================================

const BURST_COUNTS = numbered(['1', '2', '3', '4', '6', '8']);
const BURST_INTERVALS = numbered(['0.1 s', '0.2 s', '0.3 s', '0.4 s']);
const SALVO_COUNTS = numbered(['1', '2', '4', '8', 'Continuous']);
const SALVO_INTERVALS = numbered(['1 s', '2 s', '3 s', '4 s', '5 s', '8 s', 'Random']);
const AUTOPAGE_OPTIONS = numbered(['Off', 'Search', 'Acquisition', 'Track']);

export const Ah64AseTab: React.FC<Ah64TabProps> = ({ plan, canEdit, onMutatePlan }) => {
  const settings = useMemo(() => getAh64Settings(plan), [plan]);
  const isEditable = canEdit && settings.ase.enabled;
  const update = (fn: (ase: Ah64Settings['ase']) => Ah64Settings['ase']) =>
    onMutatePlan((p) => updateAh64Settings(p, (s) => ({ ...s, ase: fn(s.ase) })));

  const field = (
    group: 'chaff' | 'flares' | 'settings',
    defaults: Record<string, number>,
    label: string,
    key: string,
    options: Array<{ value: number; label: string }>
  ) => (
    <OptionSelect
      label={label}
      value={settings.ase[group][key] ?? defaults[key]}
      options={options}
      disabled={!isEditable}
      onChange={(v) => update((ase) => ({ ...ase, [group]: { ...ase[group], [key]: v } }))}
    />
  );

  return (
    <div className="space-y-3">
      <div className={PANEL_CLASS}>
        <TabHeader
          icon={<ShieldCheck className="size-5" weight="duotone" />}
          title="Aircraft Survivability Equipment"
          badge={settings.ase.enabled ? 'Loaded from DTC' : 'Not loaded'}
          description="Chaff and flare programs, radar laser warning voice, and ASE autopage."
        />
        <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer select-none">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={settings.ase.enabled}
            onChange={(e) => update((ase) => ({ ...ase, enabled: e.target.checked }))}
            className="rounded border-stone-700 bg-stone-900 size-3.5"
          />
          <span>Load these settings from the DTC. When off, the aircraft keeps its own ASE settings.</span>
        </label>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {(['chaff', 'flares'] as const).map((group) => (
          <div key={group} className={PANEL_CLASS}>
            <h4 className="text-xs font-bold text-stone-100">{group === 'chaff' ? 'Chaff Program' : 'Flare Program'}</h4>
            <div className="grid grid-cols-2 gap-2">
              {field(group, AH64_DEFAULTS[group], 'Burst count', 'BurstCount', BURST_COUNTS)}
              {field(group, AH64_DEFAULTS[group], 'Burst interval', 'BurstInterval', BURST_INTERVALS)}
              {field(group, AH64_DEFAULTS[group], 'Salvo count', 'SalvoCount', SALVO_COUNTS)}
              {field(group, AH64_DEFAULTS[group], 'Salvo interval', 'SalvoInterval', SALVO_INTERVALS)}
              {group === 'flares' &&
                field(group, AH64_DEFAULTS[group], 'Program delay', 'ProgramDelay', numbered(['1 s', '2 s', '3 s', '4 s']))}
            </div>
          </div>
        ))}
      </div>

      <div className={PANEL_CLASS}>
        <h4 className="text-xs font-bold text-stone-100">Modes</h4>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {field('settings', AH64_DEFAULTS.ase, 'Chaff mode', 'ChaffMode', numbered(['Program', 'Manual']))}
          {field('settings', AH64_DEFAULTS.ase, 'RLWR voice', 'RLWRMode', numbered(['Normal', 'Terse']))}
          {field('settings', AH64_DEFAULTS.ase, 'Pilot autopage', 'PLT_Autopage', AUTOPAGE_OPTIONS)}
          {field('settings', AH64_DEFAULTS.ase, 'Gunner autopage', 'CPG_Autopage', AUTOPAGE_OPTIONS)}
        </div>
      </div>

      <Ah64ThreatPriorities plan={plan} canEdit={canEdit} onMutatePlan={onMutatePlan} />
    </div>
  );
};

// ============================================================================
// LASER WARNING PRIORITIES
// ============================================================================

const ICON_BUTTON_CLASS =
  'p-1 rounded border border-stone-700 bg-stone-950 text-stone-400 hover:text-lime-300 disabled:opacity-30 cursor-pointer disabled:cursor-default';

const Ah64ThreatPriorities: React.FC<Ah64TabProps> = ({ plan, canEdit, onMutatePlan }) => {
  const { order, display } = useMemo(() => getAh64Settings(plan).rlwr, [plan]);
  const [search, setSearch] = useState('');

  const rows = useMemo(() => {
    const byName = new Map(AH64_RLWR_THREATS.map((t) => [t.name, t]));
    const moved = order.flatMap((name) => byName.get(name) ?? []);
    return [...moved, ...AH64_RLWR_THREATS.filter((t) => !order.includes(t.name))].map((threat, i) => ({
      threat,
      position: i + 1,
      isMoved: i < moved.length,
      isShown: display[threat.name] ?? !threat.hidden,
    }));
  }, [order, display]);

  const needle = search.trim().toLowerCase();
  const visible = needle
    ? rows.filter(({ threat }) => `${threat.name} ${threat.hint}`.toLowerCase().includes(needle))
    : rows;

  const update = (fn: (rlwr: Ah64Settings['rlwr']) => Ah64Settings['rlwr']) =>
    onMutatePlan((p) => updateAh64Settings(p, (s) => ({ ...s, rlwr: fn(s.rlwr) })));

  const move = (name: string, offset: number) =>
    update((rlwr) => {
      const from = rlwr.order.indexOf(name);
      const to = from + offset;
      if (from < 0 || to < 0 || to >= rlwr.order.length) return rlwr;
      const next = [...rlwr.order];
      [next[from], next[to]] = [next[to], next[from]];
      return { ...rlwr, order: next };
    });

  return (
    <div className={PANEL_CLASS}>
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0 flex-1">
          <h4 className="text-xs font-bold text-stone-100">Laser Warning Priorities</h4>
          <p className="text-xs text-stone-400">
            Use + to move a threat to the top of the list. The rest keep the DCS order. Untick a threat to hide it.
          </p>
        </div>
        {canEdit && (order.length > 0 || Object.keys(display).length > 0) && (
          <button
            type="button"
            onClick={() => update(() => ({ order: [], display: {} }))}
            className="px-2 py-1 rounded border border-stone-700 bg-stone-950 text-xs text-stone-300 hover:text-lime-300 cursor-pointer"
          >
            Reset
          </button>
        )}
      </div>
      <input
        type="text"
        aria-label="Search threats"
        placeholder="Search threats..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className={INPUT_CLASS}
      />
      <div className="max-h-72 overflow-y-auto divide-y divide-stone-800/60 rounded border border-stone-800">
        {visible.map(({ threat, position, isMoved, isShown }) => (
          <div
            key={threat.name}
            className={`flex items-center gap-2 px-2 py-1 text-xs ${isMoved ? 'bg-lime-950/30' : ''}`}
          >
            <span className="w-6 text-right font-mono text-stone-500">{position}</span>
            <input
              type="checkbox"
              aria-label={`Show ${threat.name}`}
              disabled={!canEdit}
              checked={isShown}
              onChange={(e) => {
                const checked = e.target.checked;
                update((rlwr) => {
                  const next = { ...rlwr.display };
                  if (checked === !threat.hidden) delete next[threat.name];
                  else next[threat.name] = checked;
                  return { ...rlwr, display: next };
                });
              }}
              className="rounded border-stone-700 bg-stone-900 size-3.5"
            />
            <span
              title={threat.hint}
              className={`flex-1 min-w-0 truncate ${isShown ? 'text-stone-200' : 'text-stone-500 line-through'}`}
            >
              {threat.name}
            </span>
            {canEdit && isMoved && (
              <>
                <button
                  type="button"
                  aria-label={`Move ${threat.name} up`}
                  disabled={position === 1}
                  onClick={() => move(threat.name, -1)}
                  className={ICON_BUTTON_CLASS}
                >
                  <CaretUp className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${threat.name} down`}
                  disabled={!rows[position]?.isMoved}
                  onClick={() => move(threat.name, 1)}
                  className={ICON_BUTTON_CLASS}
                >
                  <CaretDown className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label={`Return ${threat.name} to its default place`}
                  onClick={() =>
                    update((rlwr) => ({ ...rlwr, order: rlwr.order.filter((n) => n !== threat.name) }))
                  }
                  className={ICON_BUTTON_CLASS}
                >
                  <X className="size-3" />
                </button>
              </>
            )}
            {canEdit && !isMoved && (
              <button
                type="button"
                aria-label={`Prioritize ${threat.name}`}
                onClick={() => update((rlwr) => ({ ...rlwr, order: [...rlwr.order, threat.name] }))}
                className={ICON_BUTTON_CLASS}
              >
                <Plus className="size-3" />
              </button>
            )}
          </div>
        ))}
        {visible.length === 0 && <p className="p-3 text-xs text-stone-500 italic text-center">No threats match.</p>}
      </div>
    </div>
  );
};

// ============================================================================
// SYSTEMS: IFF, ADF, PERFORMANCE, MESSAGES
// ============================================================================

const IFF_MODES: Array<{ key: Ah64IffModeKey; label: string; codeLength?: number }> = [
  { key: 'Mode1', label: 'Mode 1', codeLength: 2 },
  { key: 'Mode2', label: 'Mode 2', codeLength: 4 },
  { key: 'Mode3A', label: 'Mode 3/A', codeLength: 4 },
  { key: 'ModeC', label: 'Mode C' },
  { key: 'Mode4', label: 'Mode 4' },
  { key: 'ModeS', label: 'Mode S' },
];

/** Octal code of a fixed length. An unfinished code is shown in red and is not saved. */
const OctalInput: React.FC<{
  ariaLabel: string;
  value: string;
  length: number;
  disabled: boolean;
  onCommit: (code: string) => void;
}> = ({ ariaLabel, value, length, disabled, onCommit }) => {
  const [draft, setDraft] = useState<string | null>(null);
  const isInvalid = draft !== null && draft.length !== length;
  return (
    <input
      type="text"
      inputMode="numeric"
      aria-label={ariaLabel}
      aria-invalid={isInvalid}
      disabled={disabled}
      value={draft ?? value}
      onFocus={(e) => {
        setDraft(value);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        const next = e.target.value.replace(/[^0-7]/g, '').slice(0, length);
        setDraft(next);
        if (next.length === length) onCommit(next);
      }}
      onBlur={() => setDraft(null)}
      className={`${INPUT_CLASS} font-mono ${isInvalid ? '!border-red-500' : ''}`}
    />
  );
};

const PERFORMANCE_GROUPS = [
  { title: 'Planned', prefix: 'PLAN' },
  { title: 'Maximum', prefix: 'MAX' },
];

const MESSAGE_LINES = [0, 1, 2, 3];

export const Ah64SystemsTab: React.FC<Ah64TabProps> = ({ plan, canEdit, onMutatePlan }) => {
  const settings = useMemo(() => getAh64Settings(plan), [plan]);
  const update = (fn: (s: Ah64Settings) => Ah64Settings) => onMutatePlan((p) => updateAh64Settings(p, fn));

  const patchIff = (mode: Ah64IffModeKey, patch: Ah64IffMode) =>
    update((s) => ({ ...s, iff: { ...s.iff, [mode]: { ...s.iff[mode], ...patch } } }));

  const setMessage = (slot: number, message: Ah64Message | null) =>
    update((s) => {
      const messages = { ...s.messages };
      if (message) messages[String(slot)] = message;
      else delete messages[String(slot)];
      return { ...s, messages };
    });

  const patchAdf = (slot: number, patch: Partial<Ah64AdfPreset>) =>
    update((s) => {
      const adf = { ...s.adf };
      const current = adf[String(slot)] ?? { id: '', freq: AH64_ADF_FREQUENCY.value };
      const next = { ...current, ...patch };
      if (next.id === '' && next.freq === AH64_ADF_FREQUENCY.value) delete adf[String(slot)];
      else adf[String(slot)] = next;
      return { ...s, adf };
    });

  return (
    <div className="space-y-3">
      <div className={PANEL_CLASS}>
        <TabHeader
          icon={<Broadcast className="size-5" weight="duotone" />}
          title="IFF Transponder"
          badge="APX-118"
          description="Codes use digits 0 to 7. An unfinished code is not saved."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {IFF_MODES.map(({ key, label, codeLength }) => {
            const mode = { ...AH64_IFF_DEFAULTS[key], ...settings.iff[key] };
            return (
              <div key={key} className="flex items-center gap-2">
                <label className="flex items-center gap-2 w-24 shrink-0 text-xs text-stone-300 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canEdit}
                    checked={Boolean(mode.Enable)}
                    onChange={(e) => patchIff(key, { Enable: e.target.checked })}
                    className="rounded border-stone-700 bg-stone-900 size-3.5"
                  />
                  <span>{label}</span>
                </label>
                {codeLength && (
                  <OctalInput
                    ariaLabel={`${label} code`}
                    value={String(mode.Code)}
                    length={codeLength}
                    disabled={!canEdit}
                    onCommit={(Code) => patchIff(key, { Code })}
                  />
                )}
                {key === 'Mode4' && (
                  <select
                    aria-label="Mode 4 code"
                    disabled={!canEdit}
                    value={Number(mode.Code)}
                    onChange={(e) => patchIff(key, { Code: Number(e.target.value) })}
                    className={INPUT_CLASS}
                  >
                    <option value={0}>A</option>
                    <option value={1}>B</option>
                  </select>
                )}
                {key === 'ModeS' && (
                  <div className="grid grid-cols-2 gap-1.5 flex-1">
                    <Ah64TextInput
                      ariaLabel="Mode S flight ID"
                      value={String(mode.FlightID)}
                      disabled={!canEdit}
                      placeholder="Flight ID"
                      clean={(v) => cleanAh64Text(v, 8)}
                      onCommit={(FlightID) => patchIff(key, { FlightID: FlightID || undefined })}
                    />
                    <OctalInput
                      ariaLabel="Mode S address"
                      value={String(mode.Address)}
                      length={8}
                      disabled={!canEdit}
                      onCommit={(Address) => patchIff(key, { Address })}
                    />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className={PANEL_CLASS}>
        <h4 className="text-xs font-bold text-stone-100">Performance</h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {PERFORMANCE_GROUPS.map(({ title, prefix }) => (
            <div key={prefix} className="grid grid-cols-3 gap-2">
              {[
                ['PA', 'PA (ft)', 'pressure altitude in feet'],
                ['FAT', 'FAT (°C)', 'free air temperature in Celsius'],
                ['GWT', 'GWT (lb)', 'gross weight in pounds'],
              ].map(([suffix, label, description]) => {
                const field = `${prefix}_${suffix}`;
                const { value, min, max } = AH64_PERFORMANCE_FIELDS[field];
                return (
                  <label key={field} className="space-y-0.5 block min-w-0">
                    <span className={LABEL_CLASS}>{`${title} ${label}`}</span>
                    <NumberInput
                      ariaLabel={`${title} ${description}`}
                      value={Number(settings.perf[field] ?? value)}
                      min={min}
                      max={max}
                      disabled={!canEdit}
                      onCommit={(v) => update((s) => ({ ...s, perf: { ...s.perf, [field]: v } }))}
                    />
                  </label>
                );
              })}
            </div>
          ))}
        </div>
        <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
          <input
            type="checkbox"
            disabled={!canEdit}
            checked={Boolean(settings.perf.AICE_AUTO)}
            onChange={(e) => {
              const AICE_AUTO = e.target.checked;
              update((s) => ({ ...s, perf: { ...s.perf, AICE_AUTO } }));
            }}
            className="rounded border-stone-700 bg-stone-900 size-3.5"
          />
          <span>Automatic anti-ice</span>
        </label>
      </div>

      <div className={PANEL_CLASS}>
        <div>
          <h4 className="text-xs font-bold text-stone-100">ADF Presets</h4>
          <p className="text-xs text-stone-400">
            Loaded only when at least one preset is set. Frequencies are in kHz, from 100 to 2199.5.
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
          {SLOTS.map((slot) => {
            const preset = settings.adf[String(slot)];
            return (
              <div key={slot} className="flex items-center gap-1.5">
                <span className="w-5 text-right font-mono text-xs font-bold text-amber-400">{slot}</span>
                <Ah64TextInput
                  ariaLabel={`ID of ADF preset ${slot}`}
                  value={preset?.id ?? ''}
                  disabled={!canEdit}
                  placeholder="ID"
                  className={`${INPUT_CLASS} !w-16 font-mono`}
                  clean={(v) => v.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3)}
                  onCommit={(id) => patchAdf(slot, { id })}
                />
                <NumberInput
                  ariaLabel={`Frequency of ADF preset ${slot} in kHz`}
                  value={preset?.freq ?? AH64_ADF_FREQUENCY.value}
                  min={AH64_ADF_FREQUENCY.min}
                  max={AH64_ADF_FREQUENCY.max}
                  decimals={1}
                  disabled={!canEdit}
                  onCommit={(freq) => patchAdf(slot, { freq })}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className={PANEL_CLASS}>
        <div>
          <h4 className="text-xs font-bold text-stone-100">Preset Messages</h4>
          <p className="text-xs text-stone-400">Ten text messages for the datalink. Choose Custom to write your own.</p>
        </div>
        {SLOTS.map((slot) => {
          const message: Ah64Message = settings.messages[String(slot)] ?? { option: slot };
          const isCustom = message.option === 0;
          const lines = MESSAGE_LINES.map((i) => message.lines?.[i] ?? '');
          return (
            <div key={slot} className="space-y-1.5 border-t border-stone-800/60 pt-2 first-of-type:border-0">
              <div className="flex items-center gap-1.5">
                <span className="w-5 text-right font-mono text-xs font-bold text-amber-400">{slot}</span>
                <select
                  aria-label={`Message ${slot}`}
                  disabled={!canEdit}
                  value={message.option}
                  onChange={(e) => {
                    const option = Number(e.target.value);
                    if (option === slot) setMessage(slot, null);
                    else setMessage(slot, option === 0 ? { option, title: '', lines: ['', '', '', ''] } : { option });
                  }}
                  className={INPUT_CLASS}
                >
                  <option value={0}>Custom</option>
                  {AH64_STANDARD_MESSAGES.map((m, i) => (
                    <option key={m.title} value={i + 1}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </div>
              {isCustom ? (
                <div className="pl-6 space-y-1">
                  <Ah64TextInput
                    ariaLabel={`Title of message ${slot}`}
                    value={message.title ?? ''}
                    disabled={!canEdit}
                    placeholder="Title (24 characters)"
                    clean={(v) => cleanAh64Text(v, 24)}
                    onCommit={(title) => setMessage(slot, { option: 0, title, lines })}
                  />
                  {MESSAGE_LINES.map((i) => (
                    <Ah64TextInput
                      key={i}
                      ariaLabel={`Line ${i + 1} of message ${slot}`}
                      value={lines[i]}
                      disabled={!canEdit}
                      placeholder={`Line ${i + 1} (44 characters)`}
                      clean={(v) => cleanAh64Text(v, 44)}
                      onCommit={(text) =>
                        setMessage(slot, {
                          option: 0,
                          title: message.title ?? '',
                          lines: lines.map((line, n) => (n === i ? text : line)),
                        })
                      }
                    />
                  ))}
                </div>
              ) : (
                <p className="pl-6 text-xs text-stone-500">
                  {AH64_STANDARD_MESSAGES[message.option - 1]?.lines.join(' / ')}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};

// ============================================================================
// COMMS NETS
// ============================================================================

const DATALINK_NET_COUNT = 8;

interface Ah64NetsPanelProps extends Ah64TabProps {
  /** Name shown for each preset when the net has no name of its own. */
  presetNames: string[];
}

export const Ah64NetsPanel: React.FC<Ah64NetsPanelProps> = ({ plan, canEdit, onMutatePlan, presetNames }) => {
  const settings = useMemo(() => getAh64Settings(plan), [plan]);

  const patchNet = (number: number, patch: Ah64Settings['nets'][string]) =>
    onMutatePlan((p) =>
      updateAh64Settings(p, (s) => ({
        ...s,
        nets: { ...s.nets, [String(number)]: { ...s.nets[String(number)], ...patch } },
      }))
    );

  return (
    <div className={PANEL_CLASS}>
      <div>
        <h4 className="text-xs font-bold text-stone-100">Apache Nets</h4>
        <p className="text-xs text-stone-400">
          Each Apache preset is one net across all four radios, so channel 1 of every radio above belongs to net 1.
          Blank names use the preset name.
        </p>
      </div>
      <div className="grid grid-cols-[2rem_1fr_5rem_5.5rem_4rem] gap-1.5 text-[11px] font-bold text-stone-400 uppercase items-center">
        <span className="text-center">Net</span>
        <span>Unit ID</span>
        <span>Callsign</span>
        <span>Primary</span>
        <span className="text-center">Datalink</span>
      </div>
      {Array.from({ length: SLOT_COUNT }, (_, i) => i + 1).map((number) => {
        const net = settings.nets[String(number)] || {};
        const fallback = cleanAh64Text(presetNames[number - 1] || '', 8) || `PRESET ${number}`;
        const shortFallback = presetNames[number - 1] ? fallback.slice(0, 5) : `PRE ${number}`;
        const defaultPrimary = number <= 4 ? number : 0;
        return (
          <div key={number} className="grid grid-cols-[2rem_1fr_5rem_5.5rem_4rem] gap-1.5 items-center">
            <span className="font-mono text-xs font-bold text-amber-400 text-center">{number}</span>
            <Ah64TextInput
              ariaLabel={`Unit ID of net ${number}`}
              disabled={!canEdit}
              value={net.unit_id || ''}
              placeholder={fallback}
              clean={(v) => cleanAh64Text(v, 8)}
              onCommit={(unit_id) => patchNet(number, { unit_id })}
              className={`${INPUT_CLASS} font-mono`}
            />
            <Ah64TextInput
              ariaLabel={`Callsign of net ${number}`}
              disabled={!canEdit}
              value={net.callsign || ''}
              placeholder={shortFallback}
              clean={(v) => cleanAh64Text(v, 5)}
              onCommit={(callsign) => patchNet(number, { callsign })}
              className={`${INPUT_CLASS} font-mono`}
            />
            <select
              aria-label={`Primary radio of net ${number}`}
              disabled={!canEdit}
              value={net.primary ?? defaultPrimary}
              onChange={(e) => patchNet(number, { primary: Number(e.target.value) })}
              className={INPUT_CLASS}
            >
              {AH64_PRIMARY_RADIOS.map((label, id) => (
                <option key={label} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <div className="flex justify-center">
              {number <= DATALINK_NET_COUNT ? (
                <input
                  type="checkbox"
                  aria-label={`Datalink on net ${number}`}
                  disabled={!canEdit}
                  checked={net.dlnet ?? true}
                  onChange={(e) => patchNet(number, { dlnet: e.target.checked })}
                  className="rounded border-stone-700 bg-stone-900 size-3.5"
                />
              ) : (
                <span className="text-stone-600 text-xs" title="Only nets 1 to 8 support datalink">
                  n/a
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
};
