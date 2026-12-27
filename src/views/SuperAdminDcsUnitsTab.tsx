import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  CaretLeft,
  CaretRight,
  CheckCircle,
  CircleNotch,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  Trash,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { normalizeCompanionBaseUrl } from '../services/flightPlanService';
import { sendPortalApiRequest } from '../services/tauriBridge';
import {
  INTEL_AFFILIATION_OPTIONS,
  INTEL_CATEGORY_OPTIONS,
} from './campaigns/components/intelBadges';

interface DcsUnitRow {
  id: number;
  dcs_type: string;
  display_name: string;
  category: string;
  default_affiliation: string;
  sam_system_id: number | null;
  sam_system_name: string | null;
  max_range_nm: number | null;
  source: string;
  is_verified: boolean;
  observations_count: number;
}

interface SamSystemOption {
  id: number;
  label: string;
  max_range_nm: number | null;
}

interface SuperAdminDcsUnitsTabProps {
  portalBaseUrl: string;
  authToken?: string;
}

const PAGE_SIZE = 20;

export const SuperAdminDcsUnitsTab: React.FC<SuperAdminDcsUnitsTabProps> = ({
  portalBaseUrl,
  authToken,
}) => {
  const base = normalizeCompanionBaseUrl(portalBaseUrl);
  const [items, setItems] = useState<DcsUnitRow[]>([]);
  const [samSystems, setSamSystems] = useState<SamSystemOption[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const [editing, setEditing] = useState<DcsUnitRow | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [dcsType, setDcsType] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [category, setCategory] = useState('ground');
  const [affiliation, setAffiliation] = useState('hostile');
  const [samSystemId, setSamSystemId] = useState('');
  const [isVerified, setIsVerified] = useState(true);
  const [applyToObs, setApplyToObs] = useState(true);

  const loadUnits = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await sendPortalApiRequest<{
        success: boolean;
        items: DcsUnitRow[];
        options?: { sam_systems?: SamSystemOption[] };
      }>(`${base}/admin/dcs-units`, 'GET', undefined, authToken);
      setItems(res.items || []);
      setSamSystems(res.options?.sam_systems || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load DCS units.');
    } finally {
      setIsLoading(false);
    }
  }, [base, authToken]);

  useEffect(() => {
    void loadUnits();
  }, [loadUnits]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((u) => {
      if (filter === 'unverified' && u.is_verified) return false;
      if (filter !== 'all' && filter !== 'unverified' && u.category !== filter) return false;
      if (!q) return true;
      return (
        u.dcs_type.toLowerCase().includes(q) ||
        u.display_name.toLowerCase().includes(q) ||
        (u.sam_system_name || '').toLowerCase().includes(q)
      );
    });
  }, [items, search, filter]);

  useEffect(() => {
    setPage(1);
  }, [search, filter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visible = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const unverifiedCount = useMemo(
    () => items.filter((u) => !u.is_verified).length,
    [items]
  );

  const openCreate = () => {
    setEditing(null);
    setDcsType('');
    setDisplayName('');
    setCategory('ground');
    setAffiliation('hostile');
    setSamSystemId('');
    setIsVerified(true);
    setApplyToObs(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEdit = (row: DcsUnitRow) => {
    setEditing(row);
    setDcsType(row.dcs_type);
    setDisplayName(row.display_name);
    setCategory(row.category);
    setAffiliation(row.default_affiliation);
    setSamSystemId(row.sam_system_id ? String(row.sam_system_id) : '');
    setIsVerified(row.is_verified);
    setApplyToObs(true);
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setFormError(null);
    setFeedback(null);
    const payload = {
      dcs_type: dcsType.trim(),
      display_name: displayName.trim(),
      category,
      default_affiliation: affiliation,
      sam_system_id: samSystemId ? Number(samSystemId) : null,
      is_verified: isVerified,
      ...(editing ? { apply_to_observations: applyToObs } : {}),
    };

    try {
      if (editing) {
        const res = await sendPortalApiRequest<{
          success: boolean;
          updated_observations?: number;
        }>(`${base}/admin/dcs-units/${editing.id}`, 'PUT', payload, authToken);
        setFeedback(
          `Updated "${payload.display_name}"` +
            (res.updated_observations
              ? ` and updated ${res.updated_observations} existing ORBAT observation(s).`
              : '.')
        );
      } else {
        await sendPortalApiRequest(`${base}/admin/dcs-units`, 'POST', payload, authToken);
        setFeedback(`Added DCS unit "${payload.display_name}".`);
      }
      setIsModalOpen(false);
      await loadUnits();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save DCS unit.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (row: DcsUnitRow) => {
    if (!window.confirm(`Delete DCS unit "${row.display_name}" (${row.dcs_type})?`)) return;
    try {
      await sendPortalApiRequest(`${base}/admin/dcs-units/${row.id}`, 'DELETE', undefined, authToken);
      setFeedback(`Deleted "${row.display_name}".`);
      await loadUnits();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete DCS unit.');
    }
  };

  return (
    <div className="space-y-4">
      {feedback && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="relative flex-1 max-w-sm">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search DCS type, display name, SAM..."
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500"
            />
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadUnits()}
              className="h-9 px-3 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-200 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="h-9 px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              <span>Add DCS Unit</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: `All (${items.length})` },
            { id: 'unverified', label: `Unverified (${unverifiedCount})` },
            ...INTEL_CATEGORY_OPTIONS.map((c) => ({ id: c.value, label: c.shortLabel })),
          ].map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setFilter(pill.id)}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                filter === pill.id
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-stone-950/70 text-[10px] uppercase tracking-wider text-stone-500">
              <tr>
                <th className="text-left px-4 py-2.5 font-semibold">Display Name</th>
                <th className="text-left px-3 py-2.5 font-semibold">DCS Type</th>
                <th className="text-left px-3 py-2.5 font-semibold">Domain</th>
                <th className="text-left px-3 py-2.5 font-semibold">SAM Ring</th>
                <th className="text-right px-3 py-2.5 font-semibold">Obs</th>
                <th className="text-left px-3 py-2.5 font-semibold">Status</th>
                <th className="text-right px-4 py-2.5 font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-800/70">
              {visible.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-stone-500">
                    {isLoading ? 'Loading DCS units...' : 'No DCS units match your filter.'}
                  </td>
                </tr>
              ) : (
                visible.map((u) => (
                  <tr key={u.id} className="hover:bg-stone-800/40">
                    <td className="px-4 py-2 font-semibold text-stone-100">{u.display_name}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-stone-400">{u.dcs_type}</td>
                    <td className="px-3 py-2 text-stone-300">
                      {INTEL_CATEGORY_OPTIONS.find((c) => c.value === u.category)?.shortLabel ||
                        u.category}
                    </td>
                    <td className="px-3 py-2 text-stone-300">
                      {u.sam_system_name ? (
                        <span className="text-amber-300">
                          {u.sam_system_name}
                          {u.max_range_nm ? ` (${u.max_range_nm} NM)` : ''}
                        </span>
                      ) : (
                        <span className="text-stone-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-stone-400">
                      {u.observations_count}
                    </td>
                    <td className="px-3 py-2">
                      {u.is_verified ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                          Verified
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-semibold">
                          Auto ({u.source})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEdit(u)}
                        className="p-1.5 rounded-lg text-stone-300 hover:bg-stone-800 cursor-pointer"
                        title="Edit DCS unit"
                      >
                        <PencilSimple className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(u)}
                        className="p-1.5 rounded-lg text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                        title="Delete DCS unit"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-4 py-2 border-t border-stone-800 bg-stone-950/50 flex items-center justify-between text-[11px] text-stone-400">
            <span className="tabular-nums">
              Showing {(safePage - 1) * PAGE_SIZE + 1}–
              {Math.min(safePage * PAGE_SIZE, filtered.length)} of {filtered.length}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-7 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <CaretLeft className="w-3 h-3" />
                <span>Prev</span>
              </button>
              <span className="px-2 tabular-nums">
                {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-7 px-2 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <span>Next</span>
                <CaretRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}
      </div>

      <FloatingModalWindow
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        onSubmit={handleSave}
        closeDisabled={isSaving}
        defaultWidth={560}
        defaultHeight={500}
        minWidth={420}
        minHeight={360}
        title={editing ? `Edit DCS Unit — ${editing.dcs_type}` : 'Add DCS Unit'}
        subtitle="Fix display names, domains, and SAM threat ring links"
      >
        <div className="p-5 space-y-3 overflow-y-auto flex-1">
          {formError && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">
              {formError}
            </div>
          )}
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              Display Name *
            </label>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g. HY-2 Silkworm Launcher"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              DCS Entity Type *
            </label>
            <input
              required
              value={dcsType}
              onChange={(e) => setDcsType(e.target.value)}
              placeholder="e.g. hy_launcher"
              className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-mono text-stone-100"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Domain / Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
              >
                {INTEL_CATEGORY_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
                Default Side
              </label>
              <select
                value={affiliation}
                onChange={(e) => setAffiliation(e.target.value)}
                className="w-full h-9 px-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
              >
                {INTEL_AFFILIATION_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-1">
              SAM Threat Ring Template (Optional)
            </label>
            <select
              value={samSystemId}
              onChange={(e) => setSamSystemId(e.target.value)}
              className="w-full h-9 px-2.5 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100"
            >
              <option value="">None (no engagement ring)</option>
              {samSystems.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                  {s.max_range_nm ? ` (${s.max_range_nm} NM)` : ''}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-xs text-stone-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isVerified}
              onChange={(e) => setIsVerified(e.target.checked)}
              className="rounded accent-emerald-500"
            />
            <span>Mark as verified</span>
          </label>
          {editing && (
            <label className="flex items-center gap-2 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={applyToObs}
                onChange={(e) => setApplyToObs(e.target.checked)}
                className="rounded accent-amber-500"
              />
              <span>
                Update all {editing.observations_count} existing ORBAT observation(s) with this name
                &amp; domain
              </span>
            </label>
          )}
          <div className="pt-3 border-t border-stone-800 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="h-9 px-4 rounded-xl bg-stone-800 text-stone-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="h-9 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
              <span>{editing ? 'Save Changes' : 'Create Unit'}</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
