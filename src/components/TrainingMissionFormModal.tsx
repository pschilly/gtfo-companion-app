import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle,
  GraduationCap,
  ShieldCheck,
  Users,
  WarningCircle,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  createTrainingSortie,
  fetchTrainingSorties,
  updateTrainingSortie,
} from '../services/trainingService';
import {
  CalendarEventItem,
  EVENT_XP_REWARD_OPTIONS,
  TrainingPingSquadronOption,
} from '../types';
import { DateTimePicker } from './DateTimePicker';
import { FloatingModalWindow } from './FloatingModalWindow';
import { MarkdownEditor } from './MarkdownEditor';

interface TrainingMissionFormModalProps {
  isOpen: boolean;
  mode: 'create' | 'edit';
  editingSortie?: CalendarEventItem | null;
  initialDate?: string | null;
  defaultTrainingMapId?: string | null;
  focusSignal?: number;
  onClose: () => void;
  onSaved: (sortie: CalendarEventItem, mode: 'create' | 'edit') => void | Promise<void>;
}

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}T${hh}:${mm}`;
}

function defaultScheduledDatetimeLocal(): string {
  const d = new Date(Date.now() + 24 * 60 * 60 * 1000);
  d.setMinutes(0, 0, 0);
  return toDatetimeLocalValue(d.toISOString());
}

export const TrainingMissionFormModal: React.FC<TrainingMissionFormModalProps> = ({
  isOpen,
  mode,
  editingSortie,
  initialDate,
  defaultTrainingMapId,
  focusSignal,
  onClose,
  onSaved,
}) => {
  const {
    settings,
    userSession,
    trainingMapsList,
    squadronsList,
    addLog,
    refreshTrainingSorties,
    refreshTrainingMaps,
    syncCalendarEvents,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || '';

  const [formName, setFormName] = useState('');
  const [formTrainingMapId, setFormTrainingMapId] = useState<string>('');
  const [formTheatre, setFormTheatre] = useState('');
  const [formServer, setFormServer] = useState('');
  const [formScheduledAt, setFormScheduledAt] = useState('');
  const [formEnableCutoff, setFormEnableCutoff] = useState(false);
  const [formCutoffAt, setFormCutoffAt] = useState('');
  const [formXpReward, setFormXpReward] = useState<number>(100);
  const [formCheckInEnabled, setFormCheckInEnabled] = useState<boolean>(false);
  const [formNotes, setFormNotes] = useState('');
  const [formPingTargets, setFormPingTargets] = useState<string[]>([]);
  const [formPingedTargets, setFormPingedTargets] = useState<string[]>([]);
  const [fallbackPingSquadrons, setFallbackPingSquadrons] = useState<
    TrainingPingSquadronOption[]
  >([]);
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const initializedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      initializedKeyRef.current = null;
      return;
    }

    const initKey =
      mode === 'edit' && editingSortie
        ? `edit:${editingSortie.id}`
        : `create:${initialDate || ''}:${defaultTrainingMapId || ''}`;
    if (initializedKeyRef.current === initKey) {
      return;
    }
    initializedKeyRef.current = initKey;
    setFormError(null);

    if (mode === 'edit' && editingSortie) {
      const mapId = editingSortie.training_map_id ?? editingSortie.campaign_id ?? null;
      const resolvedTargets =
        Array.isArray(editingSortie.ping_targets) && editingSortie.ping_targets.length > 0
          ? editingSortie.ping_targets
          : editingSortie.ping_core
            ? ['core']
            : [];
      const resolvedPinged =
        Array.isArray(editingSortie.pinged_targets) && editingSortie.pinged_targets.length > 0
          ? editingSortie.pinged_targets
          : editingSortie.core_pinged_at
            ? ['core']
            : [];

      setFormName(editingSortie.name || '');
      setFormTrainingMapId(mapId ? String(mapId) : '');
      setFormTheatre(editingSortie.theatre || '');
      setFormServer(editingSortie.server || '');
      setFormScheduledAt(toDatetimeLocalValue(editingSortie.scheduled_at));
      setFormEnableCutoff(Boolean(editingSortie.signup_cutoff_at));
      setFormCutoffAt(toDatetimeLocalValue(editingSortie.signup_cutoff_at));
      setFormXpReward(
        typeof editingSortie.xp_reward === 'number' ? editingSortie.xp_reward : 100
      );
      setFormCheckInEnabled(Boolean(editingSortie.check_in_enabled));
      setFormNotes(editingSortie.notes || '');
      setFormPingTargets(Array.from(new Set([...resolvedPinged, ...resolvedTargets])));
      setFormPingedTargets(resolvedPinged);
    } else {
      const resolvedMapId =
        defaultTrainingMapId && defaultTrainingMapId !== 'all'
          ? defaultTrainingMapId
          : trainingMapsList[0]?.id
            ? String(trainingMapsList[0].id)
            : '';
      const defaultMap = trainingMapsList.find((m) => String(m.id) === resolvedMapId);

      setFormName('');
      setFormTrainingMapId(resolvedMapId);
      setFormTheatre(defaultMap?.theatre || '');
      setFormServer(defaultMap?.dcsServer || '');
      setFormScheduledAt(
        initialDate ? `${initialDate}T20:00` : defaultScheduledDatetimeLocal()
      );
      setFormEnableCutoff(false);
      setFormCutoffAt('');
      setFormXpReward(100);
      setFormCheckInEnabled(false);
      setFormNotes('');
      setFormPingTargets([]);
      setFormPingedTargets([]);
    }
  }, [isOpen, mode, editingSortie, initialDate, defaultTrainingMapId]);

  useEffect(() => {
    if (!isOpen || mode !== 'create' || formTrainingMapId || trainingMapsList.length === 0) {
      return;
    }
    const resolvedMapId =
      defaultTrainingMapId && defaultTrainingMapId !== 'all'
        ? defaultTrainingMapId
        : trainingMapsList[0]?.id
          ? String(trainingMapsList[0].id)
          : '';
    if (!resolvedMapId) return;
    const defaultMap = trainingMapsList.find((m) => String(m.id) === resolvedMapId);
    setFormTrainingMapId(resolvedMapId);
    if (!formTheatre && defaultMap?.theatre) {
      setFormTheatre(defaultMap.theatre);
    }
    if (!formServer && defaultMap?.dcsServer) {
      setFormServer(defaultMap.dcsServer);
    }
  }, [
    isOpen,
    mode,
    formTrainingMapId,
    defaultTrainingMapId,
    trainingMapsList,
    formTheatre,
    formServer,
  ]);

  useEffect(() => {
    if (!isOpen || squadronsList.length > 0 || fallbackPingSquadrons.length > 0) {
      return;
    }

    let cancelled = false;
    fetchTrainingSorties(baseUrl, { discord_id: discordId || undefined }, authToken)
      .then((res) => {
        if (!cancelled && res.ping_squadrons && res.ping_squadrons.length > 0) {
          setFallbackPingSquadrons(res.ping_squadrons);
        }
      })
      .catch(() => {
        // ignore fallback load failure
      });

    return () => {
      cancelled = true;
    };
  }, [authToken, baseUrl, discordId, fallbackPingSquadrons.length, isOpen, squadronsList.length]);

  const availablePingSquadrons = useMemo(() => {
    if (squadronsList.length > 0) {
      return [...squadronsList]
        .sort(
          (a, b) =>
            (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name)
        )
        .map((sq) => ({
          id: sq.id,
          name: sq.name,
          abbreviation: sq.abbreviation || null,
          nickname: sq.nickname || null,
          emblemUrl: sq.emblemUrl || null,
        }));
    }

    return fallbackPingSquadrons.map((sq) => ({
      id: sq.id,
      name: sq.name,
      abbreviation: sq.abbreviation || null,
      nickname: sq.nickname || null,
      emblemUrl: sq.emblem_url || null,
    }));
  }, [fallbackPingSquadrons, squadronsList]);

  const togglePingTarget = (targetKey: string) => {
    if (mode === 'edit' && formPingedTargets.includes(targetKey)) {
      return;
    }

    setFormPingTargets((prev) =>
      prev.includes(targetKey)
        ? prev.filter((item) => item !== targetKey)
        : [...prev, targetKey]
    );
  };

  const handleEditorMapChange = (nextMapIdStr: string) => {
    setFormTrainingMapId(nextMapIdStr);
    const chosen = trainingMapsList.find((m) => String(m.id) === nextMapIdStr);
    if (chosen) {
      if (!formTheatre.trim()) setFormTheatre(chosen.theatre || '');
      if (!formServer.trim()) setFormServer(chosen.dcsServer || '');
    }
  };

  const handleSaveEditor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discordId) {
      setFormError('Discord account must be signed in.');
      return;
    }
    if (!formName.trim()) {
      setFormError('Training mission name is required.');
      return;
    }
    if (!formScheduledAt) {
      setFormError('Scheduled date and time is required.');
      return;
    }

    const scheduledDate = new Date(formScheduledAt);
    if (Number.isNaN(scheduledDate.getTime())) {
      setFormError('Invalid scheduled date and time.');
      return;
    }

    let cutoffIso: string | null = null;
    if (formEnableCutoff && formCutoffAt) {
      const cutoffDate = new Date(formCutoffAt);
      if (Number.isNaN(cutoffDate.getTime())) {
        setFormError('Invalid sign-up cut-off date and time.');
        return;
      }
      cutoffIso = cutoffDate.toISOString();
    }

    setIsSavingForm(true);
    setFormError(null);

    const payload = {
      discord_id: discordId,
      name: formName.trim(),
      training_map_id: formTrainingMapId ? Number(formTrainingMapId) : null,
      theatre: formTheatre.trim() || null,
      server: formServer.trim() || null,
      scheduled_at: scheduledDate.toISOString(),
      signup_cutoff_at: formEnableCutoff ? cutoffIso : null,
      xp_reward: formXpReward,
      check_in_enabled: formCheckInEnabled,
      notes: formNotes.trim() || null,
      ping_core: formPingTargets.includes('core'),
      ping_targets: formPingTargets,
    };

    try {
      if (mode === 'create') {
        const res = await createTrainingSortie(baseUrl, payload, authToken);
        addLog('success', 'PORTAL', `Scheduled training mission: ${res.sortie.name}`);
        await Promise.all([
          refreshTrainingSorties(),
          refreshTrainingMaps(),
          syncCalendarEvents(),
        ]);
        await onSaved(res.sortie, 'create');
        onClose();
      } else if (mode === 'edit' && editingSortie) {
        const res = await updateTrainingSortie(
          baseUrl,
          editingSortie.id,
          payload,
          authToken
        );
        addLog('success', 'PORTAL', `Updated training mission: ${res.sortie.name}`);
        await Promise.all([
          refreshTrainingSorties(),
          refreshTrainingMaps(),
          syncCalendarEvents(),
        ]);
        await onSaved(res.sortie, 'edit');
        onClose();
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Failed to save training mission.'
      );
    } finally {
      setIsSavingForm(false);
    }
  };

  if (!isOpen || typeof document === 'undefined') {
    return null;
  }

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      onSubmit={(e) => void handleSaveEditor(e)}
      closeDisabled={isSavingForm}
      focusSignal={focusSignal}
      defaultWidth={920}
      defaultHeight={780}
      minWidth={560}
      minHeight={420}
      title={mode === 'create' ? 'Schedule Training Mission' : 'Edit Training Mission'}
      subtitle="Configure training map, schedule, slots, Discord pings, and syllabus notes"
      icon={
        <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
          <GraduationCap className="w-5 h-5" />
        </div>
      }
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {formError && (
            <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/40 text-red-300 flex items-center gap-2">
              <WarningCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Mission Name / Objective *
              </label>
              <input
                type="text"
                required
                maxLength={255}
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g. Case I Carrier Quals, BFM Practice, Radar Clinic"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Training Map / Server
              </label>
              <select
                value={formTrainingMapId}
                onChange={(e) => handleEditorMapChange(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              >
                <option value="">— No Linked Training Map —</option>
                {trainingMapsList.map((tm) => (
                  <option key={tm.id} value={String(tm.id)}>
                    {tm.name} {tm.dcsServer ? `(${tm.dcsServer})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Theatre / Map
              </label>
              <input
                type="text"
                maxLength={255}
                value={formTheatre}
                onChange={(e) => setFormTheatre(e.target.value)}
                placeholder="e.g. Caucasus, Nevada, Syria, Marianas"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Server / Comms / Preset
              </label>
              <input
                type="text"
                maxLength={255}
                value={formServer}
                onChange={(e) => setFormServer(e.target.value)}
                placeholder="e.g. GTFO | TN1 / SRS 251.000"
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Scheduled Date &amp; Time (Local) *
              </label>
              <DateTimePicker
                mode="datetime"
                value={formScheduledAt}
                onChange={setFormScheduledAt}
                placeholder="Select scheduled date & time..."
              />
            </div>

            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formEnableCutoff}
                  onChange={(e) => setFormEnableCutoff(e.target.checked)}
                  className="accent-amber-500 rounded"
                />
                <span>Enable Sign-up Cut-off</span>
              </label>
              {formEnableCutoff && (
                <DateTimePicker
                  mode="datetime"
                  value={formCutoffAt}
                  onChange={setFormCutoffAt}
                  clearable
                  placeholder="Select cut-off date & time..."
                />
              )}
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                XP Award *
              </label>
              <select
                value={formXpReward}
                onChange={(e) => setFormXpReward(Number(e.target.value))}
                className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-100 focus:outline-none focus:border-amber-500"
              >
                {EVENT_XP_REWARD_OPTIONS.map((xp) => (
                  <option key={xp} value={xp}>
                    {xp === 0 ? '0 XP (No XP Award)' : `${xp.toLocaleString()} XP`}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 flex flex-col justify-center">
              <label className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-stone-400 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={formCheckInEnabled}
                  onChange={(e) => setFormCheckInEnabled(e.target.checked)}
                  className="accent-amber-500 rounded"
                />
                <span>Enable 24-Hour Check-In</span>
              </label>
              <p className="text-[11px] text-stone-500">
                Surfaces a pre-sortie check-in alert on the Home page 24 hours before kickoff.
              </p>
            </div>

            <div className="sm:col-span-2 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                  Discord Ping Targets (Optional)
                </label>
                <span className="text-[11px] text-stone-500">
                  {formPingTargets.length === 0
                    ? 'Default: no pings'
                    : `${formPingTargets.length} selected`}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  {
                    key: 'member',
                    label: 'Member',
                    subtitle: '@Member • Community & CORE',
                    icon: Users,
                  },
                  {
                    key: 'core',
                    label: 'CORE',
                    subtitle: '@CORE • CORE Group',
                    icon: ShieldCheck,
                  },
                ].map((group) => {
                  const isSelected = formPingTargets.includes(group.key);
                  const isLocked = mode === 'edit' && formPingedTargets.includes(group.key);
                  const IconComp = group.icon;

                  return (
                    <button
                      key={group.key}
                      type="button"
                      disabled={isLocked}
                      onClick={() => togglePingTarget(group.key)}
                      className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-colors ${
                        isSelected
                          ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                          : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                      } ${isLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div
                        className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                          isSelected
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-stone-900 text-stone-400'
                        }`}
                      >
                        <IconComp className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold truncate">{group.label}</span>
                          {isLocked && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-medium text-emerald-300">
                              Pinged
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-stone-400 truncate">{group.subtitle}</p>
                      </div>
                      {isSelected && (
                        <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" weight="fill" />
                      )}
                    </button>
                  );
                })}
              </div>

              {availablePingSquadrons.length > 0 && (
                <div className="space-y-1.5">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-stone-500">
                    Individual Squadrons
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {availablePingSquadrons.map((sq) => {
                      const targetKey = `squadron:${sq.id}`;
                      const isSelected = formPingTargets.includes(targetKey);
                      const isLocked = mode === 'edit' && formPingedTargets.includes(targetKey);
                      const primaryLabel = sq.abbreviation || sq.name;
                      const secondaryLabel =
                        sq.abbreviation && sq.abbreviation !== sq.name
                          ? sq.name
                          : sq.nickname || '';

                      return (
                        <button
                          key={sq.id}
                          type="button"
                          disabled={isLocked}
                          onClick={() => togglePingTarget(targetKey)}
                          title={sq.name}
                          className={`flex items-center gap-2 p-2 rounded-xl border text-left transition-colors ${
                            isSelected
                              ? 'bg-amber-500/15 border-amber-500/60 text-stone-100'
                              : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                          } ${isLocked ? 'opacity-75 cursor-not-allowed' : 'cursor-pointer'}`}
                        >
                          {sq.emblemUrl ? (
                            <img
                              src={sq.emblemUrl}
                              alt={sq.name}
                              className="w-8 h-8 object-contain shrink-0 rounded-md"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-md bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0 text-[10px] font-bold text-stone-400">
                              {(sq.abbreviation || sq.name.slice(0, 3)).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1">
                              <span className="text-[11px] font-semibold truncate">
                                {primaryLabel}
                              </span>
                              {isLocked && (
                                <span className="px-1 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-[9px] font-medium text-emerald-300 shrink-0">
                                  Pinged
                                </span>
                              )}
                            </div>
                            {secondaryLabel && (
                              <p className="text-[10px] text-stone-400 truncate">
                                {secondaryLabel}
                              </p>
                            )}
                          </div>
                          {isSelected && (
                            <CheckCircle
                              className="w-3.5 h-3.5 text-amber-400 shrink-0"
                              weight="fill"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-stone-500">
                {mode === 'edit'
                  ? 'Already-pinged groups stay locked. Check additional groups or squadrons and save to ping them in the Discord thread.'
                  : 'Leave unchecked to post quietly, or select Member, CORE, and/or individual squadrons to ping on Discord.'}
              </p>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400">
                Syllabus, Objectives &amp; Briefing Notes (Markdown)
              </label>
              <MarkdownEditor
                value={formNotes}
                onChange={setFormNotes}
                placeholder="Topics covered, prerequisites, checkride criteria, required loadouts..."
                minHeightClass="min-h-[130px]"
                compactPreview
              />
            </div>
          </div>
        </div>

        <div className="p-4 sm:px-6 bg-stone-950 border-t border-stone-800 flex items-center justify-end gap-2">
          <button
            type="button"
            disabled={isSavingForm}
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSavingForm}
            className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {isSavingForm
              ? 'Saving...'
              : mode === 'create'
                ? 'Schedule Mission'
                : 'Save Changes'}
          </button>
        </div>
    </FloatingModalWindow>
  );
};
