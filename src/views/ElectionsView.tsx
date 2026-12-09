import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowsClockwise,
  CaretDown,
  CaretUp,
  Check,
  CheckCircle,
  Crown,
  Eye,
  Handshake,
  Lock,
  Megaphone,
  PencilSimple,
  Plus,
  Prohibit,
  Scales,
  ShieldCheck,
  SignOut,
  UserCheck,
  UsersFour,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  callNewElection,
  castElectionBallot,
  disqualifyNominationAction,
  fetchElections,
  qualifyNominationAction,
  stepDownNominationAction,
  submitCandidateVouch,
  submitSelfNomination,
  transitionElectionPhase,
  updateElection,
} from '../services/electionService';
import {
  CallElectionPayload,
  ElectionCouncilComposition,
  ElectionDetail,
  ElectionNominationItem,
  ElectionSummary,
  ElectionVoterEligibility,
} from '../types';

export const ElectionsView: React.FC = () => {
  const {
    settings,
    userSession,
    memberProfile,
    activeElectionSummary,
    refreshElectionsSummary,
    permissions: portalPermissions,
    devPermissionOverrides,
    addLog,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;
  const discordId = memberProfile.discordId || userSession?.id;

  const [elections, setElections] = useState<ElectionSummary[]>([]);
  const [selectedElectionId, setSelectedElectionId] = useState<number | null>(null);
  const [activeElection, setActiveElection] = useState<ElectionDetail | null>(null);
  const [council, setCouncil] = useState<ElectionCouncilComposition | null>(null);
  const [viewerPermissions, setViewerPermissions] = useState(() => portalPermissions.crud.elections);

  const [isLoading, setIsLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Expanded vouches per nomination
  const [expandedVouches, setExpandedVouches] = useState<Record<number, boolean>>({});
  const [showInactiveNoms, setShowInactiveNoms] = useState(false);

  // Ballot picks
  const [selectedCandidateIds, setSelectedCandidateIds] = useState<number[]>([]);
  const [showBallotConfirmModal, setShowBallotConfirmModal] = useState(false);

  // Call / Edit Election Modal
  const [showCallModal, setShowCallModal] = useState(false);
  const [editingElectionId, setEditingElectionId] = useState<number | null>(null);
  const [showCallAdvanced, setShowCallAdvanced] = useState(false);
  const [descriptionTab, setDescriptionTab] = useState<'write' | 'preview'>('write');
  const descriptionInputRef = useRef<HTMLTextAreaElement | null>(null);
  const defaultNextYear = new Date().getFullYear() + 1;
  const buildDefaultCallForm = (): CallElectionPayload => ({
    term_year: defaultNextYear,
    title: `${defaultNextYear} GTFO Council Election`,
    description: '',
    total_council_seats: 7,
    senior_seats: 4,
    open_seats: 3,
    nomination_min_grade: 5,
    nomination_require_core: true,
    vouch_min_grade: 0,
    vouch_require_core: false,
    disallow_council_vouches: true,
    min_vouches_required: 4,
    max_same_squadron_vouches: 2,
    voter_eligibility: 'all_members',
    voter_min_grade: 0,
    discord_channel_id: '1577065133799243866',
    open_immediately: true,
  });
  const [callForm, setCallForm] = useState<CallElectionPayload>(buildDefaultCallForm);

  // Self-Nomination Modal
  const [showNominateModal, setShowNominateModal] = useState(false);
  const [nominationStatement, setNominationStatement] = useState('');

  // Vouch Modal
  const [vouchTarget, setVouchTarget] = useState<ElectionNominationItem | null>(null);
  const [vouchStatement, setVouchStatement] = useState('');

  // Disqualify Modal
  const [disqualifyTarget, setDisqualifyTarget] = useState<ElectionNominationItem | null>(null);
  const [disqualifyReason, setDisqualifyReason] = useState('');

  const loadData = useCallback(
    async (targetElectionId?: number | null) => {
      setIsLoading(true);
      try {
        const res = await fetchElections(baseUrl, discordId, targetElectionId ?? selectedElectionId, token);
        setElections(res.elections || []);
        setActiveElection(res.active_election || null);
        setCouncil(res.council || null);
        if (res.viewer_permissions) {
          setViewerPermissions((prev) => ({
            ...prev,
            ...res.viewer_permissions,
          }));
        }
        if (res.active_election && !targetElectionId && !selectedElectionId) {
          setSelectedElectionId(res.active_election.id);
        }
        refreshElectionsSummary();
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setFeedback({ type: 'error', message: `Failed to load elections: ${msg}` });
      } finally {
        setIsLoading(false);
      }
    },
    [baseUrl, discordId, selectedElectionId, token, refreshElectionsSummary]
  );

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseUrl, discordId]);

  const handleSelectElection = async (electionId: number) => {
    setSelectedElectionId(electionId);
    setSelectedCandidateIds([]);
    await loadData(electionId);
  };

  const applyActionResult = (
    updatedElection: ElectionDetail | undefined,
    updatedCouncil: ElectionCouncilComposition | undefined,
    successMessage: string
  ) => {
    if (updatedElection) {
      setActiveElection(updatedElection);
      setSelectedElectionId(updatedElection.id);
    }
    if (updatedCouncil) {
      setCouncil(updatedCouncil);
    }
    setFeedback({ type: 'success', message: successMessage });
    addLog('success', 'PORTAL', successMessage);
    refreshElectionsSummary();
  };

  const openCallElectionModal = () => {
    setEditingElectionId(null);
    setCallForm(buildDefaultCallForm());
    setShowCallAdvanced(false);
    setDescriptionTab('write');
    setShowCallModal(true);
  };

  const openEditElectionModal = () => {
    if (!activeElection) return;
    setEditingElectionId(activeElection.id);
    setCallForm({
      term_year: activeElection.term_year,
      title: activeElection.title,
      description: activeElection.description || '',
      total_council_seats: activeElection.total_council_seats,
      senior_seats: activeElection.senior_seats,
      open_seats: activeElection.open_seats,
      nomination_min_grade: activeElection.rules.nomination_min_grade,
      nomination_require_core: activeElection.rules.nomination_require_core,
      vouch_min_grade: activeElection.rules.vouch_min_grade,
      vouch_require_core: activeElection.rules.vouch_require_core,
      disallow_council_vouches: activeElection.rules.disallow_council_vouches,
      min_vouches_required: activeElection.rules.min_vouches_required,
      max_same_squadron_vouches: activeElection.rules.max_same_squadron_vouches,
      voter_eligibility: activeElection.rules.voter_eligibility,
      voter_min_grade: activeElection.rules.voter_min_grade,
      discord_channel_id: activeElection.discord_channel_id || '1577065133799243866',
      open_immediately: true,
    });
    setShowCallAdvanced(true);
    setDescriptionTab('write');
    setShowCallModal(true);
  };

  const applyMarkdownFormat = (before: string, after = '', placeholder = 'text') => {
    const el = descriptionInputRef.current;
    const current = callForm.description || '';
    if (!el) {
      setCallForm((f) => ({ ...f, description: `${current}${before}${placeholder}${after}` }));
      return;
    }

    const start = el.selectionStart ?? current.length;
    const end = el.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const next = current.slice(0, start) + before + selected + after + current.slice(end);
    setCallForm((f) => ({ ...f, description: next }));

    requestAnimationFrame(() => {
      el.focus();
      const cursorStart = start + before.length;
      const cursorEnd = cursorStart + selected.length;
      el.setSelectionRange(cursorStart, cursorEnd);
    });
  };

  const handleCallElection = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const payload = { ...callForm, discord_id: discordId };
      const res = editingElectionId
        ? await updateElection(baseUrl, editingElectionId, payload, token)
        : await callNewElection(baseUrl, payload, token);

      if (!res.success) {
        throw new Error(res.error || (editingElectionId ? 'Could not update election.' : 'Could not call election.'));
      }
      setShowCallModal(false);
      setEditingElectionId(null);
      applyActionResult(
        res.election,
        res.council,
        editingElectionId
          ? `Updated ${res.election?.title || 'election'} and synced Discord embeds.`
          : `Called ${res.election?.title || 'new election'} and posted notice.`
      );
      await loadData(res.election?.id ?? null);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handlePhaseAction = async (
    action: 'open_nominations' | 'open_voting' | 'conclude' | 'cancel' | 'sync_discord' | 'apply_director_tags',
    confirmPrompt?: string
  ) => {
    if (!activeElection) return;
    if (confirmPrompt && !window.confirm(confirmPrompt)) return;

    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await transitionElectionPhase(
        baseUrl,
        activeElection.id,
        action,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Election phase update failed.');
      }
      const actionLabels: Record<string, string> = {
        open_nominations: 'Nominations opened and Discord notice posted.',
        open_voting: 'Official ballot opened and posted to Discord.',
        conclude: 'Election concluded! Final results published to Discord.',
        cancel: 'Election cancelled.',
        sync_discord: 'Discord election embeds synced.',
        apply_director_tags: `Council Director tags updated${
          res.tag_apply_result?.winners?.length
            ? `: ${res.tag_apply_result.winners.join(', ')}`
            : '.'
        }`,
      };
      applyActionResult(res.election, res.council, actionLabels[action] || 'Updated.');
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelfNominate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeElection) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitSelfNomination(
        baseUrl,
        activeElection.id,
        nominationStatement,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Self-nomination failed.');
      }
      setShowNominateModal(false);
      setNominationStatement('');
      applyActionResult(res.election, undefined, 'Nomination submitted and posted to Discord.');
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVouchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeElection || !vouchTarget) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await submitCandidateVouch(
        baseUrl,
        activeElection.id,
        vouchTarget.id,
        vouchStatement.trim() || null,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to submit vouch.');
      }
      const name = vouchTarget.candidate?.name || 'nominee';
      setVouchTarget(null);
      setVouchStatement('');
      applyActionResult(res.election, undefined, `Endorsement vouch recorded for ${name}.`);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQualify = async (nom: ElectionNominationItem) => {
    if (!activeElection) return;
    if (!window.confirm(`Qualify ${nom.candidate?.name || 'candidate'} for the official ballot?`)) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await qualifyNominationAction(
        baseUrl,
        activeElection.id,
        nom.id,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to qualify nominee.');
      }
      applyActionResult(res.election, undefined, `${nom.candidate?.name || 'Nominee'} qualified for ballot.`);
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStepDown = async (nom: ElectionNominationItem) => {
    if (!activeElection) return;
    if (!window.confirm(`Withdraw ${nom.candidate?.name || 'this'} nomination from the election?`)) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await stepDownNominationAction(
        baseUrl,
        activeElection.id,
        nom.id,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to withdraw nomination.');
      }
      applyActionResult(res.election, undefined, 'Nomination withdrawn.');
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDisqualify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeElection || !disqualifyTarget) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await disqualifyNominationAction(
        baseUrl,
        activeElection.id,
        disqualifyTarget.id,
        disqualifyReason.trim() || null,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to disqualify nominee.');
      }
      setDisqualifyTarget(null);
      setDisqualifyReason('');
      applyActionResult(res.election, undefined, 'Nomination disqualified.');
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleBallotPick = (nomId: number) => {
    if (!activeElection) return;
    setSelectedCandidateIds((prev) => {
      if (prev.includes(nomId)) {
        return prev.filter((id) => id !== nomId);
      }
      if (prev.length >= activeElection.open_seats) {
        return prev;
      }
      return [...prev, nomId];
    });
  };

  const handleCastBallot = async () => {
    if (!activeElection || selectedCandidateIds.length === 0) return;
    setIsSubmitting(true);
    setFeedback(null);
    try {
      const res = await castElectionBallot(
        baseUrl,
        activeElection.id,
        selectedCandidateIds,
        discordId,
        token
      );
      if (!res.success) {
        throw new Error(res.error || 'Failed to submit ballot.');
      }
      setShowBallotConfirmModal(false);
      setSelectedCandidateIds([]);
      applyActionResult(res.election, undefined, 'Your secret ballot has been securely recorded.');
    } catch (err) {
      setFeedback({ type: 'error', message: err instanceof Error ? err.message : String(err) });
    } finally {
      setIsSubmitting(false);
    }
  };

  const qualifiedNominations = useMemo(
    () => (activeElection?.nominations || []).filter((n) => n.status === 'qualified'),
    [activeElection]
  );

  const pendingNominations = useMemo(
    () => (activeElection?.nominations || []).filter((n) => n.status === 'pending'),
    [activeElection]
  );

  const inactiveNominations = useMemo(
    () =>
      (activeElection?.nominations || []).filter(
        (n) => n.status === 'withdrawn' || n.status === 'disqualified'
      ),
    [activeElection]
  );

  const resolveElectionPermission = useCallback(
    (
      viewerValue: boolean | undefined,
      globalValue: boolean | undefined,
      fallbackManage: boolean
    ): boolean => {
      if (import.meta.env.DEV && devPermissionOverrides.enabled) {
        if (devPermissionOverrides.forceRecordsReadOnly) {
          return false;
        }
        if (
          typeof devPermissionOverrides.mapPermissions.isCouncil === 'boolean' ||
          typeof devPermissionOverrides.mapPermissions.isSuperAdmin === 'boolean'
        ) {
          return Boolean(
            devPermissionOverrides.mapPermissions.isCouncil ||
              devPermissionOverrides.mapPermissions.isSuperAdmin
          );
        }
      }
      return Boolean(viewerValue ?? globalValue ?? fallbackManage);
    },
    [devPermissionOverrides]
  );

  const canManage = useMemo(
    () =>
      resolveElectionPermission(
        activeElection?.viewer?.can_manage_elections,
        viewerPermissions.can_manage_elections,
        false
      ),
    [
      activeElection?.viewer?.can_manage_elections,
      resolveElectionPermission,
      viewerPermissions.can_manage_elections,
    ]
  );

  const canCreateElection = useMemo(
    () =>
      resolveElectionPermission(
        activeElection?.viewer?.can_create,
        viewerPermissions.can_create,
        canManage
      ),
    [activeElection?.viewer?.can_create, canManage, resolveElectionPermission, viewerPermissions.can_create]
  );

  const canUpdateElection = useMemo(
    () =>
      resolveElectionPermission(
        activeElection?.viewer?.can_update,
        viewerPermissions.can_update,
        canManage
      ),
    [activeElection?.viewer?.can_update, canManage, resolveElectionPermission, viewerPermissions.can_update]
  );

  const canManageNominations = useMemo(
    () =>
      resolveElectionPermission(
        activeElection?.viewer?.can_manage_nominations,
        viewerPermissions.can_manage_nominations,
        canManage
      ),
    [
      activeElection?.viewer?.can_manage_nominations,
      canManage,
      resolveElectionPermission,
      viewerPermissions.can_manage_nominations,
    ]
  );

  const canManagePhases = useMemo(
    () =>
      resolveElectionPermission(
        activeElection?.viewer?.can_manage_phases,
        viewerPermissions.can_manage_phases,
        canManage
      ),
    [
      activeElection?.viewer?.can_manage_phases,
      canManage,
      resolveElectionPermission,
      viewerPermissions.can_manage_phases,
    ]
  );

  const renderNominationCard = (nom: ElectionNominationItem) => {
    const isQualified = nom.status === 'qualified';
    const isPending = nom.status === 'pending';
    const isExpanded = Boolean(expandedVouches[nom.id]);
    const pct =
      nom.min_vouches_required > 0
        ? Math.min(100, Math.round((nom.vouches_count / nom.min_vouches_required) * 100))
        : 100;

    return (
      <div
        key={nom.id}
        className={`rounded-2xl border p-5 space-y-4 transition-colors ${
          isQualified
            ? 'border-emerald-500/40 bg-stone-900/90'
            : isPending
            ? 'border-amber-500/30 bg-stone-900/90'
            : 'border-stone-800 bg-stone-900/50 opacity-75'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="font-display font-bold text-base text-stone-100 truncate">
                {nom.candidate?.name || 'Candidate'}
              </h4>
              <span className="px-2 py-0.5 rounded bg-stone-800 border border-stone-700 text-[11px] font-mono text-amber-300">
                {nom.candidate?.grade || 'G?'}
              </span>
            </div>
            <p className="text-xs text-stone-400 mt-0.5">
              {nom.squadron?.name || nom.candidate?.squadron || 'Unassigned'}
              {nom.qualified_by_name ? ` • Qualified by ${nom.qualified_by_name}` : ''}
            </p>
          </div>

          <span
            className={`shrink-0 px-2.5 py-1 rounded-full border text-[10px] font-bold uppercase tracking-wider ${
              isQualified
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : isPending && nom.vouch_threshold_met
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : isPending
                ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                : 'border-stone-700 bg-stone-800 text-stone-400'
            }`}
          >
            {nom.status_label}
          </span>
        </div>

        <p className="text-sm text-stone-300 leading-relaxed whitespace-pre-line">
          {nom.statement}
        </p>

        {nom.disqualification_reason && (
          <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
            Disqualification reason: {nom.disqualification_reason}
          </div>
        )}

        {/* Vouch progress bar */}
        <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-3.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-stone-200">
              Vouches:{' '}
              <span className="text-amber-300">
                {nom.vouches_count} / {nom.min_vouches_required}
              </span>{' '}
              required
            </span>
            <span className="text-stone-400">
              Own-Squadron Cap:{' '}
              <strong className="text-stone-200">
                {nom.same_squadron_vouches_count} / {nom.max_same_squadron_vouches}
              </strong>
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-stone-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                nom.vouch_threshold_met ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {nom.vouches.length > 0 && (
            <>
              <button
                type="button"
                onClick={() =>
                  setExpandedVouches((prev) => ({ ...prev, [nom.id]: !prev[nom.id] }))
                }
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-400 hover:text-sky-300"
              >
                {isExpanded ? (
                  <>
                    <CaretUp className="w-3 h-3" />
                    Hide {nom.vouches.length} Vouch(es)
                  </>
                ) : (
                  <>
                    <CaretDown className="w-3 h-3" />
                    View {nom.vouches.length} Vouch(es)
                  </>
                )}
              </button>

              {isExpanded && (
                <div className="space-y-1.5 border-t border-stone-800 pt-2">
                  {nom.vouches.map((v) => (
                    <div
                      key={v.id}
                      className="flex flex-wrap items-start justify-between gap-2 text-xs text-stone-300"
                    >
                      <div>
                        <span className="font-semibold text-stone-100">{v.voucher_name}</span>{' '}
                        <span className="text-[11px] text-stone-400">
                          ({v.voucher_grade}
                          {v.voucher_squadron ? ` • ${v.voucher_squadron}` : ''})
                        </span>
                        {v.statement && (
                          <div className="italic text-stone-400 mt-0.5">"{v.statement}"</div>
                        )}
                      </div>
                      {v.is_same_squadron && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 text-[10px] font-semibold">
                          Own Squadron
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {nom.can_vouch ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setVouchTarget(nom);
                setVouchStatement('');
              }}
              className="px-3 py-1.5 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/40 text-sky-300 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <Handshake className="w-3.5 h-3.5" />
              Submit Vouch
            </button>
          ) : nom.viewer_has_vouched ? (
            <span className="px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5">
              <CheckCircle className="w-3.5 h-3.5" />
              Vouched
            </span>
          ) : (
            isPending &&
            nom.vouch_ineligibility_reason && (
              <>
                <button
                  type="button"
                  disabled
                  title={nom.vouch_ineligibility_reason}
                  className="px-3 py-1.5 rounded-xl bg-stone-900/60 border border-stone-800 text-stone-500 text-xs font-semibold inline-flex items-center gap-1.5 opacity-65 cursor-not-allowed"
                >
                  <Handshake className="w-3.5 h-3.5" />
                  Submit Vouch
                </button>
                <span className="text-[11px] text-stone-500">{nom.vouch_ineligibility_reason}</span>
              </>
            )
          )}

          {canManageNominations && nom.can_qualify && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleQualify(nom)}
              className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <UserCheck className="w-3.5 h-3.5" />
              Qualify (Council)
            </button>
          )}

          {nom.can_step_down && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleStepDown(nom)}
              className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-300 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <SignOut className="w-3.5 h-3.5" />
              Step Down
            </button>
          )}

          {canManageNominations && nom.can_disqualify && (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => {
                setDisqualifyTarget(nom);
                setDisqualifyReason('');
              }}
              className="px-3 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/40 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition"
            >
              <Prohibit className="w-3.5 h-3.5" />
              Disqualify
            </button>
          )}
        </div>
      </div>
    );
  };

  const headerElection = activeElection ?? activeElectionSummary;

  return (
    <div className="space-y-6 pb-10 w-full max-w-[2400px] mx-auto">
      {/* Header */}
      <PageHeader
        ariaLabel="Elections breadcrumb"
        breadcrumbs={[
          { label: 'S1 - Personnel', icon: <UsersFour className="w-3.5 h-3.5" /> },
          ...(headerElection
            ? [
                { label: 'GTFO Elections' },
                {
                  label: `${headerElection.term_year} Election`,
                  icon: <Scales className="w-3.5 h-3.5" />,
                },
              ]
            : [
                {
                  label: 'GTFO Elections',
                  icon: <Scales className="w-3.5 h-3.5" />,
                },
              ]),
        ]}
        badges={
          headerElection ? (
            <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-[11px] font-semibold">
              {headerElection.status_label}
            </span>
          ) : undefined
        }
        title="GTFO Council Elections"
        subtitle="Annual elections for elected seats of the GTFO Council."
        actions={
          <>
            {elections.length > 0 && (
              <select
                value={selectedElectionId ?? activeElection?.id ?? ''}
                onChange={(e) => handleSelectElection(Number(e.target.value))}
                className="h-10 px-3 rounded-xl bg-stone-950 border border-stone-800 text-xs font-semibold text-stone-200 focus:outline-none focus:border-amber-500/50"
              >
                {elections.map((el) => (
                  <option key={el.id} value={el.id}>
                    {el.term_year} — {el.title} ({el.status_label})
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => loadData(selectedElectionId)}
              disabled={isLoading || isSubmitting}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            {canCreateElection && (
              <button
                type="button"
                onClick={openCallElectionModal}
                className="h-10 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition cursor-pointer"
              >
                <Megaphone className="w-4 h-4" weight="fill" />
                <span>Call Election</span>
              </button>
            )}
          </>
        }
      />

      {/* Inline Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-2xl border px-4 py-3 flex items-center justify-between gap-3 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle className="w-4 h-4 shrink-0" weight="fill" />
            ) : (
              <WarningCircle className="w-4 h-4 shrink-0" weight="fill" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-stone-400 hover:text-stone-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Council Seat Composition */}
      {council && (() => {
        const configuredSeniorSeats = council.senior_seats;
        const configuredElectedSeats = Math.max(0, council.total_seats - configuredSeniorSeats);
        const seniorSlotCount = Math.max(configuredSeniorSeats, council.senior_directors.length);
        const electedSlotCount = Math.max(configuredElectedSeats, council.elected_directors.length);
        const filledSenior = council.senior_directors.length;
        const filledElected = council.elected_directors.length;
        const vacantSenior = Math.max(0, seniorSlotCount - filledSenior);
        const vacantElected = Math.max(0, electedSlotCount - filledElected);
        const totalCapacity = seniorSlotCount + electedSlotCount;
        const filledTotal = filledSenior + filledElected;
        const vacantTotal = vacantSenior + vacantElected;
        const isElectionInProgress =
          activeElection &&
          (activeElection.status === 'nominations_open' || activeElection.status === 'voting_open');
        const openOnBallot =
          activeElection?.open_seats ?? council.open_seats ?? configuredElectedSeats;
        const extraSeniorBallotSlots = isElectionInProgress
          ? Math.max(0, openOnBallot - electedSlotCount)
          : 0;

        return (
          <div className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-800 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <UsersFour className="w-4 h-4 text-amber-400" weight="duotone" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                    Council Seat Structure ({council.total_seats} Seats Total)
                  </h2>
                </div>
                <p className="text-[11px] text-stone-400 mt-0.5">
                  {configuredSeniorSeats} permanent Senior Director seats &bull; {configuredElectedSeats}{' '}
                  annually elected Director seats (1-year term)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2.5 py-1 rounded-full bg-stone-800 border border-stone-700 text-[11px] font-semibold text-stone-200">
                  {filledTotal}/{totalCapacity} Filled
                </span>
                {vacantTotal > 0 && (
                  <span className="px-2.5 py-1 rounded-full bg-sky-500/15 border border-sky-500/40 text-[11px] font-semibold text-sky-300">
                    {vacantTotal} Vacant
                  </span>
                )}
                {isElectionInProgress && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-[11px] font-semibold text-amber-300">
                    {openOnBallot} Open on Ballot
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-stone-800/70 border border-stone-700 text-[11px] text-stone-400">
                  {configuredSeniorSeats} Permanent + {configuredElectedSeats} Elected
                </span>
              </div>
            </div>

            {/* Segmented Occupancy Strip */}
            {totalCapacity > 0 && (
              <div
                className="grid gap-1.5"
                style={{ gridTemplateColumns: `repeat(${totalCapacity}, minmax(0, 1fr))` }}
              >
                {Array.from({ length: seniorSlotCount }).map((_, idx) => {
                  const occupant = council.senior_directors[idx];
                  const vacantIdx = idx - filledSenior;
                  const isSeniorOnBallot =
                    !occupant && vacantIdx >= 0 && vacantIdx < extraSeniorBallotSlots;
                  return (
                    <div
                      key={`bar-sr-${idx}`}
                      title={`Senior Seat #${idx + 1}: ${
                        occupant
                          ? occupant.name
                          : isSeniorOnBallot
                          ? 'Vacant — Open on Ballot'
                          : 'Vacant'
                      }`}
                      className={`h-2.5 rounded-full transition-all ${
                        occupant
                          ? 'bg-amber-400 shadow-sm shadow-amber-500/30'
                          : isSeniorOnBallot
                          ? 'border border-dashed border-sky-400/70 bg-sky-500/15'
                          : 'border border-dashed border-amber-500/50 bg-amber-500/10'
                      }`}
                    />
                  );
                })}
                {Array.from({ length: electedSlotCount }).map((_, idx) => {
                  const occupant = council.elected_directors[idx];
                  return (
                    <div
                      key={`bar-el-${idx}`}
                      title={`Director Seat #${idx + 1}: ${
                        occupant ? occupant.name : 'Vacant (Open for Vote)'
                      }`}
                      className={`h-2.5 rounded-full transition-all ${
                        occupant
                          ? 'bg-sky-400 shadow-sm shadow-sky-500/30'
                          : 'border border-dashed border-sky-400/60 bg-sky-500/10'
                      }`}
                    />
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider">
                  <span className="text-amber-300/90">
                    Senior Seats — Non-Elected ({filledSenior}/{seniorSlotCount})
                  </span>
                  {vacantSenior > 0 && (
                    <span className="text-amber-400/80">{vacantSenior} Vacant</span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Array.from({ length: seniorSlotCount }).map((_, idx) => {
                    const seat = council.senior_directors[idx];
                    const vacantIdx = idx - filledSenior;
                    const isSeniorOnBallot =
                      !seat && vacantIdx >= 0 && vacantIdx < extraSeniorBallotSlots;
                    return seat ? (
                      <div
                        key={`sr-${seat.id}`}
                        className="px-3 py-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400/75">
                            Senior Seat #{idx + 1}
                          </div>
                          <div className="font-bold text-sm text-amber-200 truncate">{seat.name}</div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded bg-stone-950/70 text-[10px] font-mono text-stone-200">
                          {seat.grade}
                        </span>
                      </div>
                    ) : isSeniorOnBallot ? (
                      <div
                        key={`sr-open-${idx}`}
                        className="px-3 py-2.5 rounded-xl border border-dashed border-sky-400/50 bg-sky-500/5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-amber-400/75">
                            Senior Seat #{idx + 1}
                          </div>
                          <div className="text-xs font-semibold italic text-sky-200/85">
                            Vacant Seat
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded border border-sky-400/40 bg-sky-500/15 text-[10px] font-semibold text-sky-300">
                          Open for Vote
                        </span>
                      </div>
                    ) : (
                      <div
                        key={`sr-vacant-${idx}`}
                        className="px-3 py-2.5 rounded-xl border border-dashed border-amber-500/35 bg-stone-950/45 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                            Senior Seat #{idx + 1}
                          </div>
                          <div className="text-xs font-semibold italic text-stone-400">
                            Vacant Seat
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded border border-amber-500/30 bg-amber-500/10 text-[10px] font-semibold text-amber-300/80">
                          Unfilled
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wider">
                  <span className="text-sky-300/90">
                    Elected Director Seats ({filledElected}/{electedSlotCount})
                  </span>
                  <div className="flex items-center gap-2">
                    {isElectionInProgress && (
                      <span className="text-amber-300/90">All {electedSlotCount} Up for Vote</span>
                    )}
                    {vacantElected > 0 && (
                      <span className="text-sky-400">&bull; {vacantElected} Vacant</span>
                    )}
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {Array.from({ length: electedSlotCount }).map((_, idx) => {
                    const seat = council.elected_directors[idx];
                    return seat ? (
                      <div
                        key={`el-${seat.id}`}
                        className="px-3 py-2.5 rounded-xl border border-sky-500/35 bg-sky-500/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-sky-400/80">
                            <span>Director Seat #{idx + 1}</span>
                            <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-[9px] text-sky-200">
                              Incumbent
                            </span>
                          </div>
                          <div className="font-bold text-sm text-sky-200 truncate">{seat.name}</div>
                          {isElectionInProgress && (
                            <div className="text-[10px] text-amber-300/80">Seat Up for Vote</div>
                          )}
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded bg-stone-950/70 text-[10px] font-mono text-stone-200">
                          {seat.grade}
                        </span>
                      </div>
                    ) : (
                      <div
                        key={`el-vacant-${idx}`}
                        className="px-3 py-2.5 rounded-xl border border-dashed border-sky-400/50 bg-sky-500/5 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400/70">
                            Director Seat #{idx + 1}
                          </div>
                          <div className="text-xs font-semibold italic text-sky-200/80">
                            Vacant Seat
                          </div>
                        </div>
                        <span className="shrink-0 px-2 py-0.5 rounded border border-sky-400/40 bg-sky-500/15 text-[10px] font-semibold text-sky-300">
                          Open for Vote
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Main Active Election Area */}
      {isLoading && !activeElection ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-12 text-center text-sm text-stone-400">
          Loading election cycle...
        </div>
      ) : !activeElection ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/70 p-12 text-center space-y-2">
          <Scales className="w-10 h-10 text-amber-400/70 mx-auto" weight="duotone" />
          <h3 className="font-display font-bold text-lg text-stone-100">
            No Elections Have Been Called Yet
          </h3>
          <p className="text-xs text-stone-400 max-w-md mx-auto">
            Elections are held annually in December for the upcoming 1-year Council term.
          </p>
        </div>
      ) : (
        <>
          {/* Election Overview + Phase Stepper + Council Controls */}
          <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-3 py-1 rounded-full border text-[11px] font-bold uppercase tracking-wider ${
                      activeElection.status === 'nominations_open'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                        : activeElection.status === 'voting_open'
                        ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                        : activeElection.status === 'concluded'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-stone-700 bg-stone-800 text-stone-300'
                    }`}
                  >
                    {activeElection.status_label}
                  </span>
                  <span className="px-3 py-1 rounded-full border border-stone-700 bg-stone-800 text-[11px] font-semibold text-stone-300">
                    {activeElection.term_year} Term (1 Year)
                  </span>
                  <span className="px-3 py-1 rounded-full border border-stone-700 bg-stone-800 text-[11px] font-semibold text-amber-300">
                    {activeElection.open_seats} Open Seats
                  </span>
                </div>
                <h2 className="font-display font-bold text-xl text-stone-100 mt-3">
                  {activeElection.title}
                </h2>
              </div>

              <div className="grid grid-cols-3 gap-2.5 shrink-0 text-center">
                <div className="px-4 py-2.5 rounded-xl border border-stone-800 bg-stone-950/60">
                  <div className="text-lg font-bold text-emerald-400">
                    {qualifiedNominations.length}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-400">
                    Qualified
                  </div>
                </div>
                <div className="px-4 py-2.5 rounded-xl border border-stone-800 bg-stone-950/60">
                  <div className="text-lg font-bold text-amber-400">
                    {pendingNominations.length}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-400">
                    Pending
                  </div>
                </div>
                <div className="px-4 py-2.5 rounded-xl border border-stone-800 bg-stone-950/60">
                  <div className="text-lg font-bold text-sky-400">
                    {activeElection.total_ballots_cast}
                  </div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-400">
                    Ballots
                  </div>
                </div>
              </div>
            </div>

            {activeElection.description && (
              <div className="w-full rounded-xl border border-stone-800/80 bg-stone-950/60 p-4">
                <MarkdownViewer content={activeElection.description} compact />
              </div>
            )}

            {/* 4-Step Phase Stepper */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                {
                  label: '1. Notice Issued',
                  done: ['nominations_open', 'voting_open', 'concluded'].includes(activeElection.status),
                  active: activeElection.status === 'draft',
                },
                {
                  label: '2. Nominations & Vouches',
                  done: ['voting_open', 'concluded'].includes(activeElection.status),
                  active: activeElection.status === 'nominations_open',
                },
                {
                  label: '3. Official Ballot',
                  done: activeElection.status === 'concluded',
                  active: activeElection.status === 'voting_open',
                },
                {
                  label: '4. Results Published',
                  done: activeElection.status === 'concluded',
                  active: activeElection.status === 'concluded',
                },
              ].map((st) => (
                <div
                  key={st.label}
                  className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                    st.done && !st.active
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                      : st.active
                      ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                      : 'border-stone-800 bg-stone-950/50 text-stone-500'
                  }`}
                >
                  {st.done && !st.active && <Check className="w-3.5 h-3.5 shrink-0" weight="bold" />}
                  <span>{st.label}</span>
                </div>
              ))}
            </div>

            {/* Council Phase Management Bar */}
            {(canManagePhases || canUpdateElection) && (
              <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-stone-800">
                <span className="text-[11px] font-bold uppercase tracking-wider text-stone-400 mr-1">
                  Council Controls:
                </span>
                {canManagePhases && activeElection.status === 'draft' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      handlePhaseAction(
                        'open_nominations',
                        'Open nominations and post the Election Notice to Discord?'
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition"
                  >
                    Open Nominations
                  </button>
                )}
                {canManagePhases && activeElection.status === 'nominations_open' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      handlePhaseAction(
                        'open_voting',
                        'Close nominations and post the Official Election Ballot to Discord?'
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold transition"
                  >
                    Open Voting & Post Ballot
                  </button>
                )}
                {canManagePhases && activeElection.status === 'voting_open' && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() =>
                      handlePhaseAction(
                        'conclude',
                        'Lock the ballot permanently, tally votes, and publish Final Results to Discord?'
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
                  >
                    <Crown className="w-3.5 h-3.5" weight="fill" />
                    Conclude & Post Results
                  </button>
                )}
                {canManagePhases &&
                  activeElection.status === 'concluded' &&
                  !activeElection.director_tags_applied_at && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={() =>
                        handlePhaseAction(
                          'apply_director_tags',
                          'Assign the Director tag to the newly elected winners and remove it from outgoing elected Directors? Senior Directors will not be modified.'
                        )
                      }
                      className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 transition"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" weight="fill" />
                      Apply Director Tags to Winners
                    </button>
                  )}
                {canUpdateElection &&
                  activeElection.status !== 'concluded' &&
                  activeElection.status !== 'cancelled' && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={openEditElectionModal}
                      className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-semibold inline-flex items-center gap-1.5 transition"
                    >
                      <PencilSimple className="w-3.5 h-3.5" />
                      Edit Election
                    </button>
                  )}
                {canManagePhases && (
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => handlePhaseAction('sync_discord')}
                    className="px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-semibold transition"
                  >
                    Sync Discord Embeds
                  </button>
                )}
              </div>
            )}

            {/* Governance Rules Summary */}
            <div className="flex flex-wrap gap-x-5 gap-y-1.5 pt-2 border-t border-stone-800/80 text-xs text-stone-400">
              <span>
                <strong className="text-stone-200">Self-Nominate:</strong> Grade{' '}
                {activeElection.rules.nomination_min_grade}+
                {activeElection.rules.nomination_require_core ? ' & CORE Member' : ''}
              </span>
              <span>
                <strong className="text-stone-200">Vouches Needed:</strong>{' '}
                {activeElection.rules.min_vouches_required} (
                {(() => {
                  const parts: string[] = [];
                  if (activeElection.rules.vouch_min_grade > 0) {
                    parts.push(`Grade ${activeElection.rules.vouch_min_grade}+`);
                  }
                  if (activeElection.rules.vouch_require_core) {
                    parts.push('CORE Member');
                  }
                  return parts.length > 0 ? parts.join(' & ') : 'Any member';
                })()}
                {activeElection.rules.disallow_council_vouches ? ', no Council vouches' : ''})
              </span>
              <span>
                <strong className="text-stone-200">Own-Squadron Max:</strong>{' '}
                {activeElection.rules.max_same_squadron_vouches} vouches
              </span>
              <span>
                <strong className="text-stone-200">Ballot:</strong>{' '}
                {activeElection.rules.voter_eligibility_label} (1 vote, up to{' '}
                {activeElection.open_seats} picks)
              </span>
            </div>
          </div>

          {/* Nominations Open Member Banner */}
          {activeElection.status === 'nominations_open' && (
            <div className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display font-bold text-base text-amber-300">
                  Call for Nominations — Put Your Name Forward
                </h3>
                <p className="text-xs text-stone-300">
                  {activeElection.viewer.my_nomination_id
                    ? `Your nomination has been submitted. Gather ${activeElection.rules.min_vouches_required} vouches (max ${activeElection.rules.max_same_squadron_vouches} from your own squadron) for Council qualification.`
                    : activeElection.viewer.can_nominate
                    ? `You meet all eligibility requirements (Grade ${activeElection.viewer.grade_number}, CORE Member, Good Standing) to run for the ${activeElection.term_year} Council.`
                    : activeElection.viewer.nomination_ineligibility_reason}
                </p>
              </div>
              {activeElection.viewer.can_nominate && (
                <button
                  type="button"
                  onClick={() => setShowNominateModal(true)}
                  className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1.5 shadow-md shadow-amber-500/20 transition"
                >
                  <Plus className="w-4 h-4" weight="bold" />
                  Put Name Forward
                </button>
              )}
            </div>
          )}

          {/* Official Election Ballot */}
          {activeElection.status === 'voting_open' && (
            <div className="rounded-2xl border border-sky-500/40 bg-stone-900/95 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display font-bold text-lg text-sky-300">
                    Official Election Ballot — {activeElection.term_year} Council
                  </h3>
                  <p className="text-xs text-stone-400">
                    Select <strong className="text-stone-200">1 to {activeElection.open_seats}</strong>{' '}
                    qualified nominees. Every member receives <strong className="text-stone-200">1 confidential ballot</strong>.
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-stone-800 border border-stone-700 text-xs font-semibold text-stone-300">
                  Turnout: {activeElection.total_ballots_cast} / {activeElection.eligible_voters_count}
                </span>
              </div>

              {activeElection.viewer.has_voted ? (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4 flex items-center gap-3 text-sm text-emerald-300">
                  <Lock className="w-5 h-5 shrink-0" weight="fill" />
                  <div>
                    <strong>Your secret ballot has been cast and locked.</strong> Results will be
                    revealed once the Council concludes the election.
                  </div>
                </div>
              ) : !activeElection.viewer.can_vote ? (
                <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-sm text-rose-300">
                  {activeElection.viewer.voter_ineligibility_reason}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {qualifiedNominations.map((cand) => {
                      const picked = selectedCandidateIds.includes(cand.id);
                      const atCap =
                        !picked && selectedCandidateIds.length >= activeElection.open_seats;
                      return (
                        <button
                          key={cand.id}
                          type="button"
                          disabled={atCap}
                          onClick={() => toggleBallotPick(cand.id)}
                          className={`text-left rounded-xl border p-4 transition flex flex-col justify-between gap-3 ${
                            picked
                              ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                              : atCap
                              ? 'border-stone-800 bg-stone-950/40 opacity-50 cursor-not-allowed'
                              : 'border-stone-800 bg-stone-950/70 hover:border-stone-700'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2 w-full">
                            <div>
                              <div className="font-bold text-sm text-stone-100">
                                {cand.candidate?.name || 'Candidate'}
                              </div>
                              <div className="text-xs text-stone-400">
                                {cand.candidate?.grade} &bull;{' '}
                                {cand.squadron?.name || cand.candidate?.squadron || 'Unassigned'}
                              </div>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                                picked
                                  ? 'bg-sky-500 border-sky-400 text-stone-950'
                                  : 'border-stone-600 bg-stone-900'
                              }`}
                            >
                              {picked && <Check className="w-3.5 h-3.5" weight="bold" />}
                            </span>
                          </div>
                          <p className="text-xs text-stone-300 line-clamp-3">{cand.statement}</p>
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-800 pt-4">
                    <span className="text-xs font-semibold text-stone-300">
                      Selected:{' '}
                      <span className="text-sky-300">{selectedCandidateIds.length}</span> /{' '}
                      {activeElection.open_seats} max seats
                    </span>
                    <button
                      type="button"
                      disabled={selectedCandidateIds.length === 0 || isSubmitting}
                      onClick={() => setShowBallotConfirmModal(true)}
                      className="px-5 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 disabled:opacity-50 text-stone-950 text-xs font-bold transition shadow-md shadow-sky-500/20"
                    >
                      Submit Confidential Ballot
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          {/* Final Concluded Results Showcase */}
          {activeElection.status === 'concluded' && activeElection.results && (
            <div className="rounded-2xl border border-emerald-500/40 bg-stone-900/95 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-800 pb-4">
                <div>
                  <h3 className="font-display font-bold text-lg text-emerald-300 flex items-center gap-2">
                    <Crown className="w-5 h-5 text-amber-400" weight="fill" />
                    Official Results — {activeElection.term_year} GTFO Council
                  </h3>
                  <p className="text-xs text-stone-400 mt-0.5">
                    Turnout: {activeElection.results.total_ballots} /{' '}
                    {activeElection.results.eligible_voters} eligible voters (
                    {activeElection.results.turnout_percentage}%)
                  </p>
                </div>
                {activeElection.director_tags_applied_at && (
                  <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-xs font-semibold text-emerald-300">
                    Director Tags Applied
                  </span>
                )}
              </div>

              {activeElection.results.has_cutoff_tie && (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-300">
                  Tie detected at cutoff seat #{activeElection.open_seats}. Council review required
                  before finalizing Director tags.
                </div>
              )}

              <div className="space-y-2.5">
                {activeElection.results.tally.map((row) => (
                  <div
                    key={row.nomination_id}
                    className={`rounded-xl border p-3.5 ${
                      row.is_winner
                        ? 'border-emerald-500/40 bg-emerald-500/10'
                        : 'border-stone-800 bg-stone-950/60'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono text-xs text-stone-400">#{row.rank}</span>
                        <span className="font-bold text-stone-100">{row.name}</span>
                        <span className="px-2 py-0.5 rounded bg-stone-800 text-[11px] font-mono text-stone-300">
                          {row.grade}
                        </span>
                        <span className="text-xs text-stone-400">{row.squadron}</span>
                        {row.is_winner && (
                          <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold uppercase tracking-wider">
                            Elected Director
                          </span>
                        )}
                      </div>
                      <span className="font-mono text-xs font-semibold text-stone-200">
                        {row.votes} votes ({row.vote_share_of_ballots}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full rounded-full bg-stone-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          row.is_winner ? 'bg-emerald-400' : 'bg-stone-500'
                        }`}
                        style={{ width: `${Math.min(100, Math.max(0, row.vote_share_of_ballots))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Qualified Nominees */}
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-emerald-400">
              Qualified Nominees ({qualifiedNominations.length})
            </h3>
            {qualifiedNominations.length === 0 ? (
              <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-6 text-xs text-stone-400">
                No nominees have been qualified by the Council yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {qualifiedNominations.map(renderNominationCard)}
              </div>
            )}
          </div>

          {/* Pending Nominations */}
          {pendingNominations.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-400">
                Pending Nominations — Gathering Vouches ({pendingNominations.length})
              </h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {pendingNominations.map(renderNominationCard)}
              </div>
            </div>
          )}

          {/* Inactive Nominations */}
          {inactiveNominations.length > 0 && (
            <div className="rounded-2xl border border-stone-800 bg-stone-900/50 p-4 space-y-3">
              <button
                type="button"
                onClick={() => setShowInactiveNoms((prev) => !prev)}
                className="flex items-center justify-between w-full text-xs font-bold uppercase tracking-wider text-stone-400 hover:text-stone-200"
              >
                <span>Stepped Down / Disqualified ({inactiveNominations.length})</span>
                {showInactiveNoms ? (
                  <CaretUp className="w-4 h-4" />
                ) : (
                  <CaretDown className="w-4 h-4" />
                )}
              </button>
              {showInactiveNoms && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                  {inactiveNominations.map(renderNominationCard)}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Call Election Modal */}
      {showCallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCallElection}
            className="w-full max-w-xl rounded-2xl border border-stone-700 bg-stone-900 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-stone-100">
                {editingElectionId ? 'Edit Election & Governance Rules' : 'Call a New GTFO Council Election'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCallModal(false)}
                className="text-stone-400 hover:text-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-400 mb-1">
                  Term Year
                </label>
                <input
                  type="number"
                  required
                  value={callForm.term_year}
                  onChange={(e) => {
                    const y = Number(e.target.value);
                    setCallForm((f) => ({
                      ...f,
                      term_year: y,
                      title: editingElectionId ? f.title : `${y} GTFO Council Election`,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-[11px] font-bold uppercase text-stone-400 mb-1">
                  Title
                </label>
                <input
                  type="text"
                  required
                  value={callForm.title || ''}
                  onChange={(e) => setCallForm((f) => ({ ...f, title: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-stone-400 mb-1">
                  Open Seats (For Vote)
                </label>
                <input
                  type="number"
                  min={1}
                  value={callForm.open_seats}
                  onChange={(e) =>
                    setCallForm((f) => ({ ...f, open_seats: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-sm text-stone-100"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="block text-[11px] font-bold uppercase text-stone-400">
                  Election Notice / Charter Statement (Markdown)
                </label>
                <div className="inline-flex rounded-lg border border-stone-800 bg-stone-950 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setDescriptionTab('write')}
                    className={`px-2.5 py-1 rounded-md font-semibold transition ${
                      descriptionTab === 'write'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setDescriptionTab('preview')}
                    className={`px-2.5 py-1 rounded-md font-semibold inline-flex items-center gap-1 transition ${
                      descriptionTab === 'preview'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    <Eye className="w-3 h-3" />
                    Preview
                  </button>
                </div>
              </div>

              {descriptionTab === 'write' ? (
                <div className="rounded-xl border border-stone-800 bg-stone-950 overflow-hidden">
                  <div className="flex flex-wrap items-center gap-1 border-b border-stone-800 bg-stone-900/70 px-2 py-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('### ', '', 'Heading')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300 font-bold"
                      title="Heading"
                    >
                      H3
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('**', '**', 'bold text')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300 font-bold"
                      title="Bold"
                    >
                      B
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('*', '*', 'italic text')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300 italic font-serif"
                      title="Italic"
                    >
                      I
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('~~', '~~', 'strikethrough')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300 line-through"
                      title="Strikethrough"
                    >
                      S
                    </button>
                    <span className="h-3.5 w-px bg-stone-800 mx-0.5" />
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('\n- ', '', 'List item')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300"
                      title="Bullet List"
                    >
                      • List
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('\n1. ', '', 'List item')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300"
                      title="Numbered List"
                    >
                      1. List
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('\n> ', '', 'Important notice')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300"
                      title="Blockquote"
                    >
                      Quote
                    </button>
                    <button
                      type="button"
                      onClick={() => applyMarkdownFormat('[', '](https://)', 'link text')}
                      className="px-2 py-1 rounded hover:bg-stone-800 text-stone-300"
                      title="Link"
                    >
                      Link
                    </button>
                  </div>
                  <textarea
                    ref={descriptionInputRef}
                    rows={5}
                    value={callForm.description || ''}
                    onChange={(e) => setCallForm((f) => ({ ...f, description: e.target.value }))}
                    placeholder={'### Annual GTFO Council Election\nUse **Markdown** for headings, bullet lists, quotes, and links across the Portal, Companion App, and Discord.'}
                    className="w-full px-3 py-2.5 bg-transparent text-sm text-stone-100 focus:outline-none font-mono"
                  />
                </div>
              ) : (
                <div className="min-h-[140px] rounded-xl border border-stone-800 bg-stone-950 p-3.5">
                  {callForm.description && callForm.description.trim() !== '' ? (
                    <MarkdownViewer content={callForm.description} compact />
                  ) : (
                    <span className="text-xs italic text-stone-500">
                      Nothing to preview yet.
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowCallAdvanced((p) => !p)}
              className="text-xs font-semibold text-amber-400 hover:text-amber-300 inline-flex items-center gap-1"
            >
              {showCallAdvanced ? <CaretUp className="w-3.5 h-3.5" /> : <CaretDown className="w-3.5 h-3.5" />}
              Configurable Governance Rules
            </button>

            {showCallAdvanced && (
              <div className="rounded-xl border border-stone-800 bg-stone-950/60 p-4 space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Total Council Seats (incl. Senior)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={callForm.total_council_seats}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, total_council_seats: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Permanent Senior Seats
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={callForm.senior_seats}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, senior_seats: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Nomination Min Grade
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={11}
                      value={callForm.nomination_min_grade}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, nomination_min_grade: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Vouch Min Grade (0 = Any)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={11}
                      value={callForm.vouch_min_grade}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, vouch_min_grade: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Min Vouches Required
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={callForm.min_vouches_required}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, min_vouches_required: Number(e.target.value) }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-stone-400 mb-1">
                      Max Own-Squadron Vouches
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={callForm.max_same_squadron_vouches}
                      onChange={(e) =>
                        setCallForm((f) => ({
                          ...f,
                          max_same_squadron_vouches: Number(e.target.value),
                        }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] text-stone-400 mb-1">Voter Eligibility</label>
                  <select
                    value={callForm.voter_eligibility}
                    onChange={(e) =>
                      setCallForm((f) => ({
                        ...f,
                        voter_eligibility: e.target.value as ElectionVoterEligibility,
                      }))
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg bg-stone-900 border border-stone-800 text-stone-100"
                  >
                    <option value="all_members">
                      All Members in Good Standing (CORE Members & Community Members)
                    </option>
                    <option value="core_only">CORE Members Only</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                  <label className="flex items-center gap-2 text-stone-300">
                    <input
                      type="checkbox"
                      checked={Boolean(callForm.nomination_require_core)}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, nomination_require_core: e.target.checked }))
                      }
                    />
                    CORE Member to Nominate
                  </label>
                  <label className="flex items-center gap-2 text-stone-300">
                    <input
                      type="checkbox"
                      checked={Boolean(callForm.vouch_require_core)}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, vouch_require_core: e.target.checked }))
                      }
                    />
                    CORE Member to Vouch
                  </label>
                  <label className="flex items-center gap-2 text-stone-300">
                    <input
                      type="checkbox"
                      checked={Boolean(callForm.disallow_council_vouches)}
                      onChange={(e) =>
                        setCallForm((f) => ({ ...f, disallow_council_vouches: e.target.checked }))
                      }
                    />
                    Block Council Vouches
                  </label>
                </div>
              </div>
            )}

            {!editingElectionId && (
              <label className="flex items-center gap-2 text-xs text-stone-300">
                <input
                  type="checkbox"
                  checked={Boolean(callForm.open_immediately)}
                  onChange={(e) =>
                    setCallForm((f) => ({ ...f, open_immediately: e.target.checked }))
                  }
                />
                Open nominations & post Election Notice to Discord immediately
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCallModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold"
              >
                {isSubmitting
                  ? editingElectionId
                    ? 'Saving...'
                    : 'Calling...'
                  : editingElectionId
                  ? 'Save Changes'
                  : 'Call Election'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Self-Nomination Modal */}
      {showNominateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleSelfNominate}
            className="w-full max-w-lg rounded-2xl border border-stone-700 bg-stone-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-stone-100">
                Put Your Name Forward — {activeElection?.term_year} Council
              </h3>
              <button
                type="button"
                onClick={() => setShowNominateModal(false)}
                className="text-stone-400 hover:text-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-stone-400">
              Share your experience and platform for serving a 1-year term on the GTFO Council
              (minimum 20 characters).
            </p>
            <textarea
              required
              minLength={20}
              rows={5}
              value={nominationStatement}
              onChange={(e) => setNominationStatement(e.target.value)}
              placeholder="Why are you running for GTFO Council?"
              className="w-full rounded-xl border border-stone-700 bg-stone-950 p-3 text-sm text-stone-100 focus:border-amber-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNominateModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting || nominationStatement.trim().length < 20}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-stone-950 text-xs font-bold"
              >
                {isSubmitting ? 'Submitting...' : 'Submit Nomination'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Vouch Modal */}
      {vouchTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleVouchSubmit}
            className="w-full max-w-lg rounded-2xl border border-stone-700 bg-stone-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg text-stone-100">
                Vouch for {vouchTarget.candidate?.name}
              </h3>
              <button
                type="button"
                onClick={() => setVouchTarget(null)}
                className="text-stone-400 hover:text-stone-200"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {vouchTarget.is_same_squadron_for_viewer && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300">
                You are in the nominee's squadron. Currently{' '}
                {vouchTarget.same_squadron_vouches_count} / {vouchTarget.max_same_squadron_vouches}{' '}
                own-squadron vouches used.
              </div>
            )}
            <textarea
              rows={4}
              value={vouchStatement}
              onChange={(e) => setVouchStatement(e.target.value)}
              placeholder="Optional endorsement comment explaining why you vouch for this candidate..."
              className="w-full rounded-xl border border-stone-700 bg-stone-950 p-3 text-sm text-stone-100 focus:border-sky-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVouchTarget(null)}
                className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold"
              >
                {isSubmitting ? 'Submitting...' : 'Submit Vouch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Disqualify Modal */}
      {disqualifyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleDisqualify}
            className="w-full max-w-lg rounded-2xl border border-stone-700 bg-stone-900 p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display font-bold text-lg text-rose-400">
              Disqualify {disqualifyTarget.candidate?.name}
            </h3>
            <textarea
              rows={3}
              value={disqualifyReason}
              onChange={(e) => setDisqualifyReason(e.target.value)}
              placeholder="Reason for disqualification..."
              className="w-full rounded-xl border border-stone-700 bg-stone-950 p-3 text-sm text-stone-100 focus:border-rose-500 focus:outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDisqualifyTarget(null)}
                className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold"
              >
                Confirm Disqualify
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Secret Ballot Modal */}
      {showBallotConfirmModal && activeElection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md rounded-2xl border border-stone-700 bg-stone-900 p-6 shadow-2xl space-y-4">
            <h3 className="font-display font-bold text-lg text-sky-300">
              Confirm Your Secret Ballot
            </h3>
            <p className="text-xs text-stone-300">
              You get <strong>1 confidential ballot</strong> in the {activeElection.term_year}{' '}
              Council Election. Once submitted, your selections cannot be changed.
            </p>
            <div className="rounded-xl border border-stone-800 bg-stone-950 p-3 space-y-1.5">
              {selectedCandidateIds.map((id) => {
                const match = qualifiedNominations.find((n) => n.id === id);
                return (
                  <div key={id} className="text-xs font-semibold text-stone-100 flex items-center gap-2">
                    <CheckCircle className="w-3.5 h-3.5 text-sky-400" weight="fill" />
                    <span>{match?.candidate?.name || `Candidate #${id}`}</span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowBallotConfirmModal(false)}
                className="px-4 py-2 rounded-xl border border-stone-700 text-xs font-semibold text-stone-300 hover:bg-stone-800"
              >
                Review
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleCastBallot}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold"
              >
                {isSubmitting ? 'Casting...' : 'Lock & Submit Ballot'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
