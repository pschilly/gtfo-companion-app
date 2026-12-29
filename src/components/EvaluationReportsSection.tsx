import React, { useMemo, useState } from 'react';
import {
  GraduationCap,
  MagnifyingGlass,
  PencilSimple,
  PushPin,
  User,
} from '@phosphor-icons/react';
import { AvatarImage } from './AvatarImage';
import { parseEvaluationMarkdown } from './EvaluationFormBuilder';
import { MarkdownViewer } from './MarkdownViewer';
import { MemberNoteItem } from '../types';
import { formatShortDate } from '../utils/formatters';

type OutcomeFilter = 'all' | 'Pass' | 'Fail' | 'Pending' | 'Incomplete';

interface EvaluationReportsSectionProps {
  items: MemberNoteItem[];
  memberCallsign: string;
  isOwnProfile?: boolean;
  isLoading?: boolean;
}

const OUTCOME_BADGE_CLASSES: Record<'Pass' | 'Fail' | 'Pending' | 'Incomplete', string> = {
  Pass: 'bg-emerald-600/20 border-emerald-500/35 text-emerald-200',
  Fail: 'bg-red-500/20 border-red-500/35 text-red-200',
  Pending: 'bg-amber-500/15 border-amber-500/35 text-amber-200',
  Incomplete: 'bg-stone-700/50 border-stone-500/35 text-stone-200',
};

export const EvaluationReportsSection: React.FC<EvaluationReportsSectionProps> = ({
  items,
  memberCallsign,
  isOwnProfile = false,
  isLoading = false,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [outcomeFilter, setOutcomeFilter] = useState<OutcomeFilter>('all');

  const annotatedItems = useMemo(() => {
    return [...items]
      .sort((a, b) => {
        if (a.is_pinned !== b.is_pinned) {
          return a.is_pinned ? -1 : 1;
        }
        const ta = a.created_at ? Date.parse(a.created_at) : 0;
        const tb = b.created_at ? Date.parse(b.created_at) : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      })
      .map((item) => ({
        item,
        parsedOutcome: parseEvaluationMarkdown(item.body)?.outcome ?? null,
      }));
  }, [items]);

  const outcomeCounts = useMemo(() => {
    const counts: Record<OutcomeFilter, number> = {
      all: annotatedItems.length,
      Pass: 0,
      Fail: 0,
      Pending: 0,
      Incomplete: 0,
    };
    for (const entry of annotatedItems) {
      if (entry.parsedOutcome) {
        counts[entry.parsedOutcome] += 1;
      }
    }
    return counts;
  }, [annotatedItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return annotatedItems.filter(({ item, parsedOutcome }) => {
      if (outcomeFilter !== 'all' && parsedOutcome !== outcomeFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title || ''} ${item.body || ''} ${item.author?.callsign || ''} ${item.author?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [annotatedItems, outcomeFilter, searchQuery]);

  const outcomePills: Array<{ id: OutcomeFilter; label: string }> = [
    { id: 'all', label: 'All' },
    { id: 'Pass', label: 'Pass' },
    { id: 'Fail', label: 'Fail' },
    { id: 'Pending', label: 'Pending' },
    { id: 'Incomplete', label: 'Incomplete' },
  ];

  return (
    <div className="rounded-2xl border border-stone-800 bg-stone-900/90 p-5 space-y-4 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-stone-800/80">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400 shrink-0">
            <GraduationCap weight="duotone" className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-sky-300">
              Evaluation Reports
            </h3>
            <p className="text-xs text-stone-400">
              {isOwnProfile
                ? 'Approved qualification evaluations and checkride reports filed on your record.'
                : `Approved qualification evaluations filed for ${memberCallsign}.`}
            </p>
          </div>
        </div>

        <span className="px-2.5 py-0.5 rounded-full bg-stone-950 border border-stone-800 text-xs font-mono font-bold text-sky-300 tabular-nums">
          {annotatedItems.length}
        </span>
      </div>

      {annotatedItems.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {outcomePills.map((pill) => {
              const count = outcomeCounts[pill.id];
              if (pill.id !== 'all' && count === 0 && outcomeFilter !== pill.id) {
                return null;
              }
              const active = outcomeFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setOutcomeFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                      : 'bg-stone-950/70 text-stone-400 hover:text-stone-200 border border-stone-800'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[11px] font-bold tabular-nums ${
                      active ? 'bg-stone-950/20 text-stone-950' : 'bg-stone-800 text-stone-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-64">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search evaluation reports..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-sky-500/60 focus:outline-none text-xs text-stone-200 placeholder:text-stone-500"
            />
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="py-8 text-center text-xs text-stone-400">
          Loading evaluation reports...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-stone-800 bg-stone-950/60 p-8 text-center space-y-1.5">
          <div className="text-sm font-display font-semibold text-stone-200">
            {annotatedItems.length === 0
              ? 'No evaluation reports yet'
              : 'No matching evaluation reports'}
          </div>
          <div className="text-xs text-stone-500">
            {annotatedItems.length === 0
              ? isOwnProfile
                ? 'Qualification evaluations submitted by instructors will appear here once filed.'
                : `No approved evaluations have been filed for ${memberCallsign} yet.`
              : 'Try adjusting your outcome filter or search query.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map(({ item, parsedOutcome }) => (
            <div
              key={item.id}
              className={`rounded-xl border p-4 space-y-3 transition-colors ${
                item.is_pinned
                  ? 'bg-gradient-to-br from-sky-950/25 via-stone-950/90 to-stone-950 border-sky-500/40'
                  : 'bg-stone-950/80 border-stone-800/90'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-sky-500/15 border-sky-500/35 text-sky-300 text-[11px] font-bold uppercase tracking-wider">
                    <GraduationCap weight="duotone" className="w-3.5 h-3.5" />
                    <span>Instructor Evaluation</span>
                  </span>

                  {parsedOutcome && (
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-bold uppercase tracking-wider ${OUTCOME_BADGE_CLASSES[parsedOutcome]}`}
                    >
                      {parsedOutcome}
                    </span>
                  )}

                  {item.is_pinned && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-500/40 text-amber-200 text-[11px] font-bold uppercase tracking-wider">
                      <PushPin weight="fill" className="w-3 h-3" />
                      <span>Pinned</span>
                    </span>
                  )}

                  {(item.is_edited || item.edited_at) && (
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/35 text-amber-300 text-[11px] font-semibold"
                      title={
                        item.edited_at
                          ? `Edited ${formatShortDate(item.edited_at)}${item.editor && item.editor.id !== item.author_id ? ` by ${item.editor.callsign}` : ''}`
                          : 'Edited'
                      }
                    >
                      <PencilSimple className="w-3 h-3" />
                      <span>Edited</span>
                    </span>
                  )}
                </div>

                {item.created_at && (
                  <span className="text-[11px] font-mono text-stone-500 shrink-0">
                    {formatShortDate(item.created_at)}
                  </span>
                )}
              </div>

              {item.title && (
                <div className="font-display font-bold text-sm text-stone-100 leading-snug">
                  {item.title}
                </div>
              )}

              <MarkdownViewer content={item.body} compact />

              <div className="pt-2 border-t border-stone-800/70 flex items-center justify-between gap-2 text-xs text-stone-400">
                <div className="flex items-center gap-2 min-w-0">
                  <AvatarImage
                    src={item.author?.avatar_url}
                    alt={item.author?.callsign || 'Instructor'}
                    className="w-5 h-5 rounded-full object-cover border border-stone-700 shrink-0"
                    fallback={
                      <span className="w-5 h-5 rounded-full bg-stone-900 border border-stone-700 flex items-center justify-center shrink-0">
                        <User className="w-3 h-3 text-stone-500" />
                      </span>
                    }
                  />
                  <span className="truncate">
                    Evaluated by{' '}
                    <strong className="text-stone-200">
                      {item.author?.callsign || item.author?.name || 'Instructor'}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
