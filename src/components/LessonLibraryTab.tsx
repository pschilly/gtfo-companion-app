import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowLeft,
  ArrowsClockwise,
  BookOpen,
  Certificate,
  Clock,
  MagnifyingGlass,
  User,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchPublishedLessonPlan,
  fetchPublishedLessonPlans,
  LessonPlanPublicItem,
} from '../services/lessonPlanService';
import { formatShortDate } from '../utils/formatters';
import { MarkdownViewer } from './MarkdownViewer';

const BlokMarkdownEditor = React.lazy(() =>
  import('./BlokMarkdownEditor').then((mod) => ({ default: mod.BlokMarkdownEditor }))
);

interface LessonLibraryTabProps {
  initialLessonId?: number | null;
  onClearInitialLesson?: () => void;
  onOpenQualification?: (certCodeOrId: string) => void;
  filterCertificateId?: number | null;
  onClearCertificateFilter?: () => void;
}

export const LessonLibraryTab: React.FC<LessonLibraryTabProps> = ({
  initialLessonId = null,
  onClearInitialLesson,
  onOpenQualification,
  filterCertificateId = null,
  onClearCertificateFilter,
}) => {
  const { settings, userSession } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [lessons, setLessons] = useState<LessonPlanPublicItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedAirframeId, setSelectedAirframeId] = useState<string>('all');
  const [selectedCertId, setSelectedCertId] = useState<string>(
    filterCertificateId ? String(filterCertificateId) : 'all'
  );

  const [activeLesson, setActiveLesson] = useState<LessonPlanPublicItem | null>(null);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [isLoadingLesson, setIsLoadingLesson] = useState(false);

  useEffect(() => {
    if (filterCertificateId) {
      setSelectedCertId(String(filterCertificateId));
      setActiveLesson(null);
    }
  }, [filterCertificateId]);

  const loadLessons = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const list = await fetchPublishedLessonPlans(baseUrl, userSession?.accessToken);
      setLessons(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load lesson plans.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, userSession?.accessToken]);

  useEffect(() => {
    void loadLessons();
  }, [loadLessons]);

  const openLesson = useCallback(
    async (slugOrId: string | number) => {
      setIsLoadingLesson(true);
      setErrorMsg(null);
      try {
        const detail = await fetchPublishedLessonPlan(baseUrl, slugOrId, userSession?.accessToken);
        setActiveLesson(detail);
        setActivePageIndex(0);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to open lesson plan.');
      } finally {
        setIsLoadingLesson(false);
      }
    },
    [baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    if (initialLessonId) {
      void openLesson(initialLessonId);
      onClearInitialLesson?.();
    }
  }, [initialLessonId, openLesson, onClearInitialLesson]);

  const airframeOptions = useMemo(() => {
    const map = new Map<number, { id: number; name: string; abbreviation: string }>();
    lessons.forEach((l) => l.airframes.forEach((af) => map.set(af.id, af)));
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [lessons]);

  const certOptions = useMemo(() => {
    const map = new Map<number, { id: number; code: string; name: string }>();
    lessons.forEach((l) => l.certificates.forEach((c) => map.set(c.id, c)));
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [lessons]);

  const filteredLessons = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return lessons.filter((l) => {
      if (selectedAirframeId !== 'all' && !l.airframes.some((af) => String(af.id) === selectedAirframeId)) {
        return false;
      }
      if (selectedCertId !== 'all' && !l.certificates.some((c) => String(c.id) === selectedCertId)) {
        return false;
      }
      if (!q) return true;
      return (
        l.title.toLowerCase().includes(q) ||
        (l.summary || '').toLowerCase().includes(q) ||
        l.airframes.some((af) => af.name.toLowerCase().includes(q) || af.abbreviation.toLowerCase().includes(q)) ||
        l.certificates.some((c) => c.code.toLowerCase().includes(q) || c.name.toLowerCase().includes(q))
      );
    });
  }, [lessons, selectedAirframeId, selectedCertId, searchQuery]);

  const activePages = useMemo(() => {
    if (!activeLesson) return [];
    if (activeLesson.pages && activeLesson.pages.length > 0) return activeLesson.pages;
    return [
      {
        id: null,
        sort_order: 1,
        title: 'Overview',
        content_markdown: activeLesson.content_markdown || '',
        estimated_duration_minutes: activeLesson.estimated_duration_minutes,
      },
    ];
  }, [activeLesson]);

  const safePageIndex = Math.min(activePageIndex, Math.max(0, activePages.length - 1));
  const currentPage = activePages[safePageIndex] || null;
  const isMultiPage = activePages.length > 1;

  const tocHeadings = useMemo(() => {
    const md = currentPage?.content_markdown || '';
    return md
      .split('\n')
      .map((line) => line.match(/^(#{1,3})\s+(.+)$/))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => ({ level: m[1].length, text: m[2].trim() }));
  }, [currentPage?.content_markdown]);

  if (isLoadingLesson) {
    return (
      <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
        <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
        <span>Loading lesson plan...</span>
      </div>
    );
  }

  if (activeLesson) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setActiveLesson(null)}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Lesson Library</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs text-stone-400">
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 font-mono font-bold">
              v{activeLesson.version_number}
            </span>
            {activeLesson.estimated_duration_minutes && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-900 border border-stone-800">
                <Clock className="w-3 h-3 text-amber-400" />
                {activeLesson.estimated_duration_minutes} min
              </span>
            )}
            {activeLesson.published_at && (
              <span>Updated {formatShortDate(activeLesson.published_at)}</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 xl:grid-cols-[1fr_260px] gap-4 items-start">
          <article className="p-6 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-5">
            <header className="space-y-3 pb-4 border-b border-stone-800">
              <h2 className="font-display font-bold text-2xl text-stone-100">
                {activeLesson.title}
              </h2>
              {activeLesson.summary && (
                <p className="text-sm text-stone-300 leading-relaxed">{activeLesson.summary}</p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {activeLesson.airframes.map((af) => (
                  <span
                    key={af.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-sky-500/10 border border-sky-500/30 text-sky-300 text-xs font-semibold"
                  >
                    <AirplaneTilt className="w-3 h-3" />
                    <span>{af.name}</span>
                  </span>
                ))}
                {activeLesson.certificates.map((cert) => (
                  <button
                    key={cert.id}
                    type="button"
                    onClick={() => onOpenQualification?.(cert.code || String(cert.id))}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 hover:bg-amber-500/20 text-xs font-semibold cursor-pointer"
                  >
                    <Certificate className="w-3 h-3" />
                    <span>{cert.code} — {cert.name}</span>
                  </button>
                ))}
              </div>
            {isMultiPage && (
              <div className="pt-2 border-t border-stone-800 flex items-center gap-2 text-xs">
                <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-500/35 text-sky-300 font-semibold">
                  Page {safePageIndex + 1} of {activePages.length}
                </span>
                <span className="font-display font-bold text-stone-100">
                  {currentPage?.title}
                </span>
                {currentPage?.estimated_duration_minutes && (
                  <span className="text-stone-400">
                    · {currentPage.estimated_duration_minutes} min
                  </span>
                )}
              </div>
            )}
            </header>

            {currentPage?.content_json &&
            Array.isArray((currentPage.content_json as { blocks?: unknown }).blocks) &&
            (currentPage.content_json as { blocks: unknown[] }).blocks.length > 0 ? (
              <div className="rounded-xl overflow-hidden border border-stone-800/80">
                <React.Suspense
                  fallback={
                    <div className="min-h-[120px] bg-stone-950/60 flex items-center justify-center text-xs text-stone-400">
                      Loading lesson content...
                    </div>
                  }
                >
                  <BlokMarkdownEditor
                    documentKey={`reader-${activeLesson.id}-p${safePageIndex}-${currentPage.id ?? 'x'}`}
                    value={currentPage.content_markdown || ''}
                    jsonValue={currentPage.content_json}
                    onChange={() => undefined}
                    readOnly
                    allowRawToggle={false}
                    minHeightClass="min-h-[120px]"
                  />
                </React.Suspense>
              </div>
            ) : (
              <MarkdownViewer content={currentPage?.content_markdown || ''} />
            )}

            {isMultiPage && (
              <div className="pt-4 border-t border-stone-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={safePageIndex === 0}
                  onClick={() => setActivePageIndex((i) => Math.max(0, i - 1))}
                  className="px-4 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs font-semibold text-stone-200 disabled:opacity-40 cursor-pointer"
                >
                  ← Previous: {safePageIndex > 0 ? activePages[safePageIndex - 1].title : ''}
                </button>
                <button
                  type="button"
                  disabled={safePageIndex >= activePages.length - 1}
                  onClick={() => setActivePageIndex((i) => Math.min(activePages.length - 1, i + 1))}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-bold text-stone-950 disabled:opacity-40 cursor-pointer"
                >
                  Next: {safePageIndex < activePages.length - 1 ? activePages[safePageIndex + 1].title : 'Done'} →
                </button>
              </div>
            )}

            {activeLesson.change_summary && (
              <div className="pt-4 border-t border-stone-800 text-xs text-stone-400">
                <span className="font-semibold text-stone-300">Release Note (v{activeLesson.version_number}):</span>{' '}
                {activeLesson.change_summary}
              </div>
            )}
          </article>

          <aside className="p-4 rounded-2xl bg-stone-900/75 border border-stone-800 space-y-4">
            {isMultiPage && (
              <div className="space-y-2">
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Pages ({activePages.length})
                </h3>
                <div className="space-y-1">
                  {activePages.map((pg, idx) => (
                    <button
                      key={pg.id ?? `pg-${idx}`}
                      type="button"
                      onClick={() => setActivePageIndex(idx)}
                      className={`w-full text-left px-3 py-2 rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-2 ${
                        idx === safePageIndex
                          ? 'bg-amber-500/15 border border-amber-500/40 text-amber-200 font-bold'
                          : 'bg-stone-950/60 border border-stone-800/80 text-stone-300 hover:text-stone-100 hover:border-stone-700'
                      }`}
                    >
                      <span className="font-mono text-[10px] text-stone-500">{idx + 1}.</span>
                      <span className="truncate">{pg.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {tocHeadings.length > 0 && (
              <div className={isMultiPage ? 'pt-3 border-t border-stone-800 space-y-2' : 'space-y-2'}>
                <h3 className="text-[11px] font-bold uppercase tracking-wider text-stone-400">
                  Contents
                </h3>
                <ul className="space-y-1 text-xs">
                  {tocHeadings.map((h, i) => (
                    <li
                      key={`${h.text}-${i}`}
                      className={h.level === 1 ? 'text-stone-200 font-semibold' : h.level === 2 ? 'pl-2 text-stone-300' : 'pl-4 text-stone-400'}
                    >
                      {h.text}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {activeLesson.author && (
              <div className="pt-3 border-t border-stone-800 flex items-center gap-2 text-xs text-stone-400">
                <User className="w-3.5 h-3.5 text-stone-500" />
                <span>Author: <strong className="text-stone-200">{activeLesson.author.callsign}</strong></span>
              </div>
            )}
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="p-4 rounded-2xl bg-stone-900/80 border border-stone-800 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search lesson plans, airframes, or qualifications..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <select
          value={selectedAirframeId}
          onChange={(e) => setSelectedAirframeId(e.target.value)}
          className="px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
        >
          <option value="all">All Airframes</option>
          {airframeOptions.map((af) => (
            <option key={af.id} value={String(af.id)}>
              {af.name}
            </option>
          ))}
        </select>

        <select
          value={selectedCertId}
          onChange={(e) => {
            setSelectedCertId(e.target.value);
            if (e.target.value === 'all') onClearCertificateFilter?.();
          }}
          className="px-3 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-200 focus:outline-none focus:border-amber-500/60"
        >
          <option value="all">All Qualifications</option>
          {certOptions.map((c) => (
            <option key={c.id} value={String(c.id)}>
              {c.code} — {c.name}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => void loadLessons()}
          className="px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
        >
          <ArrowsClockwise className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/35 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
          <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
          <span>Loading published lessons...</span>
        </div>
      ) : filteredLessons.length === 0 ? (
        <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-stone-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-300">No published lesson plans match your filters</p>
          <p className="text-xs text-stone-500">
            Published lesson plans authored by Specialists and approved by Council will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredLessons.map((lesson) => (
            <button
              key={lesson.id}
              type="button"
              onClick={() => void openLesson(lesson.id)}
              className="text-left p-5 rounded-2xl bg-stone-900/85 hover:bg-stone-900 border border-stone-800 hover:border-amber-500/40 transition-all cursor-pointer flex flex-col gap-3 shadow-sm"
            >
              <div className="flex items-start justify-between gap-2">
                <h3 className="font-display font-bold text-base text-stone-100 leading-snug">
                  {lesson.title}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[10px] font-mono font-bold shrink-0">
                  v{lesson.version_number}
                </span>
              </div>

              {lesson.summary && (
                <p className="text-xs text-stone-400 leading-relaxed line-clamp-3">
                  {lesson.summary}
                </p>
              )}

              <div className="flex flex-wrap gap-1.5 mt-auto pt-1">
                {lesson.airframes.map((af) => (
                  <span
                    key={af.id}
                    className="px-2 py-0.5 rounded-md bg-sky-500/10 border border-sky-500/30 text-sky-300 text-[10px] font-semibold"
                  >
                    {af.abbreviation.toUpperCase()}
                  </span>
                ))}
                {lesson.certificates.map((cert) => (
                  <span
                    key={cert.id}
                    className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[10px] font-semibold"
                  >
                    {cert.code}
                  </span>
                ))}
              </div>

              <div className="flex items-center justify-between text-[11px] text-stone-500 pt-2 border-t border-stone-800/80">
                <span>
                  {lesson.pages_count && lesson.pages_count > 1 ? `${lesson.pages_count} pages · ` : ''}
                  {lesson.estimated_duration_minutes ? `${lesson.estimated_duration_minutes} min` : 'Lesson Plan'}
                </span>
                <span>{lesson.published_at ? formatShortDate(lesson.published_at) : ''}</span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
