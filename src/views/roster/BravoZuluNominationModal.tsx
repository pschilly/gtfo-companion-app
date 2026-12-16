import React, { useEffect, useState } from 'react';
import {
  CheckCircle,
  CircleNotch,
  PushPin,
  ShieldCheck,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../../components/FloatingModalWindow';
import { MarkdownEditor } from '../../components/MarkdownEditor';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import { createMemberNote } from '../../services/memberNotesService';

interface BravoZuluNominationModalProps {
  isOpen: boolean;
  memberId: number;
  memberCallsign: string;
  canDirectPublish: boolean;
  onClose: () => void;
  onSubmitted: (message: string, status: string) => Promise<void>;
}

export const BravoZuluNominationModal: React.FC<BravoZuluNominationModalProps> = ({
  isOpen,
  memberId,
  memberCallsign,
  canDirectPublish,
  onClose,
  onSubmitted,
}) => {
  const { settings, userSession, addLog } = useApp();

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [isPinned, setIsPinned] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTitle('');
      setBody('');
      setIsPinned(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [isOpen, memberId]);

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedBody = body.trim();
    if (trimmedBody.length < 3) {
      setErrorMessage('Please write at least 3 characters describing the commendation.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      const res = await createMemberNote(
        baseUrl,
        memberId,
        {
          category: 'kudos',
          title: title.trim() || null,
          body: trimmedBody,
          is_pinned: canDirectPublish ? isPinned : false,
        },
        userSession?.accessToken
      );

      addLog(
        'info',
        'PORTAL',
        res.status === 'pending_review'
          ? `Submitted Bravo Zulu nomination for ${memberCallsign}.`
          : `Published Bravo Zulu commendation for ${memberCallsign}.`
      );

      await onSubmitted(
        res.message ||
          (res.status === 'pending_review'
            ? 'Your Bravo Zulu nomination was submitted for Council review.'
            : 'Bravo Zulu commendation published.'),
        res.status || 'approved'
      );
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to submit Bravo Zulu commendation.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <FloatingModalWindow
      isOpen={isOpen}
      onClose={onClose}
      closeDisabled={isSubmitting}
      title={canDirectPublish ? `Give Bravo Zulu — ${memberCallsign}` : `Nominate ${memberCallsign} for Bravo Zulu`}
      subtitle="Public Taskforce Commendation"
      icon={<Sparkle weight="duotone" className="w-5 h-5 text-amber-400" />}
      defaultWidth={780}
      defaultHeight={700}
      minWidth={520}
      minHeight={440}
      onSubmit={handleSubmit}
    >
      <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
        <div
          className={`rounded-xl border p-3.5 text-xs flex items-start gap-2.5 ${
            canDirectPublish
              ? 'bg-emerald-950/35 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-950/35 border-amber-500/35 text-amber-200'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-semibold">
              {canDirectPublish ? 'Immediate Publication' : 'Council Review Workflow'}
            </div>
            <p className="text-stone-300 leading-relaxed">
              {canDirectPublish
                ? `Your role publishes Bravo Zulu commendations immediately to ${memberCallsign}'s public profile and notifies them once.`
                : `Peer nominations enter the Council review queue before appearing on ${memberCallsign}'s public profile.`}
            </p>
          </div>
        </div>

        {errorMessage && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200 flex items-center gap-2">
            <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
            Headline <span className="text-stone-500 font-normal normal-case">(Optional)</span>
          </label>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={160}
            placeholder="e.g. Clutch Wingman Save / Outstanding Checkride Prep"
            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/60 focus:outline-none text-sm text-stone-100 placeholder:text-stone-600"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold uppercase tracking-wider text-stone-300">
              Commendation Details <span className="text-rose-400">*</span>
            </label>
            <span className="text-[11px] font-mono text-stone-500">{body.length}/4000</span>
          </div>
          <MarkdownEditor
            value={body}
            onChange={setBody}
            placeholder={`Describe why ${memberCallsign} earned a Bravo Zulu...`}
            minHeightClass="min-h-[200px]"
            maxLength={4000}
            disabled={isSubmitting}
            required
            compactPreview
          />
        </div>

        {canDirectPublish && (
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-stone-950/70 border border-stone-800 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500"
            />
            <PushPin className="w-4 h-4 text-amber-400" />
            <span className="text-xs text-stone-200 font-medium">
              Pin this Bravo Zulu commendation at the top of their profile
            </span>
          </label>
        )}
      </div>

      <div className="shrink-0 px-5 py-3.5 border-t border-stone-800 bg-stone-950/90 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onClose}
          disabled={isSubmitting}
          className="px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting || body.trim().length < 3}
          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow"
        >
          {isSubmitting ? (
            <CircleNotch className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle weight="bold" className="w-4 h-4" />
          )}
          <span>{canDirectPublish ? 'Publish Bravo Zulu' : 'Submit Nomination'}</span>
        </button>
      </div>
    </FloatingModalWindow>
  );
};
