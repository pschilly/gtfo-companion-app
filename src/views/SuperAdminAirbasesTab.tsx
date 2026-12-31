import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowsClockwise,
  Broadcast,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  CircleNotch,
  Compass,
  Image as ImageIcon,
  MagnifyingGlass,
  MapPin,
  PencilSimple,
  Plus,
  Radio,
  Trash,
  UploadSimple,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { normalizePortalCdnUrl } from '../data/portalData';
import {
  AdminAirbase,
  AdminAirbaseFrequency,
  createAdminRecord,
  deleteAdminRecord,
  fetchAdminList,
  updateAdminRecord,
} from '../services/superAdminService';

interface TheatreOption {
  id: number;
  name: string;
}

interface SuperAdminAirbasesTabProps {
  portalBaseUrl: string;
  authToken?: string;
}

const PAGE_SIZE = 20;
const FREQUENCY_ROLES = [
  'Tower',
  'Ground',
  'Approach',
  'Departure',
  'ATIS',
  'Delivery',
  'Tactical',
  'Advisory',
];

const DEFAULT_MODULATIONS = ['AM', 'FM', 'MIDS'];
const DEFAULT_BANDS = ['UHF', 'VHF', 'HF', 'MIDS'];

function getFrequencyBadgeClass(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes('ground')) {
    return 'bg-amber-500/15 border-amber-500/30 text-amber-300';
  }
  if (lower.includes('tower')) {
    return 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300';
  }
  if (lower.includes('atis')) {
    return 'bg-sky-500/15 border-sky-500/30 text-sky-300';
  }
  if (lower.includes('approach') || lower.includes('departure')) {
    return 'bg-indigo-500/15 border-indigo-500/30 text-indigo-300';
  }
  return 'bg-stone-800 border-stone-700 text-stone-300';
}

function formatCoordinate(lat?: number | null, lng?: number | null): string | null {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return null;
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export const SuperAdminAirbasesTab: React.FC<SuperAdminAirbasesTabProps> = ({
  portalBaseUrl,
  authToken,
}) => {
  const [items, setItems] = useState<AdminAirbase[]>([]);
  const [theatres, setTheatres] = useState<TheatreOption[]>([]);
  const [modulations, setModulations] = useState<string[]>(DEFAULT_MODULATIONS);
  const [bands, setBands] = useState<string[]>(DEFAULT_BANDS);
  const [isLoading, setIsLoading] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [theatreFilter, setTheatreFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editing, setEditing] = useState<AdminAirbase | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [showDcsFreqsInModal, setShowDcsFreqsInModal] = useState(false);

  const [name, setName] = useState('');
  const [icao, setIcao] = useState('');
  const [theatreId, setTheatreId] = useState('');
  const [tacan, setTacan] = useState('');
  const [elevation, setElevation] = useState('');
  const [ils, setIls] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [runwaysText, setRunwaysText] = useState('');
  const [description, setDescription] = useState('');
  const [customFrequencies, setCustomFrequencies] = useState<AdminAirbaseFrequency[]>([]);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const loadAirbases = useCallback(
    async (silent = false) => {
      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);
      try {
        const res = await fetchAdminList<
          AdminAirbase,
          {
            options?: {
              theatres?: TheatreOption[];
              modulations?: string[];
              bands?: string[];
            };
          }
        >(portalBaseUrl, 'airbases', authToken);
        setItems(Array.isArray(res.items) ? res.items : []);
        if (Array.isArray(res.options?.theatres)) {
          setTheatres(res.options.theatres);
        }
        if (Array.isArray(res.options?.modulations) && res.options.modulations.length > 0) {
          setModulations(res.options.modulations);
        }
        if (Array.isArray(res.options?.bands) && res.options.bands.length > 0) {
          setBands(res.options.bands);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load airbases.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [portalBaseUrl, authToken]
  );

  useEffect(() => {
    void loadAirbases(false);
  }, [loadAirbases]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((ab) => {
      if (theatreFilter !== 'all' && String(ab.theatre_id) !== theatreFilter) {
        return false;
      }
      if (!q) {
        return true;
      }
      const freqStr = [
        ...(ab.custom_frequencies || []).map((f) => `${f.name} ${f.frequency} ${f.notes || ''}`),
        ...(ab.frequencies || []).map((f) => f.frequency),
      ].join(' ');
      return (
        ab.name.toLowerCase().includes(q) ||
        (ab.icao || '').toLowerCase().includes(q) ||
        (ab.tacan || '').toLowerCase().includes(q) ||
        (ab.ils || '').toLowerCase().includes(q) ||
        (ab.theatre_name || '').toLowerCase().includes(q) ||
        (ab.runways || []).join(' ').toLowerCase().includes(q) ||
        (ab.description || '').toLowerCase().includes(q) ||
        freqStr.toLowerCase().includes(q)
      );
    });
  }, [items, search, theatreFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, theatreFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const openCreateModal = () => {
    setEditing(null);
    setFormError(null);
    setShowDcsFreqsInModal(false);
    setName('');
    setIcao('');
    setTheatreId(theatres[0] ? String(theatres[0].id) : '');
    setTacan('');
    setElevation('');
    setIls('');
    setLat('');
    setLng('');
    setRunwaysText('');
    setDescription('');
    setCustomFrequencies([]);
    setImagePreview(null);
    setImageDataUrl(null);
    setRemoveImage(false);
    setIsModalOpen(true);
  };

  const openEditModal = (airbase: AdminAirbase) => {
    setEditing(airbase);
    setFormError(null);
    setShowDcsFreqsInModal(false);
    setName(airbase.name || '');
    setIcao(airbase.icao || '');
    setTheatreId(String(airbase.theatre_id || ''));
    setTacan(airbase.tacan || '');
    setElevation(
      airbase.elevation !== null && airbase.elevation !== undefined ? String(airbase.elevation) : ''
    );
    setIls(airbase.ils || '');
    setLat(airbase.lat !== null && airbase.lat !== undefined ? String(airbase.lat) : '');
    setLng(airbase.lng !== null && airbase.lng !== undefined ? String(airbase.lng) : '');
    setRunwaysText((airbase.runways || []).join(', '));
    setDescription(airbase.description || '');
    setCustomFrequencies(
      (airbase.custom_frequencies || []).map((f) => ({
        name: f.name || '',
        frequency: f.frequency || '',
        modulation: f.modulation || 'AM',
        band: f.band || 'VHF',
        notes: f.notes || '',
      }))
    );
    setImagePreview(normalizePortalCdnUrl(airbase.airbase_image_url, portalBaseUrl) || null);
    setImageDataUrl(null);
    setRemoveImage(false);
    setIsModalOpen(true);
  };

  const handleImageFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setImageDataUrl(reader.result);
        setImagePreview(reader.result);
        setRemoveImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const addFrequencyRow = () => {
    setCustomFrequencies((prev) => [
      ...prev,
      { name: 'Tower', frequency: '', modulation: 'AM', band: 'VHF', notes: '' },
    ]);
  };

  const updateFrequencyRow = (
    index: number,
    patch: Partial<AdminAirbaseFrequency>
  ) => {
    setCustomFrequencies((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  };

  const removeFrequencyRow = (index: number) => {
    setCustomFrequencies((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!name.trim()) {
      setFormError('Airbase name is required.');
      return;
    }
    if (!theatreId) {
      setFormError('Please select a theatre.');
      return;
    }

    const runways = runwaysText
      .split(',')
      .map((r) => r.trim())
      .filter(Boolean);

    const payload: Record<string, unknown> = {
      name: name.trim(),
      icao: icao.trim() || null,
      theatre_id: Number(theatreId),
      tacan: tacan.trim() || null,
      elevation: elevation.trim() === '' ? null : Number(elevation),
      ils: ils.trim() || null,
      lat: lat.trim() === '' ? null : Number(lat),
      lng: lng.trim() === '' ? null : Number(lng),
      description: description.trim() || null,
      runways,
      custom_frequencies: customFrequencies
        .filter((f) => f.name.trim() !== '' && f.frequency.trim() !== '')
        .map((f) => ({
          name: f.name.trim(),
          frequency: f.frequency.trim(),
          modulation: (f.modulation || 'AM').toUpperCase(),
          band: (f.band || 'VHF').toUpperCase(),
          notes: (f.notes || '').trim() || null,
        })),
      remove_airbase_image: removeImage,
    };

    if (imageDataUrl) {
      payload.airbase_image_data_url = imageDataUrl;
    }

    setIsSaving(true);
    try {
      if (editing) {
        await updateAdminRecord<AdminAirbase>(
          portalBaseUrl,
          'airbases',
          editing.id,
          payload,
          authToken
        );
        setFeedback(`Updated airbase "${name.trim()}".`);
      } else {
        await createAdminRecord<AdminAirbase>(portalBaseUrl, 'airbases', payload, authToken);
        setFeedback(`Created airbase "${name.trim()}".`);
      }
      setIsModalOpen(false);
      await loadAirbases(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save airbase.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (airbase: AdminAirbase) => {
    if (!window.confirm(`Delete "${airbase.name}"? This action cannot be undone.`)) {
      return;
    }
    setError(null);
    setFeedback(null);
    try {
      await deleteAdminRecord(portalBaseUrl, 'airbases', airbase.id, authToken);
      setFeedback(`Deleted airbase "${airbase.name}".`);
      await loadAirbases(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete airbase.');
    }
  };

  const parsedRunwaysPreview = runwaysText
    .split(',')
    .map((r) => r.trim())
    .filter(Boolean);

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 rounded-2xl border border-stone-800 bg-stone-900/75 px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, ICAO, TACAN, ILS, runway, freq..."
              className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
            />
          </div>

          <select
            value={theatreFilter}
            onChange={(e) => setTheatreFilter(e.target.value)}
            className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/50"
          >
            <option value="all">All Theatres ({items.length})</option>
            {theatres.map((t) => (
              <option key={t.id} value={String(t.id)}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-stone-400 tabular-nums mr-1">
            {filtered.length} of {items.length} airbases
          </span>
          <button
            type="button"
            onClick={openCreateModal}
            className="h-9 px-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" weight="bold" />
            <span>New Airbase</span>
          </button>
          <button
            type="button"
            onClick={() => void loadAirbases(true)}
            disabled={isRefreshing}
            className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <ArrowsClockwise
              className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3 rounded-2xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
          {error}
        </div>
      )}

      {/* List */}
      <div className="rounded-2xl border border-stone-800 bg-stone-900/80 overflow-hidden divide-y divide-stone-800/80">
        {isLoading ? (
          <div className="p-10 text-center text-stone-400 text-xs flex flex-col items-center gap-2">
            <CircleNotch className="w-6 h-6 text-amber-400 animate-spin" />
            <span>Loading airbases...</span>
          </div>
        ) : visible.length === 0 ? (
          <div className="p-10 text-center text-xs text-stone-400">
            No airbase records found.
          </div>
        ) : (
          visible.map((ab) => {
            const coords = formatCoordinate(ab.lat, ab.lng);
            const thumbUrl = normalizePortalCdnUrl(ab.airbase_image_url, portalBaseUrl);
            const customFreqs = ab.custom_frequencies || [];
            const dcsFreqs = ab.frequencies || [];

            return (
              <div
                key={ab.id}
                className="p-4 hover:bg-stone-800/35 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {thumbUrl ? (
                    <img
                      src={thumbUrl}
                      alt={ab.name}
                      className="w-16 h-16 rounded-xl object-cover bg-stone-950 border border-stone-800 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-xl bg-stone-950 border border-stone-800 text-stone-600 flex items-center justify-center shrink-0">
                      <AirplaneTakeoff className="w-7 h-7" weight="duotone" />
                    </div>
                  )}

                  <div className="min-w-0 space-y-2 flex-1">
                    {/* Header line */}
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-stone-100">{ab.name}</span>
                      {ab.icao && (
                        <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300 text-[11px] font-mono font-bold">
                          {ab.icao}
                        </span>
                      )}
                      {ab.theatre_name && (
                        <span className="px-2 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-300 text-[11px]">
                          {ab.theatre_name}
                        </span>
                      )}
                      {typeof ab.procedures_count === 'number' && ab.procedures_count > 0 && (
                        <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300 text-[11px] tabular-nums">
                          {ab.procedures_count} proc{ab.procedures_count === 1 ? '' : 's'}
                        </span>
                      )}
                      {typeof ab.charts_count === 'number' && ab.charts_count > 0 && (
                        <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300 text-[11px] tabular-nums">
                          {ab.charts_count} chart{ab.charts_count === 1 ? '' : 's'}
                        </span>
                      )}
                    </div>

                    {/* Location & Nav Aids */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-stone-400">
                      {coords && (
                        <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                          <MapPin className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                          {coords}
                        </span>
                      )}
                      {ab.elevation !== null && ab.elevation !== undefined && (
                        <span className="tabular-nums">
                          Elev: <span className="text-stone-200 font-medium">{ab.elevation.toLocaleString()} ft</span>
                        </span>
                      )}
                      {ab.tacan && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono text-[11px] font-semibold">
                          <Compass className="w-3 h-3" />
                          TACAN {ab.tacan}
                        </span>
                      )}
                      {ab.ils && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] font-semibold">
                          <Broadcast className="w-3 h-3" />
                          ILS {ab.ils}
                        </span>
                      )}
                    </div>

                    {/* Runways */}
                    {ab.runways && ab.runways.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 mr-1">
                          RWY
                        </span>
                        {ab.runways.map((rwy, idx) => (
                          <span
                            key={`${rwy}-${idx}`}
                            className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-200 text-[11px] font-mono"
                          >
                            {rwy}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Frequencies */}
                    {(customFreqs.length > 0 || dcsFreqs.length > 0) && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Radio className="w-3.5 h-3.5 text-stone-500 shrink-0 mr-0.5" />
                        {customFreqs.map((f, idx) => (
                          <span
                            key={`custom-${idx}`}
                            title={f.notes || undefined}
                            className={`px-2 py-0.5 rounded border text-[11px] font-mono ${getFrequencyBadgeClass(
                              f.name
                            )}`}
                          >
                            {f.name}: {f.frequency} {f.modulation}
                            {f.notes ? ` (${f.notes})` : ''}
                          </span>
                        ))}
                        {dcsFreqs.length > 0 && (
                          <span
                            title={dcsFreqs.map((d) => `${d.frequency} MHz ${d.modulation}`).join(', ')}
                            className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-400 text-[11px] font-mono"
                          >
                            DCS: {dcsFreqs.map((d) => `${d.frequency} ${d.modulation}`).join(' / ')}
                          </span>
                        )}
                      </div>
                    )}

                    {ab.description && (
                      <p className="text-xs text-stone-400 line-clamp-2">{ab.description}</p>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(ab)}
                    className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <PencilSimple className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(ab)}
                    className="h-8 px-2.5 rounded-lg bg-stone-950 hover:bg-red-500/20 border border-stone-800 hover:border-red-500/40 text-stone-400 hover:text-red-300 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-stone-400 px-1">
          <span className="tabular-nums">
            Page {safePage} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
            >
              <CaretLeft className="w-3.5 h-3.5" />
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="h-8 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-300 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
            >
              Next
              <CaretRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Create / Edit Modal */}
      <FloatingModalWindow
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editing ? `Edit Airbase — ${editing.name}` : 'New Airbase'}
        defaultWidth={820}
        onSubmit={(e) => void handleSave(e)}
      >
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
          {formError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-200">
              {formError}
            </div>
          )}

          {/* Identity */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                placeholder="e.g. Andersen AFB"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                ICAO Code
              </label>
              <input
                type="text"
                value={icao}
                onChange={(e) => setIcao(e.target.value.toUpperCase())}
                maxLength={10}
                placeholder="e.g. PGUA"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Theatre *
              </label>
              <select
                value={theatreId}
                onChange={(e) => setTheatreId(e.target.value)}
                required
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
              >
                <option value="">Select theatre...</option>
                {theatres.map((t) => (
                  <option key={t.id} value={String(t.id)}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                TACAN Channel
              </label>
              <input
                type="text"
                value={tacan}
                onChange={(e) => setTacan(e.target.value)}
                maxLength={20}
                placeholder="e.g. 67X"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                ILS
              </label>
              <input
                type="text"
                value={ils}
                onChange={(e) => setIls(e.target.value)}
                maxLength={50}
                placeholder="e.g. 108.90 / 314°"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          {/* Location */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Latitude
              </label>
              <input
                type="number"
                step="any"
                value={lat}
                onChange={(e) => setLat(e.target.value)}
                placeholder="e.g. 13.58395"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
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
                placeholder="e.g. 144.92449"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Elevation (ft)
              </label>
              <input
                type="number"
                value={elevation}
                onChange={(e) => setElevation(e.target.value)}
                placeholder="e.g. 627"
                className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
              />
            </div>
          </div>

          {/* Runways */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Runways (comma-separated)
            </label>
            <input
              type="text"
              value={runwaysText}
              onChange={(e) => setRunwaysText(e.target.value)}
              placeholder="e.g. 06L/24R, 06R/24L"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100 focus:outline-none focus:border-amber-500/50"
            />
            {parsedRunwaysPreview.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-2">
                {parsedRunwaysPreview.map((rwy, idx) => (
                  <span
                    key={`${rwy}-${idx}`}
                    className="px-2 py-0.5 rounded bg-stone-900 border border-stone-700 text-stone-300 text-[11px] font-mono"
                  >
                    {rwy}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Description */}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Description
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Operational notes, parking capacity, hazards..."
              className="w-full p-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/50"
            />
          </div>

          {/* Airfield Diagram / Image */}
          <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-200">
                <ImageIcon className="w-4 h-4 text-amber-400" />
                <span>Airfield Diagram / Image</span>
              </div>
              <div className="flex items-center gap-2">
                <label className="h-8 px-3 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-stone-200 inline-flex items-center gap-1.5 cursor-pointer">
                  <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleImageFileChange}
                    className="hidden"
                  />
                </label>
                {imagePreview && (
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview(null);
                      setImageDataUrl(null);
                      setRemoveImage(true);
                    }}
                    className="h-8 px-2.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-xs text-red-300 cursor-pointer"
                  >
                    Remove
                  </button>
                )}
              </div>
            </div>
            {imagePreview && (
              <img
                src={imagePreview}
                alt="Airfield diagram preview"
                className="max-h-40 rounded-lg border border-stone-800 object-contain bg-stone-950"
              />
            )}
          </div>

          {/* Radio Frequencies */}
          <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-stone-200">
                <Radio className="w-4 h-4 text-amber-400" />
                <span>Radio Frequencies</span>
              </div>
              <button
                type="button"
                onClick={addFrequencyRow}
                className="h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Frequency</span>
              </button>
            </div>

            {editing && editing.frequencies && editing.frequencies.length > 0 && (
              <div className="rounded-lg border border-stone-800 bg-stone-900/70 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowDcsFreqsInModal((prev) => !prev)}
                  className="w-full px-3 py-2 flex items-center justify-between text-[11px] text-stone-400 hover:text-stone-200 cursor-pointer"
                >
                  <span>
                    DCS Synced Frequencies ({editing.frequencies.length})
                  </span>
                  {showDcsFreqsInModal ? (
                    <CaretUp className="w-3.5 h-3.5" />
                  ) : (
                    <CaretDown className="w-3.5 h-3.5" />
                  )}
                </button>
                {showDcsFreqsInModal && (
                  <div className="px-3 pb-2.5 flex flex-wrap gap-1.5">
                    {editing.frequencies.map((d, idx) => (
                      <span
                        key={`dcs-modal-${idx}`}
                        className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-stone-300 text-[11px] font-mono"
                      >
                        {d.frequency} MHz {d.modulation}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {customFrequencies.length === 0 ? (
              <p className="text-xs text-stone-500">
                No custom frequencies configured. Custom frequencies persist across DCS server syncs.
              </p>
            ) : (
              <div className="space-y-2">
                {customFrequencies.map((freq, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-12 gap-2 items-center p-2 rounded-lg bg-stone-900/80 border border-stone-800"
                  >
                    <input
                      type="text"
                      list="airbase-freq-roles"
                      value={freq.name}
                      onChange={(e) => updateFrequencyRow(idx, { name: e.target.value })}
                      placeholder="Role"
                      className="col-span-3 h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                    <input
                      type="text"
                      value={freq.frequency}
                      onChange={(e) => updateFrequencyRow(idx, { frequency: e.target.value })}
                      placeholder="134.000"
                      className="col-span-2 h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100"
                    />
                    <select
                      value={freq.modulation}
                      onChange={(e) => updateFrequencyRow(idx, { modulation: e.target.value })}
                      className="col-span-2 h-8 px-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      {modulations.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                    <select
                      value={freq.band}
                      onChange={(e) => updateFrequencyRow(idx, { band: e.target.value })}
                      className="col-span-2 h-8 px-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    >
                      {bands.map((b) => (
                        <option key={b} value={b}>
                          {b}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={freq.notes || ''}
                      onChange={(e) => updateFrequencyRow(idx, { notes: e.target.value })}
                      placeholder="Notes"
                      className="col-span-2 h-8 px-2 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                    />
                    <button
                      type="button"
                      onClick={() => removeFrequencyRow(idx)}
                      className="col-span-1 h-8 rounded-lg hover:bg-red-500/20 text-stone-500 hover:text-red-300 flex items-center justify-center cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
                <datalist id="airbase-freq-roles">
                  {FREQUENCY_ROLES.map((role) => (
                    <option key={role} value={role} />
                  ))}
                </datalist>
              </div>
            )}
          </div>

        </div>

        <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-stone-800 bg-stone-950/60">
          <button
            type="button"
            onClick={() => setIsModalOpen(false)}
            className="h-9 px-4 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-xs text-stone-300 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
            <span>{editing ? 'Save Changes' : 'Create Airbase'}</span>
          </button>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
