import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AirplaneTilt,
  ArrowSquareOut,
  ArrowsClockwise,
  CheckCircle,
  GraduationCap,
  MagnifyingGlass,
  PaintBrush,
  Plus,
  ShieldCheck,
  Sparkle,
  Trash,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AirframeCatalogItem,
  addMemberTrainingAirframe,
  fetchAirframesCatalog,
  removeMemberTrainingAirframe,
} from '../services/airframeService';
import { AssetItem, QualifiedAirframe } from '../types';

const normalize = (str?: string | null): string => {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
};

const AIRCRAFT_FAMILIES: Record<string, string[]> = {
  fa18: ['fa18', 'fa18c', 'hornet', 'f18'],
  f16: ['f16', 'f16c', 'viper', 'fightingfalcon'],
  f14: ['f14', 'f14a', 'f14b', 'tomcat'],
  f15: ['f15', 'f15e', 'f15c', 'strikeeagle', 'eagle'],
  a10: ['a10', 'a10c', 'a10cii', 'warthog', 'thunderbolt'],
  ah64: ['ah64', 'ah64d', 'apache'],
  ch47: ['ch47', 'ch47f', 'chinook'],
  uh60: ['uh60', 'uh60l', 'blackhawk'],
};

const findMatchingLivery = (
  airframe: QualifiedAirframe,
  assets: AssetItem[]
): AssetItem | undefined => {
  const normName = normalize(airframe.name);
  const normAbbr = normalize(airframe.abbreviation);
  const normEntity = normalize(airframe.dcsEntity);

  const liveries = assets.filter((a) => a.category === 'livery' && a.imagePreviewUrl);

  // 1. Direct match on aircraftOrModule
  let match = liveries.find((l) => {
    const normMod = normalize(l.aircraftOrModule);
    if (!normMod) return false;
    return (
      normMod === normName ||
      normMod === normEntity ||
      normMod === normAbbr ||
      normName.includes(normMod) ||
      normMod.includes(normName)
    );
  });

  // 2. Target folder match (e.g. "Liveries/FA-18C_hornet/...")
  if (!match) {
    match = liveries.find((l) => {
      const normTarget = normalize(l.targetFolder);
      return (
        (normEntity && normTarget.includes(normEntity)) ||
        (normAbbr && normAbbr.length >= 3 && normTarget.includes(normAbbr))
      );
    });
  }

  // 3. Aircraft family synonyms
  if (!match) {
    for (const keywords of Object.values(AIRCRAFT_FAMILIES)) {
      const matchesAirframe = keywords.some(
        (kw) => normName.includes(kw) || normAbbr.includes(kw) || normEntity.includes(kw)
      );
      if (matchesAirframe) {
        match = liveries.find((l) => {
          const normMod = normalize(l.aircraftOrModule);
          const normTitle = normalize(l.name);
          const normTarget = normalize(l.targetFolder);
          return keywords.some(
            (kw) =>
              normMod.includes(kw) || normTitle.includes(kw) || normTarget.includes(kw)
          );
        });
        if (match) break;
      }
    }
  }

  // 4. Fallback across all assets (mods etc.)
  if (!match) {
    match = assets.find((a) => {
      if (!a.imagePreviewUrl) return false;
      const normMod = normalize(a.aircraftOrModule);
      return (
        normMod &&
        (normMod === normName ||
          normMod === normEntity ||
          normName.includes(normMod) ||
          normMod.includes(normName))
      );
    });
  }

  return match;
};

interface AirframeCardProps {
  airframe: QualifiedAirframe;
  matchingLivery?: AssetItem;
  isRemoving: boolean;
  onOpenLiveries: () => void;
  onRemoveTraining: (airframe: QualifiedAirframe) => void;
}

const AirframeCard: React.FC<AirframeCardProps> = ({
  airframe,
  matchingLivery,
  isRemoving,
  onOpenLiveries,
  onRemoveTraining,
}) => {
  const isInTraining = (airframe.status || 'qualified').toLowerCase() === 'in_training';
  const canRemoveTraining = isInTraining && !airframe.isPilot && !airframe.isCrew;
  const bgImageUrl = airframe.imageUrl || matchingLivery?.imagePreviewUrl || null;

  return (
    <div
      className={`group relative rounded-2xl border transition-all duration-300 flex flex-col justify-between overflow-hidden shadow-xl hover:shadow-2xl ${
        airframe.isPrimary
          ? 'border-amber-500/60 shadow-amber-500/10'
          : isInTraining
            ? 'border-amber-500/40 hover:border-amber-400/60'
            : 'border-stone-800 hover:border-stone-700'
      }`}
      style={{ minHeight: '220px' }}
    >
      {/* Background Livery Image & Gradients */}
      {bgImageUrl ? (
        <>
          <img
            src={bgImageUrl}
            alt={airframe.name}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75 group-hover:opacity-50 group-hover:scale-105 transition-all duration-700 ease-out"
            loading="lazy"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-stone-950 via-stone-950/80 to-stone-950/60" />
          {(airframe.isPrimary || isInTraining) && (
            <div className="absolute inset-0 bg-gradient-to-br from-amber-500/10 via-transparent to-stone-950/40 pointer-events-none" />
          )}
          <div className="absolute inset-0 backdrop-blur-[0.5px]" />
        </>
      ) : (
        <div
          className={`absolute inset-0 ${
            airframe.isPrimary || isInTraining
              ? 'bg-gradient-to-b from-stone-900/95 via-stone-900/90 to-amber-950/20'
              : 'bg-stone-900/90'
          }`}
        />
      )}

      {/* Relative Card Content */}
      <div className="relative z-10 p-5 flex flex-col justify-between flex-1 space-y-4">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h3 className="font-display font-bold text-stone-100 text-lg leading-tight truncate drop-shadow-sm">
                {airframe.name}
              </h3>
              {airframe.squadron && (
                <p className="text-xs text-stone-400 truncate mt-0.5">{airframe.squadron}</p>
              )}
            </div>

            {airframe.isPrimary && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500 text-stone-950 text-[11px] font-extrabold uppercase tracking-wider shrink-0 shadow-md">
                <Sparkle className="w-3 h-3 text-stone-950" />
                PRIMARY
              </span>
            )}
          </div>
        </div>

        {/* Badges & Optional Livery Link */}
        <div className="space-y-3 pt-3 border-t border-stone-800/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {airframe.isPilot && (
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold backdrop-blur-sm">
                {airframe.roleLabel || 'Pilot'}
              </span>
            )}
            {airframe.isInstructor && (
              <span className="px-2.5 py-1 rounded-lg bg-purple-500/20 border border-purple-500/40 text-purple-300 text-xs font-semibold backdrop-blur-sm">
                Instructor
              </span>
            )}
            {airframe.isCrew && (
              <span className="px-2.5 py-1 rounded-lg bg-blue-500/20 border border-blue-500/40 text-blue-300 text-xs font-semibold backdrop-blur-sm">
                Crew
              </span>
            )}
            {isInTraining && !airframe.isPilot && !airframe.isCrew && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 text-xs font-semibold backdrop-blur-sm">
                Student / Trainee
              </span>
            )}

            <div className="ml-auto flex items-center gap-1.5">
              {canRemoveTraining && (
                <button
                  type="button"
                  onClick={() => onRemoveTraining(airframe)}
                  disabled={isRemoving}
                  title={`Remove ${airframe.name} from In Training`}
                  className="p-1.5 rounded-lg bg-stone-950/80 hover:bg-rose-950/60 border border-stone-700 hover:border-rose-500/50 text-stone-400 hover:text-rose-300 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isRemoving ? (
                    <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Trash className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
              <span
                className={`px-2.5 py-1 rounded-lg text-xs uppercase font-bold backdrop-blur-sm border ${
                  isInTraining
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                }`}
              >
                {isInTraining ? 'IN TRAINING' : 'QUALIFIED'}
              </span>
            </div>
          </div>

          {matchingLivery && (
            <div className="flex items-center justify-between text-xs text-stone-400 pt-1">
              <span className="truncate max-w-[200px] text-stone-300/90 flex items-center gap-1.5 text-xs">
                <PaintBrush className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span className="truncate">{matchingLivery.name}</span>
              </span>
              <button
                type="button"
                onClick={onOpenLiveries}
                className="text-amber-400 hover:text-amber-300 hover:underline flex items-center gap-1 text-xs shrink-0 font-semibold cursor-pointer"
              >
                <span>Liveries</span>
                <ArrowSquareOut className="w-3 h-3" />
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const AirframesView: React.FC = () => {
  const {
    memberProfile,
    setActiveTab,
    manifest,
    squadronsList,
    settings,
    userSession,
    syncMemberPortal,
    addNotification,
  } = useApp();

  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [catalogAirframes, setCatalogAirframes] = useState<AirframeCatalogItem[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCatalogId, setSelectedCatalogId] = useState<number | null>(null);
  const [isSubmittingAdd, setIsSubmittingAdd] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<number | null>(null);

  const airframes = memberProfile.qualifiedAirframes || [];
  const qualifiedAirframes = useMemo(
    () => airframes.filter((a) => (a.status || 'qualified').toLowerCase() !== 'in_training'),
    [airframes]
  );
  const inTrainingAirframes = useMemo(
    () => airframes.filter((a) => (a.status || '').toLowerCase() === 'in_training'),
    [airframes]
  );
  const primaryAirframe =
    qualifiedAirframes.find((a) => a.isPrimary) ||
    airframes.find((a) => a.isPrimary) ||
    qualifiedAirframes[0] ||
    airframes[0] ||
    null;
  const instructorCount = qualifiedAirframes.filter((a) => a.isInstructor).length;

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile.discordId;

  useEffect(() => {
    if (!isAddModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isSubmittingAdd) {
        setIsAddModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isAddModalOpen, isSubmittingAdd]);

  const buildSquadronCatalogFallback = (): AirframeCatalogItem[] => {
    const byId = new Map<number, AirframeCatalogItem>();
    squadronsList.forEach((sq) => {
      (sq.airframes || []).forEach((af) => {
        if (!af.id || af.abbreviation?.toLowerCase() === 'any') return;
        if (!byId.has(af.id)) {
          byId.set(af.id, {
            id: af.id,
            name: af.name,
            abbreviation: af.abbreviation,
            dcsEntity: af.dcsEntity || null,
            imageUrl: af.imageUrl || null,
            squadron: sq.name,
          });
        }
      });
    });
    return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
  };

  const openAddModal = async () => {
    setIsAddModalOpen(true);
    setCatalogSearch('');
    setSelectedCatalogId(null);
    setModalError(null);
    setIsLoadingCatalog(true);
    try {
      const items = await fetchAirframesCatalog(baseUrl, authToken);
      setCatalogAirframes(items.length > 0 ? items : buildSquadronCatalogFallback());
    } catch {
      const fallback = buildSquadronCatalogFallback();
      setCatalogAirframes(fallback);
      if (fallback.length === 0) {
        setModalError('Unable to load the airframe catalog from the portal.');
      }
    } finally {
      setIsLoadingCatalog(false);
    }
  };

  const availableCatalogAirframes = useMemo(() => {
    const existingIds = new Set(airframes.map((a) => Number(a.id)));
    const existingNames = new Set(airframes.map((a) => normalize(a.name)));
    const q = catalogSearch.trim().toLowerCase();

    return catalogAirframes.filter((item) => {
      if (existingIds.has(Number(item.id)) || existingNames.has(normalize(item.name))) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.abbreviation.toLowerCase().includes(q) ||
        (item.squadron && item.squadron.toLowerCase().includes(q))
      );
    });
  }, [airframes, catalogAirframes, catalogSearch]);

  const handleConfirmAdd = async () => {
    if (!selectedCatalogId) return;
    if (!discordId) {
      setModalError('A linked Discord member ID is required to update training airframes.');
      return;
    }

    setIsSubmittingAdd(true);
    setModalError(null);
    try {
      const res = await addMemberTrainingAirframe(baseUrl, discordId, selectedCatalogId, authToken);
      await syncMemberPortal();
      addNotification({
        title: 'Training Airframe Added',
        message: res.message || 'Airframe added to your dossier as In Training.',
        category: 'app',
        actionTab: 'airframes',
      });
      setIsAddModalOpen(false);
    } catch (err: any) {
      setModalError(err?.message || 'Failed to add training airframe.');
    } finally {
      setIsSubmittingAdd(false);
    }
  };

  const handleRemoveTraining = async (airframe: QualifiedAirframe) => {
    if (!discordId || removingId !== null) return;
    setRemovingId(airframe.id);
    try {
      const res = await removeMemberTrainingAirframe(baseUrl, discordId, airframe.id, authToken);
      await syncMemberPortal();
      addNotification({
        title: 'Training Airframe Removed',
        message: res.message || `${airframe.name} removed from In Training.`,
        category: 'app',
        actionTab: 'airframes',
      });
    } catch (err: any) {
      addNotification({
        title: 'Unable to Remove Airframe',
        message: err?.message || `Failed to remove ${airframe.name}.`,
        category: 'app',
        actionTab: 'airframes',
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-800/80">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-display text-2xl sm:text-3xl font-bold bg-gradient-to-r from-amber-200 via-amber-400 to-amber-200 bg-clip-text text-transparent">
              Airframes
            </h1>
            {/* <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-bold tabular-nums">
              {qualifiedAirframes.length} Qualified
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/40 text-amber-300 text-[11px] font-bold tabular-nums">
              {inTrainingAirframes.length} In Training
            </span> */}
          </div>
          <p className="text-xs text-stone-400 mt-0.5">
            Your qualified DCS airframes, active training airframes, and instructor authorizations.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openAddModal}
            className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-display font-bold flex items-center gap-1.5 transition-colors shadow-md shadow-amber-500/15 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" weight="bold" />
            <span>Add Training Airframe</span>
          </button>

          <a
            href={STATIC_CONFIG.kbUrl}
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-amber-400 text-xs font-medium flex items-center gap-1.5 transition-colors"
          >
            <span>Aviation SOP &amp; Syllabus</span>
            <ArrowSquareOut className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Primary Airframe</p>
            <p className="text-xl font-bold font-display text-amber-300 mt-1 truncate">
              {primaryAirframe?.name || 'Unassigned'}
            </p>
            <p className="text-xs text-stone-400 mt-0.5 truncate">
              {primaryAirframe?.squadron || 'General Community'}
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <AirplaneTilt className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Qualified</p>
            <p className="text-2xl font-bold font-display text-emerald-400 mt-1 tabular-nums">
              {qualifiedAirframes.length}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Campaign Authorized Airframes
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">In Training</p>
            <p className="text-2xl font-bold font-display text-amber-300 mt-1 tabular-nums">
              {inTrainingAirframes.length}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Active Training Airframes
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center shrink-0">
            <Sparkle className="w-5 h-5 text-amber-400" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-stone-900/90 border border-stone-800 flex items-center justify-between shadow-md">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Instructor Status</p>
            <p className="text-2xl font-bold font-display text-purple-300 mt-1">
              {instructorCount > 0 ? `${instructorCount} Endorsement${instructorCount === 1 ? '' : 's'}` : 'Standard Pilot'}
            </p>
            <p className="text-xs text-stone-400 mt-0.5">
              Flight Training Endorsement
            </p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/30 flex items-center justify-center shrink-0">
            <GraduationCap className="w-5 h-5 text-purple-400" />
          </div>
        </div>
      </div>

      {/* Section 1: Qualified Airframes */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="font-display text-base font-bold text-stone-100 uppercase tracking-wide">
              Qualified Airframes
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-[11px] font-mono font-bold tabular-nums">
              {qualifiedAirframes.length}
            </span>
          </div>
        </div>

        {qualifiedAirframes.length === 0 ? (
          <div className="p-8 rounded-2xl bg-stone-900/75 border border-stone-800 text-center space-y-2">
            <AirplaneTilt className="w-8 h-8 text-stone-500 mx-auto" />
            <h3 className="font-display text-sm font-semibold text-stone-200">
              No Qualified Airframes Yet
            </h3>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              Complete your initial Check Flight (HOP 1) with an instructor or squadron lead to earn full campaign airframe qualification.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 gap-5">
            {qualifiedAirframes.map((airframe) => (
              <AirframeCard
                key={`qual-${airframe.id}`}
                airframe={airframe}
                matchingLivery={findMatchingLivery(airframe, manifest.assets)}
                isRemoving={removingId === airframe.id}
                onOpenLiveries={() => setActiveTab('liveries')}
                onRemoveTraining={handleRemoveTraining}
              />
            ))}
          </div>
        )}
      </section>

      {/* Section 2: In Training Airframes */}
      <section className="space-y-4 pt-2 border-t border-stone-800/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <GraduationCap className="w-4 h-4 text-amber-400" />
            <h2 className="font-display text-base font-bold text-stone-100 uppercase tracking-wide">
              In Training
            </h2>
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-mono font-bold tabular-nums">
              {inTrainingAirframes.length}
            </span>
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" weight="bold" />
            <span>Add Training Airframe</span>
          </button>
        </div>

        {inTrainingAirframes.length === 0 ? (
          <div className="p-8 rounded-2xl bg-stone-900/60 border border-dashed border-stone-800 text-center space-y-3">
            <GraduationCap className="w-8 h-8 text-stone-500 mx-auto" />
            <div className="space-y-1">
              <h3 className="font-display text-sm font-semibold text-stone-200">
                No Airframes In Training
              </h3>
              <p className="text-xs text-stone-400 max-w-md mx-auto">
                Add an airframe you are actively learning so instructors and training sorties know what platform you are training on.
              </p>
            </div>
            <div>
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-display font-bold text-xs shadow cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>Add Training Airframe</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 3xl:grid-cols-5 gap-5">
            {inTrainingAirframes.map((airframe) => (
              <AirframeCard
                key={`train-${airframe.id}`}
                airframe={airframe}
                matchingLivery={findMatchingLivery(airframe, manifest.assets)}
                isRemoving={removingId === airframe.id}
                onOpenLiveries={() => setActiveTab('liveries')}
                onRemoveTraining={handleRemoveTraining}
              />
            ))}
          </div>
        )}
      </section>

      {/* Add Training Airframe Modal */}
      {isAddModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            onClick={() => {
              if (!isSubmittingAdd) setIsAddModalOpen(false);
            }}
            className="fixed inset-0 !m-0 w-screen h-screen z-[1400] flex items-center justify-center p-4 bg-stone-950/80 backdrop-blur-md animate-fadeIn"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[85vh] flex flex-col rounded-2xl bg-stone-900 border border-stone-700 shadow-2xl overflow-hidden text-stone-200"
            >
              {/* Modal Header */}
              <div className="p-5 border-b border-stone-800 bg-stone-950/70 flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-amber-500/15 border border-amber-500/35 flex items-center justify-center shrink-0">
                    <GraduationCap className="w-5 h-5 text-amber-400" />
                  </div>
                  <div>
                    <h3 className="font-display font-bold text-lg text-stone-100">
                      Add In-Training Airframe
                    </h3>
                    <p className="text-xs text-stone-400 mt-0.5">
                      Select a platform to add to your dossier as In Training.
                    </p>
                  </div>
                </div>

                {!isSubmittingAdd && (
                  <button
                    type="button"
                    onClick={() => setIsAddModalOpen(false)}
                    className="p-1 rounded-lg text-stone-400 hover:text-stone-200 hover:bg-stone-800 transition-colors cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                )}
              </div>

              {/* Search & Catalog List */}
              <div className="p-5 flex-1 overflow-y-auto space-y-4">
                <div className="relative">
                  <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Search airframe or squadron..."
                    value={catalogSearch}
                    onChange={(e) => setCatalogSearch(e.target.value)}
                    className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-stone-200 text-xs placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-300"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {modalError && (
                  <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 flex items-center gap-2 text-xs text-rose-300">
                    <WarningCircle className="w-4 h-4 text-rose-400 shrink-0" />
                    <span>{modalError}</span>
                  </div>
                )}

                {isLoadingCatalog ? (
                  <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-stone-400">
                    <ArrowsClockwise className="w-5 h-5 text-amber-400 animate-spin" />
                    <span>Loading airframe catalog...</span>
                  </div>
                ) : availableCatalogAirframes.length === 0 ? (
                  <div className="p-6 rounded-xl bg-stone-950/60 border border-stone-800 text-center text-xs text-stone-400">
                    {catalogSearch
                      ? 'No available airframes matched your search.'
                      : 'All available DCS airframes are already on your dossier.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                    {availableCatalogAirframes.map((item) => {
                      const isSelected = selectedCatalogId === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => setSelectedCatalogId(item.id)}
                          className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-3 cursor-pointer ${
                            isSelected
                              ? 'bg-amber-500/15 border-amber-500 text-stone-100 ring-1 ring-amber-500/40'
                              : 'bg-stone-950/70 border-stone-800 hover:border-stone-700 text-stone-300'
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="w-10 h-10 rounded-lg object-cover bg-stone-900 border border-stone-800 shrink-0"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-lg bg-stone-900 border border-stone-800 flex items-center justify-center shrink-0">
                                <AirplaneTilt className="w-5 h-5 text-amber-400" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="font-display font-bold text-sm text-stone-100 truncate">
                                {item.name}
                              </div>
                              <div className="text-xs text-stone-400 truncate">
                                {item.squadron || 'General Aviation'}
                              </div>
                            </div>
                          </div>

                          {isSelected && (
                            <CheckCircle className="w-5 h-5 text-amber-400 shrink-0" weight="fill" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-4 border-t border-stone-800 bg-stone-950/70 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  disabled={isSubmittingAdd}
                  className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 disabled:opacity-50 text-stone-300 text-xs font-medium transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmAdd}
                  disabled={!selectedCatalogId || isSubmittingAdd}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 font-display font-bold text-xs flex items-center gap-1.5 transition-colors shadow cursor-pointer"
                >
                  {isSubmittingAdd ? (
                    <>
                      <ArrowsClockwise className="w-3.5 h-3.5 animate-spin" />
                      <span>Adding...</span>
                    </>
                  ) : (
                    <>
                      <Plus className="w-3.5 h-3.5" weight="bold" />
                      <span>Add as In Training</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
