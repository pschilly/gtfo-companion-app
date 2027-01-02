import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AirplaneTakeoff,
  ArrowsClockwise,
  CaretDown,
  Check,
  GlobeHemisphereWest,
  GraduationCap,
  MapTrifold,
  PencilSimple,
  Plus,
} from '@phosphor-icons/react';
import { CampaignFormModal } from '../components/CampaignFormModal';
import { PageHeader } from '../components/PageHeader';
import { ShareLinkButton } from '../components/ShareLinkButton';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { TrainingMapItem } from '../types';
import { CampaignMapTab } from './campaigns/map/CampaignMapTab';

export const TrainingMapsView: React.FC = () => {
  const {
    trainingMapsList,
    selectedTrainingMapId,
    setSelectedTrainingMapId,
    trainingMapFocusFlightPlanId,
    trainingMapFocusCoords,
    clearTrainingMapFocusTargets,
    isLoadingTrainingMaps,
    refreshTrainingMaps,
    setActiveTab,
    settings,
    userSession,
    memberProfile,
    permissions,
    addNotification,
  } = useApp();

  const canManageTrainingMaps = Boolean(permissions?.is_super_admin || permissions?.is_council);
  const apiBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;
  const discordId = userSession?.id || memberProfile?.discordId || null;

  const [trainingModalOpen, setTrainingModalOpen] = useState(false);
  const [editingTrainingMapId, setEditingTrainingMapId] = useState<number | null>(null);
  const [mapRefreshSignal, setMapRefreshSignal] = useState(0);

  const selectedTrainingMap: TrainingMapItem | null = useMemo(() => {
    return (
      trainingMapsList.find((m) => m.id === selectedTrainingMapId) ||
      trainingMapsList[0] ||
      null
    );
  }, [trainingMapsList, selectedTrainingMapId]);

  const [isMapMenuOpen, setIsMapMenuOpen] = useState(false);
  const mapMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isMapMenuOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (mapMenuRef.current && !mapMenuRef.current.contains(event.target as Node)) {
        setIsMapMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsMapMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isMapMenuOpen]);

  const handleSelectTrainingMap = (mapItem: TrainingMapItem) => {
    setSelectedTrainingMapId(mapItem.id);
  };

  const hasMaps = Boolean(selectedTrainingMap);

  return (
    <div
      className={
        hasMaps
          ? 'flex-1 flex flex-col min-h-0 w-full gap-3'
          : 'space-y-6 pb-10 w-full max-w-[2400px] mx-auto'
      }
    >
      {/* HEADER & TRAINING MAP SELECTION CONTROLS */}
      <PageHeader
        compact={hasMaps}
        className="relative z-30"
        ariaLabel="Training map breadcrumb"
        breadcrumbs={[
          { label: 'S3 - Training', icon: <GraduationCap className="w-3.5 h-3.5" /> },
          { label: 'Training Maps' },
          ...(selectedTrainingMap
            ? [{ label: selectedTrainingMap.name }]
            : []),
          {
            label: 'Tactical Map & Flight Planner',
            icon: <MapTrifold className="w-3.5 h-3.5" />,
          },
        ]}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            <span>
              {selectedTrainingMap
                ? `${selectedTrainingMap.name} — Training Map`
                : 'S3 Training Maps & Flight Planners'}
            </span>
            {selectedTrainingMap?.dcsServer && (
              <span className="px-2.5 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30 text-xs font-semibold inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                <span>{selectedTrainingMap.dcsServer}</span>
              </span>
            )}
          </span>
        }
        actions={
          <>
            {trainingMapsList.length > 0 && selectedTrainingMap && (
              <div ref={mapMenuRef} className="relative">
                <button
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isMapMenuOpen}
                  onClick={() => setIsMapMenuOpen((open) => !open)}
                  className={`h-10 pl-2 pr-2.5 rounded-xl bg-stone-950 hover:bg-stone-900 border flex items-center gap-2.5 shadow-md transition-all cursor-pointer ${
                    isMapMenuOpen
                      ? 'border-sky-500/70 ring-1 ring-sky-500/30'
                      : 'border-stone-800 hover:border-stone-700'
                  }`}
                >
                  {selectedTrainingMap.coverImageUrl ? (
                    <img
                      src={selectedTrainingMap.coverImageUrl}
                      alt={selectedTrainingMap.name}
                      className="w-7 h-7 rounded-lg object-contain bg-stone-900 border border-stone-800 p-0.5 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center font-mono font-bold text-[11px] text-sky-300 shrink-0">
                      {selectedTrainingMap.abbreviation}
                    </div>
                  )}

                  <div className="text-left min-w-0 max-w-[200px]">
                    <div className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-stone-500 leading-none">
                      <span>Training Server</span>
                      {trainingMapsList.length > 1 && (
                        <span className="px-1 rounded bg-stone-900 border border-stone-800 text-sky-300/90 tabular-nums font-semibold">
                          {trainingMapsList.length}
                        </span>
                      )}
                    </div>
                    <div className="font-display font-bold text-xs text-stone-100 truncate leading-tight mt-0.5">
                      {selectedTrainingMap.name}
                    </div>
                  </div>

                  <CaretDown
                    className={`w-3.5 h-3.5 text-sky-400 shrink-0 transition-transform duration-150 ${
                      isMapMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {isMapMenuOpen && (
                  <div
                    role="listbox"
                    aria-label="Training Maps"
                    className="absolute right-0 top-full mt-2 w-[350px] max-w-[90vw] rounded-2xl border border-stone-700/90 bg-stone-950/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50"
                  >
                    <div className="px-3 py-2 border-b border-stone-800/80 bg-stone-900/70 flex items-center justify-between gap-2 text-[11px] font-medium">
                      <span className="uppercase tracking-wider font-bold text-stone-400">
                        Training Maps ({trainingMapsList.length})
                      </span>
                    </div>

                    <div className="max-h-[320px] overflow-y-auto p-1.5 space-y-1">
                      {trainingMapsList.map((tm) => {
                        const isSelected = selectedTrainingMap?.id === tm.id;
                        return (
                          <div
                            key={tm.id}
                            role="option"
                            aria-selected={isSelected}
                            tabIndex={0}
                            onClick={() => {
                              handleSelectTrainingMap(tm);
                              setIsMapMenuOpen(false);
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectTrainingMap(tm);
                                setIsMapMenuOpen(false);
                              }
                            }}
                            className={`p-2 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                              isSelected
                                ? 'bg-stone-900 border-sky-500/60 ring-1 ring-sky-500/25'
                                : 'bg-stone-950/60 border-stone-800/80 hover:border-stone-700 hover:bg-stone-900/70'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0 flex-1">
                              {tm.coverImageUrl ? (
                                <img
                                  src={tm.coverImageUrl}
                                  alt={tm.name}
                                  className="w-9 h-9 rounded-lg object-contain bg-stone-900 border border-stone-800 p-0.5 shrink-0"
                                />
                              ) : (
                                <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center font-mono font-black text-xs text-sky-300 shrink-0">
                                  {tm.abbreviation}
                                </div>
                              )}

                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1.5">
                                  <span
                                    className={`font-display font-bold text-xs truncate ${
                                      isSelected ? 'text-sky-300' : 'text-stone-100'
                                    }`}
                                  >
                                    {tm.name}
                                  </span>
                                  {isSelected && (
                                    <Check
                                      weight="bold"
                                      className="w-3.5 h-3.5 text-sky-400 shrink-0"
                                    />
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 text-[11px] text-stone-400 mt-0.5 flex-wrap">
                                  <span className="truncate">{tm.theatre || 'Training Theatre'}</span>
                                  {tm.dcsServer && (
                                    <>
                                      <span>&bull;</span>
                                      <span className="text-sky-300 font-semibold">
                                        {tm.dcsServer}
                                      </span>
                                    </>
                                  )}
                                  <span>&bull;</span>
                                  <span className="tabular-nums">
                                    {tm.upcomingSortiesCount} upcoming mission
                                    {tm.upcomingSortiesCount === 1 ? '' : 's'}
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {canManageTrainingMaps && (
              <>
                {selectedTrainingMap && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingTrainingMapId(selectedTrainingMap.id);
                      setTrainingModalOpen(true);
                    }}
                    title="Edit Training Map & Map Settings"
                    className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-200 hover:text-amber-300 text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer"
                  >
                    <PencilSimple className="w-3.5 h-3.5 text-amber-400" />
                    <span>Edit Map</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setEditingTrainingMapId(null);
                    setTrainingModalOpen(true);
                  }}
                  title="Create a new Training Map"
                  className="h-10 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-200 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" weight="bold" />
                  <span>New Map</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={() => setActiveTab('training_missions')}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-sky-500/40 text-stone-300 hover:text-sky-300 text-xs font-medium flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <AirplaneTakeoff className="w-3.5 h-3.5 text-sky-400" />
              <span>Training Missions</span>
              {selectedTrainingMap && selectedTrainingMap.upcomingSortiesCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-sky-500/20 text-sky-300 text-[11px] font-bold tabular-nums">
                  {selectedTrainingMap.upcomingSortiesCount}
                </span>
              )}
            </button>

            <ShareLinkButton
              target={
                !selectedTrainingMap
                  ? { type: 'training_maps' }
                  : { type: 'training_maps', trainingMapId: selectedTrainingMap.id }
              }
              label="Share"
              className="h-10"
            />

            <button
              type="button"
              onClick={() => refreshTrainingMaps()}
              disabled={isLoadingTrainingMaps}
              className="h-10 px-3 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-stone-300 hover:text-amber-300 text-xs font-medium flex items-center gap-1.5 transition-all disabled:opacity-60 cursor-pointer"
            >
              <ArrowsClockwise
                className={`w-3.5 h-3.5 text-amber-400 ${
                  isLoadingTrainingMaps ? 'animate-spin' : ''
                }`}
              />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      {/* EMPTY / LOADING STATE OR EMBEDDED MAP */}
      {!selectedTrainingMap ? (
        <div className="rounded-3xl border border-dashed border-stone-800 bg-stone-900/60 p-12 text-center space-y-3">
          <GlobeHemisphereWest className="w-12 h-12 text-stone-600 mx-auto" />
          <div className="space-y-1">
            <h2 className="font-display font-bold text-base text-stone-200">
              {isLoadingTrainingMaps
                ? 'Synchronizing S3 Training Maps...'
                : 'No Training Maps Available'}
            </h2>
            <p className="text-xs text-stone-400 max-w-md mx-auto">
              {isLoadingTrainingMaps
                ? 'Pulling training servers, theatres, and active flight plans from the Member Portal.'
                : 'There are currently no active training server maps returned from the Member Portal API.'}
            </p>
          </div>
          {!isLoadingTrainingMaps && (
            <button
              type="button"
              onClick={() => refreshTrainingMaps()}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-semibold text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowsClockwise className="w-3.5 h-3.5" />
              <span>Retry Portal Sync</span>
            </button>
          )}
        </div>
      ) : (
        <CampaignMapTab
          campaign={selectedTrainingMap}
          initialFlightPlanId={trainingMapFocusFlightPlanId}
          initialCoords={trainingMapFocusCoords}
          onConsumedInitialTarget={clearTrainingMapFocusTargets}
          refreshSignal={mapRefreshSignal}
        />
      )}

      {canManageTrainingMaps && (
        <CampaignFormModal
          isOpen={trainingModalOpen}
          onClose={() => setTrainingModalOpen(false)}
          mode="training"
          campaignId={editingTrainingMapId}
          apiBaseUrl={apiBaseUrl}
          discordId={discordId}
          token={authToken}
          onSaved={(saved, isNew) => {
            void refreshTrainingMaps();
            if (saved.id) {
              setSelectedTrainingMapId(saved.id);
            }
            setMapRefreshSignal((n) => n + 1);
            addNotification({
              title: isNew ? 'Training Map Created' : 'Training Map Updated',
              message: `${saved.name} saved successfully.`,
              category: 'app',
            });
          }}
          onDeleted={() => {
            void refreshTrainingMaps();
            addNotification({
              title: 'Training Map Deleted',
              message: 'Training map removed successfully.',
              category: 'app',
            });
          }}
        />
      )}
    </div>
  );
};
