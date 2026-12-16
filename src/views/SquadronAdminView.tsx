import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowLeft,
  ArrowsClockwise,
  Broadcast,
  Check,
  CheckCircle,
  CircleNotch,
  Crown,
  DiscordLogo,
  FloppyDisk,
  GraduationCap,
  MagnifyingGlass,
  Plus,
  Radio,
  ShieldStar,
  Trash,
  UploadSimple,
  UserPlus,
  UsersFour,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { MarkdownEditor } from '../components/MarkdownEditor';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  addAdminSquadronRosterMember,
  AdminSquadronCallsign,
  AdminSquadronFrequency,
  AdminSquadronOptions,
  AdminSquadronQualificationRule,
  AdminSquadronRecord,
  createAdminSquadron,
  deleteAdminSquadron,
  fetchAdminSquadrons,
  removeAdminSquadronRosterMember,
  SquadronPositionCode,
  SquadronRosterMember,
  updateAdminSquadron,
  updateAdminSquadronRosterMember,
} from '../services/squadronManagementService';
import { formatShortDate } from '../utils/formatters';
import { htmlToSimpleMarkdown } from '../utils/markdown';

type AdminSubTab = 'identity' | 'roster' | 'comms' | 'qualifications' | 'discord';

const MAX_LOGO_BYTES = 8 * 1024 * 1024;

function getPositionBadgeClass(position: SquadronPositionCode): string {
  switch (position) {
    case 'co':
      return 'bg-emerald-500/20 border-emerald-500/45 text-emerald-300';
    case 'xo':
      return 'bg-sky-500/20 border-sky-500/45 text-sky-300';
    case 'fl':
      return 'bg-amber-500/20 border-amber-500/45 text-amber-300';
    case 'fi':
      return 'bg-rose-500/20 border-rose-500/45 text-rose-300';
    default:
      return 'bg-stone-800 border-stone-700 text-stone-300';
  }
}

export interface SquadronAdminViewProps {
  initialSquadronId?: number | 'new' | null;
  onBack: () => void;
  onOpenLeadership?: (squadronId: number) => void;
}

export const SquadronAdminView: React.FC<SquadronAdminViewProps> = ({
  initialSquadronId = null,
  onBack,
  onOpenLeadership,
}) => {
  const {
    settings,
    userSession,
    openRosterMember,
    refreshTaskforceData,
    addLog,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [squadrons, setSquadrons] = useState<AdminSquadronRecord[]>([]);
  const [options, setOptions] = useState<AdminSquadronOptions>({
    airframes: [],
    certificates: [],
    users: [],
    positions: [],
    radio_bands: ['UHF', 'VHF', 'HF', 'MIDS'],
    radio_modulations: [
      { value: 'AM', label: 'AM' },
      { value: 'FM', label: 'FM' },
      { value: 'MIDS', label: 'MIDS (Datalink)' },
    ],
  });

  const [selectedId, setSelectedId] = useState<number | 'new' | null>(initialSquadronId);
  const [activeSubTab, setActiveSubTab] = useState<AdminSubTab>('identity');
  const [sidebarSearch, setSidebarSearch] = useState('');

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Form state for create / edit
  const [abbreviation, setAbbreviation] = useState('');
  const [name, setName] = useState('');
  const [nickname, setNickname] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isOpfor, setIsOpfor] = useState(false);
  const [description, setDescription] = useState('');
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [removeLogo, setRemoveLogo] = useState(false);
  const [selectedAirframeIds, setSelectedAirframeIds] = useState<number[]>([]);
  const [airframeSearch, setAirframeSearch] = useState('');
  const [liveries, setLiveries] = useState<string[]>([]);
  const [liveryInput, setLiveryInput] = useState('');

  const [callsigns, setCallsigns] = useState<AdminSquadronCallsign[]>([]);
  const [frequencies, setFrequencies] = useState<AdminSquadronFrequency[]>([]);

  const [qualRulesOperator, setQualRulesOperator] = useState<'AND' | 'OR'>('AND');
  const [qualRules, setQualRules] = useState<AdminSquadronQualificationRule[]>([]);
  const [certificateIds, setCertificateIds] = useState<number[]>([]);
  const [certSearch, setCertSearch] = useState('');

  const [discordRole, setDiscordRole] = useState('');
  const [discordWebhook, setDiscordWebhook] = useState('');

  const [confirmDeleteSquadron, setConfirmDeleteSquadron] = useState(false);

  // Roster management state (for existing squadron)
  const [rosterSearch, setRosterSearch] = useState('');
  const [flightIdDrafts, setFlightIdDrafts] = useState<Record<number, string>>({});
  const [rosterBusyId, setRosterBusyId] = useState<number | null>(null);
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<number | null>(null);

  // Add Member to Roster state
  const [addMemberSearch, setAddMemberSearch] = useState('');
  const [addMemberUserId, setAddMemberUserId] = useState('');
  const [addMemberPosition, setAddMemberPosition] = useState<SquadronPositionCode>('av');
  const [addMemberFlightId, setAddMemberFlightId] = useState('');
  const [addMemberReplaceExisting, setAddMemberReplaceExisting] = useState(true);
  const [addMemberOverrideQuals, setAddMemberOverrideQuals] = useState(false);
  const [requiresOverrideWarning, setRequiresOverrideWarning] = useState<string[] | null>(null);
  const [isAddingMember, setIsAddingMember] = useState(false);

  const populateFormFromRecord = useCallback((sq: AdminSquadronRecord | null) => {
    setConfirmDeleteSquadron(false);
    setConfirmRemoveUserId(null);
    setRequiresOverrideWarning(null);
    setAddMemberOverrideQuals(false);
    setAddMemberUserId('');
    setAddMemberFlightId('');
    setAddMemberPosition('av');

    if (!sq) {
      setAbbreviation('');
      setName('');
      setNickname('');
      setSortOrder('0');
      setIsOpfor(false);
      setDescription('');
      setLogoPreview(null);
      setLogoDataUrl(null);
      setRemoveLogo(false);
      setSelectedAirframeIds([]);
      setLiveries([]);
      setCallsigns([]);
      setFrequencies([]);
      setQualRulesOperator('AND');
      setQualRules([]);
      setCertificateIds([]);
      setDiscordRole('');
      setDiscordWebhook('');
      setFlightIdDrafts({});
      return;
    }

    setAbbreviation(sq.abbreviation || '');
    setName(sq.name || '');
    setNickname(sq.nickname || '');
    setSortOrder(String(sq.sort_order ?? 0));
    setIsOpfor(Boolean(sq.is_opfor));
    setDescription(sq.description ? htmlToSimpleMarkdown(sq.description) : '');
    setLogoPreview(sq.image_url || null);
    setLogoDataUrl(null);
    setRemoveLogo(false);
    setSelectedAirframeIds(sq.airframe_ids || []);
    setLiveries(sq.liveries || []);
    setCallsigns(sq.callsigns || []);
    setFrequencies(sq.frequencies || []);
    setQualRulesOperator(sq.qualification_rules_operator === 'OR' ? 'OR' : 'AND');
    setQualRules(sq.qualification_rules || []);
    setCertificateIds(sq.certificate_ids || []);
    setDiscordRole(sq.discord_role || '');
    setDiscordWebhook(sq.discord_webhook || '');

    const drafts: Record<number, string> = {};
    (sq.roster || []).forEach((m) => {
      drafts[m.id] = m.flight_identifier ?? '';
    });
    setFlightIdDrafts(drafts);
  }, []);

  const loadAdminData = useCallback(
    async (silent = false, targetSelectId?: number | 'new' | null) => {
      if (silent) setIsRefreshing(true);
      else setIsLoading(true);
      setErrorMsg(null);

      try {
        const res = await fetchAdminSquadrons(baseUrl, userSession?.accessToken);
        const list = Array.isArray(res.items) ? res.items : [];
        setSquadrons(list);
        if (res.options) {
          setOptions(res.options);
        }

        const resolvedSelection =
          targetSelectId !== undefined
            ? targetSelectId
            : selectedId !== null &&
                (selectedId === 'new' || list.some((s) => s.id === selectedId))
              ? selectedId
              : list[0]?.id ?? 'new';

        setSelectedId(resolvedSelection);
        if (resolvedSelection === 'new') {
          populateFormFromRecord(null);
        } else {
          const found = list.find((s) => s.id === resolvedSelection) ?? list[0] ?? null;
          populateFormFromRecord(found);
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load S5 Squadron Administration data.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, userSession?.accessToken, selectedId, populateFormFromRecord]
  );

  useEffect(() => {
    void loadAdminData(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, userSession?.accessToken]);

  const activeSquadron = useMemo(
    () =>
      selectedId && selectedId !== 'new'
        ? squadrons.find((s) => s.id === selectedId) ?? null
        : null,
    [squadrons, selectedId]
  );

  const handleSelectSquadron = (sq: AdminSquadronRecord) => {
    setErrorMsg(null);
    setStatusBanner(null);
    setSelectedId(sq.id);
    populateFormFromRecord(sq);
  };

  const handleStartNewSquadron = () => {
    setErrorMsg(null);
    setStatusBanner(null);
    setSelectedId('new');
    setActiveSubTab('identity');
    populateFormFromRecord(null);
  };

  const handleLogoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_LOGO_BYTES) {
      setErrorMsg('Squadron logo must be 8 MB or smaller.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setLogoPreview(reader.result);
        setRemoveLogo(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveSquadron = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setErrorMsg(null);
    setStatusBanner(null);

    if (!abbreviation.trim() || !name.trim() || !discordRole.trim()) {
      setErrorMsg('Abbreviation, Name, and Discord Role ID are required.');
      return;
    }
    if (!/^\d+$/.test(discordRole.trim())) {
      setErrorMsg('Discord Role ID must be a numeric Discord role snowflake.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        abbreviation: abbreviation.trim(),
        name: name.trim(),
        nickname: nickname.trim() || null,
        is_opfor: isOpfor,
        sort_order: Number.isFinite(Number(sortOrder)) ? Math.max(0, Number(sortOrder)) : 0,
        description: description.trim() || null,
        image_data_url: logoDataUrl || undefined,
        remove_image: removeLogo || undefined,
        discord_role: discordRole.trim(),
        discord_webhook: discordWebhook.trim() || null,
        airframe_ids: selectedAirframeIds,
        qualification_rules_operator: qualRulesOperator,
        qualification_rules: qualRules.filter((r) => r.certificate_ids.length > 0),
        certificate_ids: certificateIds,
        callsigns: callsigns.filter((c) => c.callsign.trim() !== ''),
        frequencies: frequencies.filter((f) => f.name.trim() !== '' && f.frequency.trim() !== ''),
        liveries,
      };

      const res =
        selectedId === 'new' || !activeSquadron
          ? await createAdminSquadron(baseUrl, payload, userSession?.accessToken)
          : await updateAdminSquadron(baseUrl, activeSquadron.id, payload, userSession?.accessToken);

      if (!res.success || !res.item) {
        throw new Error('Failed to save squadron.');
      }

      const msg = res.message || `Saved ${res.item.name}.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      await loadAdminData(true, res.item.id);
      void refreshTaskforceData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save squadron.';
      setErrorMsg(msg);
      addLog('error', 'PORTAL', `Squadron save failed: ${msg}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteSquadron = async () => {
    if (!activeSquadron) return;
    setIsSaving(true);
    setErrorMsg(null);
    try {
      const res = await deleteAdminSquadron(baseUrl, activeSquadron.id, userSession?.accessToken);
      if (!res.success) {
        throw new Error('Failed to delete squadron.');
      }
      const msg = res.message || `Deleted ${activeSquadron.name}.`;
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      setConfirmDeleteSquadron(false);
      await loadAdminData(true, null);
      void refreshTaskforceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete squadron.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAddMember = async () => {
    if (!activeSquadron || !addMemberUserId) return;
    setIsAddingMember(true);
    setErrorMsg(null);
    setRequiresOverrideWarning(null);

    try {
      const res = await addAdminSquadronRosterMember(
        baseUrl,
        activeSquadron.id,
        {
          user_id: Number(addMemberUserId),
          position: addMemberPosition,
          flight_identifier: addMemberFlightId.trim() || null,
          override_qualifications: addMemberOverrideQuals,
          replace_existing: addMemberReplaceExisting,
        },
        userSession?.accessToken
      );

      if (!res.success) {
        if (res.requires_override) {
          setRequiresOverrideWarning(res.missing_qualifications || []);
        }
        throw new Error(res.error || 'Failed to add member to squadron.');
      }

      const msg = res.message || 'Member added to squadron.';
      setStatusBanner(msg);
      addLog('success', 'PORTAL', msg);
      setAddMemberUserId('');
      setAddMemberFlightId('');
      setAddMemberPosition('av');
      setAddMemberOverrideQuals(false);
      setRequiresOverrideWarning(null);
      await loadAdminData(true, activeSquadron.id);
      void refreshTaskforceData();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to add member.';
      setErrorMsg(msg);
    } finally {
      setIsAddingMember(false);
    }
  };

  const handleAdminRosterPosition = async (
    member: SquadronRosterMember,
    newPosition: SquadronPositionCode
  ) => {
    if (!activeSquadron || newPosition === member.position) return;
    setRosterBusyId(member.id);
    setErrorMsg(null);
    try {
      const res = await updateAdminSquadronRosterMember(
        baseUrl,
        activeSquadron.id,
        member.id,
        { position: newPosition },
        userSession?.accessToken
      );
      if (Array.isArray(res.roster)) {
        setSquadrons((prev) =>
          prev.map((sq) => (sq.id === activeSquadron.id ? { ...sq, roster: res.roster! } : sq))
        );
      }
      setStatusBanner(res.message || `Updated ${member.callsign}'s position.`);
      void refreshTaskforceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update position.');
    } finally {
      setRosterBusyId(null);
    }
  };

  const handleAdminRosterFlightId = async (member: SquadronRosterMember) => {
    if (!activeSquadron) return;
    const draft = (flightIdDrafts[member.id] ?? '').trim();
    if (draft === (member.flight_identifier ?? '').trim()) return;

    setRosterBusyId(member.id);
    setErrorMsg(null);
    try {
      const res = await updateAdminSquadronRosterMember(
        baseUrl,
        activeSquadron.id,
        member.id,
        { flight_identifier: draft !== '' ? draft : null },
        userSession?.accessToken
      );
      if (Array.isArray(res.roster)) {
        setSquadrons((prev) =>
          prev.map((sq) => (sq.id === activeSquadron.id ? { ...sq, roster: res.roster! } : sq))
        );
      }
      setStatusBanner(res.message || `Updated ${member.callsign}'s flight identifier.`);
      void refreshTaskforceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update flight identifier.');
    } finally {
      setRosterBusyId(null);
    }
  };

  const handleAdminRosterRemove = async (member: SquadronRosterMember) => {
    if (!activeSquadron) return;
    setRosterBusyId(member.id);
    setErrorMsg(null);
    try {
      const res = await removeAdminSquadronRosterMember(
        baseUrl,
        activeSquadron.id,
        member.id,
        userSession?.accessToken
      );
      setConfirmRemoveUserId(null);
      setStatusBanner(res.message || `Removed ${member.callsign} from ${activeSquadron.name}.`);
      await loadAdminData(true, activeSquadron.id);
      void refreshTaskforceData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove member.');
    } finally {
      setRosterBusyId(null);
    }
  };

  const filteredSidebarSquadrons = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    if (!q) return squadrons;
    return squadrons.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.abbreviation.toLowerCase().includes(q) ||
        (s.nickname && s.nickname.toLowerCase().includes(q))
    );
  }, [squadrons, sidebarSearch]);

  const filteredAirframesList = useMemo(() => {
    const q = airframeSearch.trim().toLowerCase();
    return options.airframes.filter(
      (af) =>
        !q ||
        af.name.toLowerCase().includes(q) ||
        (af.abbreviation && af.abbreviation.toLowerCase().includes(q))
    );
  }, [options.airframes, airframeSearch]);

  const filteredCertificates = useMemo(() => {
    const q = certSearch.trim().toLowerCase();
    return options.certificates.filter(
      (c) =>
        !q ||
        c.name.toLowerCase().includes(q) ||
        (c.code && c.code.toLowerCase().includes(q)) ||
        c.airframe_label.toLowerCase().includes(q)
    );
  }, [options.certificates, certSearch]);

  const availableAddMembers = useMemo(() => {
    const existingIds = new Set((activeSquadron?.roster || []).map((m) => m.id));
    const q = addMemberSearch.trim().toLowerCase();
    return options.users.filter((u) => {
      if (existingIds.has(u.id)) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.grade.toLowerCase().includes(q) ||
        u.squadron_names.some((sn) => sn.toLowerCase().includes(q))
      );
    });
  }, [options.users, activeSquadron?.roster, addMemberSearch]);

  const filteredRoster = useMemo(() => {
    const roster = activeSquadron?.roster || [];
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return roster;
    return roster.filter(
      (m) =>
        m.callsign.toLowerCase().includes(q) ||
        (m.flight_identifier && m.flight_identifier.toLowerCase().includes(q)) ||
        m.position_label.toLowerCase().includes(q) ||
        (m.primary_airframe && m.primary_airframe.toLowerCase().includes(q))
    );
  }, [activeSquadron?.roster, rosterSearch]);

  const selectedSquadronAirframes = useMemo(
    () => options.airframes.filter((af) => selectedAirframeIds.includes(af.id)),
    [options.airframes, selectedAirframeIds]
  );

  return (
    <div className="space-y-6 pb-12 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Super Admin Squadrons breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          { label: 'Squadrons', icon: <AirplaneTilt className="w-3.5 h-3.5" />, onClick: onBack },
          {
            label: 'Squadron Administration',
            icon: <Crown className="w-3.5 h-3.5" />,
            badge: squadrons.length || undefined,
          },
        ]}
        badges={
          <span className="px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold uppercase tracking-wider flex items-center gap-1">
            <Crown className="w-3 h-3 text-amber-400" weight="fill" />
            <span>Super Admin</span>
          </span>
        }
        title="Squadron Administration"
        subtitle="Create, configure, and manage every aspect of Task Force squadrons, rosters, callsigns, frequencies, baseline qualifications, and Discord integration."
        actions={
          <>
            <button
              type="button"
              onClick={onBack}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-amber-400" />
              <span>Back to Squadrons</span>
            </button>

            <button
              type="button"
              onClick={() => void loadAdminData(true)}
              disabled={isRefreshing || isLoading}
              className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${isRefreshing ? 'animate-spin' : ''}`}
              />
              <span>Refresh</span>
            </button>

            {onOpenLeadership && activeSquadron && (
              <button
                type="button"
                onClick={() => onOpenLeadership(activeSquadron.id)}
                className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <ShieldStar className="w-3.5 h-3.5 text-amber-400" />
                <span>Leadership Roster View</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleStartNewSquadron}
              className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow"
            >
              <Plus className="w-4 h-4" weight="bold" />
              <span>Create Squadron</span>
            </button>
          </>
        }
      />

      {errorMsg && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 px-4 py-3 text-xs text-red-300 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-red-300 hover:text-red-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {statusBanner && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
            <span>{statusBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="text-emerald-300 hover:text-emerald-100 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-12 text-center text-xs text-stone-400 flex items-center justify-center gap-2">
          <CircleNotch className="w-5 h-5 animate-spin text-amber-400" />
          <span>Loading S5 Squadron Administration...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Left Master List */}
          <aside className="xl:col-span-3 rounded-2xl border border-stone-800 bg-stone-900/90 p-4 space-y-3 shadow-xl">
            <div className="relative">
              <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder="Filter squadrons..."
                className="w-full pl-8 pr-7 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
              />
              {sidebarSearch && (
                <button
                  type="button"
                  onClick={() => setSidebarSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleStartNewSquadron}
              className={`w-full px-3 py-2.5 rounded-xl border border-dashed text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                selectedId === 'new'
                  ? 'bg-amber-500/20 border-amber-500/60 text-amber-300'
                  : 'bg-stone-950/60 border-stone-700 text-stone-300 hover:border-amber-500/40 hover:text-amber-300'
              }`}
            >
              <Plus className="w-4 h-4" />
              <span>New Squadron</span>
            </button>

            <div className="space-y-1.5 max-h-[68vh] overflow-y-auto pr-1">
              {filteredSidebarSquadrons.map((sq) => {
                const active = selectedId === sq.id;
                return (
                  <button
                    key={sq.id}
                    type="button"
                    onClick={() => handleSelectSquadron(sq)}
                    className={`w-full p-2.5 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-500/60 text-amber-100'
                        : 'bg-stone-950/70 border-stone-800/80 hover:border-stone-700 text-stone-300'
                    }`}
                  >
                    <div className="w-10 h-10 rounded-lg bg-stone-900 border border-stone-800 p-1 flex items-center justify-center shrink-0">
                      {sq.image_url ? (
                        <img
                          src={sq.image_url}
                          alt={sq.name}
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <AirplaneTilt className="w-5 h-5 text-stone-500" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[11px] font-bold text-amber-400 truncate">
                          {sq.abbreviation}
                        </span>
                        {sq.is_opfor && (
                          <span className="px-1 py-0.2 rounded bg-rose-500/20 text-rose-300 text-[9px] font-bold uppercase">
                            OPFOR
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-stone-100 truncate">{sq.name}</div>
                      <div className="text-[11px] text-stone-500">
                        {sq.roster.length} member{sq.roster.length === 1 ? '' : 's'} •{' '}
                        {sq.airframe_ids.length} airframe{sq.airframe_ids.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Workspace */}
          <div className="xl:col-span-9 rounded-2xl border border-stone-800 bg-stone-900/90 shadow-xl overflow-hidden">
            {/* Workspace Header + Sub-tabs */}
            <div className="p-5 border-b border-stone-800 bg-stone-950/60 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="w-12 h-12 rounded-xl bg-stone-900 border border-stone-800 p-1.5 flex items-center justify-center shrink-0">
                    {logoPreview ? (
                      <img
                        src={logoPreview}
                        alt={name || 'Squadron'}
                        className="max-h-full max-w-full object-contain"
                      />
                    ) : (
                      <AirplaneTilt className="w-6 h-6 text-amber-400" />
                    )}
                  </div>
                  <div>
                    <h2 className="font-display font-bold text-lg text-stone-100">
                      {selectedId === 'new'
                        ? 'Create New Squadron'
                        : activeSquadron
                          ? `${activeSquadron.abbreviation} — ${activeSquadron.name}`
                          : 'Squadron Configuration'}
                    </h2>
                    <p className="text-xs text-stone-400">
                      {selectedId === 'new'
                        ? 'Configure squadron identity, airframes, comms, qualifications, and Discord role.'
                        : 'Edit any squadron specification or manage assigned squadron personnel.'}
                    </p>
                  </div>
                </div>

                {activeSubTab !== 'roster' && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveSquadron()}
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow shrink-0 self-start sm:self-auto"
                  >
                    {isSaving ? (
                      <CircleNotch className="w-4 h-4 animate-spin" />
                    ) : (
                      <FloppyDisk className="w-4 h-4" weight="bold" />
                    )}
                    <span>{selectedId === 'new' ? 'Create Squadron' : 'Save Changes'}</span>
                  </button>
                )}
              </div>

              {/* Sub-tab Strip */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    {
                      id: 'identity' as AdminSubTab,
                      label: 'Identity & Airframes',
                      icon: <AirplaneTilt className="w-3.5 h-3.5" />,
                    },
                    ...(activeSquadron
                      ? [
                          {
                            id: 'roster' as AdminSubTab,
                            label: `Squadron Roster (${activeSquadron.roster.length})`,
                            icon: <UsersFour className="w-3.5 h-3.5" />,
                          },
                        ]
                      : []),
                    {
                      id: 'comms' as AdminSubTab,
                      label: `Callsigns & Freqs (${callsigns.length}/${frequencies.length})`,
                      icon: <Broadcast className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'qualifications' as AdminSubTab,
                      label: 'Baseline Qualifications',
                      icon: <GraduationCap className="w-3.5 h-3.5" />,
                    },
                    {
                      id: 'discord' as AdminSubTab,
                      label: 'Discord & Danger Zone',
                      icon: <DiscordLogo className="w-3.5 h-3.5" />,
                    },
                  ]
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveSubTab(tab.id)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      activeSubTab === tab.id
                        ? 'bg-amber-500/20 border-amber-500/55 text-amber-200'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200 hover:border-stone-700'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Sub-tab Body */}
            <div className="p-5 space-y-6">
              {/* 1. IDENTITY & AIRFRAMES */}
              {activeSubTab === 'identity' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase text-stone-400">
                        Abbreviation <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={abbreviation}
                        onChange={(e) => setAbbreviation(e.target.value)}
                        placeholder="e.g. 507th FS"
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                    <div className="space-y-1 lg:col-span-2">
                      <label className="block text-[11px] font-bold uppercase text-stone-400">
                        Squadron Name <span className="text-amber-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="e.g. 507th Fighter Squadron"
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase text-stone-400">
                        Nickname
                      </label>
                      <input
                        type="text"
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="e.g. Daggers"
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                    {/* Logo Upload */}
                    <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                      <div className="text-[11px] font-bold uppercase text-stone-400">
                        Squadron Logo
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="w-16 h-16 rounded-xl bg-stone-900 border border-stone-800 p-2 flex items-center justify-center shrink-0">
                          {logoPreview ? (
                            <img
                              src={logoPreview}
                              alt="Squadron logo preview"
                              className="max-h-full max-w-full object-contain"
                            />
                          ) : (
                            <AirplaneTilt className="w-7 h-7 text-stone-600" />
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <label className="px-3 py-1.5 rounded-lg bg-stone-800 hover:bg-stone-700 border border-stone-700 text-xs font-semibold text-stone-200 inline-flex items-center gap-1.5 cursor-pointer">
                            <UploadSimple className="w-3.5 h-3.5 text-amber-400" />
                            <span>Upload Logo</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                              onChange={handleLogoFileChange}
                              className="hidden"
                            />
                          </label>
                          {logoPreview && (
                            <button
                              type="button"
                              onClick={() => {
                                setLogoPreview(null);
                                setLogoDataUrl(null);
                                setRemoveLogo(true);
                              }}
                              className="block text-[11px] text-red-400 hover:text-red-300 cursor-pointer"
                            >
                              Remove logo
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <label className="block text-[11px] font-bold uppercase text-stone-400">
                        Sort Order
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={sortOrder}
                        onChange={(e) => setSortOrder(e.target.value)}
                        className="w-full h-9 px-3 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                      />
                    </div>

                    <label className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={isOpfor}
                        onChange={(e) => setIsOpfor(e.target.checked)}
                        className="mt-0.5 rounded border-stone-700 bg-stone-950 text-amber-500"
                      />
                      <span>
                        <span className="block text-xs font-bold text-stone-200">
                          OPFOR Squadron
                        </span>
                        <span className="block text-[11px] text-stone-400 mt-0.5">
                          Allows CORE members of this squadron to RSVP as OPFOR on OPFOR-enabled
                          campaign sorties.
                        </span>
                      </span>
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-bold uppercase text-stone-400">
                      Squadron Description &amp; Lore
                    </label>
                    <MarkdownEditor
                      value={description}
                      onChange={setDescription}
                      placeholder="Squadron mission, doctrine, history..."
                      minHeightClass="min-h-[140px]"
                      compactPreview
                    />
                  </div>

                  {/* Assigned Airframes */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-bold uppercase text-amber-400">
                          Assigned Airframes ({selectedAirframeIds.length})
                        </div>
                        <p className="text-[11px] text-stone-400">
                          Airframes this squadron operates (used for callsign assignment &amp;
                          display).
                        </p>
                      </div>
                      <input
                        type="text"
                        value={airframeSearch}
                        onChange={(e) => setAirframeSearch(e.target.value)}
                        placeholder="Filter airframes..."
                        className="w-full sm:w-56 h-8 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-52 overflow-y-auto">
                      {filteredAirframesList.map((af) => {
                        const selected = selectedAirframeIds.includes(af.id);
                        const assignedElsewhere =
                          af.squadron_id &&
                          (!activeSquadron || af.squadron_id !== activeSquadron.id);
                        return (
                          <button
                            key={af.id}
                            type="button"
                            onClick={() =>
                              setSelectedAirframeIds((prev) =>
                                selected ? prev.filter((id) => id !== af.id) : [...prev, af.id]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                              selected
                                ? 'bg-amber-500/20 border-amber-500/60 text-amber-200'
                                : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3 text-amber-400" weight="bold" />}
                            <span>{af.name}</span>
                            {assignedElsewhere && af.squadron_name && (
                              <span className="text-[10px] text-stone-500">
                                ({af.squadron_name})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Liveries */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="text-[11px] font-bold uppercase text-stone-400">
                      Squadron Liveries ({liveries.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {liveries.map((liv) => (
                        <span
                          key={liv}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-stone-900 border border-stone-700 text-xs text-stone-200"
                        >
                          <span>{liv}</span>
                          <button
                            type="button"
                            onClick={() => setLiveries((prev) => prev.filter((x) => x !== liv))}
                            className="text-stone-400 hover:text-red-300 cursor-pointer"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={liveryInput}
                        onChange={(e) => setLiveryInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const val = liveryInput.trim();
                            if (val && !liveries.includes(val)) {
                              setLiveries((prev) => [...prev, val]);
                            }
                            setLiveryInput('');
                          }
                        }}
                        placeholder="Add livery name..."
                        className="flex-1 h-8 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
                      />
                      <button
                        type="button"
                        disabled={!liveryInput.trim()}
                        onClick={() => {
                          const val = liveryInput.trim();
                          if (val && !liveries.includes(val)) {
                            setLiveries((prev) => [...prev, val]);
                          }
                          setLiveryInput('');
                        }}
                        className="h-8 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-xs font-semibold text-stone-200 cursor-pointer disabled:opacity-40"
                      >
                        Add Livery
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* 2. SQUADRON ROSTER (FULL ADMIN CONTROL) */}
              {activeSubTab === 'roster' && activeSquadron && (
                <div className="space-y-6">
                  {/* Add Member Card */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add Member to {activeSquadron.abbreviation}</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        value={addMemberSearch}
                        onChange={(e) => setAddMemberSearch(e.target.value)}
                        placeholder="Search member..."
                        className="md:col-span-3 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                      />
                      <select
                        value={addMemberUserId}
                        onChange={(e) => {
                          setAddMemberUserId(e.target.value);
                          setRequiresOverrideWarning(null);
                        }}
                        className="md:col-span-4 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                      >
                        <option value="">
                          Select member ({availableAddMembers.length} available)...
                        </option>
                        {availableAddMembers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name} ({u.grade})
                            {u.squadron_names.length > 0
                              ? ` — ${u.squadron_names.join(', ')}`
                              : ''}
                          </option>
                        ))}
                      </select>
                      <select
                        value={addMemberPosition}
                        onChange={(e) =>
                          setAddMemberPosition(e.target.value as SquadronPositionCode)
                        }
                        className="md:col-span-3 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 focus:outline-none focus:border-amber-500/60"
                      >
                        {options.positions.map((pos) => (
                          <option key={pos.value} value={pos.value}>
                            {pos.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={addMemberFlightId}
                        onChange={(e) => setAddMemberFlightId(e.target.value)}
                        placeholder="Flight ID (e.g. 1-1)"
                        maxLength={64}
                        className="md:col-span-2 h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/60"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-4 text-xs text-stone-300">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={addMemberReplaceExisting}
                            onChange={(e) => setAddMemberReplaceExisting(e.target.checked)}
                            className="rounded border-stone-700 bg-stone-950 text-amber-500"
                          />
                          <span>Transfer out of previous squadron(s)</span>
                        </label>
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={addMemberOverrideQuals}
                            onChange={(e) => setAddMemberOverrideQuals(e.target.checked)}
                            className="rounded border-stone-700 bg-stone-950 text-amber-500"
                          />
                          <span>Override baseline qualifications</span>
                        </label>
                      </div>

                      <button
                        type="button"
                        disabled={isAddingMember || !addMemberUserId}
                        onClick={() => void handleAddMember()}
                        className="h-9 px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
                      >
                        {isAddingMember ? (
                          <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>Add to Squadron</span>
                      </button>
                    </div>

                    {requiresOverrideWarning && (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-center justify-between gap-2">
                        <span>
                          Missing baseline qualifications:{' '}
                          <strong>{requiresOverrideWarning.join(', ') || 'Requirements not met'}</strong>.
                          Enable &ldquo;Override baseline qualifications&rdquo; to add anyway.
                        </span>
                        <button
                          type="button"
                          onClick={() => setAddMemberOverrideQuals(true)}
                          className="px-2.5 py-1 rounded-lg bg-amber-500 text-stone-950 font-bold text-[11px] shrink-0 cursor-pointer"
                        >
                          Enable Override
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Roster Table */}
                  <div className="rounded-xl border border-stone-800 overflow-hidden">
                    <div className="p-3 bg-stone-950/60 border-b border-stone-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-stone-300">
                        Roster Members ({filteredRoster.length})
                      </div>
                      <input
                        type="text"
                        value={rosterSearch}
                        onChange={(e) => setRosterSearch(e.target.value)}
                        placeholder="Search roster..."
                        className="w-full sm:w-60 h-8 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
                      />
                    </div>

                    {filteredRoster.length === 0 ? (
                      <div className="p-8 text-center text-xs text-stone-500">
                        No members assigned to this squadron yet.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-stone-800 bg-stone-950/40 text-[11px] uppercase tracking-wider text-stone-400">
                              <th className="py-2.5 px-3 font-semibold">Aviator</th>
                              <th className="py-2.5 px-3 font-semibold">Position (All 5)</th>
                              <th className="py-2.5 px-3 font-semibold">Flight Number / ID</th>
                              <th className="py-2.5 px-3 font-semibold">Last DCS</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-800/70">
                            {filteredRoster.map((member) => {
                              const isBusy = rosterBusyId === member.id;
                              const draftId = flightIdDrafts[member.id] ?? '';
                              const idDirty =
                                draftId.trim() !== (member.flight_identifier ?? '').trim();

                              return (
                                <tr key={member.id} className="hover:bg-stone-950/40">
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-2.5">
                                      <AvatarImage
                                        src={member.avatar}
                                        alt={member.callsign}
                                        className="w-8 h-8 rounded-lg object-cover border border-stone-800 shrink-0"
                                        fallback={
                                          <div className="w-8 h-8 rounded-lg bg-stone-950 border border-stone-800 flex items-center justify-center font-display font-bold text-[11px] text-amber-400 shrink-0">
                                            {member.callsign.slice(0, 2).toUpperCase()}
                                          </div>
                                        }
                                      />
                                      <div className="min-w-0">
                                        <button
                                          type="button"
                                          onClick={() => openRosterMember(member.id)}
                                          className="font-display font-bold text-xs text-stone-100 hover:text-amber-300 cursor-pointer"
                                        >
                                          {member.callsign}
                                        </button>
                                        <div className="text-[11px] text-stone-400">
                                          {member.grade} • {member.status_label}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <select
                                      value={member.position}
                                      disabled={isBusy}
                                      onChange={(e) =>
                                        void handleAdminRosterPosition(
                                          member,
                                          e.target.value as SquadronPositionCode
                                        )
                                      }
                                      className={`px-2.5 py-1 rounded-lg border text-xs font-semibold bg-stone-950 cursor-pointer disabled:opacity-50 ${getPositionBadgeClass(
                                        member.position
                                      )}`}
                                    >
                                      {options.positions.map((pos) => (
                                        <option
                                          key={pos.value}
                                          value={pos.value}
                                          className="bg-stone-950 text-stone-100"
                                        >
                                          {pos.label}
                                        </option>
                                      ))}
                                    </select>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        type="text"
                                        value={draftId}
                                        disabled={isBusy}
                                        maxLength={64}
                                        placeholder="Flight ID..."
                                        onChange={(e) =>
                                          setFlightIdDrafts((prev) => ({
                                            ...prev,
                                            [member.id]: e.target.value,
                                          }))
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            void handleAdminRosterFlightId(member);
                                          }
                                        }}
                                        className="w-32 px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 font-mono focus:outline-none focus:border-amber-500/60"
                                      />
                                      {idDirty && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => void handleAdminRosterFlightId(member)}
                                          className="p-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer"
                                          title="Save flight identifier"
                                        >
                                          <FloppyDisk className="w-3.5 h-3.5" weight="bold" />
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                  <td className="py-2.5 px-3 text-stone-400 font-mono text-[11px]">
                                    {member.dcs_last_seen
                                      ? formatShortDate(member.dcs_last_seen)
                                      : 'Never'}
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    {confirmRemoveUserId === member.id ? (
                                      <div className="inline-flex items-center gap-1">
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => void handleAdminRosterRemove(member)}
                                          className="px-2 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmRemoveUserId(null)}
                                          className="px-2 py-1 rounded bg-stone-800 text-stone-300 text-[11px] cursor-pointer"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => setConfirmRemoveUserId(member.id)}
                                        className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Trash className="w-3 h-3" />
                                        <span>Remove</span>
                                      </button>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 3. CALLSIGNS & FREQUENCIES */}
              {activeSubTab === 'comms' && (
                <div className="space-y-6">
                  {/* Callsigns */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-400">
                        <Radio className="w-4 h-4" />
                        <span>Authorized Flight Callsigns ({callsigns.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setCallsigns((prev) => [
                            ...prev,
                            { callsign: '', airframe: null, purpose: '' },
                          ])
                        }
                        className="px-3 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Callsign</span>
                      </button>
                    </div>

                    {callsigns.length === 0 ? (
                      <p className="text-xs text-stone-500 py-3 text-center">
                        No callsigns configured yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {callsigns.map((cs, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <input
                              type="text"
                              value={cs.callsign}
                              onChange={(e) =>
                                setCallsigns((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, callsign: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Callsign (e.g. Dagger)"
                              className="sm:col-span-4 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            />
                            <select
                              value={cs.airframe !== null && cs.airframe !== undefined ? String(cs.airframe) : ''}
                              onChange={(e) =>
                                setCallsigns((prev) =>
                                  prev.map((row, i) =>
                                    i === idx
                                      ? {
                                          ...row,
                                          airframe: e.target.value ? Number(e.target.value) : null,
                                        }
                                      : row
                                  )
                                )
                              }
                              className="sm:col-span-4 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            >
                              <option value="">Squadron-Wide (Any Airframe)</option>
                              {(selectedSquadronAirframes.length > 0
                                ? selectedSquadronAirframes
                                : options.airframes
                              ).map((af) => (
                                <option key={af.id} value={af.id}>
                                  {af.name}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={cs.purpose || ''}
                              onChange={(e) =>
                                setCallsigns((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, purpose: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Purpose (Strike, CAP...)"
                              className="sm:col-span-3 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setCallsigns((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="sm:col-span-1 h-9 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Frequencies */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-400">
                        <Broadcast className="w-4 h-4" />
                        <span>Preset Squadron Frequencies ({frequencies.length})</span>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setFrequencies((prev) => [
                            ...prev,
                            {
                              name: '',
                              frequency: '',
                              modulation: 'AM',
                              band: 'UHF',
                              notes: '',
                            },
                          ])
                        }
                        className="px-3 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Frequency</span>
                      </button>
                    </div>

                    {frequencies.length === 0 ? (
                      <p className="text-xs text-stone-500 py-3 text-center">
                        No preset frequencies configured yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {frequencies.map((freq, idx) => (
                          <div
                            key={idx}
                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <input
                              type="text"
                              value={freq.name}
                              onChange={(e) =>
                                setFrequencies((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, name: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Net Name (e.g. Tac 1)"
                              className="sm:col-span-3 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            />
                            <input
                              type="text"
                              value={freq.frequency}
                              onChange={(e) =>
                                setFrequencies((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, frequency: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="305.000"
                              className="sm:col-span-2 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 font-mono"
                            />
                            <select
                              value={freq.modulation || 'AM'}
                              onChange={(e) =>
                                setFrequencies((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, modulation: e.target.value } : row
                                  )
                                )
                              }
                              className="sm:col-span-2 h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            >
                              {options.radio_modulations.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={freq.band || 'UHF'}
                              onChange={(e) =>
                                setFrequencies((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, band: e.target.value } : row
                                  )
                                )
                              }
                              className="sm:col-span-2 h-9 px-2.5 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            >
                              {options.radio_bands.map((b) => (
                                <option key={b} value={b}>
                                  {b}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={freq.notes || ''}
                              onChange={(e) =>
                                setFrequencies((prev) =>
                                  prev.map((row, i) =>
                                    i === idx ? { ...row, notes: e.target.value } : row
                                  )
                                )
                              }
                              placeholder="Notes (Pri, Aux...)"
                              className="sm:col-span-2 h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                setFrequencies((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="sm:col-span-1 h-9 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* 4. BASELINE QUALIFICATIONS */}
              {activeSubTab === 'qualifications' && (
                <div className="space-y-6">
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold uppercase text-amber-400">
                          Structured Qualification Rule Groups
                        </div>
                        <p className="text-[11px] text-stone-400">
                          When rule groups are configured, members are evaluated against these
                          AND/OR tracks instead of the fallback list.
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={qualRulesOperator}
                          onChange={(e) =>
                            setQualRulesOperator(e.target.value === 'OR' ? 'OR' : 'AND')
                          }
                          className="h-9 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-100 font-semibold"
                        >
                          <option value="AND">ALL Groups Required (AND)</option>
                          <option value="OR">ANY Group Satisfies (OR)</option>
                        </select>
                        <button
                          type="button"
                          onClick={() =>
                            setQualRules((prev) => [
                              ...prev,
                              { name: '', logic: 'all', certificate_ids: [] },
                            ])
                          }
                          className="h-9 px-3 rounded-lg bg-stone-800 hover:bg-stone-700 text-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Group</span>
                        </button>
                      </div>
                    </div>

                    {qualRules.length === 0 ? (
                      <p className="text-xs text-stone-500 py-3 text-center">
                        No structured rule groups defined — simple fallback qualifications below
                        apply.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {qualRules.map((group, gIdx) => (
                          <div
                            key={gIdx}
                            className="p-3.5 rounded-xl bg-stone-900/80 border border-stone-800 space-y-3"
                          >
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                              <input
                                type="text"
                                value={group.name}
                                onChange={(e) =>
                                  setQualRules((prev) =>
                                    prev.map((row, i) =>
                                      i === gIdx ? { ...row, name: e.target.value } : row
                                    )
                                  )
                                }
                                placeholder="Group Label (e.g. Primary Track)"
                                className="sm:col-span-6 h-8 px-3 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                              />
                              <select
                                value={group.logic}
                                onChange={(e) =>
                                  setQualRules((prev) =>
                                    prev.map((row, i) =>
                                      i === gIdx
                                        ? {
                                            ...row,
                                            logic: e.target.value === 'any' ? 'any' : 'all',
                                          }
                                        : row
                                    )
                                  )
                                }
                                className="sm:col-span-5 h-8 px-3 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
                              >
                                <option value="all">ALL of these (AND)</option>
                                <option value="any">ANY of these (OR)</option>
                              </select>
                              <button
                                type="button"
                                onClick={() =>
                                  setQualRules((prev) => prev.filter((_, i) => i !== gIdx))
                                }
                                className="sm:col-span-1 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 flex items-center justify-center cursor-pointer"
                              >
                                <Trash className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                              {options.certificates.map((cert) => {
                                const selected = group.certificate_ids.includes(cert.id);
                                return (
                                  <button
                                    key={cert.id}
                                    type="button"
                                    onClick={() =>
                                      setQualRules((prev) =>
                                        prev.map((row, i) =>
                                          i === gIdx
                                            ? {
                                                ...row,
                                                certificate_ids: selected
                                                  ? row.certificate_ids.filter(
                                                      (id) => id !== cert.id
                                                    )
                                                  : [...row.certificate_ids, cert.id],
                                              }
                                            : row
                                        )
                                      )
                                    }
                                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                      selected
                                        ? 'bg-amber-500/20 border-amber-500/55 text-amber-200'
                                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                                    }`}
                                  >
                                    {selected ? '✓ ' : ''}
                                    {cert.code || cert.name}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Simple Fallback Certificates */}
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold uppercase text-stone-300">
                          Simple Baseline Qualifications Fallback ({certificateIds.length})
                        </div>
                        <p className="text-[11px] text-stone-400">
                          Required when no structured requirement groups are defined above.
                        </p>
                      </div>
                      <input
                        type="text"
                        value={certSearch}
                        onChange={(e) => setCertSearch(e.target.value)}
                        placeholder="Filter qualifications..."
                        className="w-full sm:w-56 h-8 px-3 rounded-lg bg-stone-900 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5 max-h-56 overflow-y-auto">
                      {filteredCertificates.map((cert) => {
                        const selected = certificateIds.includes(cert.id);
                        return (
                          <button
                            key={cert.id}
                            type="button"
                            onClick={() =>
                              setCertificateIds((prev) =>
                                selected
                                  ? prev.filter((id) => id !== cert.id)
                                  : [...prev, cert.id]
                              )
                            }
                            className={`px-2.5 py-1 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                              selected
                                ? 'bg-emerald-500/20 border-emerald-500/55 text-emerald-200'
                                : 'bg-stone-900 border-stone-800 text-stone-300 hover:border-stone-700'
                            }`}
                          >
                            {selected ? '✓ ' : ''}
                            {cert.code ? `${cert.code} — ` : ''}
                            {cert.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {/* 5. DISCORD & DANGER ZONE */}
              {activeSubTab === 'discord' && (
                <div className="space-y-6">
                  <div className="p-4 rounded-xl bg-stone-950/80 border border-stone-800 space-y-4">
                    <div className="flex items-center gap-2 text-xs font-bold uppercase text-amber-400">
                      <DiscordLogo className="w-4 h-4" />
                      <span>Discord Integration</span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase text-stone-400">
                          Discord Role ID <span className="text-amber-400">*</span>
                        </label>
                        <input
                          type="text"
                          value={discordRole}
                          onChange={(e) => setDiscordRole(e.target.value)}
                          placeholder="e.g. 1336434289134276708"
                          className="w-full h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                        />
                        {discordRole.trim() && (
                          <p className="text-[11px] text-stone-400 font-mono">
                            Mention token: &lt;@&amp;{discordRole.trim()}&gt;
                          </p>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="block text-[11px] font-bold uppercase text-stone-400">
                          Discord Webhook URL
                        </label>
                        <input
                          type="url"
                          value={discordWebhook}
                          onChange={(e) => setDiscordWebhook(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/..."
                          className="w-full h-9 px-3 rounded-xl bg-stone-900 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-xs text-stone-100 font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  {activeSquadron && (
                    <div className="p-4 rounded-xl bg-red-950/20 border border-red-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="text-xs font-bold text-red-300">Delete Squadron</div>
                        <p className="text-[11px] text-stone-400 mt-0.5">
                          Soft-deletes {activeSquadron.name} from active Task Force operations.
                        </p>
                      </div>
                      {confirmDeleteSquadron ? (
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleDeleteSquadron()}
                            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => setConfirmDeleteSquadron(false)}
                            className="px-3 py-2 rounded-xl bg-stone-800 text-stone-300 text-xs cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSquadron(true)}
                          className="px-3.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Trash className="w-3.5 h-3.5" />
                          <span>Delete Squadron</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
