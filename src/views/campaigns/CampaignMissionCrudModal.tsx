import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTakeoff,
  CircleNotch,
  Crosshair,
  FileText,
  MapPin,
  Plus,
  Radio,
  Target,
  Trash,
  X,
} from '@phosphor-icons/react';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import {
  MissionFrequencyInput,
  MissionMutationPayload,
  MissionOptionsResponse,
} from '../../services/campaignCrudService';
import { CampaignMissionItem } from '../../types';

interface CampaignMissionCrudModalProps {
  isOpen: boolean;
  editingMission: CampaignMissionItem | null;
  initialCoords?: { lat: number; lng: number } | null;
  options: MissionOptionsResponse | null;
  isSaving: boolean;
  errorMsg: string | null;
  onClose: () => void;
  onSubmit: (payload: MissionMutationPayload) => Promise<void>;
}

type EditorSection = 'overview' | 'smeac' | 'objectives' | 'comms';

const FALLBACK_RESOURCE_TYPES = [
  { value: 'command_points', label: 'Credits', short_label: 'CR' },
  { value: 'airframe_credits', label: 'Fleet Acquisition Credits', short_label: 'AC' },
  { value: 'isr_credits', label: 'ISR Tasking Credits', short_label: 'ISR' },
  { value: 'logistics_points', label: 'Logistics & Supply Points', short_label: 'LP' },
];

const FALLBACK_STATUSES = [
  { value: 'draft', label: 'Draft' },
  { value: 'open', label: 'Open' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
];

const SMEAC_FIELDS: Array<{
  key: 'situation' | 'mission' | 'execution' | 'admin_logistics' | 'command_signals';
  label: string;
  placeholder: string;
}> = [
  { key: 'situation', label: '1. Situation', placeholder: 'Enemy forces, friendly forces, terrain & threat picture...' },
  { key: 'mission', label: '2. Mission', placeholder: 'Who, what, when, where, and why...' },
  { key: 'execution', label: '3. Execution', placeholder: 'Commander intent, scheme of maneuver, taskings, ROE...' },
  { key: 'admin_logistics', label: '4. Admin & Logistics', placeholder: 'Tankers, airbases, loadouts, diverts, CSAR...' },
  { key: 'command_signals', label: '5. Command & Signals', placeholder: 'Package lead, frequencies, tactical nets, brevity...' },
];

export function htmlToSimpleMarkdown(html?: string | null): string {
  if (!html) return '';
  return html
    .replace(/<h2[^>]*>(.*?)<\/h2>/gi, '## $1\n\n')
    .replace(/<h3[^>]*>(.*?)<\/h3>/gi, '### $1\n\n')
    .replace(/<(strong|b)[^>]*>(.*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)[^>]*>(.*?)<\/\1>/gi, '*$2*')
    .replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const CampaignMissionCrudModal: React.FC<CampaignMissionCrudModalProps> = ({
  isOpen,
  editingMission,
  initialCoords = null,
  options,
  isSaving,
  errorMsg,
  onClose,
  onSubmit,
}) => {
  const [activeSection, setActiveSection] = useState<EditorSection>('overview');
  const [name, setName] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('open');
  const [squadronId, setSquadronId] = useState('');
  const [startTime, setStartTime] = useState('');
  const [points, setPoints] = useState('0');
  const [weather, setWeather] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [description, setDescription] = useState('');
  const [smeac, setSmeac] = useState<Record<string, string>>({
    situation: '',
    mission: '',
    execution: '',
    admin_logistics: '',
    command_signals: '',
  });
  const [objectives, setObjectives] = useState<
    Array<{
      title: string;
      points: string;
      priority: 'low' | 'medium' | 'high';
      resource_type: string;
      status: string;
    }>
  >([]);
  const [frequencies, setFrequencies] = useState<MissionFrequencyInput[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setActiveSection('overview');
    if (editingMission) {
      setName(editingMission.name || '');
      setType(editingMission.type || '');
      setStatus((editingMission.status || 'open').toLowerCase());
      const matchedSq = (options?.squadrons || []).find(
        (sq) => sq.name === editingMission.squadronName
      );
      setSquadronId(matchedSq ? String(matchedSq.id) : '');
      setStartTime(editingMission.startTime ? editingMission.startTime.slice(0, 16) : '');
      setPoints('0');
      setWeather(editingMission.weather || '');
      setLat(editingMission.lat !== null && editingMission.lat !== undefined ? String(editingMission.lat) : '');
      setLng(editingMission.lng !== null && editingMission.lng !== undefined ? String(editingMission.lng) : '');
      setDescription(htmlToSimpleMarkdown(editingMission.descriptionHtml));
      setSmeac({
        situation: htmlToSimpleMarkdown(editingMission.smeac?.situation),
        mission: htmlToSimpleMarkdown(editingMission.smeac?.mission),
        execution: htmlToSimpleMarkdown(editingMission.smeac?.execution),
        admin_logistics: htmlToSimpleMarkdown(editingMission.smeac?.admin_logistics),
        command_signals: htmlToSimpleMarkdown(editingMission.smeac?.command_signals),
      });
      setObjectives(
        (editingMission.objectives || []).map((obj) => ({
          title: obj.name || obj.objective || '',
          points: String(obj.points ?? 0),
          priority:
            obj.priority === 'high' || obj.priority === 'low' ? obj.priority : 'medium',
          resource_type: obj.resourceType || 'command_points',
          status: obj.isCompleted ? 'completed' : obj.status || 'pending',
        }))
      );
      setFrequencies(
        (editingMission.frequencies || []).map((f) => ({
          name: f.name || '',
          frequency: f.frequency || '',
          modulation: f.modulation || 'AM',
          band: f.band || 'UHF',
          notes: f.notes || '',
        }))
      );
    } else {
      setName('');
      setType(options?.taskings?.[0]?.slug || '');
      setStatus('open');
      setSquadronId('');
      setStartTime('');
      setPoints('0');
      setWeather('');
      setLat(initialCoords ? String(Number(initialCoords.lat.toFixed(6))) : '');
      setLng(initialCoords ? String(Number(initialCoords.lng.toFixed(6))) : '');
      setDescription('');
      setSmeac({
        situation: '',
        mission: '',
        execution: '',
        admin_logistics: '',
        command_signals: '',
      });
      setObjectives([]);
      setFrequencies([]);
    }
  }, [isOpen, editingMission, initialCoords, options]);

  if (!isOpen) return null;

  const statuses = options?.statuses?.length ? options.statuses : FALLBACK_STATUSES;
  const filledSmeacCount = SMEAC_FIELDS.filter((f) => Boolean(smeac[f.key]?.trim())).length;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setActiveSection('overview');
      return;
    }

    await onSubmit({
      name: name.trim(),
      type: type || null,
      status,
      squadron_id: squadronId ? Number(squadronId) : null,
      start_time: startTime || null,
      points: Math.max(0, Number(points) || 0),
      weather: weather.trim() || null,
      lat: lat.trim() !== '' ? Number(lat) : null,
      lng: lng.trim() !== '' ? Number(lng) : null,
      description: description.trim() || null,
      smeac: {
        situation: smeac.situation?.trim() || null,
        mission: smeac.mission?.trim() || null,
        execution: smeac.execution?.trim() || null,
        admin_logistics: smeac.admin_logistics?.trim() || null,
        command_signals: smeac.command_signals?.trim() || null,
      },
      objectives: objectives
        .map((o) => ({
          objective: o.title.trim(),
          name: o.title.trim(),
          title: o.title.trim(),
          points: Math.max(0, Number(o.points) || 0),
          priority: o.priority,
          resource_type: o.resource_type || 'command_points',
          status: o.status || 'pending',
          completed: o.status === 'completed',
        }))
        .filter((o) => o.title.length > 0),
      frequencies: frequencies
        .map((f) => ({
          name: f.name.trim(),
          frequency: f.frequency.trim(),
          modulation: f.modulation || 'AM',
          band: f.band || 'UHF',
          notes: f.notes?.trim() || null,
        }))
        .filter((f) => f.name.length > 0 && f.frequency.length > 0),
    });
  };

  const navItems: Array<{
    id: EditorSection;
    label: string;
    icon: React.ReactNode;
    badge?: string;
  }> = [
    {
      id: 'overview',
      label: 'Overview & Location',
      icon: <FileText className="w-4 h-4 shrink-0" />,
    },
    {
      id: 'smeac',
      label: 'SMEAC Orders',
      icon: <Crosshair className="w-4 h-4 shrink-0" />,
      badge: `${filledSmeacCount}/5`,
    },
    {
      id: 'objectives',
      label: 'Objectives',
      icon: <Target className="w-4 h-4 shrink-0" />,
      badge: objectives.length > 0 ? String(objectives.length) : undefined,
    },
    {
      id: 'comms',
      label: 'Comms & Freqs',
      icon: <Radio className="w-4 h-4 shrink-0" />,
      badge: frequencies.length > 0 ? String(frequencies.length) : undefined,
    },
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-stone-950/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-5xl h-[88vh] rounded-3xl bg-stone-900 border border-stone-700/80 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Dossier-style Header */}
        <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400 shrink-0">
              <AirplaneTakeoff className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-display font-bold text-stone-100 truncate">
                  {editingMission ? `Edit Mission — ${editingMission.name}` : 'Create Campaign Mission'}
                </h2>
                {lat && lng && (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-mono inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {Number(lat).toFixed(4)}°, {Number(lng).toFixed(4)}°
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-400">
                Mission Dossier Builder — Markdown supported across Briefing &amp; SMEAC sections
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-Pane Body matching CampaignMissionModal */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Section Rail */}
          <aside className="md:w-60 shrink-0 border-b md:border-b-0 md:border-r border-stone-800 bg-stone-950/50 p-3 flex md:flex-col gap-1.5 overflow-x-auto">
            {navItems.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSection(item.id)}
                  className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl border text-xs font-medium transition-all whitespace-nowrap shrink-0 text-left cursor-pointer ${
                    isActive
                      ? 'bg-amber-500/15 border-amber-500/45 text-amber-300 font-bold shadow-sm'
                      : 'bg-transparent border-transparent text-stone-400 hover:text-stone-200 hover:bg-stone-900/70'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {item.badge && (
                    <span className="px-1.5 py-0.5 rounded-md bg-stone-900 border border-stone-800 text-[10px] font-mono text-stone-300">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </aside>

          {/* Right Pane Content */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
                {errorMsg}
              </div>
            )}

            {activeSection === 'overview' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                    Mission Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Operation Iron Hammer — SEAD Sweep"
                    className="w-full h-10 px-3.5 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100 focus:outline-none focus:border-amber-500/50"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Tasking / Type
                    </label>
                    <select
                      value={type}
                      onChange={(e) => setType(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      <option value="">Unspecified</option>
                      {(options?.taskings || []).map((t) => (
                        <option key={t.id} value={t.slug}>
                          {t.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Status *
                    </label>
                    <select
                      required
                      value={status}
                      onChange={(e) => setStatus(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      {statuses.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Lead Squadron
                    </label>
                    <select
                      value={squadronId}
                      onChange={(e) => setSquadronId(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      <option value="">All / Joint</option>
                      {(options?.squadrons || []).map((sq) => (
                        <option key={sq.id} value={sq.id}>
                          {sq.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Start Time (UTC)
                    </label>
                    <input
                      type="datetime-local"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Latitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lat}
                      onChange={(e) => setLat(e.target.value)}
                      placeholder="35.123456"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Longitude
                    </label>
                    <input
                      type="number"
                      step="any"
                      value={lng}
                      onChange={(e) => setLng(e.target.value)}
                      placeholder="37.654321"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Weather Summary
                    </label>
                    <input
                      type="text"
                      value={weather}
                      onChange={(e) => setWeather(e.target.value)}
                      placeholder="e.g. FEW040 270/08KT QNH 29.92"
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                      Points / XP
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={points}
                      onChange={(e) => setPoints(e.target.value)}
                      className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-amber-400 mb-1.5">
                    General Overview Briefing (Markdown)
                  </label>
                  <MarkdownEditor
                    value={description}
                    onChange={setDescription}
                    placeholder="Mission overview, tasking summary, and commander intent..."
                    minHeightClass="min-h-[150px]"
                  />
                </div>
              </div>
            )}

            {activeSection === 'smeac' && (
              <div className="space-y-4">
                {SMEAC_FIELDS.map((field) => (
                  <div
                    key={field.key}
                    className="p-4 rounded-2xl bg-stone-950/60 border border-stone-800 space-y-2"
                  >
                    <label className="block text-xs font-semibold uppercase tracking-wider text-amber-300">
                      {field.label}
                    </label>
                    <MarkdownEditor
                      value={smeac[field.key] || ''}
                      onChange={(val) =>
                        setSmeac((prev) => ({ ...prev, [field.key]: val }))
                      }
                      placeholder={field.placeholder}
                      minHeightClass="min-h-[100px]"
                    />
                  </div>
                ))}
              </div>
            )}

            {activeSection === 'objectives' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-display font-bold text-stone-100">
                      Mission Objectives
                    </h3>
                    <p className="text-xs text-stone-400">
                      Define tactical objectives pilots need to accomplish during this mission.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setObjectives((prev) => [
                        ...prev,
                        {
                          title: '',
                          points: '25',
                          priority: 'medium',
                          resource_type: 'command_points',
                          status: 'pending',
                        },
                      ])
                    }
                    className="h-8 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Objective</span>
                  </button>
                </div>

                {objectives.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-stone-950/60 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                    No objectives added yet. Click &ldquo;Add Objective&rdquo; above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {objectives.map((obj, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2.5"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={obj.title}
                            onChange={(e) =>
                              setObjectives((prev) =>
                                prev.map((o, i) =>
                                  i === idx ? { ...o, title: e.target.value } : o
                                )
                              )
                            }
                            placeholder={`Objective #${idx + 1} description`}
                            className="flex-1 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              setObjectives((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-2 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Points</label>
                            <input
                              type="number"
                              min={0}
                              value={obj.points}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, points: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-amber-300 font-mono"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Resource</label>
                            <select
                              value={obj.resource_type}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, resource_type: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              {(options?.resource_types || FALLBACK_RESOURCE_TYPES).map((rt) => (
                                <option key={rt.value} value={rt.value}>
                                  {rt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Priority</label>
                            <select
                              value={obj.priority}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx
                                      ? { ...o, priority: e.target.value as 'low' | 'medium' | 'high' }
                                      : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              <option value="high">High</option>
                              <option value="medium">Medium</option>
                              <option value="low">Low</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] uppercase text-stone-500 mb-0.5">Status</label>
                            <select
                              value={obj.status}
                              onChange={(e) =>
                                setObjectives((prev) =>
                                  prev.map((o, i) =>
                                    i === idx ? { ...o, status: e.target.value } : o
                                  )
                                )
                              }
                              className="w-full h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                            >
                              <option value="pending">Pending</option>
                              <option value="active">Active</option>
                              <option value="completed">Completed</option>
                              <option value="failed">Failed</option>
                            </select>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeSection === 'comms' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-display font-bold text-stone-100">
                      Package &amp; Net Frequencies
                    </h3>
                    <p className="text-xs text-stone-400">
                      Configure mission comms nets, frequencies (MHz), modulation, and band.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setFrequencies((prev) => [
                        ...prev,
                        { name: '', frequency: '', modulation: 'AM', band: 'UHF', notes: '' },
                      ])
                    }
                    className="h-8 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Frequency</span>
                  </button>
                </div>

                {frequencies.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-stone-950/60 border border-dashed border-stone-800 text-center text-xs text-stone-400">
                    No frequencies configured yet. Click &ldquo;Add Frequency&rdquo; above.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {frequencies.map((freq, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-xl bg-stone-950/80 border border-stone-800 space-y-2"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                          <input
                            type="text"
                            value={freq.name}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, name: e.target.value } : f))
                              )
                            }
                            placeholder="Net Name (e.g. Strike Common)"
                            className="sm:col-span-4 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                          />
                          <input
                            type="text"
                            value={freq.frequency}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, frequency: e.target.value } : f))
                              )
                            }
                            placeholder="305.000"
                            className="sm:col-span-3 h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-amber-300 font-mono"
                          />
                          <select
                            value={freq.modulation || 'AM'}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, modulation: e.target.value } : f))
                              )
                            }
                            className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                          >
                            <option value="AM">AM</option>
                            <option value="FM">FM</option>
                          </select>
                          <select
                            value={freq.band || 'UHF'}
                            onChange={(e) =>
                              setFrequencies((prev) =>
                                prev.map((f, i) => (i === idx ? { ...f, band: e.target.value } : f))
                              )
                            }
                            className="sm:col-span-2 h-8 px-2 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200"
                          >
                            <option value="UHF">UHF</option>
                            <option value="VHF">VHF</option>
                            <option value="FM">FM</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => setFrequencies((prev) => prev.filter((_, i) => i !== idx))}
                            className="sm:col-span-1 p-1.5 rounded-lg bg-stone-900 hover:bg-red-500/20 text-stone-400 hover:text-red-300 cursor-pointer justify-self-end"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={freq.notes || ''}
                          onChange={(e) =>
                            setFrequencies((prev) =>
                              prev.map((f, i) => (i === idx ? { ...f, notes: e.target.value } : f))
                            )
                          }
                          placeholder="Optional notes (e.g. Check-in, AWACS, Tanker)"
                          className="w-full h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-300"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-stone-800 bg-stone-950/70 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-9 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
            <span>{editingMission ? 'Save Mission' : 'Create Mission'}</span>
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
};
