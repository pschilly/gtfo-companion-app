import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  CheckCircle,
  Eye,
  EyeSlash,
  NotePencil,
  Plus,
  Sparkle,
  WarningCircle,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  fetchYearInReview,
  fetchYearInReviewIndex,
  setYearInReviewVisibility,
  YearInReviewListItem,
} from '../services/yearInReviewService';
import { openExternalUrl } from '../services/tauriBridge';

interface YearInReviewManageViewProps {
  subNav?: React.ReactNode;
}

export const YearInReviewManageView: React.FC<YearInReviewManageViewProps> = ({ subNav }) => {
  const {
    settings,
    userSession,
    setActiveTab,
    setSelectedYearInReviewYear,
    refreshYearInReviewVisibility,
  } = useApp();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const token = userSession?.accessToken;

  const [reviews, setReviews] = useState<YearInReviewListItem[]>([]);
  const [defaultYear, setDefaultYear] = useState<number>(new Date().getUTCFullYear());
  const [newYearInput, setNewYearInput] = useState<string>(String(new Date().getUTCFullYear() + 1));
  const [isLoading, setIsLoading] = useState(true);
  const [togglingYear, setTogglingYear] = useState<number | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const loadReviews = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetchYearInReviewIndex(baseUrl, token);
      if (res.success) {
        setReviews(res.reviews);
        setDefaultYear(res.default_year);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load Year in Review editions.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, token]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const handleToggleVisibility = async (item: YearInReviewListItem) => {
    setTogglingYear(item.year);
    setError(null);
    try {
      const nextVisible = !item.is_visible;
      await setYearInReviewVisibility(baseUrl, item.year, nextVisible, token);
      setReviews((prev) =>
        prev.map((row) => (row.year === item.year ? { ...row, is_visible: nextVisible } : row))
      );
      await refreshYearInReviewVisibility();
      showToast(
        nextVisible
          ? `${item.year} Year in Review is now visible to members.`
          : `${item.year} Year in Review is now hidden from members.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update visibility.');
    } finally {
      setTogglingYear(null);
    }
  };

  const handleInitializeYear = async (e: React.FormEvent) => {
    e.preventDefault();
    const yearNum = Number(newYearInput.trim());
    if (!Number.isInteger(yearNum) || yearNum < 2024 || yearNum > new Date().getUTCFullYear() + 1) {
      setError(`Enter a valid year between 2024 and ${new Date().getUTCFullYear() + 1}.`);
      return;
    }

    setIsCreating(true);
    setError(null);
    try {
      await fetchYearInReview(baseUrl, yearNum, token);
      await loadReviews();
      await refreshYearInReviewVisibility();
      showToast(`Initialized ${yearNum} Year in Review draft.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to initialize year edition.');
    } finally {
      setIsCreating(false);
    }
  };

  const openYear = (year: number) => {
    setSelectedYearInReviewYear(year);
    setActiveTab('year_in_review');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-400">
              <Sparkle className="w-6 h-6" weight="duotone" />
            </div>
            <div>
              <h1 className="font-display font-bold text-2xl text-stone-100">
                Year in Review Controls
              </h1>
              <p className="text-xs text-stone-400 mt-0.5">
                Control member visibility for each annual walkthrough and jump straight into the
                Council Studio.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadReviews()}
            disabled={isLoading}
            className="px-3.5 py-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-2 transition-colors disabled:opacity-50"
          >
            <ArrowsClockwise className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {subNav}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Initialize a new year */}
      <form
        onSubmit={handleInitializeYear}
        className="rounded-2xl border border-stone-800 bg-stone-900/70 p-4 flex flex-wrap items-center justify-between gap-4"
      >
        <div>
          <h2 className="text-sm font-semibold text-stone-100">Prepare Another Year</h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Initialize a hidden draft for an upcoming or prior year. Stats are computed live from
            DCSServerBot and Task Force records.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={2024}
            max={new Date().getUTCFullYear() + 1}
            value={newYearInput}
            onChange={(e) => setNewYearInput(e.target.value)}
            className="w-24 px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 text-xs font-mono focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={isCreating}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" weight="bold" />
            Initialize Year
          </button>
        </div>
      </form>

      {/* Editions List */}
      {isLoading ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-10 text-center text-sm text-stone-400">
          Loading Year in Review editions...
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-stone-800 bg-stone-900/60 p-10 text-center text-sm text-stone-400">
          No Year in Review editions initialized yet. Default year: {defaultYear}.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {reviews.map((item) => {
            const isToggling = togglingYear === item.year;
            return (
              <div
                key={item.year}
                className={`rounded-2xl border p-5 flex flex-col gap-4 transition-colors ${
                  item.is_visible
                    ? 'border-emerald-500/35 bg-gradient-to-br from-emerald-950/20 via-stone-900/90 to-stone-950/90'
                    : 'border-stone-800 bg-stone-900/75'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-amber-500/15 border border-amber-500/35 text-amber-300">
                        {item.year}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                          item.is_visible
                            ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                            : 'bg-stone-800 border-stone-700 text-stone-400'
                        }`}
                      >
                        {item.is_visible ? (
                          <>
                            <Eye className="w-3 h-3" />
                            Visible to Members
                          </>
                        ) : (
                          <>
                            <EyeSlash className="w-3 h-3" />
                            Hidden — Staff Draft
                          </>
                        )}
                      </span>
                    </div>
                    <h3 className="font-display font-bold text-lg text-stone-100 truncate">
                      {item.title}
                    </h3>
                    {item.subtitle && (
                      <p className="text-xs text-stone-400 line-clamp-2">{item.subtitle}</p>
                    )}
                  </div>

                  {/* Super Admin Visibility Switch */}
                  <button
                    type="button"
                    disabled={isToggling}
                    onClick={() => void handleToggleVisibility(item)}
                    role="switch"
                    aria-checked={item.is_visible}
                    aria-label={`Toggle ${item.year} member visibility`}
                    className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-50 ${
                      item.is_visible
                        ? 'bg-emerald-500 border-emerald-400'
                        : 'bg-stone-800 border-stone-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                        item.is_visible ? 'translate-x-7' : 'translate-x-1'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-stone-400">
                  <span>{item.notes_count} Council notes</span>
                  <span>·</span>
                  <span>{item.photos_count} custom photos</span>
                  {item.announced_at && (
                    <>
                      <span>·</span>
                      <span className="text-sky-300">
                        Announced {new Date(item.announced_at).toLocaleDateString()}
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-800/80">
                  <button
                    type="button"
                    onClick={() => openYear(item.year)}
                    className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <Sparkle className="w-3.5 h-3.5" weight="bold" />
                    Open Walkthrough
                  </button>
                  <button
                    type="button"
                    onClick={() => openYear(item.year)}
                    className="px-3.5 py-2 rounded-xl border border-stone-700 bg-stone-950 hover:bg-stone-800 text-stone-200 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                  >
                    <NotePencil className="w-3.5 h-3.5" />
                    Council Studio
                  </button>
                  {item.announcement_discord_jump_url && (
                    <button
                      type="button"
                      onClick={() => openExternalUrl(item.announcement_discord_jump_url!)}
                      className="px-3 py-2 rounded-xl border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 font-semibold text-xs flex items-center gap-1.5 transition-colors"
                    >
                      <ArrowSquareOut className="w-3.5 h-3.5" />
                      Discord Post
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
