import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle, WarningCircle, X } from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { useFloatingWindows } from '../context/FloatingWindowsContext';
import {
  createCampaignIntelReport,
  createCampaignMission,
  fetchCampaignMissionOptions,
  IntelMutationPayload,
  MissionMutationPayload,
  MissionOptionsResponse,
  updateCampaignIntelReport,
  updateCampaignMission,
} from '../services/campaignCrudService';
import {
  createQualification,
  fetchQualificationsFull,
  QualificationMutationPayload,
  updateQualification,
} from '../services/qualificationService';
import { invalidateMentionCatalog } from '../services/mentionService';
import { QualificationAirframeOption } from '../types';
import { CampaignIntelSubmitModal } from '../views/campaigns/CampaignIntelSubmitModal';
import { CampaignMissionCrudModal } from '../views/campaigns/CampaignMissionCrudModal';
import { AnnouncementFormModal } from './AnnouncementFormModal';
import { CalendarEventFormModal } from './CalendarEventFormModal';
import { QualificationCrudModal } from './QualificationCrudModal';
import { TrainingMissionFormModal } from './TrainingMissionFormModal';

interface HostToast {
  id: number;
  tone: 'success' | 'error';
  title: string;
  message: string;
}

export const FloatingWindowHost: React.FC = () => {
  const {
    settings,
    userSession,
    addLog,
    addNotification,
    refreshCampaigns,
    refreshTaskforceData,
    syncCalendarEvents,
  } = useApp();

  const {
    slots,
    closeTrainingMissionWindow,
    closeCampaignMissionWindow,
    closeQualificationWindow,
    closeCalendarEventWindow,
    closeAnnouncementWindow,
    closeCampaignIntelWindow,
    recordSaved,
  } = useFloatingWindows();

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const authToken = userSession?.accessToken;

  const [toast, setToast] = useState<HostToast | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showHostToast = useCallback(
    (tone: 'success' | 'error', title: string, message: string) => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
      const nextId = Date.now();
      setToast({ id: nextId, tone, title, message });
      toastTimerRef.current = window.setTimeout(() => {
        setToast((prev) => (prev?.id === nextId ? null : prev));
      }, 4000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Campaign Mission CRUD state & fallback options
  const [isSavingMission, setIsSavingMission] = useState(false);
  const [missionError, setMissionError] = useState<string | null>(null);
  const [fallbackMissionOptions, setFallbackMissionOptions] = useState<{
    campaignId: number;
    options: MissionOptionsResponse;
  } | null>(null);

  useEffect(() => {
    setMissionError(null);
  }, [slots.campaignMission.instanceKey, slots.campaignMission.isOpen]);

  useEffect(() => {
    const req = slots.campaignMission.request;
    if (!slots.campaignMission.isOpen || !req || req.options) {
      return;
    }
    if (fallbackMissionOptions?.campaignId === req.campaignId) {
      return;
    }
    let cancelled = false;
    fetchCampaignMissionOptions(baseUrl, req.campaignId, authToken)
      .then((res) => {
        if (!cancelled) {
          setFallbackMissionOptions({ campaignId: req.campaignId, options: res });
        }
      })
      .catch(() => {
        // ignore fallback load failure
      });
    return () => {
      cancelled = true;
    };
  }, [
    slots.campaignMission.isOpen,
    slots.campaignMission.request,
    fallbackMissionOptions?.campaignId,
    baseUrl,
    authToken,
  ]);

  const handleSaveCampaignMission = async (payload: MissionMutationPayload) => {
    const req = slots.campaignMission.request;
    if (!req) return;
    setIsSavingMission(true);
    setMissionError(null);
    const isEditing = Boolean(req.editingMission);
    const missionName = payload.name || req.editingMission?.name || 'Mission';
    try {
      if (req.editingMission) {
        await updateCampaignMission(
          baseUrl,
          req.campaignId,
          req.editingMission.id,
          payload,
          authToken
        );
      } else {
        await createCampaignMission(baseUrl, req.campaignId, payload, authToken);
      }
      closeCampaignMissionWindow();
      await refreshCampaigns();
      const title = isEditing ? 'Mission Updated' : 'Mission Created';
      const campaignLabel = req.campaignName || `Campaign #${req.campaignId}`;
      const msg = isEditing
        ? `Saved changes to "${missionName}".`
        : `"${missionName}" has been added to ${campaignLabel}.`;
      addLog('success', 'PORTAL', `${title}: ${missionName}`);
      addNotification({
        title,
        message: msg,
        category: 'flight_plan',
        fingerprint: `mission:${isEditing ? 'updated' : 'created'}:${req.campaignId}:${missionName}:${Date.now()}`,
      });
      recordSaved('campaignMission', {
        campaignId: req.campaignId,
        missionName,
        isEditing,
        at: Date.now(),
      });
      showHostToast('success', title, msg);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : typeof err === 'string' && err.trim()
            ? err
            : 'Unable to save mission.';
      addLog('error', 'PORTAL', `Failed to save mission "${missionName}": ${msg}`);
      setMissionError(msg);
    } finally {
      setIsSavingMission(false);
    }
  };

  // Qualification CRUD state & fallback airframes
  const [isSavingQual, setIsSavingQual] = useState(false);
  const [qualError, setQualError] = useState<string | null>(null);
  const [fallbackAirframes, setFallbackAirframes] = useState<QualificationAirframeOption[]>([]);

  useEffect(() => {
    setQualError(null);
  }, [slots.qualification.instanceKey, slots.qualification.isOpen]);

  useEffect(() => {
    const req = slots.qualification.request;
    if (
      !slots.qualification.isOpen ||
      !req ||
      (req.airframeOptions && req.airframeOptions.length > 0) ||
      fallbackAirframes.length > 0
    ) {
      return;
    }
    let cancelled = false;
    fetchQualificationsFull(baseUrl, authToken)
      .then((res) => {
        if (!cancelled && Array.isArray(res.airframe_options) && res.airframe_options.length > 0) {
          setFallbackAirframes(res.airframe_options);
        }
      })
      .catch(() => {
        // ignore fallback load failure
      });
    return () => {
      cancelled = true;
    };
  }, [
    slots.qualification.isOpen,
    slots.qualification.request,
    fallbackAirframes.length,
    baseUrl,
    authToken,
  ]);

  const handleSaveQualification = async (payload: QualificationMutationPayload) => {
    const req = slots.qualification.request;
    if (!req) return;
    setIsSavingQual(true);
    setQualError(null);
    const isEditing = Boolean(req.editingCourse);
    try {
      if (req.editingCourse) {
        await updateQualification(baseUrl, req.editingCourse.id, payload, authToken);
      } else {
        await createQualification(baseUrl, payload, authToken);
      }
      closeQualificationWindow();
      invalidateMentionCatalog();
      void refreshTaskforceData();
      const title = isEditing ? 'Qualification Updated' : 'Qualification Created';
      const msg = `${payload.code} — ${payload.name}`;
      addLog('success', 'PORTAL', `${title}: ${msg}`);
      recordSaved('qualification', {
        code: payload.code,
        name: payload.name,
        isEditing,
        at: Date.now(),
      });
      showHostToast('success', title, msg);
    } catch (err) {
      setQualError(err instanceof Error ? err.message : 'Unable to save qualification.');
    } finally {
      setIsSavingQual(false);
    }
  };

  // Campaign Intel CRUD state
  const [isSavingIntel, setIsSavingIntel] = useState(false);
  const [intelError, setIntelError] = useState<string | null>(null);

  useEffect(() => {
    setIntelError(null);
  }, [slots.campaignIntel.instanceKey, slots.campaignIntel.isOpen]);

  const handleSaveCampaignIntel = async (payload: IntelMutationPayload) => {
    const req = slots.campaignIntel.request;
    if (!req) return;
    setIsSavingIntel(true);
    setIntelError(null);
    const isEditing = Boolean(req.editingReport);
    try {
      if (req.editingReport) {
        await updateCampaignIntelReport(
          baseUrl,
          req.campaignId,
          req.editingReport.id,
          {
            title: payload.title,
            notes: payload.notes,
            mission_id: payload.mission_id,
            video_url: payload.video_url,
            observations: payload.observations,
          },
          authToken
        );
      } else {
        await createCampaignIntelReport(baseUrl, req.campaignId, payload, authToken);
      }
      closeCampaignIntelWindow();
      await refreshCampaigns();
      const title = isEditing ? 'Intel Report Updated' : 'Intel Report Submitted';
      const msg = payload.title || 'Campaign intel saved.';
      addLog('success', 'PORTAL', `${title}: ${msg}`);
      recordSaved('campaignIntel', {
        campaignId: req.campaignId,
        title: msg,
        isEditing,
        at: Date.now(),
      });
      showHostToast('success', title, msg);
    } catch (err) {
      setIntelError(err instanceof Error ? err.message : 'Unable to save intel report.');
    } finally {
      setIsSavingIntel(false);
    }
  };

  const resolvedMissionOptions =
    slots.campaignMission.request?.options ||
    (fallbackMissionOptions &&
    fallbackMissionOptions.campaignId === slots.campaignMission.request?.campaignId
      ? fallbackMissionOptions.options
      : null);

  const resolvedAirframes =
    slots.qualification.request?.airframeOptions &&
    slots.qualification.request.airframeOptions.length > 0
      ? slots.qualification.request.airframeOptions
      : fallbackAirframes;

  return (
    <>
      {slots.trainingMission.isOpen && slots.trainingMission.request && (
        <TrainingMissionFormModal
          key={slots.trainingMission.instanceKey}
          isOpen
          mode={slots.trainingMission.request.mode}
          editingSortie={slots.trainingMission.request.editingSortie}
          initialDate={slots.trainingMission.request.initialDate}
          defaultTrainingMapId={slots.trainingMission.request.defaultTrainingMapId}
          focusSignal={slots.trainingMission.focusSignal}
          onClose={closeTrainingMissionWindow}
          onSaved={(savedSortie, savedMode) => {
            recordSaved('trainingMission', {
              sortie: savedSortie,
              mode: savedMode,
              at: Date.now(),
            });
            showHostToast(
              'success',
              savedMode === 'create' ? 'Training Mission Scheduled' : 'Training Mission Updated',
              savedSortie.name || 'Training sortie saved.'
            );
          }}
        />
      )}

      {slots.campaignMission.isOpen && slots.campaignMission.request && (
        <CampaignMissionCrudModal
          key={slots.campaignMission.instanceKey}
          isOpen
          campaignId={slots.campaignMission.request.campaignId}
          theatreName={slots.campaignMission.request.theatreName}
          editingMission={slots.campaignMission.request.editingMission}
          initialCoords={slots.campaignMission.request.initialCoords}
          options={resolvedMissionOptions}
          isSaving={isSavingMission}
          errorMsg={missionError}
          focusSignal={slots.campaignMission.focusSignal}
          onClose={() => {
            if (!isSavingMission) closeCampaignMissionWindow();
          }}
          onSubmit={handleSaveCampaignMission}
        />
      )}

      {slots.qualification.isOpen && slots.qualification.request && (
        <QualificationCrudModal
          key={slots.qualification.instanceKey}
          isOpen
          editingCourse={slots.qualification.request.editingCourse}
          airframeOptions={resolvedAirframes}
          isSaving={isSavingQual}
          errorMsg={qualError}
          focusSignal={slots.qualification.focusSignal}
          onClose={() => {
            if (!isSavingQual) closeQualificationWindow();
          }}
          onSubmit={handleSaveQualification}
        />
      )}

      {slots.calendarEvent.isOpen && slots.calendarEvent.request && (
        <CalendarEventFormModal
          key={slots.calendarEvent.instanceKey}
          isOpen
          mode={slots.calendarEvent.request.mode}
          editingEvent={slots.calendarEvent.request.editingEvent}
          initialDate={slots.calendarEvent.request.initialDate}
          initialCategory={slots.calendarEvent.request.initialCategory}
          portalBaseUrl={baseUrl}
          accessToken={authToken}
          focusSignal={slots.calendarEvent.focusSignal}
          onClose={closeCalendarEventWindow}
          onSaved={async ({ primaryEvent, message }) => {
            addLog('success', 'PORTAL', message);
            await syncCalendarEvents();
            recordSaved('calendarEvent', {
              primaryEvent,
              message,
              at: Date.now(),
            });
            showHostToast(
              'success',
              slots.calendarEvent.request?.mode === 'edit' ? 'Event Updated' : 'Event Created',
              primaryEvent?.title || message
            );
          }}
        />
      )}

      {slots.announcement.isOpen && slots.announcement.request && (
        <AnnouncementFormModal
          key={slots.announcement.instanceKey}
          isOpen
          editingArticle={slots.announcement.request.editingArticle}
          canPublish={slots.announcement.request.canPublish}
          mentionOptions={slots.announcement.request.mentionOptions}
          colorOptions={slots.announcement.request.colorOptions}
          focusSignal={slots.announcement.focusSignal}
          onClose={closeAnnouncementWindow}
          onSaved={(announcement, isEditing) => {
            recordSaved('announcement', {
              announcement,
              isEditing,
              at: Date.now(),
            });
            showHostToast(
              'success',
              isEditing ? 'Announcement Updated' : 'Announcement Saved',
              announcement.title
            );
          }}
        />
      )}

      {slots.campaignIntel.isOpen && slots.campaignIntel.request && (
        <CampaignIntelSubmitModal
          key={slots.campaignIntel.instanceKey}
          isOpen
          campaignId={slots.campaignIntel.request.campaignId}
          editingReport={slots.campaignIntel.request.editingReport}
          missions={slots.campaignIntel.request.missions}
          isSaving={isSavingIntel}
          errorMsg={intelError}
          focusSignal={slots.campaignIntel.focusSignal}
          onClose={() => {
            if (!isSavingIntel) closeCampaignIntelWindow();
          }}
          onSubmit={handleSaveCampaignIntel}
        />
      )}

      {toast &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed top-16 right-4 z-[1498] max-w-sm pointer-events-auto animate-in fade-in slide-in-from-top-2 duration-150">
            <div
              className={`rounded-2xl border px-4 py-3 shadow-2xl backdrop-blur-md flex items-start gap-2.5 ${
                toast.tone === 'success'
                  ? 'bg-stone-900/95 border-emerald-500/40 text-emerald-100'
                  : 'bg-stone-900/95 border-rose-500/40 text-rose-100'
              }`}
            >
              {toast.tone === 'success' ? (
                <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" weight="fill" />
              ) : (
                <WarningCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" weight="fill" />
              )}
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold leading-tight">{toast.title}</div>
                <div className="text-[11px] text-stone-300 mt-0.5 truncate">{toast.message}</div>
              </div>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="p-0.5 rounded-lg text-stone-400 hover:text-stone-200 cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
