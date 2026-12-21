import React, { useEffect, useMemo, useState } from 'react';
import { ClipboardText, GraduationCap } from '@phosphor-icons/react';
import { QualificationCourse } from '../types';
import { EvaluationTemplateMetric } from '../services/qualificationService';
import { MarkdownEditor } from './MarkdownEditor';
import { SearchableSelect } from './SearchableSelect';

export type EvaluationRating =
  | 'N/A'
  | '1 - Below Standard'
  | '2 - Barely Below Standard'
  | '3 - At Standard'
  | '4 - Outstanding';

export const EVALUATION_RATINGS: EvaluationRating[] = [
  'N/A',
  '1 - Below Standard',
  '2 - Barely Below Standard',
  '3 - At Standard',
  '4 - Outstanding',
];

const RATING_SHORT_LABELS: Record<EvaluationRating, string> = {
  'N/A': 'N/A',
  '1 - Below Standard': '1',
  '2 - Barely Below Standard': '2',
  '3 - At Standard': '3',
  '4 - Outstanding': '4',
};

const RATING_ACTIVE_CLASSES: Record<EvaluationRating, string> = {
  'N/A': 'bg-stone-700 border-stone-500 text-stone-100',
  '1 - Below Standard': 'bg-rose-500/25 border-rose-400/70 text-rose-200',
  '2 - Barely Below Standard': 'bg-amber-500/25 border-amber-400/70 text-amber-200',
  '3 - At Standard': 'bg-emerald-500/25 border-emerald-400/70 text-emerald-200',
  '4 - Outstanding': 'bg-sky-500/25 border-sky-400/70 text-sky-200',
};

interface MetricResponse {
  metric: string;
  category?: string | null;
  rating: EvaluationRating;
  remarks: string;
}

interface EvaluationFormBuilderProps {
  qualifications: QualificationCourse[];
  defaultTemplate?: EvaluationTemplateMetric[];
  lockedQualificationId?: string;
  lockedOutcome?: 'Pending' | 'Pass' | 'Fail' | 'Incomplete';
  initialMarkdown?: string;
  onChangeMarkdown: (markdown: string) => void;
  onChangeSuggestedTitle?: (title: string) => void;
  studentCallsign?: string;
}

export interface ParsedEvaluationMarkdown {
  qualificationCode: string | null;
  qualificationName: string | null;
  outcome: 'Pending' | 'Pass' | 'Fail' | 'Incomplete';
  responses: MetricResponse[];
  overallRemarks: string;
}

function unescapeCell(value: string): string {
  return value.replace(/\\\|/g, '|').trim();
}

function normalizeRating(raw: string): EvaluationRating {
  const cleaned = raw.replace(/\*\*/g, '').trim();
  const exact = EVALUATION_RATINGS.find((r) => r.toLowerCase() === cleaned.toLowerCase());
  if (exact) return exact;
  if (cleaned.startsWith('1')) return '1 - Below Standard';
  if (cleaned.startsWith('2')) return '2 - Barely Below Standard';
  if (cleaned.startsWith('3')) return '3 - At Standard';
  if (cleaned.startsWith('4')) return '4 - Outstanding';
  return 'N/A';
}

export function parseEvaluationMarkdown(markdown: string): ParsedEvaluationMarkdown | null {
  if (!markdown || !markdown.includes('### Qualification Evaluation:')) {
    return null;
  }

  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let qualificationCode: string | null = null;
  let qualificationName: string | null = null;
  let outcome: 'Pending' | 'Pass' | 'Fail' | 'Incomplete' = 'Pending';
  const responses: MetricResponse[] = [];
  let currentCategory = 'General';
  let inOverallRemarks = false;
  const overallLines: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (inOverallRemarks) {
      overallLines.push(raw);
      continue;
    }

    const headerMatch = trimmed.match(/^### Qualification Evaluation:\s*(.+)$/);
    if (headerMatch) {
      const rest = headerMatch[1].trim();
      const dashIdx = rest.indexOf(' — ');
      if (dashIdx !== -1) {
        qualificationCode = rest.slice(0, dashIdx).trim();
        qualificationName = rest.slice(dashIdx + 3).trim();
      } else {
        qualificationName = rest;
      }
      continue;
    }

    const outcomeMatch = trimmed.match(/^\*\*Outcome:\*\*\s*(Pending|Pass|Fail|Incomplete)/i);
    if (outcomeMatch) {
      const normalized =
        outcomeMatch[1].charAt(0).toUpperCase() + outcomeMatch[1].slice(1).toLowerCase();
      if (
        normalized === 'Pending' ||
        normalized === 'Pass' ||
        normalized === 'Fail' ||
        normalized === 'Incomplete'
      ) {
        outcome = normalized;
      }
      continue;
    }

    if (/^\*\*Overall Remarks:\*\*$/i.test(trimmed)) {
      inOverallRemarks = true;
      continue;
    }

    const catMatch = trimmed.match(/^####\s+(.+)$/);
    if (catMatch) {
      currentCategory = catMatch[1].trim() || 'General';
      continue;
    }

    // Grouped table row: | Metric | Rating | Remarks |
    // Legacy flat table row: | Category | Metric | Rating | Remarks |
    if (trimmed.startsWith('|') && trimmed.endsWith('|')) {
      const inner = trimmed.slice(1, -1);
      const cells = inner.split(/(?<!\\)\|/).map(unescapeCell);
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (cells[0].toLowerCase() === 'metric' || cells[0].toLowerCase() === 'category') continue;

      if (cells.length === 3) {
        responses.push({
          category: currentCategory,
          metric: cells[0],
          rating: normalizeRating(cells[1]),
          remarks: cells[2] === '—' ? '' : cells[2],
        });
      } else if (cells.length >= 4) {
        responses.push({
          category: cells[0] || currentCategory,
          metric: cells[1],
          rating: normalizeRating(cells[2]),
          remarks: cells[3] === '—' ? '' : cells[3],
        });
      }
    }
  }

  return {
    qualificationCode,
    qualificationName,
    outcome,
    responses,
    overallRemarks: overallLines.join('\n').trim(),
  };
}

function escapeCell(value: string): string {
  return value.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export const EvaluationFormBuilder: React.FC<EvaluationFormBuilderProps> = ({
  qualifications,
  defaultTemplate = [],
  lockedQualificationId,
  lockedOutcome,
  initialMarkdown,
  onChangeMarkdown,
  onChangeSuggestedTitle,
  studentCallsign,
}) => {
  const sortedQualifications = useMemo(() => {
    return [...qualifications].sort((a, b) => {
      const aHas = (a.evaluationTemplate?.length ?? 0) > 0 ? 0 : 1;
      const bHas = (b.evaluationTemplate?.length ?? 0) > 0 ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      return `${a.code} ${a.name}`.localeCompare(`${b.code} ${b.name}`);
    });
  }, [qualifications]);

  const parsedInitial = useMemo(
    () => (initialMarkdown ? parseEvaluationMarkdown(initialMarkdown) : null),
    [initialMarkdown]
  );

  const [selectedQualId, setSelectedQualId] = useState<string>(lockedQualificationId || '');
  const [overallResult, setOverallResult] = useState<'Pending' | 'Pass' | 'Fail' | 'Incomplete'>(
    lockedOutcome || parsedInitial?.outcome || 'Pending'
  );
  const [overallRemarks, setOverallRemarks] = useState(parsedInitial?.overallRemarks || '');
  const [responses, setResponses] = useState<MetricResponse[]>(parsedInitial?.responses || []);
  const hydratedInitialRef = React.useRef(false);

  useEffect(() => {
    if (!parsedInitial || hydratedInitialRef.current || sortedQualifications.length === 0) {
      return;
    }
    const matched = sortedQualifications.find(
      (q) =>
        (parsedInitial.qualificationCode &&
          q.code.toLowerCase() === parsedInitial.qualificationCode.toLowerCase()) ||
        (parsedInitial.qualificationName &&
          q.name.toLowerCase() === parsedInitial.qualificationName.toLowerCase())
    );
    if (matched) {
      hydratedInitialRef.current = true;
      setSelectedQualId(String(matched.id));
    }
  }, [parsedInitial, sortedQualifications]);

  useEffect(() => {
    if (lockedQualificationId !== undefined) {
      setSelectedQualId(lockedQualificationId);
    }
  }, [lockedQualificationId]);

  const selectedQual = useMemo(
    () => sortedQualifications.find((q) => String(q.id) === selectedQualId) || null,
    [sortedQualifications, selectedQualId]
  );

  useEffect(() => {
    if (!selectedQual) {
      if (!parsedInitial) {
        setResponses([]);
      }
      return;
    }

    // If hydrating an existing evaluation note for this qualification, preserve its saved rows/ratings/remarks
    if (
      parsedInitial &&
      parsedInitial.responses.length > 0 &&
      ((parsedInitial.qualificationCode &&
        selectedQual.code.toLowerCase() === parsedInitial.qualificationCode.toLowerCase()) ||
        (parsedInitial.qualificationName &&
          selectedQual.name.toLowerCase() === parsedInitial.qualificationName.toLowerCase()))
    ) {
      setResponses(parsedInitial.responses);
      setOverallResult(parsedInitial.outcome);
      setOverallRemarks(parsedInitial.overallRemarks);
      return;
    }

    const templateMetrics =
      selectedQual.evaluationTemplate && selectedQual.evaluationTemplate.length > 0
        ? selectedQual.evaluationTemplate.map((t) => ({
            metric: t.metric,
            category: t.category || null,
          }))
        : defaultTemplate.length > 0
          ? defaultTemplate.map((t) => ({
              metric: t.metric,
              category: t.category || null,
            }))
          : (selectedQual.requirements || []).map((r) => ({
              metric: r.skill,
              category: 'Syllabus Hop',
            }));

    setResponses(
      templateMetrics.map((m) => ({
        metric: m.metric,
        category: m.category,
        rating: 'N/A',
        remarks: '',
      }))
    );

    if (onChangeSuggestedTitle) {
      onChangeSuggestedTitle(`${selectedQual.code} — ${selectedQual.name} Evaluation`);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedQualId, sortedQualifications.length, defaultTemplate.length]);

  useEffect(() => {
    if (!selectedQual) return;

    const lines: string[] = [];
    lines.push(`### Qualification Evaluation: ${selectedQual.code} — ${selectedQual.name}`);
    if (studentCallsign) {
      lines.push(`**Candidate:** ${studentCallsign}  `);
    }
    lines.push(`**Outcome:** ${overallResult}`);
    lines.push('');

    if (responses.length > 0) {
      const grouped = new Map<string, MetricResponse[]>();
      for (const r of responses) {
        const key = (r.category || 'General').trim() || 'General';
        const bucket = grouped.get(key);
        if (bucket) {
          bucket.push(r);
        } else {
          grouped.set(key, [r]);
        }
      }

      for (const [catName, items] of grouped.entries()) {
        lines.push(`#### ${catName}`);
        lines.push('| Metric | Rating | Remarks |');
        lines.push('| --- | --- | --- |');
        for (const r of items) {
          lines.push(
            `| ${escapeCell(r.metric)} | **${r.rating}** | ${escapeCell(r.remarks || '—')} |`
          );
        }
        lines.push('');
      }
    }

    if (overallRemarks.trim()) {
      lines.push('**Overall Remarks:**');
      lines.push(overallRemarks.trim());
    }

    onChangeMarkdown(lines.join('\n'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedQual, responses, overallResult, overallRemarks, studentCallsign]);

  return (
    <div className="space-y-3 rounded-xl border border-sky-500/30 bg-sky-950/15 p-3">
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="flex-1 min-w-0 space-y-1">
          <label className="text-[11px] font-bold uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
            <GraduationCap className="w-3.5 h-3.5" weight="duotone" />
            <span>Evaluation Template (Qualification)</span>
          </label>
          <SearchableSelect
            value={selectedQualId}
            onChange={setSelectedQualId}
            disabled={Boolean(lockedQualificationId)}
            placeholder="Select a qualification template..."
            searchPlaceholder="Search qualification code or name..."
            buttonClassName="h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:border-sky-400/70"
            options={sortedQualifications.map((q) => {
              const hasTpl = (q.evaluationTemplate?.length ?? 0) > 0;
              return {
                value: String(q.id),
                label: `${q.code} — ${q.name}`,
                sublabel: hasTpl
                  ? `${q.evaluationTemplate?.length} custom metrics`
                  : defaultTemplate.length > 0
                    ? `Uses default template (${defaultTemplate.length} metrics)`
                    : 'Uses syllabus hops',
              };
            })}
          />
        </div>

        {lockedOutcome ? (
          <div className="sm:w-32 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Outcome
            </label>
            <div className="h-9 px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-bold text-emerald-300 flex items-center justify-center">
              {lockedOutcome}
            </div>
          </div>
        ) : (
          <div className="sm:w-40 space-y-1">
            <label className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
              Overall Outcome
            </label>
            <select
              value={overallResult}
              onChange={(e) =>
                setOverallResult(e.target.value as 'Pending' | 'Pass' | 'Fail' | 'Incomplete')
              }
              className="w-full h-9 px-2.5 rounded-lg bg-stone-950 border border-stone-700 text-xs text-stone-100 focus:outline-none focus:border-sky-400/70"
            >
              <option value="Pending">Pending</option>
              <option value="Pass">Pass</option>
              <option value="Fail">Fail</option>
              <option value="Incomplete">Incomplete</option>
            </select>
          </div>
        )}
      </div>

      {!selectedQual ? (
        <div className="rounded-lg border border-dashed border-stone-700/80 bg-stone-950/40 px-3 py-4 text-center text-xs text-stone-400 flex flex-col items-center gap-1.5">
          <ClipboardText className="w-5 h-5 text-sky-400/70" weight="duotone" />
          <span>Choose a qualification above to load its evaluation rubric.</span>
        </div>
      ) : responses.length === 0 ? (
        <div className="rounded-lg border border-dashed border-stone-700/80 bg-stone-950/40 px-3 py-3 text-xs text-stone-400">
          This qualification has no evaluation metrics defined yet. Add metrics in Qualifications
          management, or switch to Freeform Markdown.
        </div>
      ) : (
        <div className="space-y-3 max-h-[360px] overflow-y-auto pr-1">
          {(() => {
            const grouped: Array<{ category: string; items: Array<{ row: MetricResponse; idx: number }> }> = [];
            const indexByCategory = new Map<string, number>();

            responses.forEach((row, idx) => {
              const cat = (row.category || 'General').trim() || 'General';
              const existingIdx = indexByCategory.get(cat);
              if (existingIdx !== undefined) {
                grouped[existingIdx].items.push({ row, idx });
              } else {
                indexByCategory.set(cat, grouped.length);
                grouped.push({ category: cat, items: [{ row, idx }] });
              }
            });

            return grouped.map((group) => (
              <div
                key={group.category}
                className="rounded-xl border border-stone-800 bg-stone-950/50 overflow-hidden"
              >
                <div className="px-3 py-1.5 bg-sky-950/35 border-b border-stone-800 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-sky-300">
                    {group.category}
                  </span>
                  <span className="text-[10px] font-mono text-stone-400">
                    {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                  </span>
                </div>

                <div className="divide-y divide-stone-800/70">
                  {group.items.map(({ row, idx }) => (
                    <div key={`${row.metric}-${idx}`} className="p-2.5 space-y-2 bg-stone-950/70">
                      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-stone-100 min-w-0">
                          {row.metric}
                        </span>

                        <div
                          className="flex flex-wrap items-center gap-1 shrink-0"
                          role="radiogroup"
                          aria-label={row.metric}
                        >
                          {EVALUATION_RATINGS.map((rating) => {
                            const active = row.rating === rating;
                            return (
                              <button
                                key={rating}
                                type="button"
                                onClick={() =>
                                  setResponses((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, rating } : item))
                                  )
                                }
                                title={rating}
                                className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? RATING_ACTIVE_CLASSES[rating]
                                    : 'bg-stone-900 border-stone-700/80 text-stone-400 hover:text-stone-200 hover:border-stone-600'
                                }`}
                              >
                                {RATING_SHORT_LABELS[rating]}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={row.remarks}
                        onChange={(e) =>
                          setResponses((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, remarks: e.target.value } : item
                            )
                          )
                        }
                        placeholder="Remarks for this metric..."
                        className="w-full h-8 px-2.5 rounded-md bg-stone-900 border border-stone-800 text-xs text-stone-200 placeholder:text-stone-500 focus:outline-none focus:border-sky-400/60"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ));
          })()}
        </div>
      )}

      {selectedQual && (
        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-stone-400 uppercase tracking-wider">
            Overall Debrief / Remarks
          </label>
          <MarkdownEditor
            value={overallRemarks}
            onChange={setOverallRemarks}
            placeholder="Overall summary, strengths, areas to improve..."
            minHeightClass="min-h-[120px]"
            compactPreview
          />
          <div className="text-[10px] text-stone-500">
            Scale: N/A &bull; 1 Below Standard &bull; 2 Barely Below Standard &bull; 3 At Standard
            &bull; 4 Outstanding. Saved as structured Markdown in the member note.
          </div>
        </div>
      )}
    </div>
  );
};
