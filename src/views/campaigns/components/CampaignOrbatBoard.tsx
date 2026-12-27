import React, { useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  CaretLeft,
  CaretRight,
  CircleNotch,
  Crosshair,
  MagnifyingGlass,
  ShieldWarning,
  Target,
  WarningCircle,
} from '@phosphor-icons/react';
import { CampaignOrbatSummary, CampaignOrbatUnitGroup } from '../../../types';
import {
  getFreshnessBadgeMeta,
  getFreshnessFadeClass,
  INTEL_CATEGORY_OPTIONS,
} from './intelBadges';

interface CampaignOrbatBoardProps {
  orbat: CampaignOrbatSummary | null;
  isLoading: boolean;
  error: string | null;
  onRefresh: () => void;
}

const DOMAIN_META: Record<string, string> = Object.fromEntries(
  INTEL_CATEGORY_OPTIONS.map((o) => [o.value, o.label])
);

const DOMAIN_SHORT_META: Record<string, string> = Object.fromEntries(
  INTEL_CATEGORY_OPTIONS.map((o) => [o.value, o.shortLabel])
);

const DEFAULT_TABLE_PAGE_SIZE = 10;

interface UnitTableProps {
  title: string;
  rows: CampaignOrbatUnitGroup[];
  isFriendly?: boolean;
  searchable?: boolean;
  paginate?: boolean;
}

const UnitTable: React.FC<UnitTableProps> = ({
  title,
  rows,
  isFriendly = false,
  searchable = false,
  paginate = false,
}) => {
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<string>('all');
  const [page, setPage] = useState(1);

  const availableDomains = useMemo(() => {
    const seen = new Set<string>();
    rows.forEach((u) => seen.add(u.category));
    return INTEL_CATEGORY_OPTIONS.filter((o) => seen.has(o.value));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((u) => {
      if (domainFilter !== 'all' && u.category !== domainFilter) return false;
      if (!q) return true;
      return (
        u.unitName.toLowerCase().includes(q) ||
        (u.dcsEntity || '').toLowerCase().includes(q) ||
        (u.lastSector || '').toLowerCase().includes(q) ||
        (DOMAIN_META[u.category] || u.category).toLowerCase().includes(q)
      );
    });
  }, [rows, search, domainFilter]);

  useEffect(() => {
    setPage(1);
  }, [search, domainFilter, rows.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / DEFAULT_TABLE_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows =
    paginate && filtered.length > DEFAULT_TABLE_PAGE_SIZE
      ? filtered.slice(
          (safePage - 1) * DEFAULT_TABLE_PAGE_SIZE,
          safePage * DEFAULT_TABLE_PAGE_SIZE
        )
      : filtered;

  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-stone-800 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-stone-200">{title}</h3>
            <span className="text-[11px] text-stone-400 tabular-nums">
              {filtered.length}
              {filtered.length !== rows.length ? ` / ${rows.length}` : ''} unit type
              {filtered.length === 1 ? '' : 's'}
            </span>
          </div>
          {(searchable || rows.length > DEFAULT_TABLE_PAGE_SIZE) && (
            <div className="relative w-full sm:w-56">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search unit, type, sector..."
                className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500/50"
              />
            </div>
          )}
        </div>
        {availableDomains.length > 1 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDomainFilter('all')}
              className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                domainFilter === 'all'
                  ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              All
            </button>
            {availableDomains.map((d) => (
              <button
                key={d.value}
                type="button"
                onClick={() => setDomainFilter(d.value)}
                className={`px-2 py-0.5 rounded-md border text-[10px] font-semibold cursor-pointer transition-colors ${
                  domainFilter === d.value
                    ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                {DOMAIN_SHORT_META[d.value] || d.shortLabel}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-950/70 text-[10px] uppercase tracking-wider text-stone-500">
            <tr>
              <th className="text-left px-4 py-2 font-semibold">Unit / Type</th>
              <th className="text-left px-3 py-2 font-semibold">Domain</th>
              {!isFriendly && <th className="text-right px-3 py-2 font-semibold text-sky-400">Active</th>}
              <th className="text-right px-3 py-2 font-semibold text-amber-400">Damaged</th>
              <th className="text-right px-3 py-2 font-semibold text-rose-400">
                {isFriendly ? 'Lost' : 'Destroyed'}
              </th>
              <th className="text-right px-4 py-2 font-semibold">Freshness</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-800/70">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={isFriendly ? 5 : 6} className="px-4 py-5 text-center text-stone-500">
                  No units match &ldquo;{search}&rdquo;.
                </td>
              </tr>
            ) : (
              visibleRows.map((u) => {
                const freshness = getFreshnessBadgeMeta(u.freshnessTier, u.ageDays);
                const fadeCls = getFreshnessFadeClass(u.freshnessTier);
                return (
                  <tr
                    key={`${u.category}-${u.unitName}`}
                    className={`hover:bg-stone-800/40 transition-opacity ${fadeCls}`}
                  >
                    <td className="px-4 py-2">
                      <div className="font-semibold text-stone-100">{u.unitName}</div>
                      {u.dcsEntity && u.dcsEntity !== u.unitName && (
                        <div className="text-[10px] text-stone-500 font-mono">{u.dcsEntity}</div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-stone-400">
                      {DOMAIN_META[u.category] || u.category}
                    </td>
                    {!isFriendly && (
                      <td className="px-3 py-2 text-right font-semibold tabular-nums text-sky-300">
                        {u.observed + u.engaged + u.relocated || '—'}
                      </td>
                    )}
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-amber-300">
                      {u.damaged || '—'}
                    </td>
                    <td className="px-3 py-2 text-right font-bold tabular-nums text-rose-300">
                      {u.destroyed || '—'}
                    </td>
                    <td className="px-4 py-2 text-right">
                      {freshness ? (
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold whitespace-nowrap ${freshness.cls}`}
                        >
                          {freshness.label}
                        </span>
                      ) : (
                        <span className="text-[10px] text-stone-500">Permanent</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      {paginate && totalPages > 1 && (
        <div className="px-4 py-2 border-t border-stone-800 bg-stone-950/50 flex items-center justify-between text-[11px] text-stone-400">
          <span className="tabular-nums">
            Showing {(safePage - 1) * DEFAULT_TABLE_PAGE_SIZE + 1}–
            {Math.min(safePage * DEFAULT_TABLE_PAGE_SIZE, filtered.length)} of {filtered.length}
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
            <span className="px-2 tabular-nums text-stone-300">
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
  );
};

interface MunitionRow {
  weaponName: string;
  shots: number;
  hits: number;
  kills: number;
  hitRate?: number | null;
  pkRate?: number | null;
}

const MunitionsTable: React.FC<{ rows: MunitionRow[] }> = ({ rows }) => {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((m) => m.weaponName.toLowerCase().includes(q));
  }, [rows, search]);

  useEffect(() => {
    setPage(1);
  }, [search, rows.length]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / DEFAULT_TABLE_PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const visibleRows = filtered.slice(
    (safePage - 1) * DEFAULT_TABLE_PAGE_SIZE,
    safePage * DEFAULT_TABLE_PAGE_SIZE
  );

  if (rows.length === 0) return null;

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/90 overflow-hidden">
      <div className="px-4 py-2.5 border-b border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-stone-200">
            Friendly Munitions Expended &amp; Effectiveness
          </h3>
          <span className="text-[11px] text-stone-400 tabular-nums">
            {filtered.length}
            {filtered.length !== rows.length ? ` / ${rows.length}` : ''} weapon type
            {filtered.length === 1 ? '' : 's'}
          </span>
        </div>
        <div className="relative w-full sm:w-56">
          <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search weapon..."
            className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-emerald-500/50"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-stone-950/70 text-[10px] uppercase tracking-wider text-stone-500">
            <tr>
              <th className="text-left px-4 py-2 font-semibold">Weapon</th>
              <th className="text-right px-3 py-2 font-semibold">Shots</th>
              <th className="text-right px-3 py-2 font-semibold">Hits</th>
              <th className="text-right px-3 py-2 font-semibold">Kills</th>
              <th className="text-right px-3 py-2 font-semibold text-amber-300">Hit %</th>
              <th className="text-right px-4 py-2 font-semibold text-emerald-300">PK %</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-800/70">
            {visibleRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-5 text-center text-stone-500">
                  No weapons match &ldquo;{search}&rdquo;.
                </td>
              </tr>
            ) : (
              visibleRows.map((m) => (
                <tr key={m.weaponName} className="hover:bg-stone-800/40">
                  <td className="px-4 py-2 font-mono font-medium text-stone-100">
                    {m.weaponName}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-stone-200">{m.shots}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-stone-300">{m.hits}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-bold text-rose-300">
                    {m.kills}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-amber-300">
                    {m.hitRate !== null && m.hitRate !== undefined ? `${m.hitRate}%` : '—'}
                  </td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold text-emerald-300">
                    {m.pkRate !== null && m.pkRate !== undefined ? `${m.pkRate}%` : '—'}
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
            Showing {(safePage - 1) * DEFAULT_TABLE_PAGE_SIZE + 1}–
            {Math.min(safePage * DEFAULT_TABLE_PAGE_SIZE, filtered.length)} of {filtered.length}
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
            <span className="px-2 tabular-nums text-stone-300">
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
  );
};

export const CampaignOrbatBoard: React.FC<CampaignOrbatBoardProps> = ({
  orbat,
  isLoading,
  error,
  onRefresh,
}) => {
  if (isLoading && !orbat) {
    return (
      <div className="rounded-3xl border border-stone-800 bg-stone-900/90 p-10 flex items-center justify-center gap-2 text-xs text-stone-400">
        <CircleNotch className="w-4 h-4 animate-spin text-emerald-400" />
        <span>Aggregating Campaign ORBAT &amp; Attrition Ledger…</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4 flex items-center justify-between text-xs text-rose-200">
        <div className="flex items-center gap-2">
          <WarningCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="px-3 py-1 rounded-lg bg-stone-900 border border-stone-700 text-stone-200 cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!orbat) return null;

  const { summary, hostileUnits, friendlyLosses, munitionsExpended } = orbat;
  const airUnits = hostileUnits.filter((u) => u.category === 'air' || u.category === 'rotary');
  const iadsUnits = hostileUnits.filter((u) => u.category === 'air_defense');
  const groundUnits = hostileUnits.filter(
    (u) => !['air', 'rotary', 'air_defense'].includes(u.category)
  );

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="rounded-2xl border border-sky-500/25 bg-stone-900/90 p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-sky-400 font-semibold">
            <AirplaneTilt className="w-3.5 h-3.5" weight="duotone" />
            Active Hostile Air
          </div>
          <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
            {summary.activeHostileAir}
          </div>
        </div>
        <div className="rounded-2xl border border-amber-500/25 bg-stone-900/90 p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
            <ShieldWarning className="w-3.5 h-3.5" weight="duotone" />
            Active SAM / IADS
          </div>
          <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
            {summary.activeHostileIads}
          </div>
        </div>
        <div className="col-span-2 rounded-2xl border border-rose-500/25 bg-stone-900/90 p-3.5 flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-rose-400 font-semibold">
              <Crosshair className="w-3.5 h-3.5" weight="duotone" />
              Enemy Destroyed
            </div>
            <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
              {summary.confirmedEnemyKillsTotal}
            </div>
            <div className="text-[10px] text-stone-500 tabular-nums">
              Air {summary.confirmedEnemyKillsAir} · IADS {summary.confirmedEnemyKillsIads} · Gnd{' '}
              {summary.confirmedEnemyKillsGround}
            </div>
          </div>

          <div className="px-3 py-2 rounded-xl bg-stone-950/90 border border-stone-800 text-center shrink-0">
            <div className="text-[9px] uppercase tracking-wider text-stone-500 font-semibold">
              Loss Ratio
            </div>
            <div className="text-lg font-display font-bold text-amber-300 tabular-nums leading-tight mt-0.5">
              {summary.exchangeRatio !== null && summary.exchangeRatio !== undefined
                ? `${Math.round(summary.exchangeRatio)}:1`
                : summary.confirmedEnemyKillsTotal > 0
                  ? `${summary.confirmedEnemyKillsTotal}:0`
                  : '—'}
            </div>
            {summary.airExchangeRatio !== null && summary.airExchangeRatio !== undefined && (
              <div className="text-[10px] text-stone-400 tabular-nums mt-0.5">
                Air {Math.round(summary.airExchangeRatio)}:1
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 text-right">
            <div className="flex items-center justify-end gap-1.5 text-[10px] uppercase tracking-wider text-sky-300 font-semibold">
              Friendly Losses
              <WarningCircle className="w-3.5 h-3.5 text-rose-400" weight="duotone" />
            </div>
            <div className="text-2xl font-display font-bold text-rose-200 mt-1 tabular-nums">
              {summary.friendlyLossesTotal}
            </div>
            <div className="text-[10px] text-stone-500 tabular-nums">
              Airframes: {summary.friendlyLossesAir} · All-time
            </div>
          </div>
        </div>
        <div className="rounded-2xl border border-emerald-500/25 bg-stone-900/90 p-3.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
            <Target className="w-3.5 h-3.5" weight="duotone" />
            Munitions Fired
          </div>
          <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
            {summary.totalMunitionsFired}
          </div>
          <div className="text-[10px] text-stone-500 tabular-nums">
            Hits {summary.totalMunitionsHits} · Kills {summary.totalMunitionsKills}
          </div>
        </div>
      </div>

      {summary.staleHostileCount && summary.staleHostileCount > 0 ? (
        <div className="rounded-xl border border-orange-500/25 bg-orange-500/10 px-3.5 py-2 text-[11px] text-orange-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 text-orange-300" />
          <span>
            <strong>{summary.staleHostileCount}</strong> active hostile sighting
            {summary.staleHostileCount === 1 ? '' : 's'} are stale or faded and visually dimmed
            below. Re-task ISR before relying on their last known positions (air fades after 7d,
            ground/SAM after 14d, infrastructure after 30d).
          </span>
        </div>
      ) : null}

      {hostileUnits.length === 0 && friendlyLosses.length === 0 && munitionsExpended.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-stone-700 bg-stone-900/50 p-10 text-center text-xs text-stone-400">
          No structured observations or DCS telemetry recorded in this window yet. Submit an Intel
          Report or sync DCS telemetry inside a Sortie AAR to populate the live ORBAT board.
        </div>
      ) : (
        <div className="space-y-4">
          <UnitTable title="Air Order of Battle (Hostile Air & Rotary)" rows={airUnits} />
          <UnitTable title="IADS & Air Defense (SAM / AAA / EWR)" rows={iadsUnits} />
          <UnitTable
            title="Ground, Naval & Infrastructure"
            rows={groundUnits}
            searchable
            paginate
          />
          <UnitTable title="Own-Force Losses (Friendly Attrition)" rows={friendlyLosses} isFriendly />

          <MunitionsTable rows={munitionsExpended} />
        </div>
      )}
    </div>
  );
};
