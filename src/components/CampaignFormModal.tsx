import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Airplane,
  ArrowsClockwise,
  Crosshair,
  FloppyDisk,
  GlobeHemisphereWest,
  MagnifyingGlass,
  Plus,
  SlidersHorizontal,
  Trash,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import {
  createCampaignWithSettings,
  deleteCampaignRecord,
  fetchCampaignDcsBullseyes,
  fetchCampaignFormOptions,
  fetchCampaignMapSettings,
  fetchCampaignMissionDrawings,
  saveCampaignMapSettings,
  scanCampaignDcsAirfields,
} from '../services/campaignMapService';
import {
  AvailableMissionDrawing,
  CampaignMapSettingsFrontLineGroup,
  CampaignMapSettingsOptions,
  CampaignMapSettingsValues,
} from '../types';

interface CampaignFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** 'campaign' for S2 Operational Campaigns, 'training' for S3 Training Maps */
  mode: 'campaign' | 'training';
  /** Null when creating a new Campaign / Training Map; ID when editing an existing one */
  campaignId: number | null;
  apiBaseUrl: string;
  discordId?: string | null;
  token?: string | null;
  onSaved: (saved: CampaignMapSettingsValues, isNew: boolean) => void;
  onDeleted?: (deletedId: number) => void;
}

type ModalTab = 'general' | 'map_settings' | 'coalitions_airframes';

const GROUP_TYPES = ['plane', 'helicopter', 'vehicle', 'ship', 'static'] as const;
const LINE_STYLES: Array<{ value: CampaignMapSettingsFrontLineGroup['line_style']; label: string }> = [
  { value: 'solid', label: 'Solid' },
  { value: 'dashed', label: 'Dashed' },
  { value: 'dotted', label: 'Dotted' },
  { value: 'dashdot', label: 'Dash-Dot' },
];

function createEmptyDraft(isTraining: boolean): CampaignMapSettingsValues {
  return {
    id: 0,
    is_training: isTraining,
    name: '',
    description: '',
    status: 'active',
    dcs_server: '',
    theatre_id: null,
    era: '',
    started_at: null,
    ended_at: null,
    discord_channel_id: '',
    discord_updates_channel_id: '',
    discord_tag_id: '',
    total_missions: null,
    progress_percentage: null,
    flying_coalitions: [2],
    squadron_coalitions: [],
    tracked_airframes: [],
    custom_airfields: [],
    bullseyes: [],
    front_line_groups: [],
  };
}

export const CampaignFormModal: React.FC<CampaignFormModalProps> = ({
  isOpen,
  onClose,
  mode,
  campaignId,
  apiBaseUrl,
  discordId,
  token,
  onSaved,
  onDeleted,
}) => {
  const isEditing = campaignId !== null;
  const isTraining = mode === 'training';
  const entityLabel = isTraining ? 'Training Map' : 'Campaign';

  const [activeTab, setActiveTab] = useState<ModalTab>('general');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isFetchingBullseyes, setIsFetchingBullseyes] = useState(false);
  const [isScanningAirfields, setIsScanningAirfields] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [draft, setDraft] = useState<CampaignMapSettingsValues>(() => createEmptyDraft(isTraining));
  const [options, setOptions] = useState<CampaignMapSettingsOptions | null>(null);
  const [availableDrawings, setAvailableDrawings] = useState<AvailableMissionDrawing[]>([]);
  const [customAirfieldInput, setCustomAirfieldInput] = useState('');

  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  const onDeletedRef = useRef(onDeleted);
  onDeletedRef.current = onDeleted;

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    setFeedback(null);
    setConfirmDelete(false);

    try {
      if (campaignId !== null) {
        const [settingsRes, drawingsRes] = await Promise.all([
          fetchCampaignMapSettings(apiBaseUrl, campaignId, { discordId, token }),
          fetchCampaignMissionDrawings(apiBaseUrl, campaignId, { discordId, token }).catch(
            () => null
          ),
        ]);
        setDraft(settingsRes.settings);
        setOptions(settingsRes.options);
        setAvailableDrawings(drawingsRes?.availableDrawings || []);
      } else {
        const opts = await fetchCampaignFormOptions(apiBaseUrl, { discordId, token });
        setDraft(createEmptyDraft(isTraining));
        setOptions(opts);
        setAvailableDrawings([]);
      }
    } catch (err: any) {
      setError(err?.message || `Failed to load ${entityLabel.toLowerCase()} settings.`);
    } finally {
      setIsLoading(false);
    }
  }, [apiBaseUrl, campaignId, discordId, entityLabel, isTraining, token]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab('general');
    void loadData();
  }, [isOpen, loadData]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSaving && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isSaving, isDeleting, onClose]);

  if (!isOpen) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving || isLoading) return;
    if (!draft.name.trim()) {
      setError(`${entityLabel} name is required.`);
      setActiveTab('general');
      return;
    }

    setIsSaving(true);
    setError(null);
    setFeedback(null);

    try {
      if (isEditing && campaignId !== null) {
        const res = await saveCampaignMapSettings(apiBaseUrl, campaignId, draft, {
          discordId,
          token,
        });
        onSavedRef.current(res.settings, false);
        onClose();
      } else {
        const res = await createCampaignWithSettings(
          apiBaseUrl,
          { ...draft, is_training: isTraining },
          { discordId, token }
        );
        onSavedRef.current(res.settings, true);
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || `Failed to save ${entityLabel.toLowerCase()}.`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!isEditing || campaignId === null || isDeleting) return;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteCampaignRecord(apiBaseUrl, campaignId, { discordId, token });
      onDeletedRef.current?.(campaignId);
      onClose();
    } catch (err: any) {
      setError(err?.message || `Failed to delete ${entityLabel.toLowerCase()}.`);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleFetchBullseyes = async () => {
    if (!draft.dcs_server) {
      setError('Please select a DCS Server in the General tab first.');
      return;
    }
    setIsFetchingBullseyes(true);
    setError(null);
    setFeedback(null);
    try {
      const bullseyes = await fetchCampaignDcsBullseyes(
        apiBaseUrl,
        campaignId,
        draft.dcs_server,
        { discordId, token }
      );
      if (bullseyes.length === 0) {
        setFeedback('No bullseyes were returned from the DCS server.');
      } else {
        setDraft((prev) => ({ ...prev, bullseyes }));
        setFeedback(`Fetched ${bullseyes.length} bullseye${bullseyes.length === 1 ? '' : 's'} from DCS.`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch bullseyes from DCS.');
    } finally {
      setIsFetchingBullseyes(false);
    }
  };

  const handleScanAirfields = async () => {
    if (!draft.dcs_server) {
      setError('Please select a DCS Server in the General tab first.');
      return;
    }
    setIsScanningAirfields(true);
    setError(null);
    setFeedback(null);
    try {
      const found = await scanCampaignDcsAirfields(apiBaseUrl, campaignId, draft.dcs_server, {
        discordId,
        token,
      });
      if (found.length === 0) {
        setFeedback('No unmapped custom airfields or FARPs found on this server.');
      } else {
        setDraft((prev) => ({
          ...prev,
          custom_airfields: Array.from(new Set([...prev.custom_airfields, ...found])),
        }));
        setFeedback(`Detected and added: ${found.join(', ')}`);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to scan DCS airfields.');
    } finally {
      setIsScanningAirfields(false);
    }
  };

  const handleAddCustomAirfield = () => {
    const clean = customAirfieldInput.trim();
    if (!clean) return;
    if (!draft.custom_airfields.includes(clean)) {
      setDraft((prev) => ({ ...prev, custom_airfields: [...prev.custom_airfields, clean] }));
    }
    setCustomAirfieldInput('');
  };

  const tabs: Array<{ id: ModalTab; label: string; icon: React.ComponentType<any> }> = isTraining
    ? [
        { id: 'general', label: 'General', icon: SlidersHorizontal },
        { id: 'map_settings', label: 'Map Settings (Bullseyes, FLOT & FARPs)', icon: Crosshair },
      ]
    : [
        { id: 'general', label: 'General & Discord', icon: SlidersHorizontal },
        { id: 'map_settings', label: 'Map Settings (Bullseyes, FLOT & FARPs)', icon: Crosshair },
        { id: 'coalitions_airframes', label: 'Coalitions & Airframes', icon: UsersThree },
      ];

  return (
    <div
      className="fixed inset-0 z-[1400] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isSaving && !isDeleting) {
          onClose();
        }
      }}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-3xl max-h-[90vh] rounded-2xl border border-stone-700/90 bg-stone-950 shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-stone-800 bg-stone-900/80 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
              <GlobeHemisphereWest className="w-4 h-4 text-amber-400" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display font-bold text-sm text-stone-100 truncate">
                {isEditing ? `Edit ${entityLabel}` : `New ${entityLabel}`}
              </h2>
              <p className="text-[11px] text-stone-400 truncate">
                {isEditing
                  ? draft.name || `Configure ${entityLabel.toLowerCase()} details and map settings`
                  : `Create a new ${entityLabel.toLowerCase()} and configure its DCS map settings`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSaving || isDeleting}
            className="w-8 h-8 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-400 hover:text-stone-100 flex items-center justify-center transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="px-5 pt-3 pb-2 border-b border-stone-800/80 bg-stone-950 shrink-0">
          <div className="flex flex-wrap gap-1.5">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 px-3 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                      : 'bg-stone-900/70 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-xl bg-red-950/40 border border-red-800/60 text-red-200">
              {error}
            </div>
          )}
          {feedback && (
            <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-700/50 text-emerald-200">
              {feedback}
            </div>
          )}

          {isLoading || !options ? (
            <div className="py-14 text-center text-stone-400 space-y-2">
              <ArrowsClockwise className="w-5 h-5 animate-spin text-amber-400 mx-auto" />
              <div>Loading {entityLabel.toLowerCase()} configuration...</div>
            </div>
          ) : (
            <>
              {/* TAB 1: GENERAL */}
              {activeTab === 'general' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                        {entityLabel} Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        placeholder={
                          isTraining ? 'e.g. Germany Training Range' : 'e.g. Operation Midnight Sun'
                        }
                        className="w-full h-9 px-3 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                        Status
                      </label>
                      <select
                        value={draft.status}
                        onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      >
                        {options.statuses.map((st) => (
                          <option key={st.value} value={st.value}>
                            {st.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                        DCS Server
                      </label>
                      <select
                        value={draft.dcs_server}
                        onChange={(e) => setDraft({ ...draft, dcs_server: e.target.value })}
                        className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      >
                        <option value="">None / Unlinked</option>
                        {options.dcsServers.map((srv) => (
                          <option key={srv} value={srv}>
                            {srv}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                        Theatre / Terrain
                      </label>
                      <select
                        value={draft.theatre_id ?? ''}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            theatre_id: e.target.value ? Number(e.target.value) : null,
                          })
                        }
                        className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      >
                        <option value="">Select theatre...</option>
                        {options.theatres.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                        Era
                      </label>
                      <input
                        type="text"
                        value={draft.era}
                        onChange={(e) => setDraft({ ...draft, era: e.target.value })}
                        placeholder="e.g. Modern, Cold War"
                        className="w-full h-9 px-3 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                    </div>

                    {!isTraining && (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                            Target Missions
                          </label>
                          <input
                            type="number"
                            min={1}
                            value={draft.total_missions ?? ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                total_missions: e.target.value ? Number(e.target.value) : null,
                              })
                            }
                            placeholder="Auto"
                            className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                            Progress (%)
                          </label>
                          <input
                            type="number"
                            min={0}
                            max={100}
                            value={draft.progress_percentage ?? ''}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                progress_percentage: e.target.value
                                  ? Number(e.target.value)
                                  : null,
                              })
                            }
                            placeholder="Auto"
                            className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                      Description / Overview Brief
                    </label>
                    <textarea
                      rows={3}
                      value={draft.description || ''}
                      onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                      placeholder="Brief operational summary..."
                      className="w-full p-3 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500 resize-y"
                    />
                  </div>

                  {!isTraining && (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                            Campaign Start Date
                          </label>
                          <input
                            type="date"
                            value={draft.started_at || ''}
                            onChange={(e) =>
                              setDraft({ ...draft, started_at: e.target.value || null })
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-stone-400 mb-1">
                            Campaign End Date
                          </label>
                          <input
                            type="date"
                            value={draft.ended_at || ''}
                            onChange={(e) =>
                              setDraft({ ...draft, ended_at: e.target.value || null })
                            }
                            className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                          />
                        </div>
                      </div>

                      <div className="pt-3 border-t border-stone-800 space-y-3">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Discord Integration
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[10px] font-semibold text-stone-400 mb-1">
                              Missions Channel
                            </label>
                            <select
                              value={draft.discord_channel_id}
                              onChange={(e) =>
                                setDraft({ ...draft, discord_channel_id: e.target.value })
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                            >
                              <option value="">None</option>
                              {options.discordChannels.map((ch) => (
                                <option key={ch.value} value={ch.value}>
                                  {ch.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-stone-400 mb-1">
                              Updates Channel
                            </label>
                            <select
                              value={draft.discord_updates_channel_id}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  discord_updates_channel_id: e.target.value,
                                })
                              }
                              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                            >
                              <option value="">None</option>
                              {options.discordChannels.map((ch) => (
                                <option key={ch.value} value={ch.value}>
                                  {ch.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-semibold text-stone-400 mb-1">
                              Forum Tag ID
                            </label>
                            <input
                              type="text"
                              value={draft.discord_tag_id}
                              onChange={(e) =>
                                setDraft({ ...draft, discord_tag_id: e.target.value })
                              }
                              placeholder="Optional Tag ID"
                              className="w-full h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 font-mono text-[11px] focus:outline-none focus:border-amber-500"
                            />
                          </div>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              )}

              {/* TAB 2: MAP SETTINGS (BULLSEYES, FLOT & CUSTOM AIRFIELDS) */}
              {activeTab === 'map_settings' && (
                <div className="space-y-4">
                  {/* Coalition Bullseyes */}
                  <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-stone-100">Coalition Bullseyes</div>
                        <div className="text-[11px] text-stone-400">
                          Configure BLUE / RED bullseyes or pull live coordinates from DCS.
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={isFetchingBullseyes || !draft.dcs_server}
                          onClick={() => void handleFetchBullseyes()}
                          className="h-7 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40"
                        >
                          <ArrowsClockwise
                            className={`w-3.5 h-3.5 ${isFetchingBullseyes ? 'animate-spin' : ''}`}
                          />
                          <span>Fetch from DCS</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              bullseyes: [
                                ...draft.bullseyes,
                                {
                                  name: draft.bullseyes.some((b) => b.name === 'BLUE')
                                    ? 'RED'
                                    : 'BLUE',
                                  lat: 0,
                                  lng: 0,
                                },
                              ],
                            })
                          }
                          className="h-7 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>

                    {draft.bullseyes.length === 0 ? (
                      <div className="text-[11px] text-stone-500 italic py-2 text-center">
                        No bullseyes configured.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {draft.bullseyes.map((be, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-[110px_1fr_1fr_30px] gap-2 items-center"
                          >
                            <select
                              value={be.name}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  bullseyes: draft.bullseyes.map((item, i) =>
                                    i === idx ? { ...item, name: e.target.value } : item
                                  ),
                                })
                              }
                              className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                            >
                              <option value="BLUE">BLUE</option>
                              <option value="RED">RED</option>
                            </select>
                            <input
                              type="number"
                              step="0.0001"
                              value={be.lat}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  bullseyes: draft.bullseyes.map((item, i) =>
                                    i === idx ? { ...item, lat: Number(e.target.value) } : item
                                  ),
                                })
                              }
                              placeholder="Latitude"
                              className="h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 font-mono"
                            />
                            <input
                              type="number"
                              step="0.0001"
                              value={be.lng}
                              onChange={(e) =>
                                setDraft({
                                  ...draft,
                                  bullseyes: draft.bullseyes.map((item, i) =>
                                    i === idx ? { ...item, lng: Number(e.target.value) } : item
                                  ),
                                })
                              }
                              placeholder="Longitude"
                              className="h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 font-mono"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  bullseyes: draft.bullseyes.filter((_, i) => i !== idx),
                                })
                              }
                              className="h-8 w-8 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-700 hover:border-red-500/50 text-stone-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Front Line (FLOT) Groups & Drawings */}
                  <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-stone-100">
                          Front Line (FLOT) Groups &amp; Drawings
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Pull FLOT coordinates from DCS mission drawings or unit groups. (Mission
                          area polygons are managed visually via the Mission Drawings tool on the
                          map.)
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            front_line_groups: [
                              ...draft.front_line_groups,
                              {
                                source_type: 'drawing',
                                name: availableDrawings[0]?.name || '',
                                type: null,
                                label: '',
                                line_style: 'dashed',
                                weight: 3,
                                color: '#ef4444',
                              },
                            ],
                          })
                        }
                        className="h-7 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add FLOT</span>
                      </button>
                    </div>

                    {draft.front_line_groups.length === 0 ? (
                      <div className="text-[11px] text-stone-500 italic py-2 text-center">
                        No front line entries configured.
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {draft.front_line_groups.map((fl, idx) => (
                          <div
                            key={idx}
                            className="rounded-lg border border-stone-800 bg-stone-950/70 p-2.5 space-y-2"
                          >
                            <div className="grid grid-cols-12 gap-2 items-center">
                              <select
                                value={fl.source_type}
                                onChange={(e) => {
                                  const nextSource = e.target.value as 'drawing' | 'unit';
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            source_type: nextSource,
                                            type: nextSource === 'unit' ? item.type || 'vehicle' : null,
                                          }
                                        : item
                                    ),
                                  });
                                }}
                                className="col-span-4 h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                              >
                                <option value="drawing">Mission Drawing</option>
                                <option value="unit">DCS Unit / Group</option>
                              </select>

                              {fl.source_type === 'drawing' && availableDrawings.length > 0 ? (
                                <select
                                  value={fl.name}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      front_line_groups: draft.front_line_groups.map((item, i) =>
                                        i === idx ? { ...item, name: e.target.value } : item
                                      ),
                                    })
                                  }
                                  className="col-span-7 h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                                >
                                  <option value="">Select mission drawing...</option>
                                  {fl.name &&
                                    !availableDrawings.some((d) => d.name === fl.name) && (
                                      <option value={fl.name}>{fl.name} (configured)</option>
                                    )}
                                  {availableDrawings.map((d) => (
                                    <option key={d.key} value={d.name}>
                                      {d.layer ? `[${d.layer}] ` : ''}
                                      {d.name} ({d.shapeLabel || d.primitiveType})
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={fl.name}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      front_line_groups: draft.front_line_groups.map((item, i) =>
                                        i === idx ? { ...item, name: e.target.value } : item
                                      ),
                                    })
                                  }
                                  placeholder={
                                    fl.source_type === 'drawing'
                                      ? 'Drawing Name (e.g. FLOT)'
                                      : 'DCS Group Name'
                                  }
                                  className={`${
                                    fl.source_type === 'unit' ? 'col-span-4' : 'col-span-7'
                                  } h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100`}
                                />
                              )}

                              {fl.source_type === 'unit' && (
                                <select
                                  value={fl.type || 'vehicle'}
                                  onChange={(e) =>
                                    setDraft({
                                      ...draft,
                                      front_line_groups: draft.front_line_groups.map((item, i) =>
                                        i === idx ? { ...item, type: e.target.value } : item
                                      ),
                                    })
                                  }
                                  className="col-span-3 h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                                >
                                  {GROUP_TYPES.map((gt) => (
                                    <option key={gt} value={gt}>
                                      {gt}
                                    </option>
                                  ))}
                                </select>
                              )}

                              <button
                                type="button"
                                onClick={() =>
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.filter(
                                      (_, i) => i !== idx
                                    ),
                                  })
                                }
                                className="col-span-1 h-8 rounded-lg bg-stone-900 hover:bg-red-500/20 border border-stone-700 hover:border-red-500/50 text-stone-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={fl.label || ''}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.map((item, i) =>
                                      i === idx ? { ...item, label: e.target.value } : item
                                    ),
                                  })
                                }
                                placeholder="Map Label (e.g. FLOT Alpha)"
                                className="col-span-5 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                              />
                              <select
                                value={fl.line_style}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.map((item, i) =>
                                      i === idx
                                        ? {
                                            ...item,
                                            line_style: e.target
                                              .value as CampaignMapSettingsFrontLineGroup['line_style'],
                                          }
                                        : item
                                    ),
                                  })
                                }
                                className="col-span-3 h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-100"
                              >
                                {LINE_STYLES.map((st) => (
                                  <option key={st.value} value={st.value}>
                                    {st.label}
                                  </option>
                                ))}
                              </select>
                              <input
                                type="number"
                                min={1}
                                max={8}
                                value={fl.weight}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.map((item, i) =>
                                      i === idx ? { ...item, weight: Number(e.target.value) } : item
                                    ),
                                  })
                                }
                                title="Line thickness (px)"
                                className="col-span-2 h-8 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-100 text-center"
                              />
                              <input
                                type="color"
                                value={fl.color}
                                onChange={(e) =>
                                  setDraft({
                                    ...draft,
                                    front_line_groups: draft.front_line_groups.map((item, i) =>
                                      i === idx ? { ...item, color: e.target.value } : item
                                    ),
                                  })
                                }
                                title="Line color"
                                className="col-span-2 h-8 w-full rounded-lg bg-stone-900 border border-stone-700 cursor-pointer p-0.5"
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Custom Airfields & FARPs */}
                  <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-bold text-stone-100 flex items-center gap-1.5">
                          <Airplane className="w-3.5 h-3.5 text-amber-400" />
                          <span>Custom Airfields &amp; FARPs</span>
                        </div>
                        <div className="text-[11px] text-stone-400">
                          Track improvised airfields, FARPs, or FOBs from your DCS mission.
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isScanningAirfields || !draft.dcs_server}
                        onClick={() => void handleScanAirfields()}
                        className="h-7 px-2.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-[11px] font-semibold flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                      >
                        <MagnifyingGlass
                          className={`w-3.5 h-3.5 ${isScanningAirfields ? 'animate-pulse' : ''}`}
                        />
                        <span>Scan Server for Unmapped FARPs</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={customAirfieldInput}
                        onChange={(e) => setCustomAirfieldInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddCustomAirfield();
                          }
                        }}
                        placeholder="Type airfield/FARP name and press Enter..."
                        className="flex-1 h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
                      />
                      <button
                        type="button"
                        onClick={handleAddCustomAirfield}
                        className="h-8 px-3 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 font-semibold cursor-pointer"
                      >
                        Add
                      </button>
                    </div>

                    {draft.custom_airfields.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {draft.custom_airfields.map((af) => (
                          <span
                            key={af}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-700 text-stone-200 text-[11px]"
                          >
                            <span>{af}</span>
                            <button
                              type="button"
                              onClick={() =>
                                setDraft({
                                  ...draft,
                                  custom_airfields: draft.custom_airfields.filter((x) => x !== af),
                                })
                              }
                              className="text-stone-400 hover:text-red-300 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: COALITIONS & AIRFRAMES (Campaigns only) */}
              {activeTab === 'coalitions_airframes' && !isTraining && (
                <div className="space-y-4">
                  <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3.5 space-y-3">
                    <div>
                      <div className="font-bold text-stone-100">
                        Coalitions &amp; Squadron Assignments
                      </div>
                      <div className="text-[11px] text-stone-400">
                        Active flying coalitions and squadron coalition overrides.
                      </div>
                    </div>

                    <div className="flex items-center gap-3 flex-wrap">
                      {options.coalitions.map((c) => {
                        const checked = draft.flying_coalitions.includes(c.value);
                        return (
                          <label
                            key={c.value}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-stone-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                const next = checked
                                  ? draft.flying_coalitions.filter((v) => v !== c.value)
                                  : [...draft.flying_coalitions, c.value];
                                setDraft({ ...draft, flying_coalitions: next });
                              }}
                              className="accent-amber-500 rounded cursor-pointer"
                            />
                            <span className="font-semibold">{c.label}</span>
                          </label>
                        );
                      })}
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-stone-400">
                          Squadron Mappings
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const used = new Set(
                              draft.squadron_coalitions.map((sc) => sc.squadron_id)
                            );
                            const nextSq = options.squadrons.find((sq) => !used.has(sq.id));
                            if (!nextSq) return;
                            setDraft({
                              ...draft,
                              squadron_coalitions: [
                                ...draft.squadron_coalitions,
                                { squadron_id: nextSq.id, coalition: 2 },
                              ],
                            });
                          }}
                          className="h-7 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Assign Squadron</span>
                        </button>
                      </div>

                      {draft.squadron_coalitions.map((sc, idx) => (
                        <div
                          key={idx}
                          className="grid grid-cols-[1fr_120px_30px] gap-2 items-center"
                        >
                          <select
                            value={sc.squadron_id}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                squadron_coalitions: draft.squadron_coalitions.map((item, i) =>
                                  i === idx
                                    ? { ...item, squadron_id: Number(e.target.value) }
                                    : item
                                ),
                              })
                            }
                            className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                          >
                            {options.squadrons.map((sq) => (
                              <option key={sq.id} value={sq.id}>
                                {sq.name}
                              </option>
                            ))}
                          </select>
                          <select
                            value={sc.coalition}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                squadron_coalitions: draft.squadron_coalitions.map((item, i) =>
                                  i === idx
                                    ? { ...item, coalition: Number(e.target.value) }
                                    : item
                                ),
                              })
                            }
                            className="h-8 px-2 rounded-lg bg-stone-950 border border-stone-700 text-stone-100"
                          >
                            {options.coalitions.map((c) => (
                              <option key={c.value} value={c.value}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() =>
                              setDraft({
                                ...draft,
                                squadron_coalitions: draft.squadron_coalitions.filter(
                                  (_, i) => i !== idx
                                ),
                              })
                            }
                            className="h-8 w-8 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-700 hover:border-red-500/50 text-stone-400 hover:text-red-300 flex items-center justify-center cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {options.airframes.length > 0 && (
                    <div className="rounded-xl border border-stone-800 bg-stone-900/50 p-3.5 space-y-2.5">
                      <div>
                        <div className="font-bold text-stone-100">Tracked Airframes</div>
                        <div className="text-[11px] text-stone-400">
                          Leave empty to track all main squadron airframes by default.
                        </div>
                      </div>
                      <div className="max-h-44 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pr-1">
                        {options.airframes.map((af) => {
                          const checked = draft.tracked_airframes.includes(af.dcs_entity);
                          return (
                            <label
                              key={af.dcs_entity}
                              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                                checked
                                  ? 'bg-amber-500/15 border-amber-500/40 text-amber-200'
                                  : 'bg-stone-950/70 border-stone-800 text-stone-300 hover:border-stone-700'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => {
                                  const next = checked
                                    ? draft.tracked_airframes.filter((v) => v !== af.dcs_entity)
                                    : [...draft.tracked_airframes, af.dcs_entity];
                                  setDraft({ ...draft, tracked_airframes: next });
                                }}
                                className="accent-amber-500 rounded cursor-pointer shrink-0"
                              />
                              <span className="truncate">{af.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-800 bg-stone-900/70 flex items-center justify-between gap-3 shrink-0">
          <div>
            {isEditing && onDeleted && (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-red-300 font-semibold">
                    Delete this {entityLabel.toLowerCase()}?
                  </span>
                  <button
                    type="button"
                    disabled={isDeleting}
                    onClick={() => void handleDelete()}
                    className="h-8 px-2.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {isDeleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="h-8 px-2.5 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-red-950/50 border border-stone-800 hover:border-red-500/50 text-stone-400 hover:text-red-300 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Trash className="w-3.5 h-3.5" />
                  <span>Delete {entityLabel}</span>
                </button>
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving || isDeleting}
              className="h-9 px-3.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving || isLoading}
              className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FloppyDisk className="w-4 h-4" weight="bold" />
              <span>
                {isSaving
                  ? 'Saving...'
                  : isEditing
                    ? `Save ${entityLabel}`
                    : `Create ${entityLabel}`}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
