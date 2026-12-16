import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useApp } from './AppContext';
import { MissionOptionsResponse } from '../services/campaignCrudService';
import {
  AnnouncementColorOption,
  AnnouncementItem,
  AnnouncementMentionOption,
  CalendarEventCategory,
  CalendarEventItem,
  CampaignIntelReportItem,
  CampaignMissionItem,
  QualificationAirframeOption,
  QualificationCourse,
} from '../types';

export interface TrainingMissionWindowRequest {
  mode: 'create' | 'edit';
  editingSortie?: CalendarEventItem | null;
  initialDate?: string | null;
  defaultTrainingMapId?: string | null;
}

export interface CampaignMissionWindowRequest {
  campaignId: number;
  campaignName?: string;
  theatreName?: string | null;
  editingMission: CampaignMissionItem | null;
  initialCoords?: { lat: number; lng: number } | null;
  options?: MissionOptionsResponse | null;
}

export interface QualificationWindowRequest {
  editingCourse: QualificationCourse | null;
  airframeOptions?: QualificationAirframeOption[];
}

export interface CalendarEventWindowRequest {
  mode: 'create' | 'edit';
  editingEvent?: CalendarEventItem | null;
  initialDate?: string | null;
  initialCategory?: CalendarEventCategory | null;
}

export interface AnnouncementWindowRequest {
  editingArticle: AnnouncementItem | null;
  canPublish?: boolean;
  mentionOptions?: AnnouncementMentionOption[];
  colorOptions?: AnnouncementColorOption[];
}

export interface CampaignIntelWindowRequest {
  campaignId: number;
  campaignName?: string;
  editingReport: CampaignIntelReportItem | null;
  missions: CampaignMissionItem[];
}

export interface FloatingWindowSavedPayloads {
  trainingMission: { sortie: CalendarEventItem; mode: 'create' | 'edit'; at: number } | null;
  campaignMission: { campaignId: number; missionName: string; isEditing: boolean; at: number } | null;
  qualification: { code: string; name: string; isEditing: boolean; at: number } | null;
  calendarEvent: { primaryEvent: CalendarEventItem; message: string; at: number } | null;
  announcement: { announcement: AnnouncementItem; isEditing: boolean; at: number } | null;
  campaignIntel: { campaignId: number; title: string; isEditing: boolean; at: number } | null;
}

export type FloatingWindowKind = keyof FloatingWindowSavedPayloads;

export interface WindowSlot<T> {
  isOpen: boolean;
  instanceKey: number;
  focusSignal: number;
  targetKey: string;
  request: T | null;
}

interface FloatingWindowSlotsState {
  trainingMission: WindowSlot<TrainingMissionWindowRequest>;
  campaignMission: WindowSlot<CampaignMissionWindowRequest>;
  qualification: WindowSlot<QualificationWindowRequest>;
  calendarEvent: WindowSlot<CalendarEventWindowRequest>;
  announcement: WindowSlot<AnnouncementWindowRequest>;
  campaignIntel: WindowSlot<CampaignIntelWindowRequest>;
}

const WINDOW_LABELS: Record<FloatingWindowKind, string> = {
  trainingMission: 'Training Mission',
  campaignMission: 'Campaign Mission',
  qualification: 'Qualification',
  calendarEvent: 'Calendar Event',
  announcement: 'Announcement',
  campaignIntel: 'Intel Report',
};

function createEmptySlot<T>(): WindowSlot<T> {
  return {
    isOpen: false,
    instanceKey: 0,
    focusSignal: 0,
    targetKey: '',
    request: null,
  };
}

function createInitialSlots(): FloatingWindowSlotsState {
  return {
    trainingMission: createEmptySlot(),
    campaignMission: createEmptySlot(),
    qualification: createEmptySlot(),
    calendarEvent: createEmptySlot(),
    announcement: createEmptySlot(),
    campaignIntel: createEmptySlot(),
  };
}

function createInitialRevisions(): Record<FloatingWindowKind, number> {
  return {
    trainingMission: 0,
    campaignMission: 0,
    qualification: 0,
    calendarEvent: 0,
    announcement: 0,
    campaignIntel: 0,
  };
}

function createInitialLastSaved(): FloatingWindowSavedPayloads {
  return {
    trainingMission: null,
    campaignMission: null,
    qualification: null,
    calendarEvent: null,
    announcement: null,
    campaignIntel: null,
  };
}

export interface FloatingWindowsContextValue {
  slots: FloatingWindowSlotsState;
  revisions: Record<FloatingWindowKind, number>;
  lastSaved: FloatingWindowSavedPayloads;
  openTrainingMissionWindow: (request: TrainingMissionWindowRequest) => void;
  closeTrainingMissionWindow: () => void;
  openCampaignMissionWindow: (request: CampaignMissionWindowRequest) => void;
  closeCampaignMissionWindow: () => void;
  openQualificationWindow: (request: QualificationWindowRequest) => void;
  closeQualificationWindow: () => void;
  openCalendarEventWindow: (request: CalendarEventWindowRequest) => void;
  closeCalendarEventWindow: () => void;
  openAnnouncementWindow: (request: AnnouncementWindowRequest) => void;
  closeAnnouncementWindow: () => void;
  openCampaignIntelWindow: (request: CampaignIntelWindowRequest) => void;
  closeCampaignIntelWindow: () => void;
  recordSaved: <K extends FloatingWindowKind>(
    kind: K,
    payload: NonNullable<FloatingWindowSavedPayloads[K]>
  ) => void;
}

const FloatingWindowsContext = createContext<FloatingWindowsContextValue | null>(null);

export const FloatingWindowsProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const { userSession } = useApp();
  const [slots, setSlots] = useState<FloatingWindowSlotsState>(createInitialSlots);
  const [revisions, setRevisions] =
    useState<Record<FloatingWindowKind, number>>(createInitialRevisions);
  const [lastSaved, setLastSaved] =
    useState<FloatingWindowSavedPayloads>(createInitialLastSaved);

  const hasPortalSession = Boolean(userSession?.hasPortalToken);

  useEffect(() => {
    if (!hasPortalSession) {
      setSlots(createInitialSlots());
    }
  }, [hasPortalSession]);

  const openSlot = useCallback(
    <K extends FloatingWindowKind>(
      kind: K,
      targetKey: string,
      request: NonNullable<FloatingWindowSlotsState[K]['request']>
    ) => {
      const label = WINDOW_LABELS[kind];
      setSlots((prev) => {
        const current = prev[kind];
        if (current.isOpen) {
          if (current.targetKey === targetKey) {
            return {
              ...prev,
              [kind]: {
                ...current,
                focusSignal: current.focusSignal + 1,
              },
            };
          }

          const confirmed = window.confirm(
            `You already have a ${label} window open. Replace it with this one? Any unsaved changes will be lost.`
          );
          if (!confirmed) {
            return {
              ...prev,
              [kind]: {
                ...current,
                focusSignal: current.focusSignal + 1,
              },
            };
          }

          return {
            ...prev,
            [kind]: {
              isOpen: true,
              instanceKey: current.instanceKey + 1,
              focusSignal: 0,
              targetKey,
              request,
            },
          };
        }

        return {
          ...prev,
          [kind]: {
            isOpen: true,
            instanceKey: current.instanceKey + 1,
            focusSignal: 0,
            targetKey,
            request,
          },
        };
      });
    },
    []
  );

  const closeSlot = useCallback((kind: FloatingWindowKind) => {
    setSlots((prev) => {
      const current = prev[kind];
      if (!current.isOpen) return prev;
      return {
        ...prev,
        [kind]: {
          ...current,
          isOpen: false,
          request: null,
          targetKey: '',
        },
      };
    });
  }, []);

  const openTrainingMissionWindow = useCallback(
    (request: TrainingMissionWindowRequest) => {
      const targetKey =
        request.mode === 'edit' && request.editingSortie
          ? `edit:${request.editingSortie.id}`
          : 'create';
      openSlot('trainingMission', targetKey, request);
    },
    [openSlot]
  );

  const openCampaignMissionWindow = useCallback(
    (request: CampaignMissionWindowRequest) => {
      const targetKey = request.editingMission
        ? `edit:${request.campaignId}:${request.editingMission.id}`
        : `create:${request.campaignId}`;
      openSlot('campaignMission', targetKey, request);
    },
    [openSlot]
  );

  const openQualificationWindow = useCallback(
    (request: QualificationWindowRequest) => {
      const targetKey = request.editingCourse
        ? `edit:${request.editingCourse.id}`
        : 'create';
      openSlot('qualification', targetKey, request);
    },
    [openSlot]
  );

  const openCalendarEventWindow = useCallback(
    (request: CalendarEventWindowRequest) => {
      const targetKey =
        request.mode === 'edit' && request.editingEvent
          ? `edit:${request.editingEvent.id}`
          : 'create';
      openSlot('calendarEvent', targetKey, request);
    },
    [openSlot]
  );

  const openAnnouncementWindow = useCallback(
    (request: AnnouncementWindowRequest) => {
      const targetKey = request.editingArticle
        ? `edit:${request.editingArticle.id}`
        : 'create';
      openSlot('announcement', targetKey, request);
    },
    [openSlot]
  );

  const openCampaignIntelWindow = useCallback(
    (request: CampaignIntelWindowRequest) => {
      const targetKey = request.editingReport
        ? `edit:${request.campaignId}:${request.editingReport.id}`
        : `create:${request.campaignId}`;
      openSlot('campaignIntel', targetKey, request);
    },
    [openSlot]
  );

  const closeTrainingMissionWindow = useCallback(
    () => closeSlot('trainingMission'),
    [closeSlot]
  );
  const closeCampaignMissionWindow = useCallback(
    () => closeSlot('campaignMission'),
    [closeSlot]
  );
  const closeQualificationWindow = useCallback(
    () => closeSlot('qualification'),
    [closeSlot]
  );
  const closeCalendarEventWindow = useCallback(
    () => closeSlot('calendarEvent'),
    [closeSlot]
  );
  const closeAnnouncementWindow = useCallback(
    () => closeSlot('announcement'),
    [closeSlot]
  );
  const closeCampaignIntelWindow = useCallback(
    () => closeSlot('campaignIntel'),
    [closeSlot]
  );

  const recordSaved = useCallback(
    <K extends FloatingWindowKind>(
      kind: K,
      payload: NonNullable<FloatingWindowSavedPayloads[K]>
    ) => {
      setLastSaved((prev) => ({
        ...prev,
        [kind]: payload,
      }));
      setRevisions((prev) => ({
        ...prev,
        [kind]: prev[kind] + 1,
      }));
    },
    []
  );

  const value = useMemo<FloatingWindowsContextValue>(
    () => ({
      slots,
      revisions,
      lastSaved,
      openTrainingMissionWindow,
      closeTrainingMissionWindow,
      openCampaignMissionWindow,
      closeCampaignMissionWindow,
      openQualificationWindow,
      closeQualificationWindow,
      openCalendarEventWindow,
      closeCalendarEventWindow,
      openAnnouncementWindow,
      closeAnnouncementWindow,
      openCampaignIntelWindow,
      closeCampaignIntelWindow,
      recordSaved,
    }),
    [
      slots,
      revisions,
      lastSaved,
      openTrainingMissionWindow,
      closeTrainingMissionWindow,
      openCampaignMissionWindow,
      closeCampaignMissionWindow,
      openQualificationWindow,
      closeQualificationWindow,
      openCalendarEventWindow,
      closeCalendarEventWindow,
      openAnnouncementWindow,
      closeAnnouncementWindow,
      openCampaignIntelWindow,
      closeCampaignIntelWindow,
      recordSaved,
    ]
  );

  return (
    <FloatingWindowsContext.Provider value={value}>
      {children}
    </FloatingWindowsContext.Provider>
  );
};

export function useFloatingWindows(): FloatingWindowsContextValue {
  const ctx = useContext(FloatingWindowsContext);
  if (!ctx) {
    throw new Error('useFloatingWindows must be used within a FloatingWindowsProvider');
  }
  return ctx;
}
