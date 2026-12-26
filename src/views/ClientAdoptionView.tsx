import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Desktop,
  DownloadSimple,
  Globe,
  MagnifyingGlass,
  ShieldCheck,
  Users,
  Warning,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AdoptionDailyTrendPoint,
  AdoptionMemberRecord,
  CompanionAdoptionResponse,
  fetchCompanionAdoption,
} from '../services/superAdminService';

type WindowDays = 7 | 14 | 30 | 90;
type SegmentFilter = 'all' | 'windows_app' | 'desktop_only' | 'both' | 'web_only' | 'never';
type GroupFilter = 'all' | 'core' | 'community';
type SortOption =
  | 'last_seen'
  | 'last_login'
  | 'desktop_last_seen'
  | 'web_last_seen'
  | 'total_logins'
  | 'name';

const WINDOW_OPTIONS: WindowDays[] = [7, 14, 30, 90];
const PAGE_SIZE_OPTIONS = [25, 50, 100];

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths < 12) return `${diffMonths}mo ago`;
  return `${Math.floor(diffMonths / 12)}y ago`;
}

function formatExactTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never recorded';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never recorded';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[1]}/${parts[2]}`;
}

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function compareTimestampDesc(a: string | null | undefined, b: string | null | undefined): number {
  const ta = a ? Date.parse(a) : -1;
  const tb = b ? Date.parse(b) : -1;
  const va = Number.isNaN(ta) ? -1 : ta;
  const vb = Number.isNaN(tb) ? -1 : tb;
  return vb - va;
}

function normalizeVersionKey(version: string): number[] {
  const cleaned = version.trim().replace(/^v/i, '').split(/[+-]/)[0] || '';
  return cleaned.split('.').map((p) => {
    const n = parseInt(p, 10);
    return Number.isNaN(n) ? 0 : n;
  });
}

function isVersionOlder(current: string | null | undefined, latest: string | null | undefined): boolean {
  if (!latest) return false;
  if (!current || !current.trim()) return true;
  const a = normalizeVersionKey(current);
  const b = normalizeVersionKey(latest);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i += 1) {
    const da = a[i] ?? 0;
    const db = b[i] ?? 0;
    if (da < db) return true;
    if (da > db) return false;
  }
  const cleanA = current.trim().replace(/^v/i, '');
  const cleanB = latest.trim().replace(/^v/i, '');
  const preA = cleanA.includes('-') ? cleanA.slice(cleanA.indexOf('-') + 1) : '';
  const preB = cleanB.includes('-') ? cleanB.slice(cleanB.indexOf('-') + 1) : '';
  if (preA && !preB) return true;
  if (!preA && preB) return false;
  if (preA && preB && preA !== preB) return preA < preB;
  return false;
}

const SEGMENT_META: Record<
  AdoptionMemberRecord['usage_segment'],
  { label: string; badgeClass: string }
> = {
  desktop_only: {
    label: 'Desktop Only',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  },
  both: {
    label: 'Desktop & Web',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  },
  web_only: {
    label: 'Web Only',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  never: {
    label: 'Never Seen',
    badgeClass: 'bg-stone-800/80 text-stone-400 border-stone-700/80',
  },
};

export const ClientAdoptionView: React.FC<{ subNav?: React.ReactNode }> = ({ subNav }) => {
  const { settings, userSession, permissions } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const isAuthorized = Boolean(
    permissions?.is_super_admin || permissions?.views?.admin_adoption
  );

  const [days, setDays] = useState<WindowDays>(30);
  const [data, setData] = useState<CompanionAdoptionResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [hoveredDay, setHoveredDay] = useState<AdoptionDailyTrendPoint | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<SegmentFilter>('all');
  const [activeOnly, setActiveOnly] = useState(true);
  const [squadronFilter, setSquadronFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [sortBy, setSortBy] = useState<SortOption>('last_seen');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  const loadAdoption = useCallback(
    async (silent = false) => {
      if (!isAuthorized) {
        setIsLoading(false);
        return;
      }

      if (silent) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setErrorMsg(null);

      try {
        const res = await fetchCompanionAdoption(baseUrl, days, userSession?.accessToken);
        setData(res);
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load app adoption metrics.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, days, isAuthorized, userSession?.accessToken]
  );

  useEffect(() => {
    loadAdoption(false);
  }, [loadAdoption]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, segmentFilter, activeOnly, squadronFilter, groupFilter, sortBy, pageSize, days]);

  const squadronOptions = useMemo(() => {
    if (!data) return [];
    const set = new Set<string>();
    data.members.forEach((m) => m.squadrons.forEach((sq) => set.add(sq)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [data]);

  const filteredMembers = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();

    const list = data.members.filter((m) => {
      if (activeOnly && m.status !== 'active') return false;
      if (groupFilter !== 'all' && m.group !== groupFilter) return false;
      if (squadronFilter !== 'all' && !m.squadrons.includes(squadronFilter)) return false;

      if (segmentFilter === 'windows_app') {
        if (m.usage_segment !== 'desktop_only' && m.usage_segment !== 'both') return false;
      } else if (segmentFilter !== 'all' && m.usage_segment !== segmentFilter) {
        return false;
      }

      if (q) {
        const haystack = [
          m.name,
          m.discord_id || '',
          m.rank_abbr || '',
          m.rank_name || '',
          m.squadrons.join(' '),
          m.desktop?.app_version || '',
          m.web?.app_version || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });

    list.sort((a, b) => {
      switch (sortBy) {
        case 'last_login': {
          const cmp = compareTimestampDesc(a.last_login_at, b.last_login_at);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
        case 'desktop_last_seen': {
          const cmp = compareTimestampDesc(a.desktop?.last_seen_at, b.desktop?.last_seen_at);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
        case 'web_last_seen': {
          const cmp = compareTimestampDesc(a.web?.last_seen_at, b.web?.last_seen_at);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
        case 'total_logins': {
          if (b.total_logins !== a.total_logins) return b.total_logins - a.total_logins;
          return a.name.localeCompare(b.name);
        }
        case 'name':
          return a.name.localeCompare(b.name);
        case 'last_seen':
        default: {
          const cmp = compareTimestampDesc(a.last_seen_at, b.last_seen_at);
          return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
        }
      }
    });

    return list;
  }, [activeOnly, data, groupFilter, searchQuery, segmentFilter, sortBy, squadronFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredMembers.length / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const paginatedMembers = useMemo(
    () => filteredMembers.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filteredMembers, pageSize, safePage]
  );

  const handleExportCsv = () => {
    const headers = [
      'Name',
      'Discord ID',
      'Status',
      'Group',
      'Rank',
      'Squadrons',
      'Usage Segment',
      'Desktop Last Seen',
      'Desktop Last Login',
      'Desktop Version',
      'Desktop Logins',
      'Web Last Seen',
      'Web Last Login',
      'Web Logins',
      'Overall Last Login',
      'Total Logins',
    ];

    const rows = filteredMembers.map((m) => [
      m.name,
      m.discord_id || '',
      m.status || '',
      m.group || '',
      m.rank_abbr || m.rank_name || '',
      m.squadrons.join('; '),
      SEGMENT_META[m.usage_segment].label,
      m.desktop?.last_seen_at || '',
      m.desktop?.last_login_at || '',
      m.desktop?.app_version || '',
      m.desktop?.login_count ?? 0,
      m.web?.last_seen_at || '',
      m.web?.last_login_at || '',
      m.web?.login_count ?? 0,
      m.last_login_at || '',
      m.total_logins,
    ]);

    const csv = [headers, ...rows]
      .map((line) => line.map(escapeCsvCell).join(','))
      .join('\r\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `gtfo-app-adoption-${dateStamp}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (!isAuthorized) {
    return (
      <div className="space-y-6">
        <PageHeader
          breadcrumbs={[
            { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
            { label: 'App Adoption', icon: <Desktop className="w-3.5 h-3.5" /> },
          ]}
          title="App Adoption Analytics"
          subtitle="Super Admin clearance is required to view client adoption telemetry."
        />
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-6 flex items-start gap-3 text-amber-200">
          <Warning className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" weight="duotone" />
          <div className="text-sm">
            <p className="font-semibold text-amber-100">Access Restricted</p>
            <p className="mt-1 text-amber-200/80">
              Only Task Force Super Admins can access Windows Desktop vs. Web Portal adoption metrics.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const summary = data?.summary;
  const maxTrendValue = Math.max(
    1,
    ...(data?.daily_trend || []).map((pt) => Math.max(pt.desktop, pt.web, pt.total))
  );
  const totalForSegments = Math.max(1, summary?.total_members ?? 0);
  const activeDesktopEverCount = data
    ? data.members.filter((m) => m.status === 'active' && m.desktop !== null).length
    : 0;

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { label: 'App Adoption', icon: <Desktop className="w-3.5 h-3.5" /> },
        ]}
        title="App Adoption"
        subtitle="Track Windows Desktop Companion App adoption versus Web Portal usage across the roster."
        badges={
          summary?.latest_desktop_version ? (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
              <CheckCircle className="w-3.5 h-3.5" weight="duotone" />
              Latest Desktop: v{summary.latest_desktop_version.replace(/^v/i, '')}
            </span>
          ) : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl bg-stone-950 border border-stone-800 p-0.5">
              {WINDOW_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDays(opt)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    days === opt
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-stone-400 hover:text-stone-200 border border-transparent'
                  }`}
                >
                  {opt}d
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => loadAdoption(true)}
              disabled={isRefreshing || isLoading}
              className="h-9 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-stone-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!data || filteredMembers.length === 0}
              className="h-9 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <DownloadSimple className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        }
      />

      {subNav}

      {errorMsg && (
        <div className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 flex items-center gap-3 text-sm text-red-200">
          <Warning className="w-5 h-5 text-red-400 shrink-0" weight="duotone" />
          <span>{errorMsg}</span>
        </div>
      )}

      {isLoading && !data ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 py-16 flex flex-col items-center justify-center gap-3 text-stone-400 text-sm">
          <CircleNotch className="w-6 h-6 animate-spin text-amber-400" />
          <span>Loading adoption metrics...</span>
        </div>
      ) : data && summary ? (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-emerald-500/20 bg-stone-900/60 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  Windows Adoption
                </span>
                <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center">
                  <Desktop className="w-5 h-5 text-emerald-400" weight="duotone" />
                </div>
              </div>
              <div className="text-3xl font-bold text-stone-100 tabular-nums">
                {summary.desktop_adoption_rate.toFixed(1)}%
              </div>
              <p className="text-xs text-stone-400">
                {activeDesktopEverCount} / {summary.active_roster_members} active roster
                {' · '}
                {summary.desktop_ever_users} total ever
              </p>
            </div>

            <div className="rounded-2xl border border-sky-500/20 bg-stone-900/60 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  Windows App Active
                </span>
                <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/20 flex items-center justify-center">
                  <Users className="w-5 h-5 text-sky-400" weight="duotone" />
                </div>
              </div>
              <div className="text-3xl font-bold text-stone-100 tabular-nums">
                {summary.active_30d.desktop}
                <span className="text-sm font-normal text-stone-400 ml-1.5">30d</span>
              </div>
              <p className="text-xs text-stone-400 tabular-nums">
                {summary.active_24h.desktop} in 24h · {summary.active_7d.desktop} in 7d ·{' '}
                {summary.desktop_active_30d_rate.toFixed(1)}% active roster
              </p>
            </div>

            <div className="rounded-2xl border border-amber-500/20 bg-stone-900/60 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  Web Portal Active
                </span>
                <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center">
                  <Globe className="w-5 h-5 text-amber-400" weight="duotone" />
                </div>
              </div>
              <div className="text-3xl font-bold text-stone-100 tabular-nums">
                {summary.active_30d.web}
                <span className="text-sm font-normal text-stone-400 ml-1.5">30d</span>
              </div>
              <p className="text-xs text-stone-400 tabular-nums">
                {summary.active_24h.web} in 24h · {summary.active_7d.web} in 7d ·{' '}
                <span className="text-amber-300 font-medium">
                  {summary.web_only_ever_users} web-only
                </span>
              </p>
            </div>

            <div className="rounded-2xl border border-stone-700/70 bg-stone-900/60 p-5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-stone-400">
                  Version Health
                </span>
                <div className="w-9 h-9 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center">
                  <ShieldCheck className="w-5 h-5 text-stone-300" weight="duotone" />
                </div>
              </div>
              <div className="text-3xl font-bold text-stone-100 tabular-nums">
                {summary.latest_desktop_version
                  ? `v${summary.latest_desktop_version.replace(/^v/i, '')}`
                  : 'N/A'}
              </div>
              <p className="text-xs text-stone-400 tabular-nums">
                {summary.outdated_desktop_users > 0 ? (
                  <span className="text-amber-300 font-medium">
                    {summary.outdated_desktop_users} outdated or legacy
                  </span>
                ) : (
                  <span className="text-emerald-300">All tracked clients current</span>
                )}
                {summary.min_required_version
                  ? ` · Min v${summary.min_required_version.replace(/^v/i, '')}`
                  : ''}
              </p>
            </div>
          </div>

          {/* Visual Analytics Row */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Daily Active Users Chart */}
            <div className="lg:col-span-2 rounded-2xl border border-stone-800 bg-stone-900/60 p-5 flex flex-col">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <div>
                  <h2 className="text-sm font-semibold text-stone-100">
                    Daily Active Users (Last {days} Days)
                  </h2>
                  <p className="text-xs text-stone-400">
                    {hoveredDay
                      ? `${hoveredDay.date}: ${hoveredDay.desktop} Desktop · ${hoveredDay.web} Web · ${hoveredDay.both} Both (${hoveredDay.total} total)`
                      : 'Unique authenticated users active per day by client.'}
                  </p>
                </div>
                <div className="flex items-center gap-3 text-xs text-stone-400">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                    Windows App
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-amber-500" />
                    Web Portal
                  </span>
                </div>
              </div>

              <div className="relative h-52 flex items-end gap-1 pt-4 border-b border-stone-800 overflow-x-auto">
                {data.daily_trend.map((pt, idx) => {
                  const desktopPct = (pt.desktop / maxTrendValue) * 100;
                  const webPct = (pt.web / maxTrendValue) * 100;
                  const labelStep = days <= 14 ? 1 : days <= 30 ? 5 : 15;
                  const showLabel = idx === 0 || idx === data.daily_trend.length - 1 || idx % labelStep === 0;

                  return (
                    <div
                      key={pt.date}
                      onMouseEnter={() => setHoveredDay(pt)}
                      onMouseLeave={() => setHoveredDay(null)}
                      title={`${pt.date}\nDesktop: ${pt.desktop}\nWeb: ${pt.web}\nBoth: ${pt.both}\nTotal: ${pt.total}`}
                      className="flex-1 min-w-[6px] h-full flex flex-col justify-end group relative cursor-pointer"
                    >
                      <div className="flex items-end justify-center gap-[1px] h-full pb-1 px-[1px] rounded-t group-hover:bg-stone-800/60 transition-colors">
                        <div
                          className="w-1/2 max-w-[10px] rounded-t-sm bg-emerald-500/85 group-hover:bg-emerald-400 transition-all"
                          style={{ height: pt.desktop > 0 ? `${Math.max(desktopPct, 4)}%` : '0%' }}
                        />
                        <div
                          className="w-1/2 max-w-[10px] rounded-t-sm bg-amber-500/80 group-hover:bg-amber-400 transition-all"
                          style={{ height: pt.web > 0 ? `${Math.max(webPct, 4)}%` : '0%' }}
                        />
                      </div>
                      <span className="h-4 text-[10px] text-stone-500 text-center tabular-nums truncate">
                        {showLabel ? formatShortDate(pt.date) : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-stone-500">
                <span>Peak daily users: {maxTrendValue}</span>
                <span>Updated {formatRelativeTime(data.generated_at)}</span>
              </div>
            </div>

            {/* Breakdown Panel */}
            <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-5 space-y-5">
              {/* Segment Distribution */}
              <div className="space-y-2.5">
                <h2 className="text-sm font-semibold text-stone-100">Roster Split (All-Time)</h2>
                <div className="h-3 w-full rounded-full overflow-hidden flex bg-stone-800">
                  <div
                    className="bg-emerald-500 transition-all"
                    style={{ width: `${(summary.desktop_only_ever_users / totalForSegments) * 100}%` }}
                    title={`Desktop Only: ${summary.desktop_only_ever_users}`}
                  />
                  <div
                    className="bg-sky-500 transition-all"
                    style={{ width: `${(summary.both_ever_users / totalForSegments) * 100}%` }}
                    title={`Both: ${summary.both_ever_users}`}
                  />
                  <div
                    className="bg-amber-500 transition-all"
                    style={{ width: `${(summary.web_only_ever_users / totalForSegments) * 100}%` }}
                    title={`Web Only: ${summary.web_only_ever_users}`}
                  />
                  <div
                    className="bg-stone-700 transition-all"
                    style={{ width: `${(summary.never_seen_users / totalForSegments) * 100}%` }}
                    title={`Never Seen: ${summary.never_seen_users}`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-xs">
                  <div className="flex items-center justify-between text-stone-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-500" />
                      Desktop Only
                    </span>
                    <span className="font-medium tabular-nums">{summary.desktop_only_ever_users}</span>
                  </div>
                  <div className="flex items-center justify-between text-stone-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-sky-500" />
                      Both
                    </span>
                    <span className="font-medium tabular-nums">{summary.both_ever_users}</span>
                  </div>
                  <div className="flex items-center justify-between text-stone-300">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      Web Only
                    </span>
                    <span className="font-medium tabular-nums">{summary.web_only_ever_users}</span>
                  </div>
                  <div className="flex items-center justify-between text-stone-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-stone-600" />
                      Never Seen
                    </span>
                    <span className="font-medium tabular-nums">{summary.never_seen_users}</span>
                  </div>
                </div>
              </div>

              {/* Desktop Versions */}
              <div className="space-y-2 border-t border-stone-800/80 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Desktop Versions
                </h3>
                {data.version_breakdown.length === 0 ? (
                  <p className="text-xs text-stone-500">No desktop clients recorded yet.</p>
                ) : (
                  <div className="space-y-1.5 max-h-32 overflow-y-auto pr-1">
                    {data.version_breakdown.map((v) => {
                      const share =
                        summary.desktop_ever_users > 0
                          ? Math.round((v.users_count / summary.desktop_ever_users) * 100)
                          : 0;
                      const outdated =
                        v.version === 'Unknown (Pre-tracking)' ||
                        isVersionOlder(v.version, summary.latest_desktop_version);
                      return (
                        <div key={v.version} className="flex items-center justify-between gap-2 text-xs">
                          <span
                            className={`truncate font-mono ${
                              outdated ? 'text-amber-300' : 'text-emerald-300'
                            }`}
                          >
                            {v.version === 'Unknown (Pre-tracking)'
                              ? v.version
                              : `v${v.version.replace(/^v/i, '')}`}
                          </span>
                          <span className="text-stone-400 tabular-nums shrink-0">
                            {v.users_count} ({share}%)
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Squadron Adoption */}
              <div className="space-y-2 border-t border-stone-800/80 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-400">
                  Squadron Adoption (Active Roster)
                </h3>
                {data.squadron_breakdown.length === 0 ? (
                  <p className="text-xs text-stone-500">No squadron data available.</p>
                ) : (
                  <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                    {data.squadron_breakdown.map((sq) => (
                      <div key={sq.squadron_id} className="space-y-1">
                        <div className="flex items-center justify-between text-xs gap-2">
                          <span className="text-stone-200 truncate">{sq.squadron_name}</span>
                          <span className="text-stone-400 tabular-nums shrink-0">
                            {sq.desktop_ever}/{sq.total_members} ({sq.desktop_adoption_rate.toFixed(0)}%)
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-stone-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500/80 transition-all"
                            style={{ width: `${Math.min(100, sq.desktop_adoption_rate)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Member Adoption Table */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/60 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-stone-800 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-stone-100">Member Adoption Roster</h2>
                  <p className="text-xs text-stone-400">
                    Showing {filteredMembers.length} of {data.members.length} members
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', 'All'],
                      ['windows_app', 'Windows App'],
                      ['desktop_only', 'Desktop Only'],
                      ['both', 'Both'],
                      ['web_only', 'Web Only'],
                      ['never', 'Never Seen'],
                    ] as Array<[SegmentFilter, string]>
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setSegmentFilter(val)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                        segmentFilter === val
                          ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                          : 'bg-stone-950 text-stone-400 border-stone-800 hover:text-stone-200'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative flex-1 min-w-[200px]">
                  <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search callsign, Discord ID, squadron, version..."
                    className="w-full h-9 pl-9 pr-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder-stone-500 focus:outline-none focus:border-amber-500/50"
                  />
                </div>

                <label className="inline-flex items-center gap-2 h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={activeOnly}
                    onChange={(e) => setActiveOnly(e.target.checked)}
                    className="rounded border-stone-700 bg-stone-900 accent-amber-500"
                  />
                  Active Roster Only
                </label>

                <select
                  value={squadronFilter}
                  onChange={(e) => setSquadronFilter(e.target.value)}
                  className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="all">All Squadrons</option>
                  {squadronOptions.map((sq) => (
                    <option key={sq} value={sq}>
                      {sq}
                    </option>
                  ))}
                </select>

                <select
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value as GroupFilter)}
                  className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="all">All Groups</option>
                  <option value="core">Core</option>
                  <option value="community">Community</option>
                </select>

                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortOption)}
                  className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 focus:outline-none focus:border-amber-500/50"
                >
                  <option value="last_seen">Sort: Last Seen</option>
                  <option value="last_login">Sort: Last Login</option>
                  <option value="desktop_last_seen">Sort: Desktop Last Seen</option>
                  <option value="web_last_seen">Sort: Web Last Seen</option>
                  <option value="total_logins">Sort: Total Logins</option>
                  <option value="name">Sort: Name</option>
                </select>

                <select
                  value={pageSize}
                  onChange={(e) => setPageSize(Number(e.target.value))}
                  aria-label="Members per page"
                  className="h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-300 focus:outline-none focus:border-amber-500/50"
                >
                  {PAGE_SIZE_OPTIONS.map((size) => (
                    <option key={size} value={size}>
                      {size} / page
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-950/70 text-stone-400 uppercase tracking-wider text-[11px] border-b border-stone-800">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Member</th>
                    <th className="py-3 px-3 font-semibold">Usage</th>
                    <th className="py-3 px-3 font-semibold">Windows App</th>
                    <th className="py-3 px-3 font-semibold">Web Portal</th>
                    <th className="py-3 px-4 font-semibold text-right">Last Login</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/70">
                  {paginatedMembers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-stone-500">
                        No members match the current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedMembers.map((member) => {
                      const seg = SEGMENT_META[member.usage_segment];
                      const desktopVer = member.desktop?.app_version;
                      const outdated =
                        member.desktop !== null &&
                        isVersionOlder(desktopVer, summary.latest_desktop_version);

                      return (
                        <tr
                          key={member.id}
                          className="hover:bg-stone-800/35 transition-colors align-top"
                        >
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3 min-w-[210px]">
                              <div className="w-8 h-8 rounded-full bg-stone-800 border border-stone-700 overflow-hidden shrink-0 flex items-center justify-center text-[11px] font-semibold text-stone-300">
                                <AvatarImage
                                  src={member.avatar_url}
                                  alt={member.name}
                                  className="w-full h-full object-cover"
                                  fallback={member.name.slice(0, 2).toUpperCase()}
                                />
                              </div>
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-medium text-stone-100 truncate">
                                    {member.name}
                                  </span>
                                  {member.rank_abbr && (
                                    <span className="px-1.5 py-0.5 rounded bg-stone-800 text-[10px] font-medium text-stone-300">
                                      {member.rank_abbr}
                                    </span>
                                  )}
                                  {member.group === 'core' && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-[10px] font-medium text-amber-300 border border-amber-500/30">
                                      CORE
                                    </span>
                                  )}
                                  {member.status && member.status !== 'active' && (
                                    <span className="px-1.5 py-0.5 rounded bg-stone-800/90 text-[10px] uppercase text-stone-400">
                                      {member.status}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-stone-500 truncate mt-0.5">
                                  {member.squadrons.length > 0
                                    ? member.squadrons.join(', ')
                                    : 'Unassigned'}
                                </p>
                              </div>
                            </div>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium border ${seg.badgeClass}`}
                            >
                              {seg.label}
                            </span>
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {member.desktop ? (
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className="text-stone-100 font-medium"
                                    title={formatExactTimestamp(member.desktop.last_seen_at)}
                                  >
                                    {formatRelativeTime(member.desktop.last_seen_at)}
                                  </span>
                                  {desktopVer ? (
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                        outdated
                                          ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                                          : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                      }`}
                                    >
                                      v{desktopVer.replace(/^v/i, '')}
                                    </span>
                                  ) : (
                                    <span className="px-1.5 py-0.5 rounded text-[10px] bg-stone-800 text-stone-400 border border-stone-700">
                                      legacy
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="text-[11px] text-stone-500 tabular-nums"
                                  title={`Last login: ${formatExactTimestamp(member.desktop.last_login_at)}`}
                                >
                                  Login {formatRelativeTime(member.desktop.last_login_at)} ·{' '}
                                  {member.desktop.login_count}x
                                </div>
                              </div>
                            ) : (
                              <span className="text-stone-600">—</span>
                            )}
                          </td>

                          <td className="py-3 px-3 whitespace-nowrap">
                            {member.web ? (
                              <div className="space-y-0.5">
                                <div
                                  className="text-stone-200 font-medium"
                                  title={formatExactTimestamp(member.web.last_seen_at)}
                                >
                                  {formatRelativeTime(member.web.last_seen_at)}
                                </div>
                                <div
                                  className="text-[11px] text-stone-500 tabular-nums"
                                  title={`Last login: ${formatExactTimestamp(member.web.last_login_at)}`}
                                >
                                  Login {formatRelativeTime(member.web.last_login_at)} ·{' '}
                                  {member.web.login_count}x
                                </div>
                              </div>
                            ) : (
                              <span className="text-stone-600">—</span>
                            )}
                          </td>

                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div
                              className="text-stone-200 font-medium"
                              title={formatExactTimestamp(member.last_login_at)}
                            >
                              {formatRelativeTime(member.last_login_at)}
                            </div>
                            <div className="text-[11px] text-stone-500 tabular-nums">
                              {member.total_logins} total logins
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredMembers.length > pageSize && (
              <div className="px-4 sm:px-5 pb-4">
                <PaginationBar
                  currentPage={safePage}
                  totalItems={filteredMembers.length}
                  pageSize={pageSize}
                  onPageChange={setCurrentPage}
                  itemLabel="members"
                />
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  );
};
