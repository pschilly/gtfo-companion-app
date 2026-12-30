import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowSquareOut,
  Medal,
  Quotes,
  Sparkle,
  SquaresFour,
  X,
} from '@phosphor-icons/react';
import { MarkdownViewer } from '../components/MarkdownViewer';
import { PageHeader } from '../components/PageHeader';
import { PaginationBar } from '../components/PaginationBar';
import { RIBBON_RACK_FELT_STYLE, RibbonRack } from '../components/RibbonRack';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { MemberAward, TaskForceRibbon } from '../types';
import { formatShortDate } from '../utils/formatters';
import { isHtmlContent } from '../utils/markdown';
import { sanitizeRichHtml } from '../utils/sanitizeHtml';

const HtmlRenderer: React.FC<{ html: string; className?: string }> = ({ html, className = '' }) => {
  if (!html) return null;
  if (!isHtmlContent(html)) {
    return <MarkdownViewer content={html} compact className={className} />;
  }
  return (
    <div
      className={`prose prose-invert prose-xs max-w-none text-stone-300 leading-relaxed [&_p]:mb-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-0.5 [&_strong]:text-amber-300 [&_em]:text-stone-200 ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(html) }}
    />
  );
};

const AWARDS_PER_PAGE = 8;

export const AwardsView: React.FC = () => {
  const { memberProfile, setActiveTab } = useApp();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [inspectedAward, setInspectedAward] = useState<MemberAward | null>(null);

  useEffect(() => {
    if (!inspectedAward) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedAward(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedAward]);

  const awards = memberProfile.awards || [];
  const ribbonRackItems = useMemo<TaskForceRibbon[]>(
    () =>
      awards.map((aw) => ({
        id: aw.id,
        name: aw.name,
        description: aw.description || null,
        ribbonUrl: aw.ribbonUrl || '',
        medalUrl: aw.medalUrl || null,
        issueCount: aw.issueCount || 1,
        numeralAlignment: aw.numeralAlignment || 'center',
        numeralUrl: aw.numeralUrl || null,
      })),
    [awards]
  );
  const totalAwardXp = awards.reduce((sum, a) => sum + (a.xpValue || 0), 0);
  const totalSorties = awards.reduce(
    (sum, a) => sum + (a.issuances?.length || a.issueCount || 1),
    0
  );

  const categories = useMemo(() => {
    const set = new Set<string>();
    awards.forEach((a) => {
      if (a.category) set.add(a.category);
    });
    return Array.from(set);
  }, [awards]);

  const filteredAwards = useMemo(() => {
    if (selectedCategory === 'all') return awards;
    return awards.filter((a) => a.category === selectedCategory);
  }, [awards, selectedCategory]);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedCategory, awards.length]);

  const paginatedAwards = useMemo(() => {
    const start = (currentPage - 1) * AWARDS_PER_PAGE;
    return filteredAwards.slice(start, start + AWARDS_PER_PAGE);
  }, [filteredAwards, currentPage]);

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      {/* Header Banner */}
      <PageHeader
        ariaLabel="Awards breadcrumb"
        breadcrumbs={[
          {
            label: 'Your Dossier',
            icon: <SquaresFour className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('dashboard'),
          },
          {
            label: 'Awards & Ribbons',
            icon: <Medal className="w-3.5 h-3.5" />,
            badge: awards.length || undefined,
          },
        ]}
        title="Awards & Decorations"
        subtitle="Official record of your campaign stars, community achievements, and other decorations."
        actions={
          <a
            href={STATIC_CONFIG.kbUrl}
            target="_blank"
            rel="noreferrer"
            className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors shrink-0"
          >
            <span>Awards Criteria</span>
            <ArrowSquareOut className="w-3.5 h-3.5" />
          </a>
        }
      />

      {/* Authorized Military Ribbon Rack Showcase */}
      {(awards.length > 0 || (memberProfile.ribbonRackBadges?.length ?? 0) > 0) && (
        <div className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 shadow-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-stone-800/80">
            <div className="flex items-center gap-2 text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
              <Medal className="w-4 h-4" />
              <span>Official Ribbon Rack</span>
            </div>
            <span className="text-xs text-stone-400">
              Order of Precedence
            </span>
          </div>

          <div
            className="flex items-center justify-center p-5 rounded-xl bg-stone-900 border border-stone-800/90 shadow-[inset_0_2px_16px_rgba(0,0,0,0.65)]"
            style={RIBBON_RACK_FELT_STYLE}
          >
            <RibbonRack
              ribbons={ribbonRackItems}
              badges={memberProfile.ribbonRackBadges}
              size="2xl"
            />
          </div>
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Total Decorations</p>
            <p className="text-2xl font-bold font-display text-amber-400 mt-1 tabular-nums">
              {awards.length}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Authorized awards on record
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Medal className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Commendation XP</p>
            <p className="text-2xl font-bold font-display text-emerald-400 mt-1 tabular-nums">
              +{totalAwardXp.toLocaleString()} XP
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Milestone &amp; campaign bonuses
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <Sparkle className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Sorties &amp; Citations</p>
            <p className="text-2xl font-bold font-display text-stone-100 mt-1 tabular-nums">
              {totalSorties} Recorded
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Campaign &amp; mission issuances
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-stone-800 border border-stone-700 flex items-center justify-center shrink-0">
            <Medal className="w-5 h-5 text-stone-300" />
          </div>
        </div>
      </div>

      {/* Category Funnel Tabs */}
      {categories.length > 0 && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
              selectedCategory === 'all'
                ? 'bg-amber-500 text-stone-950 font-bold shadow'
                : 'bg-stone-900 hover:bg-stone-800 text-stone-400 border border-stone-800'
            }`}
          >
            All Categories ({awards.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                selectedCategory === cat
                  ? 'bg-amber-500 text-stone-950 font-bold shadow'
                  : 'bg-stone-900 hover:bg-stone-800 text-stone-400 border border-stone-800'
              }`}
            >
              {cat} ({awards.filter((a) => a.category === cat).length})
            </button>
          ))}
        </div>
      )}

      {/* Medal Cards Grid */}
      {filteredAwards.length === 0 ? (
        <div className="p-12 rounded-2xl bg-stone-900/85 border border-stone-800 text-center space-y-4">
          <Medal className="w-10 h-10 text-stone-500 mx-auto" />
          <div className="space-y-1">
            <h3 className="font-display text-base font-semibold text-stone-100">
              No Awards Recorded
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Participate in community operations, tactical campaigns, and mission development to earn commendations.
            </p>
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5">
            {paginatedAwards.map((aw) => (
            <div
              key={aw.id}
              className="p-6 rounded-2xl bg-stone-900/90 border border-stone-800 hover:border-stone-700 transition-all flex flex-col justify-between space-y-4 shadow-xl"
            >
              <div className="flex items-start gap-5">
                {aw.medalUrl ? (
                  <div className="w-20 h-28 rounded-xl bg-stone-950 border border-stone-800 p-1.5 flex items-center justify-center shrink-0 shadow-inner">
                    <img
                      src={aw.medalUrl}
                      alt={aw.name}
                      className="w-full h-full object-contain"
                    />
                  </div>
                ) : aw.ribbonUrl ? (
                  <div className="h-9 w-28 rounded bg-stone-950 border border-stone-800 shrink-0 overflow-hidden shadow">
                    <img
                      src={aw.ribbonUrl}
                      alt={aw.name}
                      className="w-full h-full object-cover"
                    />
                  </div>
                ) : (
                  <div className="w-14 h-14 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center shrink-0">
                    <Medal className="w-7 h-7 text-amber-400" />
                  </div>
                )}

                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-stone-950 border border-stone-800 text-[11px] text-amber-300 uppercase font-semibold">
                      {aw.category}
                    </span>
                    {aw.issueCount > 1 && (
                      <span className="px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold tabular-nums">
                        {aw.issueCount}x Awarded
                      </span>
                    )}
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono text-[11px] font-bold ml-auto">
                      +{aw.xpValue.toLocaleString()} XP
                    </span>
                  </div>

                  <h3 className="font-display font-bold text-stone-100 text-lg leading-snug">
                    {aw.name}
                  </h3>

                  {aw.description && (
                    <div className="text-xs text-stone-300 pt-1">
                      <HtmlRenderer html={aw.description} />
                    </div>
                  )}

                  {aw.requirements && aw.requirements.length > 0 && (
                    <div className="pt-2 border-t border-stone-800/60 space-y-1">
                      <p className="text-[11px] font-semibold uppercase text-stone-400">Requirements</p>
                      <ul className="space-y-0.5 text-xs text-stone-400">
                        {aw.requirements.map((r, rIdx) => (
                          <li key={rIdx} className="flex items-start gap-1.5">
                            <span className="text-amber-400">•</span>
                            <span>{r.requirement}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Award Issuances & Citations */}
              {(() => {
                const issuances = aw.issuances && aw.issuances.length > 0 ? aw.issuances : [];
                const hasAnyCitation =
                  issuances.some((iss) => Boolean(iss.citation?.trim())) || Boolean(aw.citation?.trim());

                return (
                  <div className="space-y-2.5 pt-3 border-t border-stone-800/80">
                    {issuances.length > 0 ? (
                      <div className="space-y-1.5">
                        {issuances.slice(0, 2).map((iss) => (
                          <div
                            key={iss.id}
                            className="p-2.5 rounded-lg bg-stone-950/80 border border-stone-800/80 text-xs space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
                              <span className="truncate">
                                {iss.issuedBy ? `Issued by ${iss.issuedBy}` : 'Awarded'}
                              </span>
                              <span className="font-mono shrink-0">{formatShortDate(iss.issuedAt)}</span>
                            </div>
                            {iss.citation && (
                              <p className="text-stone-300 italic whitespace-pre-line line-clamp-3 leading-relaxed">
                                &ldquo;{iss.citation}&rdquo;
                              </p>
                            )}
                          </div>
                        ))}
                        {issuances.length > 2 && (
                          <p className="text-[11px] text-stone-400">
                            +{issuances.length - 2} more issuance{issuances.length - 2 === 1 ? '' : 's'} recorded
                          </p>
                        )}
                      </div>
                    ) : aw.citation ? (
                      <div className="p-2.5 rounded-lg bg-stone-950/80 border border-stone-800/80 text-xs">
                        <p className="text-stone-300 italic whitespace-pre-line line-clamp-3 leading-relaxed">
                          &ldquo;{aw.citation}&rdquo;
                        </p>
                      </div>
                    ) : null}

                    <div className="flex flex-wrap items-center justify-between text-xs text-stone-400 gap-2">
                      <span>
                        Issued {formatShortDate(aw.issuedAt)}
                        {aw.issuedBy ? ` by ${aw.issuedBy}` : ''}
                      </span>
                      {(hasAnyCitation || issuances.length > 1) && (
                        <button
                          type="button"
                          onClick={() => setInspectedAward(aw)}
                          className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-semibold transition-colors cursor-pointer"
                        >
                          <Quotes className="w-3.5 h-3.5" />
                          <span>{issuances.length > 1 ? `View All (${issuances.length})` : 'Read Citation'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          ))}
          </div>

          <PaginationBar
            currentPage={currentPage}
            totalItems={filteredAwards.length}
            pageSize={AWARDS_PER_PAGE}
            onPageChange={setCurrentPage}
            itemLabel="awards"
          />
        </div>
      )}

      {/* Full Award Citation Modal */}
      {inspectedAward &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={(e) => e.stopPropagation()}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1460] bg-stone-950/85 backdrop-blur-md flex items-center justify-center p-4 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={`${inspectedAward.name} Citation`}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl rounded-3xl border border-stone-800 bg-stone-900/95 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
            >
              <div className="px-6 py-4 border-b border-stone-800 bg-stone-950/70 flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-3 min-w-0">
                  {inspectedAward.medalUrl ? (
                    <img
                      src={inspectedAward.medalUrl}
                      alt={inspectedAward.name}
                      className="w-10 h-10 object-contain shrink-0"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                      <Medal className="w-5 h-5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <h2 className="font-display font-bold text-base text-stone-100 truncate">
                      {inspectedAward.name}
                    </h2>
                    <p className="text-xs text-stone-400">
                      {inspectedAward.category} &bull;{' '}
                      {inspectedAward.issueCount > 1
                        ? `${inspectedAward.issueCount}x Awarded`
                        : 'Official Award Citation'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedAward(null)}
                  className="w-8 h-8 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-stone-100 flex items-center justify-center transition-colors cursor-pointer"
                  aria-label="Close citation dialog"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-4">
                {inspectedAward.issuances && inspectedAward.issuances.length > 0 ? (
                  inspectedAward.issuances.map((iss, idx) => (
                    <div
                      key={iss.id || idx}
                      className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-400 pb-2 border-b border-stone-800/70">
                        <span className="font-semibold text-amber-300">
                          {inspectedAward.issuances && inspectedAward.issuances.length > 1
                            ? `Award #${inspectedAward.issuances.length - idx}`
                            : 'Official Citation'}
                          {iss.issuedBy ? ` • Issued by ${iss.issuedBy}` : ''}
                        </span>
                        <span className="font-mono">{formatShortDate(iss.issuedAt)}</span>
                      </div>
                      {iss.citation ? (
                        <p className="text-sm text-stone-200 italic whitespace-pre-line leading-relaxed">
                          &ldquo;{iss.citation}&rdquo;
                        </p>
                      ) : (
                        <p className="text-xs text-stone-500 italic">
                          No individual citation recorded for this issuance.
                        </p>
                      )}
                    </div>
                  ))
                ) : inspectedAward.citation ? (
                  <div className="p-4 rounded-2xl bg-stone-950/80 border border-stone-800 space-y-2">
                    <div className="flex items-center justify-between text-xs text-stone-400 pb-2 border-b border-stone-800/70">
                      <span className="font-semibold text-amber-300">
                        {inspectedAward.issuedBy ? `Issued by ${inspectedAward.issuedBy}` : 'Official Citation'}
                      </span>
                      <span className="font-mono">{formatShortDate(inspectedAward.issuedAt)}</span>
                    </div>
                    <p className="text-sm text-stone-200 italic whitespace-pre-line leading-relaxed">
                      &ldquo;{inspectedAward.citation}&rdquo;
                    </p>
                  </div>
                ) : null}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
