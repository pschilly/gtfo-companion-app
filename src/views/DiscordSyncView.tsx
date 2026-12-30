import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  CircleNotch,
  Clock,
  DiscordLogo,
  Image as ImageIcon,
  Link as LinkIcon,
  MagnifyingGlass,
  ShieldCheck,
  ShieldWarning,
  Trash,
  UserMinus,
  Users,
  Warning,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  DiscordOnlyMemberRow,
  DiscordSyncBatchJob,
  DiscordSyncMemberRow,
  DiscordSyncOverviewResponse,
  fetchDiscordSyncBatchJob,
  fetchDiscordSyncOverview,
  markDepartedMembersAwol,
  refreshDiscordSyncSnapshot,
  removeDepartedMembers,
  startBulkDiscordRoleSync,
  syncMemberAvatarsFromDiscord,
  syncMemberDiscordIds,
  syncSingleMemberDiscordRoles,
} from '../services/discordSyncService';
import { deleteAdminMember } from '../services/taskforceService';

type MainTab = 'members' | 'discord_only' | 'role_map';
type IssueFilter =
  | 'all'
  | 'role_drift'
  | 'missing_from_discord'
  | 'id_sync_candidate'
  | 'nickname_drift'
  | 'clean';
type GroupFilter = 'all' | 'core' | 'community';
type StatusFilter = 'all' | 'active' | 'inactive' | 'reserve' | 'awol';

const PAGE_SIZE = 25;

function formatRelativeTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  const diffDays = Math.floor(diffHrs / 24);
  return `${diffDays}d ago`;
}

function formatDateShort(iso: string | null | undefined): string {
  if (!iso) return 'Unknown';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function categoryBadgeMeta(category: string): { label: string; className: string } {
  switch (category) {
    case 'group':
      return { label: 'Group', className: 'bg-amber-500/15 border-amber-500/40 text-amber-300' };
    case 'rank':
      return { label: 'Rank', className: 'bg-sky-500/15 border-sky-500/40 text-sky-300' };
    case 'squadron':
      return { label: 'Squadron', className: 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300' };
    case 'role':
      return { label: 'System Role', className: 'bg-rose-500/15 border-rose-500/40 text-rose-300' };
    case 'tag':
      return { label: 'Position Tag', className: 'bg-purple-500/15 border-purple-500/40 text-purple-300' };
    case 'training':
      return { label: 'In Training', className: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300' };
    default:
      return { label: category, className: 'bg-stone-800 border-stone-700 text-stone-300' };
  }
}

function getInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return '?';
  return cleaned
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');
}

export const DiscordSyncView: React.FC<{ subNav?: React.ReactNode }> = ({ subNav }) => {
  const { settings, userSession, permissions, refreshTaskforceData, openRosterMember, addLog } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const isAuthorized = Boolean(
    permissions?.is_super_admin ||
      permissions?.views?.admin_discord_sync ||
      permissions?.crud?.super_admin?.can_manage_discord_sync
  );

  const [data, setData] = useState<DiscordSyncOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSyncingAvatars, setIsSyncingAvatars] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [syncingUserIds, setSyncingUserIds] = useState<Set<number>>(new Set());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Live countdown timers synced from api_protection
  const [cooldownLeft, setCooldownLeft] = useState(0);
  const [backoffLeft, setBackoffLeft] = useState(0);

  // Active batch job polling
  const [activeJob, setActiveJob] = useState<DiscordSyncBatchJob | null>(null);

  // Tabs & filters
  const [mainTab, setMainTab] = useState<MainTab>('members');
  const [searchQuery, setSearchQuery] = useState('');
  const [issueFilter, setIssueFilter] = useState<IssueFilter>('all');
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [discordOnlyGtfoFilter, setDiscordOnlyGtfoFilter] = useState(true);
  const [discordOnlySearch, setDiscordOnlySearch] = useState('');
  const [roleMapSearch, setRoleMapSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [discordOnlyPage, setDiscordOnlyPage] = useState(1);

  // Multi-select checkboxes for Task Force Members tab
  const [selectedUserIds, setSelectedUserIds] = useState<Set<number>>(new Set());

  // Confirm Remove modal
  const [removeTargets, setRemoveTargets] = useState<DiscordSyncMemberRow[]>([]);
  const [isRemoving, setIsRemoving] = useState(false);

  // Link Modal (either from a DB member -> pick Discord user, or from a Discord-only member -> pick DB user)
  const [linkModalMember, setLinkModalMember] = useState<DiscordSyncMemberRow | null>(null);
  const [linkModalDiscordUser, setLinkModalDiscordUser] = useState<DiscordOnlyMemberRow | null>(null);
  const [linkModalSearch, setLinkModalSearch] = useState('');
  const [linkModalTargetId, setLinkModalTargetId] = useState<string>('');
  const [isLinking, setIsLinking] = useState(false);

  const loadSeqRef = useRef(0);

  const applyOverview = useCallback((res: DiscordSyncOverviewResponse) => {
    setData(res);
    setCooldownLeft(Math.max(0, res.api_protection?.cooldown_remaining_seconds ?? 0));
    setBackoffLeft(Math.max(0, res.api_protection?.backoff_seconds_remaining ?? 0));
    if (res.active_batch_job) {
      setActiveJob(res.active_batch_job);
    }
  }, []);

  const loadOverview = useCallback(
    async (silent = false) => {
      const seq = ++loadSeqRef.current;
      if (!silent) setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchDiscordSyncOverview(baseUrl, userSession?.accessToken);
        if (seq !== loadSeqRef.current) return;
        if (!res.success) {
          throw new Error(res.error || 'Failed to load Discord Sync data.');
        }
        applyOverview(res);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load Discord Sync data.');
      } finally {
        if (seq === loadSeqRef.current) {
          setIsLoading(false);
        }
      }
    },
    [applyOverview, baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    if (!isAuthorized) return;
    void loadOverview(false);
  }, [isAuthorized, loadOverview]);

  // Countdown tick for refresh cooldown and 429 backoff
  useEffect(() => {
    if (cooldownLeft <= 0 && backoffLeft <= 0) return;
    const timer = window.setInterval(() => {
      setCooldownLeft((prev) => (prev > 0 ? prev - 1 : 0));
      setBackoffLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldownLeft, backoffLeft]);

  // Poll queued bulk role sync job every 2s (0 Discord API calls)
  const activeJobId = activeJob?.batch_id;
  const activeJobStatus = activeJob?.status;

  useEffect(() => {
    if (
      !activeJobId ||
      activeJobStatus === 'completed' ||
      activeJobStatus === 'failed'
    ) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const res = await fetchDiscordSyncBatchJob(baseUrl, activeJobId, userSession?.accessToken);
        if (res.success && res.job) {
          setActiveJob(res.job);
          if (res.job.status === 'completed' || res.job.status === 'failed') {
            setStatusBanner({
              kind: res.job.status === 'completed' ? 'ok' : 'err',
              text:
                res.job.status === 'completed'
                  ? `Bulk role sync complete: ${res.job.succeeded} updated, ${res.job.unchanged} unchanged, ${res.job.failed} failed (${res.job.api_calls_used} Discord API calls).`
                  : `Bulk role sync finished with status "${res.job.status}".`,
            });
            void loadOverview(true);
            void refreshTaskforceData();
          }
        }
      } catch {
        // Keep polling gracefully on transient error
      }
    }, 2000);

    return () => window.clearInterval(timer);
  }, [activeJobId, activeJobStatus, baseUrl, loadOverview, refreshTaskforceData, userSession?.accessToken]);

  const handleRefreshFromDiscord = async () => {
    if (isRefreshing || cooldownLeft > 0 || backoffLeft > 0) return;
    setIsRefreshing(true);
    setStatusBanner(null);
    setErrorMsg(null);

    try {
      const res = await refreshDiscordSyncSnapshot(baseUrl, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to refresh Discord snapshot.');
      }
      applyOverview(res);
      if (res.api_protection.warning) {
        setStatusBanner({ kind: 'warn', text: res.api_protection.warning });
      } else {
        setStatusBanner({
          kind: 'ok',
          text: `Refreshed live Discord snapshot (${res.summary.total_discord_members} members, ${res.api_protection.api_calls_used} Discord API calls).`,
        });
      }
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to refresh from Discord.',
      });
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleSyncAvatars = async () => {
    if (isSyncingAvatars) return;
    setIsSyncingAvatars(true);
    setStatusBanner(null);
    try {
      const res = await syncMemberAvatarsFromDiscord(baseUrl, undefined, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to sync avatars.');
      }
      setStatusBanner({
        kind: 'ok',
        text: res.message || `Updated ${res.result?.updated ?? 0} avatar(s) from cache.`,
      });
      await loadOverview(true);
      void refreshTaskforceData();
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to sync avatars.',
      });
    } finally {
      setIsSyncingAvatars(false);
    }
  };

  const handleSyncSingleRoles = async (row: DiscordSyncMemberRow) => {
    if (syncingUserIds.has(row.user_id) || backoffLeft > 0) return;
    setSyncingUserIds((prev) => new Set(prev).add(row.user_id));
    setStatusBanner(null);

    try {
      const res = await syncSingleMemberDiscordRoles(baseUrl, row.user_id, userSession?.accessToken);
      if (!res.success) {
        if (res.result?.rate_limited && res.result.retry_after_seconds > 0) {
          setBackoffLeft(res.result.retry_after_seconds);
        }
        throw new Error(res.error || `Failed to sync roles for ${row.name}.`);
      }

      setStatusBanner({
        kind: 'ok',
        text: res.message || `Synced Discord roles for ${row.name}.`,
      });
      addLog('success', 'PORTAL', `Discord role sync completed for ${row.name}`);
      await loadOverview(true);
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : `Failed to sync roles for ${row.name}.`,
      });
    } finally {
      setSyncingUserIds((prev) => {
        const next = new Set(prev);
        next.delete(row.user_id);
        return next;
      });
    }
  };

  const handleLinkSuggestedIds = async (rows: DiscordSyncMemberRow[]) => {
    const links = rows
      .filter((r) => r.match_status === 'id_sync_candidate' && r.suggested_discord_member?.id)
      .map((r) => ({ user_id: r.user_id, discord_id: r.suggested_discord_member!.id }));

    if (links.length === 0) return;
    setIsMutating(true);
    setStatusBanner(null);
    try {
      const res = await syncMemberDiscordIds(baseUrl, links, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to link Discord IDs.');
      }
      setStatusBanner({ kind: 'ok', text: res.message || `Linked ${links.length} member(s).` });
      setSelectedUserIds(new Set());
      await loadOverview(true);
      void refreshTaskforceData();
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to link Discord IDs.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleMarkAwol = async (userIds: number[]) => {
    if (userIds.length === 0) return;
    setIsMutating(true);
    setStatusBanner(null);
    try {
      const res = await markDepartedMembersAwol(baseUrl, userIds, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to mark members AWOL.');
      }
      setStatusBanner({ kind: 'ok', text: res.message || 'Updated member statuses.' });
      setSelectedUserIds(new Set());
      await loadOverview(true);
      void refreshTaskforceData();
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to mark members AWOL.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const canDeleteMember = useCallback(
    (row: DiscordSyncMemberRow): boolean =>
      !row.is_super_admin && !(row.discord_id && row.discord_id === userSession?.id),
    [userSession?.id]
  );

  const handleConfirmRemove = async () => {
    const targets = removeTargets.filter((r) => canDeleteMember(r));
    if (targets.length === 0) {
      setRemoveTargets([]);
      return;
    }

    const departedIds = targets
      .filter((r) => r.match_status !== 'verified')
      .map((r) => r.user_id);
    const verifiedTargets = targets.filter((r) => r.match_status === 'verified');

    setIsRemoving(true);
    setStatusBanner(null);

    let deletedCount = 0;
    const errors: string[] = [];

    try {
      if (departedIds.length > 0) {
        const res = await removeDepartedMembers(baseUrl, departedIds, userSession?.accessToken);
        if (!res.success) {
          errors.push(res.error || 'Failed to delete departed member(s).');
        } else {
          deletedCount += res.removed?.length ?? 0;
          if (res.skipped && res.skipped.length > 0) {
            errors.push(...res.skipped.map((s) => `${s.name ?? s.user_id}: ${s.reason}`));
          }
        }
      }

      for (const target of verifiedTargets) {
        try {
          const res = await deleteAdminMember(baseUrl, target.user_id, userSession?.accessToken);
          if (!res.success) {
            errors.push(`${target.name}: ${res.error || 'Failed to delete member.'}`);
          } else {
            deletedCount += 1;
          }
        } catch (err) {
          errors.push(`${target.name}: ${err instanceof Error ? err.message : 'Failed to delete member.'}`);
        }
      }

      if (errors.length > 0 && deletedCount === 0) {
        setStatusBanner({ kind: 'err', text: errors.join(' ') });
      } else if (errors.length > 0) {
        setStatusBanner({
          kind: 'warn',
          text: `Deleted ${deletedCount} member(s). Issues: ${errors.join(' ')}`,
        });
      } else {
        setStatusBanner({
          kind: 'ok',
          text: `Deleted ${deletedCount} member${deletedCount === 1 ? '' : 's'} from the database.`,
        });
      }

      if (deletedCount > 0) {
        addLog('success', 'PORTAL', `Deleted ${deletedCount} member(s) from Discord Sync.`);
      }

      setRemoveTargets([]);
      setSelectedUserIds(new Set());
      await loadOverview(true);
      void refreshTaskforceData();
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to delete selected members.',
      });
    } finally {
      setIsRemoving(false);
    }
  };

  const handleStartBulkRoleSync = async (userIds: number[]) => {
    if (userIds.length === 0) return;
    setIsMutating(true);
    setStatusBanner(null);
    try {
      const res = await startBulkDiscordRoleSync(baseUrl, userIds, userSession?.accessToken);
      if (!res.success) {
        if (res.job) setActiveJob(res.job);
        throw new Error(res.error || 'Failed to start bulk Discord role sync.');
      }
      if (res.job) setActiveJob(res.job);
      setStatusBanner({
        kind: 'ok',
        text: res.message || `Queued bulk role sync for ${userIds.length} member(s).`,
      });
      setSelectedUserIds(new Set());
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to queue bulk role sync.',
      });
    } finally {
      setIsMutating(false);
    }
  };

  const handleSubmitManualLink = async () => {
    if (!linkModalTargetId) return;
    const links = linkModalMember
      ? [{ user_id: linkModalMember.user_id, discord_id: linkModalTargetId }]
      : linkModalDiscordUser
        ? [{ user_id: Number(linkModalTargetId), discord_id: linkModalDiscordUser.discord_id }]
        : [];

    if (links.length === 0) return;
    setIsLinking(true);
    setStatusBanner(null);
    try {
      const res = await syncMemberDiscordIds(baseUrl, links, userSession?.accessToken);
      if (!res.success) {
        throw new Error(res.error || 'Failed to link member.');
      }
      if (res.skipped && res.skipped.length > 0 && (!res.updated || res.updated.length === 0)) {
        throw new Error(res.skipped[0].reason || 'Unable to link selected member.');
      }
      setStatusBanner({ kind: 'ok', text: res.message || 'Member linked successfully.' });
      setLinkModalMember(null);
      setLinkModalDiscordUser(null);
      setLinkModalTargetId('');
      setLinkModalSearch('');
      await loadOverview(true);
      void refreshTaskforceData();
    } catch (err) {
      setStatusBanner({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to link member.',
      });
    } finally {
      setIsLinking(false);
    }
  };

  // Filtered datasets
  const members = data?.members ?? [];
  const discordOnlyMembers = data?.discord_only_members ?? [];
  const roleMap = data?.role_map ?? [];

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (groupFilter !== 'all' && m.group !== groupFilter) return false;
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      if (issueFilter === 'role_drift' && !m.has_role_drift) return false;
      if (issueFilter === 'missing_from_discord' && m.match_status !== 'missing_from_discord') {
        return false;
      }
      if (issueFilter === 'id_sync_candidate' && m.match_status !== 'id_sync_candidate') {
        return false;
      }
      if (issueFilter === 'nickname_drift' && m.nickname_matches !== false) return false;
      if (
        issueFilter === 'clean' &&
        (m.match_status !== 'verified' || m.has_role_drift || m.nickname_matches === false)
      ) {
        return false;
      }
      if (!q) return true;
      const hay = [
        m.name,
        m.discord_id ?? '',
        m.rank_name ?? '',
        m.discord_member?.username ?? '',
        m.discord_member?.nick ?? '',
        m.discord_member?.global_name ?? '',
        m.squadrons.map((s) => `${s.abbreviation ?? ''} ${s.name}`).join(' '),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [groupFilter, issueFilter, members, searchQuery, statusFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, issueFilter, groupFilter, statusFilter]);

  const paginatedMembers = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredMembers.slice(start, start + PAGE_SIZE);
  }, [currentPage, filteredMembers]);

  const filteredDiscordOnly = useMemo(() => {
    const q = discordOnlySearch.trim().toLowerCase();
    return discordOnlyMembers.filter((dm) => {
      if (
        discordOnlyGtfoFilter &&
        !dm.has_member_role &&
        !dm.has_core_role &&
        dm.managed_roles.length === 0
      ) {
        return false;
      }
      if (!q) return true;
      return [dm.discord_id, dm.username, dm.global_name ?? '', dm.nick ?? '']
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [discordOnlyGtfoFilter, discordOnlyMembers, discordOnlySearch]);

  useEffect(() => {
    setDiscordOnlyPage(1);
  }, [discordOnlyGtfoFilter, discordOnlySearch]);

  const paginatedDiscordOnly = useMemo(() => {
    const start = (discordOnlyPage - 1) * PAGE_SIZE;
    return filteredDiscordOnly.slice(start, start + PAGE_SIZE);
  }, [discordOnlyPage, filteredDiscordOnly]);

  const filteredRoleMap = useMemo(() => {
    const q = roleMapSearch.trim().toLowerCase();
    if (!q) return roleMap;
    return roleMap.filter((r) =>
      [
        r.role_id,
        r.label,
        r.discord_name ?? '',
        r.categories.join(' '),
        r.sources.map((s) => s.label).join(' '),
      ]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [roleMap, roleMapSearch]);

  const selectedRows = useMemo(
    () => members.filter((m) => selectedUserIds.has(m.user_id)),
    [members, selectedUserIds]
  );

  const selectedRoleDriftIds = useMemo(
    () => selectedRows.filter((r) => r.match_status === 'verified' && r.has_role_drift).map((r) => r.user_id),
    [selectedRows]
  );
  const selectedCandidateRows = useMemo(
    () => selectedRows.filter((r) => r.match_status === 'id_sync_candidate'),
    [selectedRows]
  );
  const selectedAwolIds = useMemo(
    () => selectedRows.filter((r) => !r.is_super_admin && r.status !== 'awol').map((r) => r.user_id),
    [selectedRows]
  );
  const selectedDeletableRows = useMemo(
    () => selectedRows.filter((r) => canDeleteMember(r)),
    [canDeleteMember, selectedRows]
  );

  const allVisibleSelected =
    paginatedMembers.length > 0 &&
    paginatedMembers.every((m) => selectedUserIds.has(m.user_id));

  const toggleSelectAllVisible = () => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        paginatedMembers.forEach((m) => next.delete(m.user_id));
      } else {
        paginatedMembers.forEach((m) => next.add(m.user_id));
      }
      return next;
    });
  };

  const toggleSelectRow = (userId: number) => {
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const linkModalOptions = useMemo(() => {
    const q = linkModalSearch.trim().toLowerCase();
    if (linkModalMember) {
      return discordOnlyMembers
        .filter((dm) => {
          if (!q) return true;
          return [dm.discord_id, dm.username, dm.global_name ?? '', dm.nick ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q);
        })
        .slice(0, 40)
        .map((dm) => ({
          id: dm.discord_id,
          title: dm.nick || dm.global_name || dm.username,
          subtitle: `@${dm.username} • ${dm.discord_id}`,
          avatar: dm.avatar_url,
        }));
    }
    if (linkModalDiscordUser) {
      return members
        .filter((m) => m.match_status !== 'verified')
        .filter((m) => {
          if (!q) return true;
          return [m.name, m.discord_id ?? '', m.rank_name ?? '']
            .join(' ')
            .toLowerCase()
            .includes(q);
        })
        .slice(0, 40)
        .map((m) => ({
          id: String(m.user_id),
          title: m.name,
          subtitle: `DB #${m.user_id} • ${m.match_status === 'id_sync_candidate' ? 'ID Candidate' : 'Missing from Discord'}`,
          avatar: m.avatar_url,
        }));
    }
    return [];
  }, [discordOnlyMembers, linkModalDiscordUser, linkModalMember, linkModalSearch, members]);

  if (!isAuthorized) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-6 text-rose-200 flex items-start gap-3">
          <Warning className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <h2 className="font-semibold text-rose-100">Super Admin Clearance Required</h2>
            <p className="text-sm text-rose-300/90 mt-1">
              You do not have permission to access Discord Member &amp; Role Sync.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const summary = data?.summary;
  const apiProt = data?.api_protection;
  const refreshBlockedSeconds = Math.max(cooldownLeft, backoffLeft);
  const jobIsActive =
    activeJob !== null &&
    (activeJob.status === 'queued' ||
      activeJob.status === 'running' ||
      activeJob.status === 'paused_rate_limit');

  return (
    <div className="p-4 sm:p-6 space-y-5 w-full max-w-[2400px] mx-auto">
      <PageHeader
        breadcrumbs={[
          { label: 'S5 Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          { label: 'Discord Sync', icon: <DiscordLogo className="w-3.5 h-3.5" /> },
        ]}
        title="Discord Member & Role Sync"
        subtitle="Compare Task Force database members against the live Discord guild, sync departed members, link missing Discord IDs, and audit expected managed roles with strict API rate-limit protection."
        footer={subNav}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {(summary?.outdated_avatars_count ?? 0) > 0 && (
              <button
                type="button"
                onClick={handleSyncAvatars}
                disabled={isSyncingAvatars || isLoading}
                className="px-3 py-2 rounded-lg text-xs font-semibold border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                title="Updates outdated Discord CDN avatars from the cached snapshot without calling the Discord API"
              >
                {isSyncingAvatars ? (
                  <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                )}
                <span>Sync {summary?.outdated_avatars_count} Avatars (0 API calls)</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRefreshFromDiscord}
              disabled={isRefreshing || isLoading || refreshBlockedSeconds > 0}
              className="px-3.5 py-2 rounded-lg text-xs font-bold bg-amber-500 hover:bg-amber-400 text-stone-950 flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              title="Fetches a fresh guild member & role snapshot from Discord (60s cooldown enforced)"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span>
                {isRefreshing
                  ? 'Refreshing...'
                  : backoffLeft > 0
                    ? `Rate-Limited (${backoffLeft}s)`
                    : cooldownLeft > 0
                      ? `Refresh (${cooldownLeft}s)`
                      : 'Refresh from Discord'}
              </span>
            </button>
          </div>
        }
      />

      {/* Rate-Limit Protection Status Bar */}
      {apiProt && (
        <div className="bg-stone-900/75 border border-stone-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-stone-300">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <strong className="text-stone-100">
                {apiProt.from_cache ? 'Cached Snapshot' : 'Live Snapshot'}
              </strong>
              <span className="text-stone-400">
                • Fetched {formatRelativeTime(apiProt.snapshot_fetched_at)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 text-stone-400">
              <Clock className="w-3.5 h-3.5" />
              TTL: {Math.round(apiProt.snapshot_ttl_seconds / 60)}m • Cooldown: {apiProt.refresh_cooldown_seconds}s
            </span>
            <span className="px-2 py-0.5 rounded-full bg-stone-800 border border-stone-700 text-stone-200 tabular-nums">
              {apiProt.api_calls_used} API call{apiProt.api_calls_used === 1 ? '' : 's'} used
            </span>
            {!apiProt.posting_enabled && (
              <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-300 font-semibold">
                Discord Posting Disabled (Read-Only)
              </span>
            )}
          </div>
          {backoffLeft > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/40 text-rose-300 font-semibold">
              429 Backoff Active: {backoffLeft}s remaining
            </span>
          )}
        </div>
      )}

      {/* Feedback Banner */}
      {statusBanner && (
        <div
          className={`rounded-xl px-4 py-3 border text-xs flex items-center justify-between gap-3 ${
            statusBanner.kind === 'ok'
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
              : statusBanner.kind === 'warn'
                ? 'bg-amber-950/35 border-amber-500/35 text-amber-200'
                : 'bg-rose-950/35 border-rose-500/35 text-rose-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {statusBanner.kind === 'ok' ? (
              <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <Warning className="w-4 h-4 shrink-0" />
            )}
            <span>{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-stone-400 hover:text-stone-200 cursor-pointer shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-4 text-rose-200 text-sm flex items-start gap-2.5">
          <Warning className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Queued Bulk Role Sync Progress Card */}
      {activeJob && (
        <div className="bg-stone-900/90 border border-amber-500/30 rounded-xl p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs">
              {jobIsActive ? (
                <CircleNotch className="w-4 h-4 animate-spin text-amber-400 shrink-0" />
              ) : activeJob.status === 'completed' ? (
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <Warning className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              <span className="font-semibold text-stone-100">
                Bulk Discord Role Sync —{' '}
                {activeJob.status === 'paused_rate_limit'
                  ? `Paused for Rate Limit (${activeJob.retry_after_seconds}s)`
                  : activeJob.status.charAt(0).toUpperCase() + activeJob.status.slice(1)}
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs text-stone-400 tabular-nums">
              <span>
                {activeJob.processed} / {activeJob.total} processed
              </span>
              <span className="text-emerald-300">{activeJob.succeeded} updated</span>
              <span>{activeJob.unchanged} unchanged</span>
              {activeJob.failed > 0 && <span className="text-rose-300">{activeJob.failed} failed</span>}
              <span>{activeJob.api_calls_used} API calls</span>
              {!jobIsActive && (
                <button
                  type="button"
                  onClick={() => setActiveJob(null)}
                  className="text-stone-400 hover:text-stone-100 cursor-pointer"
                >
                  Close
                </button>
              )}
            </div>
          </div>
          <div className="w-full h-2 rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full transition-all duration-300 ${
                activeJob.status === 'failed'
                  ? 'bg-rose-500'
                  : activeJob.status === 'completed'
                    ? 'bg-emerald-500'
                    : 'bg-amber-500'
              }`}
              style={{
                width: `${activeJob.total > 0 ? Math.min(100, Math.round((activeJob.processed / activeJob.total) * 100)) : 0}%`,
              }}
            />
          </div>
          {activeJob.errors.length > 0 && (
            <div className="text-xs text-rose-300 space-y-0.5 max-h-24 overflow-y-auto pt-1">
              {activeJob.errors.map((err, i) => (
                <div key={`${err.user_id}-${i}`}>
                  <strong>{err.name}:</strong> {err.error}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* KPI Summary Strip */}
      {summary && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
          <button
            type="button"
            onClick={() => {
              setMainTab('members');
              setIssueFilter('all');
            }}
            className="text-left bg-stone-900/80 hover:bg-stone-900 border border-stone-800 rounded-xl p-3.5 transition-colors cursor-pointer"
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">DB / Discord</div>
            <div className="text-xl font-bold text-stone-100 mt-1 tabular-nums">
              {summary.total_db_members}{' '}
              <span className="text-stone-500 text-base font-medium">/ {summary.total_discord_members}</span>
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">Non-bot guild members</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('members');
              setIssueFilter('clean');
            }}
            className="text-left bg-stone-900/80 hover:bg-stone-900 border border-stone-800 rounded-xl p-3.5 transition-colors cursor-pointer"
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">Verified</div>
            <div className="text-xl font-bold text-emerald-400 mt-1 tabular-nums">
              {summary.verified_in_discord}
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">Matched in Discord</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('members');
              setIssueFilter('missing_from_discord');
            }}
            className={`text-left border rounded-xl p-3.5 transition-colors cursor-pointer ${
              summary.missing_from_discord > 0
                ? 'bg-rose-950/25 hover:bg-rose-950/35 border-rose-500/35'
                : 'bg-stone-900/80 hover:bg-stone-900 border-stone-800'
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">Left Discord</div>
            <div className="text-xl font-bold text-rose-400 mt-1 tabular-nums">
              {summary.missing_from_discord}
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">Missing from guild</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('members');
              setIssueFilter('role_drift');
            }}
            className={`text-left border rounded-xl p-3.5 transition-colors cursor-pointer ${
              summary.role_drift_count > 0
                ? 'bg-amber-950/25 hover:bg-amber-950/35 border-amber-500/35'
                : 'bg-stone-900/80 hover:bg-stone-900 border-stone-800'
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">Role Drift</div>
            <div className="text-xl font-bold text-amber-400 mt-1 tabular-nums">
              {summary.role_drift_count}
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">Missing or extra roles</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('members');
              setIssueFilter('id_sync_candidate');
            }}
            className="text-left bg-stone-900/80 hover:bg-stone-900 border border-stone-800 rounded-xl p-3.5 transition-colors cursor-pointer"
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">ID Candidates</div>
            <div className="text-xl font-bold text-sky-400 mt-1 tabular-nums">
              {summary.id_sync_candidates}
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">Fuzzy name matches</div>
          </button>

          <button
            type="button"
            onClick={() => {
              setMainTab('discord_only');
              setDiscordOnlyGtfoFilter(true);
            }}
            className="text-left bg-stone-900/80 hover:bg-stone-900 border border-stone-800 rounded-xl p-3.5 transition-colors cursor-pointer"
          >
            <div className="text-[11px] uppercase tracking-wider text-stone-400">Discord-Only</div>
            <div className="text-xl font-bold text-indigo-400 mt-1 tabular-nums">
              {summary.discord_only_with_gtfo_roles}
            </div>
            <div className="text-[11px] text-stone-500 mt-0.5">
              w/ GTFO roles ({summary.discord_only_total} total)
            </div>
          </button>
        </div>
      )}

      {/* Primary Sub-Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-stone-800 pb-3">
        <button
          type="button"
          onClick={() => setMainTab('members')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            mainTab === 'members'
              ? 'bg-amber-500 text-stone-950 font-bold'
              : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span>Task Force Members ({members.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab('discord_only')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            mainTab === 'discord_only'
              ? 'bg-amber-500 text-stone-950 font-bold'
              : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
          }`}
        >
          <DiscordLogo className="w-4 h-4 shrink-0" />
          <span>Discord-Only Members ({discordOnlyMembers.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setMainTab('role_map')}
          className={`px-3.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-colors cursor-pointer ${
            mainTab === 'role_map'
              ? 'bg-amber-500 text-stone-950 font-bold'
              : 'bg-stone-900 text-stone-300 hover:bg-stone-800'
          }`}
        >
          <ShieldWarning className="w-4 h-4 shrink-0" />
          <span>Managed Role Map ({roleMap.length})</span>
        </button>
      </div>

      {isLoading ? (
        <div className="bg-stone-900/70 border border-stone-800 rounded-xl p-12 flex items-center justify-center gap-3 text-stone-400 text-sm">
          <CircleNotch className="w-5 h-5 animate-spin text-amber-400" />
          <span>Loading Task Force vs. Discord comparison...</span>
        </div>
      ) : mainTab === 'members' ? (
        <div className="space-y-3">
          {/* Filter Bar */}
          <div className="flex flex-wrap items-center gap-2.5 bg-stone-900/70 border border-stone-800 rounded-xl p-3">
            <div className="relative flex-1 min-w-[220px]">
              <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search callsign, Discord ID, username, squadron, rank..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <select
              value={issueFilter}
              onChange={(e) => setIssueFilter(e.target.value as IssueFilter)}
              className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="all">All Statuses</option>
              <option value="role_drift">Role Drift Only</option>
              <option value="missing_from_discord">Left Discord / Missing</option>
              <option value="id_sync_candidate">ID Sync Candidates</option>
              <option value="nickname_drift">Nickname Drift</option>
              <option value="clean">Clean / Synced</option>
            </select>
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value as GroupFilter)}
              className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="all">All Groups</option>
              <option value="core">CORE</option>
              <option value="community">Community</option>
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="px-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
            >
              <option value="all">All Roster States</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="reserve">Reserve</option>
              <option value="awol">AWOL</option>
            </select>
          </div>

          {/* Contextual Bulk Action Bar */}
          {selectedUserIds.size > 0 && (
            <div className="bg-amber-950/25 border border-amber-500/35 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3 text-amber-200">
                <strong>{selectedUserIds.size} selected</strong>
                <button
                  type="button"
                  onClick={() => setSelectedUserIds(new Set())}
                  className="text-stone-400 hover:text-stone-100 underline cursor-pointer"
                >
                  Clear selection
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {selectedRoleDriftIds.length > 0 && (
                  <button
                    type="button"
                    disabled={isMutating || jobIsActive || !apiProt?.posting_enabled}
                    onClick={() => handleStartBulkRoleSync(selectedRoleDriftIds)}
                    className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold cursor-pointer disabled:opacity-50"
                  >
                    Sync Discord Roles ({selectedRoleDriftIds.length})
                  </button>
                )}
                {selectedCandidateRows.length > 0 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => handleLinkSuggestedIds(selectedCandidateRows)}
                    className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Link Matched IDs ({selectedCandidateRows.length})
                  </button>
                )}
                {selectedAwolIds.length > 0 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => handleMarkAwol(selectedAwolIds)}
                    className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Mark AWOL ({selectedAwolIds.length})
                  </button>
                )}
                {selectedDeletableRows.length > 0 && (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={() => setRemoveTargets(selectedDeletableRows)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Trash className="w-3.5 h-3.5" />
                    <span>Delete ({selectedDeletableRows.length})</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Members Comparison Table */}
          <div className="bg-stone-900/75 border border-stone-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-800 bg-stone-950/60 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="p-3 w-9">
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAllVisible}
                        className="accent-amber-500 cursor-pointer"
                      />
                    </th>
                    <th className="p-3">Member</th>
                    <th className="p-3">Discord Match</th>
                    <th className="p-3">Managed Role Diff</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/70">
                  {paginatedMembers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-stone-500">
                        No members match your current filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedMembers.map((row) => {
                      const isRowSyncing = syncingUserIds.has(row.user_id);
                      const isChecked = selectedUserIds.has(row.user_id);

                      return (
                        <tr key={row.user_id} className="hover:bg-stone-800/30 transition-colors align-top">
                          <td className="p-3">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => toggleSelectRow(row.user_id)}
                              className="accent-amber-500 cursor-pointer mt-1"
                            />
                          </td>
                          <td className="p-3 min-w-[210px]">
                            <div className="flex items-start gap-2.5">
                              <button
                                type="button"
                                onClick={() => openRosterMember(row.user_id)}
                                title={`Open ${row.name}'s profile`}
                                className="shrink-0 rounded-full cursor-pointer focus:outline-none focus:ring-2 focus:ring-amber-500/50"
                              >
                                <AvatarImage
                                  src={row.avatar_url || row.discord_member?.avatar_url}
                                  alt={row.name}
                                  className="w-8 h-8 rounded-full object-cover border border-stone-700 hover:border-amber-500/60 transition-colors"
                                  fallback={
                                    <div className="w-8 h-8 rounded-full bg-stone-800 border border-stone-700 hover:border-amber-500/60 flex items-center justify-center text-[11px] font-bold text-stone-300 transition-colors">
                                      {getInitials(row.name)}
                                    </div>
                                  }
                                />
                              </button>
                              <div className="min-w-0">
                                <div className="font-semibold text-stone-100 flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openRosterMember(row.user_id)}
                                    title={`Open ${row.name}'s profile`}
                                    className="hover:text-amber-300 hover:underline transition-colors cursor-pointer text-left"
                                  >
                                    {row.name}
                                  </button>
                                  {row.is_super_admin && (
                                    <span className="px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-300 text-[10px]">
                                      Super Admin
                                    </span>
                                  )}
                                  <span
                                    className={`px-1.5 py-0.5 rounded border text-[10px] uppercase ${
                                      row.group === 'core'
                                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                                        : 'bg-stone-800 border-stone-700 text-stone-400'
                                    }`}
                                  >
                                    {row.group}
                                  </span>
                                  {row.status !== 'active' && (
                                    <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-300 text-[10px] uppercase">
                                      {row.status}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-stone-400 mt-0.5">
                                  {row.rank_name || 'No Rank'}
                                  {row.squadrons.length > 0 &&
                                    ` • ${row.squadrons.map((s) => s.abbreviation || s.name).join(', ')}`}
                                </div>
                                <div className="text-[10px] text-stone-500 font-mono mt-0.5">
                                  ID: {row.discord_id || '(none)'}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-3 min-w-[200px]">
                            {row.match_status === 'verified' && row.discord_member && (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-semibold">
                                  <CheckCircle className="w-3 h-3" /> Verified
                                </span>
                                <div className="text-stone-200 font-medium">
                                  {row.discord_member.nick || row.discord_member.global_name || row.discord_member.username}
                                </div>
                                <div className="text-[11px] text-stone-400">
                                  @{row.discord_member.username}
                                </div>
                                {row.nickname_matches === false && (
                                  <div className="text-[10px] text-amber-300">
                                    Expected nick: <span className="font-mono">{row.expected_nick}</span>
                                  </div>
                                )}
                                {row.avatar_outdated && (
                                  <div className="text-[10px] text-sky-300">
                                    Avatar update available (cached)
                                  </div>
                                )}
                              </div>
                            )}

                            {row.match_status === 'id_sync_candidate' && row.suggested_discord_member && (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 text-[10px] font-semibold">
                                  <LinkIcon className="w-3 h-3" /> Match ({row.match_source})
                                </span>
                                <div className="text-stone-200 font-medium">
                                  {row.suggested_discord_member.nick ||
                                    row.suggested_discord_member.global_name ||
                                    row.suggested_discord_member.username}
                                </div>
                                <div className="text-[10px] text-stone-400 font-mono">
                                  {row.suggested_discord_member.id}
                                </div>
                              </div>
                            )}

                            {row.match_status === 'missing_from_discord' && (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-semibold">
                                  <Warning className="w-3 h-3" /> Not in Discord
                                </span>
                                <div className="text-[11px] text-stone-500">
                                  No guild member matched by ID or callsign.
                                </div>
                              </div>
                            )}
                          </td>
                          <td className="p-3 min-w-[260px]">
                            {row.match_status !== 'verified' ? (
                              <span className="text-stone-500 text-[11px]">
                                Link member to Discord to compare roles.
                              </span>
                            ) : !row.has_role_drift && row.invalid_config_roles.length === 0 ? (
                              <div className="inline-flex items-center gap-1.5 text-emerald-300 text-[11px]">
                                <CheckCircle className="w-3.5 h-3.5" />
                                <span>
                                  All {row.expected_role_count} managed role
                                  {row.expected_role_count === 1 ? '' : 's'} synced
                                </span>
                              </div>
                            ) : (
                              <div className="space-y-1.5">
                                {row.missing_roles.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.missing_roles.map((r) => (
                                      <span
                                        key={`m-${r.role_id}`}
                                        title={`Missing expected role • Source: ${r.reasons.map((x) => `${x.category}: ${x.label}`).join(', ')}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-medium"
                                      >
                                        <span>+{r.discord_name || r.label}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {row.extra_roles.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.extra_roles.map((r) => (
                                      <span
                                        key={`e-${r.role_id}`}
                                        title={`Extra managed role not expected • Categories: ${r.categories.join(', ')}`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/15 border border-rose-500/35 text-rose-300 text-[10px] font-medium"
                                      >
                                        <span>-{r.discord_name || r.label}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {row.invalid_config_roles.length > 0 && (
                                  <div className="flex flex-wrap gap-1">
                                    {row.invalid_config_roles.map((r) => (
                                      <span
                                        key={`i-${r.role_id}`}
                                        title={`Configured role ID ${r.role_id} does not exist in Discord guild`}
                                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px]"
                                      >
                                        <Warning className="w-3 h-3" />
                                        <span>Invalid ID: {r.label}</span>
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-right whitespace-nowrap">
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {row.match_status === 'verified' && row.has_role_drift && (
                                <button
                                  type="button"
                                  disabled={isRowSyncing || backoffLeft > 0 || !apiProt?.posting_enabled}
                                  onClick={() => handleSyncSingleRoles(row)}
                                  className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  {isRowSyncing ? (
                                    <CircleNotch className="w-3 h-3 animate-spin" />
                                  ) : (
                                    <ArrowsClockwise className="w-3 h-3" />
                                  )}
                                  <span>Sync Roles</span>
                                </button>
                              )}
                              {row.match_status === 'id_sync_candidate' && (
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => handleLinkSuggestedIds([row])}
                                  className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-sky-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <LinkIcon className="w-3 h-3" />
                                  <span>Link ID</span>
                                </button>
                              )}
                              {row.match_status !== 'verified' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLinkModalMember(row);
                                    setLinkModalDiscordUser(null);
                                    setLinkModalSearch(row.name);
                                    setLinkModalTargetId(row.suggested_discord_member?.id || '');
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-[11px] cursor-pointer"
                                >
                                  Link Manually
                                </button>
                              )}
                              {row.match_status !== 'verified' &&
                                !row.is_super_admin &&
                                !(row.discord_id && row.discord_id === userSession?.id) &&
                                row.status !== 'awol' && (
                                  <button
                                    type="button"
                                    disabled={isMutating}
                                    onClick={() => handleMarkAwol([row.user_id])}
                                    className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-amber-300 text-[11px] cursor-pointer disabled:opacity-50"
                                  >
                                    Mark AWOL
                                  </button>
                                )}
                              {canDeleteMember(row) && (
                                <button
                                  type="button"
                                  disabled={isMutating}
                                  onClick={() => setRemoveTargets([row])}
                                  className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Trash className="w-3 h-3" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-3">
              <PaginationBar
                currentPage={currentPage}
                totalItems={filteredMembers.length}
                pageSize={PAGE_SIZE}
                onPageChange={setCurrentPage}
                itemLabel="members"
              />
            </div>
          </div>
        </div>
      ) : mainTab === 'discord_only' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 bg-stone-900/70 border border-stone-800 rounded-xl p-3">
            <div className="relative flex-1 min-w-[220px]">
              <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={discordOnlySearch}
                onChange={(e) => setDiscordOnlySearch(e.target.value)}
                placeholder="Search Discord username, nickname, or ID..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <label className="inline-flex items-center gap-2 text-xs text-stone-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={discordOnlyGtfoFilter}
                onChange={(e) => setDiscordOnlyGtfoFilter(e.target.checked)}
                className="accent-amber-500 cursor-pointer"
              />
              <span>With GTFO Roles Only</span>
            </label>
          </div>

          <div className="bg-stone-900/75 border border-stone-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-800 bg-stone-950/60 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Discord User</th>
                    <th className="p-3">GTFO / Managed Roles</th>
                    <th className="p-3">Joined</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/70">
                  {paginatedDiscordOnly.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-stone-500">
                        No Discord-only members match your current filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedDiscordOnly.map((dm) => (
                      <tr key={dm.discord_id} className="hover:bg-stone-800/30 transition-colors">
                        <td className="p-3">
                          <div className="flex items-center gap-2.5">
                            <AvatarImage
                              src={dm.avatar_url}
                              alt={dm.username}
                              className="w-8 h-8 rounded-full object-cover border border-stone-700 shrink-0"
                              fallback={
                                <div className="w-8 h-8 rounded-full bg-stone-800 border border-stone-700 flex items-center justify-center text-[11px] font-bold text-stone-300 shrink-0">
                                  {getInitials(dm.nick || dm.global_name || dm.username)}
                                </div>
                              }
                            />
                            <div>
                              <div className="font-semibold text-stone-100">
                                {dm.nick || dm.global_name || dm.username}
                              </div>
                              <div className="text-[11px] text-stone-400">
                                @{dm.username}{' '}
                                <span className="font-mono text-stone-500">• {dm.discord_id}</span>
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {dm.has_core_role && (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[10px] font-semibold">
                                CORE
                              </span>
                            )}
                            {dm.has_member_role && (
                              <span className="px-2 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/40 text-sky-300 text-[10px] font-semibold">
                                Member
                              </span>
                            )}
                            {dm.managed_roles.map((r) => (
                              <span
                                key={r.role_id}
                                className="px-2 py-0.5 rounded-md bg-stone-800 border border-stone-700 text-stone-200 text-[10px]"
                              >
                                {r.label}
                              </span>
                            ))}
                            {!dm.has_core_role &&
                              !dm.has_member_role &&
                              dm.managed_roles.length === 0 && (
                                <span className="text-stone-500 text-[11px]">
                                  No managed roles ({dm.all_roles_count} total)
                                </span>
                              )}
                          </div>
                        </td>
                        <td className="p-3 text-stone-400">{formatDateShort(dm.joined_at)}</td>
                        <td className="p-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setLinkModalDiscordUser(dm);
                              setLinkModalMember(null);
                              setLinkModalSearch(dm.nick || dm.global_name || dm.username);
                              setLinkModalTargetId('');
                            }}
                            className="px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <LinkIcon className="w-3 h-3" />
                            <span>Link to DB Member</span>
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-4 pb-3">
              <PaginationBar
                currentPage={discordOnlyPage}
                totalItems={filteredDiscordOnly.length}
                pageSize={PAGE_SIZE}
                onPageChange={setDiscordOnlyPage}
                itemLabel="Discord members"
              />
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="bg-stone-900/70 border border-stone-800 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={roleMapSearch}
                onChange={(e) => setRoleMapSearch(e.target.value)}
                placeholder="Search managed role name, ID, category, or source..."
                className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
            </div>
            <span className="text-[11px] text-stone-400">
              Airframe ping roles are intentionally excluded from automated role sync.
            </span>
          </div>

          <div className="bg-stone-900/75 border border-stone-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-800 bg-stone-950/60 text-stone-400 uppercase tracking-wider text-[10px]">
                    <th className="p-3">Discord Role</th>
                    <th className="p-3">Category / Sources</th>
                    <th className="p-3">Role ID</th>
                    <th className="p-3 text-right">Expected</th>
                    <th className="p-3 text-right">Actual (Verified)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-800/70">
                  {filteredRoleMap.map((r) => {
                    const hasMismatch = r.expected_member_count !== r.actual_member_count;
                    return (
                      <tr key={r.role_id} className="hover:bg-stone-800/30 transition-colors">
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0 border border-stone-700"
                              style={{ backgroundColor: r.color_hex || '#57534e' }}
                            />
                            <span className="font-semibold text-stone-100">
                              {r.discord_name || r.label}
                            </span>
                            {!r.exists_in_discord && (
                              <span className="px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[10px]">
                                Missing in Guild
                              </span>
                            )}
                            {r.managed && (
                              <span className="px-1.5 py-0.5 rounded bg-stone-800 border border-stone-700 text-stone-400 text-[10px]">
                                Bot-Managed
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="flex flex-wrap gap-1">
                            {r.sources.map((src, idx) => {
                              const meta = categoryBadgeMeta(src.category);
                              return (
                                <span
                                  key={`${src.category}-${src.entity_id}-${idx}`}
                                  className={`px-2 py-0.5 rounded-md border text-[10px] ${meta.className}`}
                                >
                                  {meta.label}: {src.label}
                                </span>
                              );
                            })}
                          </div>
                        </td>
                        <td className="p-3 font-mono text-[11px] text-stone-400">{r.role_id}</td>
                        <td className="p-3 text-right tabular-nums text-stone-200 font-semibold">
                          {r.expected_member_count}
                        </td>
                        <td
                          className={`p-3 text-right tabular-nums font-semibold ${
                            hasMismatch ? 'text-amber-400' : 'text-emerald-400'
                          }`}
                        >
                          {r.actual_member_count}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Users Modal */}
      <FloatingModalWindow
        isOpen={removeTargets.length > 0}
        onClose={() => !isRemoving && setRemoveTargets([])}
        title="Delete Users from Database"
        subtitle="Permanent database deletion. Super Admins and your own account cannot be deleted."
        defaultWidth={560}
        minWidth={420}
        borderClassName="border-rose-500/40"
      >
        <div className="p-5 space-y-4 text-xs">
          <div className="bg-rose-950/30 border border-rose-500/35 rounded-xl p-3.5 text-rose-200 flex items-start gap-2.5">
            <UserMinus className="w-5 h-5 shrink-0 text-rose-400 mt-0.5" />
            <div>
              <p className="font-semibold">
                You are about to permanently delete {removeTargets.length} user record
                {removeTargets.length === 1 ? '' : 's'}.
              </p>
              <p className="text-rose-300/85 mt-1">
                Consider using <strong>Mark AWOL</strong> instead if you want to preserve service records.
              </p>
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto bg-stone-950 border border-stone-800 rounded-lg divide-y divide-stone-800/70">
            {removeTargets.map((m) => (
              <div key={m.user_id} className="px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-semibold text-stone-100 truncate">{m.name}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold shrink-0 ${
                      m.match_status === 'verified'
                        ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        : m.match_status === 'id_sync_candidate'
                          ? 'bg-sky-500/15 border-sky-500/40 text-sky-300'
                          : 'bg-rose-500/15 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    {m.match_status === 'verified'
                      ? 'Still in Discord'
                      : m.match_status === 'id_sync_candidate'
                        ? 'ID Candidate'
                        : 'Not in Discord'}
                  </span>
                </div>
                <span className="text-stone-500 font-mono text-[10px] shrink-0">
                  DB #{m.user_id} • {m.discord_id || '(no Discord ID)'}
                </span>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isRemoving}
              onClick={() => setRemoveTargets([])}
              className="px-3.5 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isRemoving}
              onClick={handleConfirmRemove}
              className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isRemoving ? <CircleNotch className="w-3.5 h-3.5 animate-spin" /> : <Trash className="w-3.5 h-3.5" />}
              <span>Confirm Delete ({removeTargets.length})</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>

      {/* Link Member Modal */}
      <FloatingModalWindow
        isOpen={linkModalMember !== null || linkModalDiscordUser !== null}
        onClose={() => {
          if (!isLinking) {
            setLinkModalMember(null);
            setLinkModalDiscordUser(null);
            setLinkModalTargetId('');
            setLinkModalSearch('');
          }
        }}
        title={
          linkModalMember
            ? `Link ${linkModalMember.name} to a Discord User`
            : linkModalDiscordUser
              ? `Link @${linkModalDiscordUser.username} to a DB Member`
              : 'Link Member'
        }
        subtitle="Uses the cached Discord guild snapshot (0 Discord API calls)."
        defaultWidth={580}
        minWidth={420}
      >
        <div className="p-5 space-y-4 text-xs">
          <div className="relative">
            <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={linkModalSearch}
              onChange={(e) => setLinkModalSearch(e.target.value)}
              placeholder={
                linkModalMember
                  ? 'Search Discord users by nickname, username, or ID...'
                  : 'Search unmatched DB members by callsign...'
              }
              className="w-full pl-9 pr-3 py-2 rounded-lg bg-stone-950 border border-stone-800 text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
          </div>

          <div className="max-h-64 overflow-y-auto bg-stone-950 border border-stone-800 rounded-lg divide-y divide-stone-800/70">
            {linkModalOptions.length === 0 ? (
              <div className="p-4 text-center text-stone-500">No matching candidates found.</div>
            ) : (
              linkModalOptions.map((opt) => {
                const selected = linkModalTargetId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setLinkModalTargetId(opt.id)}
                    className={`w-full px-3 py-2.5 flex items-center gap-3 text-left transition-colors cursor-pointer ${
                      selected ? 'bg-amber-500/15 border-l-2 border-amber-500' : 'hover:bg-stone-900'
                    }`}
                  >
                    <AvatarImage
                      src={opt.avatar}
                      alt={opt.title}
                      className="w-7 h-7 rounded-full object-cover border border-stone-700 shrink-0"
                      fallback={
                        <div className="w-7 h-7 rounded-full bg-stone-800 border border-stone-700 flex items-center justify-center text-[10px] font-bold text-stone-300 shrink-0">
                          {getInitials(opt.title)}
                        </div>
                      }
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-stone-100 truncate">{opt.title}</div>
                      <div className="text-[10px] text-stone-400 font-mono truncate">{opt.subtitle}</div>
                    </div>
                    {selected && <CheckCircle className="w-4 h-4 text-amber-400 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={isLinking}
              onClick={() => {
                setLinkModalMember(null);
                setLinkModalDiscordUser(null);
                setLinkModalTargetId('');
                setLinkModalSearch('');
              }}
              className="px-3.5 py-2 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-200 cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isLinking || !linkModalTargetId}
              onClick={handleSubmitManualLink}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isLinking ? <CircleNotch className="w-3.5 h-3.5 animate-spin" /> : <LinkIcon className="w-3.5 h-3.5" />}
              <span>Save Link</span>
            </button>
          </div>
        </div>
      </FloatingModalWindow>
    </div>
  );
};
