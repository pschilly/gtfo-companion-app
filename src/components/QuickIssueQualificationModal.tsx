import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Certificate,
  CheckCircle,
  CircleNotch,
  WarningCircle,
} from '@phosphor-icons/react';
import { EvaluationFormBuilder } from './EvaluationFormBuilder';
import { FloatingModalWindow } from './FloatingModalWindow';
import { SearchableSelect } from './SearchableSelect';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { createMemberNote } from '../services/memberNotesService';
import {
  EvaluationTemplateMetric,
  fetchQualificationsFull,
} from '../services/qualificationService';
import { issueMemberCertificate } from '../services/taskforceService';
import { QualificationCourse } from '../types';

export interface QuickIssueMemberTarget {
  id: number;
  callsign: string;
}

interface QuickIssueQualificationModalProps {
  isOpen: boolean;
  onClose: () => void;
  preselectedMember?: QuickIssueMemberTarget | null;
  preselectedQualification?: QualificationCourse | null;
  onIssued?: (memberId: number, qualificationId: number) => void | Promise<void>;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export const QuickIssueQualificationModal: React.FC<QuickIssueQualificationModalProps> = ({
  isOpen,
  onClose,
  preselectedMember = null,
  preselectedQualification = null,
  onIssued,
}) => {
  const { settings, userSession, taskForceRoster } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  const [selectedMemberId, setSelectedMemberId] = useState('');
  const [selectedQualId, setSelectedQualId] = useState('');
  const [startedAt, setStartedAt] = useState(todayIso);
  const [completedAt, setCompletedAt] = useState(todayIso);
  const [issuedAt, setIssuedAt] = useState(todayIso);
  const [evalTitle, setEvalTitle] = useState('');
  const [evalMarkdown, setEvalMarkdown] = useState('');
  const [qualifications, setQualifications] = useState<QualificationCourse[]>([]);
  const [defaultTemplate, setDefaultTemplate] = useState<EvaluationTemplateMetric[]>([]);
  const [isLoadingQuals, setIsLoadingQuals] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  // Set once the qualification is issued, so a retry only saves the evaluation.
  const issuedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    issuedKeyRef.current = null;
    setSelectedMemberId(preselectedMember ? String(preselectedMember.id) : '');
    setSelectedQualId(preselectedQualification ? String(preselectedQualification.id) : '');
    setStartedAt(todayIso());
    setCompletedAt(todayIso());
    setIssuedAt(todayIso());
    setEvalTitle('');
    setEvalMarkdown('');
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [isOpen, preselectedMember, preselectedQualification]);

  useEffect(() => {
    if (!isOpen || qualifications.length > 0) return;
    setIsLoadingQuals(true);
    fetchQualificationsFull(baseUrl, token)
      .then((res) => {
        setQualifications(res.qualifications || []);
        setDefaultTemplate(res.default_evaluation_template || []);
      })
      .catch(() => {})
      .finally(() => setIsLoadingQuals(false));
  }, [isOpen, qualifications.length, baseUrl, token]);

  const memberOptions = useMemo(() => {
    return [...taskForceRoster]
      .sort((a, b) => (a.callsign || '').localeCompare(b.callsign || ''))
      .map((m) => ({
        value: String(m.id),
        label: m.callsign,
        sublabel: [m.rank, m.squadron].filter(Boolean).join(' • ') || undefined,
      }));
  }, [taskForceRoster]);

  const qualOptions = useMemo(() => {
    return [...qualifications]
      .sort((a, b) => `${a.code} ${a.name}`.localeCompare(`${b.code} ${b.name}`))
      .map((q) => ({
        value: String(q.id),
        label: `${q.code} — ${q.name}`,
        sublabel: [
          q.airframe,
          q.xpValue > 0 ? `+${q.xpValue} XP` : null,
        ]
          .filter(Boolean)
          .join(' • ') || undefined,
      }));
  }, [qualifications]);

  const effectiveMemberCallsign = useMemo(() => {
    if (preselectedMember) return preselectedMember.callsign;
    const found = taskForceRoster.find((m) => String(m.id) === selectedMemberId);
    return found?.callsign || undefined;
  }, [preselectedMember, taskForceRoster, selectedMemberId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const memberIdNum = Number(selectedMemberId);
    const qualIdNum = Number(selectedQualId);
    if (!memberIdNum || !qualIdNum) {
      setErrorMsg('Please select both a member and a qualification.');
      return;
    }
    if (evalMarkdown.trim().length < 3) {
      setErrorMsg('Please complete the qualification evaluation form before issuing.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    const issueKey = `${memberIdNum}:${qualIdNum}`;
    try {
      if (issuedKeyRef.current !== issueKey) {
        await issueMemberCertificate(
          baseUrl,
          memberIdNum,
          {
            certificate_id: qualIdNum,
            started_at: startedAt || undefined,
            completed_at: completedAt || undefined,
            issued_at: issuedAt || undefined,
          },
          token
        );
        issuedKeyRef.current = issueKey;
      }

      try {
        await createMemberNote(
          baseUrl,
          memberIdNum,
          {
            category: 'instructor',
            title: evalTitle.trim() || 'Qualification Evaluation',
            body: evalMarkdown.trim(),
            is_pinned: false,
          },
          token
        );
      } catch (noteErr) {
        const reason = noteErr instanceof Error ? noteErr.message : 'Unknown error.';
        throw new Error(
          `The qualification was issued, but the evaluation was not saved: ${reason} Submit again to save the evaluation.`
        );
      }

      setSuccessMsg(
        `Qualification issued${effectiveMemberCallsign ? ` to ${effectiveMemberCallsign}` : ''} with evaluation attached.`
      );
      await onIssued?.(memberIdNum, qualIdNum);
      window.setTimeout(() => {
        onClose();
      }, 650);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to issue qualification.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      onSubmit={handleSubmit}
      closeDisabled={isSubmitting}
      title="Issue Qualification"
      subtitle={
        preselectedMember
          ? `Issuing to ${preselectedMember.callsign}`
          : preselectedQualification
            ? `${preselectedQualification.code} — ${preselectedQualification.name}`
            : 'Select a member and qualification, then attach an evaluation'
      }
      icon={<Certificate className="w-5 h-5 text-sky-400" weight="duotone" />}
      defaultWidth={780}
      defaultHeight={720}
      minWidth={480}
      minHeight={420}
    >
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {errorMsg && (
          <div className="p-2.5 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-2.5 rounded-xl bg-emerald-950/50 border border-emerald-500/40 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" weight="fill" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">
              Member <span className="text-amber-400">*</span>
            </label>
            {preselectedMember ? (
              <div className="h-9 px-3 rounded-xl bg-stone-950/80 border border-stone-800 flex items-center text-xs font-semibold text-stone-100">
                {preselectedMember.callsign}
              </div>
            ) : (
              <SearchableSelect
                value={selectedMemberId}
                onChange={setSelectedMemberId}
                placeholder="Search member callsign..."
                searchPlaceholder="Type callsign, rank, or squadron..."
                buttonClassName="h-9 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                options={memberOptions}
              />
            )}
          </div>

          <div className="space-y-1">
            <label className="text-xs font-semibold text-stone-300">
              Qualification <span className="text-amber-400">*</span>
            </label>
            {preselectedQualification ? (
              <div className="h-9 px-3 rounded-xl bg-stone-950/80 border border-stone-800 flex items-center text-xs font-semibold text-stone-100 truncate">
                {preselectedQualification.code} — {preselectedQualification.name}
              </div>
            ) : (
              <SearchableSelect
                value={selectedQualId}
                onChange={setSelectedQualId}
                disabled={isLoadingQuals}
                placeholder={isLoadingQuals ? 'Loading qualifications...' : 'Search qualification...'}
                searchPlaceholder="Type code, name, or airframe..."
                buttonClassName="h-9 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100"
                options={qualOptions}
              />
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-stone-400">Started</label>
            <input
              type="date"
              value={startedAt}
              onChange={(e) => setStartedAt(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-stone-400">Completed</label>
            <input
              type="date"
              value={completedAt}
              onChange={(e) => setCompletedAt(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-[11px] font-semibold text-stone-400">Issued</label>
            <input
              type="date"
              value={issuedAt}
              onChange={(e) => setIssuedAt(e.target.value)}
              className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100"
            />
          </div>
        </div>

        {selectedQualId && (
          <div className="pt-2 border-t border-stone-800 space-y-2.5">
            <div className="text-xs text-sky-300 font-semibold flex items-center gap-1.5">
              <span>Qualification Evaluation</span>
              <span className="text-rose-400">*</span>
              <span className="text-[11px] font-normal text-stone-400">
                (Required — attached to member&apos;s Staff Notes)
              </span>
            </div>

            <EvaluationFormBuilder
              key={`quick-eval-${selectedQualId}`}
              qualifications={qualifications}
              defaultTemplate={defaultTemplate}
              lockedQualificationId={selectedQualId}
              lockedOutcome="Pass"
              studentCallsign={effectiveMemberCallsign}
              onChangeMarkdown={setEvalMarkdown}
              onChangeSuggestedTitle={setEvalTitle}
            />
          </div>
        )}
      </div>

      <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={onClose}
          className="h-9 px-4 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-300 text-xs font-medium cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting || !selectedMemberId || !selectedQualId || evalMarkdown.trim().length < 3}
          className="h-9 px-4 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          {isSubmitting ? (
            <CircleNotch className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Certificate className="w-3.5 h-3.5" weight="bold" />
          )}
          <span>Issue Qualification</span>
        </button>
      </div>
    </FloatingModalWindow>
  );
};
