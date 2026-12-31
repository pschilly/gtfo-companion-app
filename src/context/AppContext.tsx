import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { MainMapAorDrawRequest } from '../views/campaigns/map/CampaignMapTab';
import { DEFAULT_SETTINGS, EMPTY_MANIFEST, STATIC_CONFIG } from '../config/constants';
import {
  buildDefaultCompanionPermissions,
  buildFallbackMemberProfile,
  computeGradeTierPercentage,
  GTFO_GRADE_META,
  GTFO_SQUADRONS,
  normalizeCompanionPermissions,
  setLiveSquadronsRegistry,
} from '../data/portalData';
import {
  deleteFlightPlan as deleteFlightPlanApi,
  fetchMemberFlightPlans,
  fetchActiveSortieFlightPlans,
  fetchFlightPlanDetail,
  fetchFiledFlightPlans,
  FetchFiledFlightPlansOptions,
  installDcsRoutePresetCommand,
  getDcsRoutePresetsPath,
  installDtcCartridgeDirect,
  openPdfExternalViewer,
  RoutePresetInstallResult,
} from '../services/flightPlanService';
import {
  detectDcsPaths,
  exchangeDiscordTokenForPortalToken,
  fetchMemberPortalProfile,
  fetchStaticManifest,
  getPortalTokenStatusCommand,
  inspectAtcRouteToolPresetsCommand,
  installAssetCommand,
  installAtcDtcFileCommand,
  installAtcKneeboardCommand,
  isUnauthorizedError,
  loadInstalledAssets,
  logoutPortalSessionCommand,
  mergeAtcRouteToolPresetCommand,
  onPortalUnauthorized,
  refreshPortalTokenCommand,
  RoutePresetManifestInfo,
  RoutePresetMergeResult,
  scanExistingInstallations,
  startDiscordOAuthCommand,
  syncPortalSessionTimezone,
  uninstallAssetCommand,
  verifyAssetIntegrityCommand,
  verifyDiscordAccessToken,
  getDcsNicknameCommand,
  updateDcsNicknameCommand,
  installJf17CustomAirspaceCommand,
  getJf17CustomAirspacePathCommand,
  appendAppLogCommand,
  clearKneeboardExportsCommand,
} from '../services/tauriBridge';
import {
  ActiveSortie,
  AnnouncementItem,
  AppSettings,
  ReleaseChannel,  AssetItem,
  AssetManifest,
  AtcFlightPlanPackage,
  CalendarEventItem,
  CalendarRsvpOptions,
  CampaignItem,
  CampaignMapPermissions,
  CompanionPermissions,
  CompanionSectionKey,
  CampaignSubTab,
  ChecklistSummary,
  DcsEnvironmentInfo,
  DcsNicknameInfo,
  DevPermissionOverrides,
  DiscordUserSession,
  DownloadProgressEvent,
  ElectionSummary,
  FlightPlanDetail,
  FlightPlanSummary,
  GradingBoardType,
  HomeLayoutPreferences,
  HomeWidgetItem,
  InstallBatchState,
  InstallQueueItem,
  InstalledAssetRecord,
  InstalledAtcState,
  IntegrityCheckResult,
  MemberGradeLevel,
  MemberPortalProfile,
  NavigationTab,
  QualificationCourse,
  SquadronDetail,
  LearningZoneSubTab,
  StatisticsSubTab,
  TaskForceMember,
  TelemetryLogEntry,
  TrainingMapItem,
  TrainingSortiesPermissions,
  UserTier,
  WalkthroughState,
  WalkthroughStatus,
} from '../types';
import {
  DEFAULT_DEV_PERMISSION_OVERRIDES,
  loadDevPermissionOverrides,
  saveDevPermissionOverrides,
} from '../utils/devPermissions';
import { fetchCalendarEvents } from '../services/calendarService';
import { fetchAnnouncements } from '../services/announcementService';
import {
  ensureMentionCatalogLoaded,
  invalidateMentionCatalog,
} from '../services/mentionService';
import { fetchCampaigns } from '../services/campaignService';
import { fetchElections } from '../services/electionService';
import {
  fetchYearInReviewIndex,
  YearInReviewVisibilitySummary,
} from '../services/yearInReviewService';
import { fetchManagedHeroImages } from '../services/heroService';
import { fetchPendingKudosCount } from '../services/memberNotesService';
import { fetchTrainingMaps, fetchTrainingSorties } from '../services/trainingService';
import {
  fetchQualificationsCatalog,
  fetchSquadrons,
  fetchTaskForceRoster,
} from '../services/taskforceService';
import { formatDiscordTimestampsInText } from '../utils/discordTimestamps';
import { formatExpectedDcsNickname } from '../utils/formatters';
import {
  buildDefaultHomeLayout,
  fetchRemoteHomeLayout,
  loadCachedHomeLayout,
  saveCachedHomeLayout,
  saveRemoteHomeLayout,
} from '../services/homeLayoutService';
import {
  CURRENT_WALKTHROUGH_VERSION,
  fetchRemoteWalkthroughState,
  hasSeenCurrentWalkthrough,
  loadCachedWalkthroughState,
  saveCachedWalkthroughState,
  saveRemoteWalkthroughState,
} from '../services/walkthroughService';
import {
  checkForAppUpdate,
  getRuntimeAppVersion,
  AppUpdateInfo,
} from '../services/updaterService';
import {
  clearServerNotifications,
  deleteServerNotification,
  dispatchDesktopToast,
  fetchServerNotifications,
  markAllServerNotificationsRead,
  markServerNotificationRead,
  setWindowPreferencesCommand,
  updateTrayNotificationBadgeCommand,
} from '../services/notificationService';
import { isTauriRuntime } from '../services/tauriBridge';
import { listen } from '@tauri-apps/api/event';
import { getCurrent as getCurrentDeepLinks, onOpenUrl as onOpenDeepLinkUrl } from '@tauri-apps/plugin-deep-link';
import { parseDeepLinkUrl } from '../utils/deepLinks';
import { AppNotification, NotificationCategory } from '../types';

export interface MemberProfileOverridePatch {
  rosterTier?: 'CORE' | 'Community';
  grade?: MemberGradeLevel;
  position?: MemberPortalProfile['position'];
  squadronCode?: string | null;
  secondarySquadronCode?: string | null;
  timeServedMonths?: number;
  flightHoursLogged?: number;
}

export interface RepairPromptState {
  asset?: AssetItem;
  record: InstalledAssetRecord;
  result: IntegrityCheckResult;
}

export type CampaignMissionModalSection =
  | 'overview'
  | 'objectives'
  | 'sorties'
  | 'aar'
  | 'comms_packages';

export interface CalendarReturnContext {
  tab: NavigationTab;
  campaignId: number | null;
  campaignSubTab: CampaignSubTab;
  missionId: number | null;
  missionSection: CampaignMissionModalSection;
}

interface AppContextValue {
  activeTab: NavigationTab;
  setActiveTab: (tab: NavigationTab) => void;
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  manifest: AssetManifest;
  isSyncingManifest: boolean;
  lastSyncedAt: string | null;
  syncManifest: () => Promise<void>;
  installedAssets: Record<string, InstalledAssetRecord>;
  rescanLocalAssets: () => Promise<void>;
  activeDownloads: Record<string, DownloadProgressEvent>;
  installBatch: InstallBatchState | null;
  dismissInstallBatch: () => void;
  retryFailedInstalls: () => Promise<void>;
  dcsEnv: DcsEnvironmentInfo | null;
  refreshDcsEnv: (overridePath?: string, overrideWorldPath?: string) => Promise<void>;
  userSession: DiscordUserSession | null;
  liveEffectiveTier: UserTier;
  effectiveTier: UserTier;
  permissions: CompanionPermissions;
  canViewSection: (section: CompanionSectionKey) => boolean;
  devPermissionOverrides: DevPermissionOverrides;
  setDevPermissionOverrides: (next: DevPermissionOverrides) => void;
  resetDevPermissionOverrides: () => void;
  liveMapPermissions: CampaignMapPermissions | null;
  setLiveMapPermissions: (perms: CampaignMapPermissions | null) => void;
  memberProfile: MemberPortalProfile;
  isPortalLive: boolean;
  syncMemberPortal: () => Promise<void>;
  overrideMemberProfile: (patch: MemberProfileOverridePatch) => void;
  atcPackages: AtcFlightPlanPackage[];
  installedAtc: InstalledAtcState;
  deployAtcDtc: (pkg: AtcFlightPlanPackage) => Promise<void>;
  mergeAtcRoutePreset: (pkg: AtcFlightPlanPackage) => Promise<RoutePresetMergeResult | null>;
  deployAtcKneeboards: (pkg: AtcFlightPlanPackage) => Promise<void>;
  deployFullAtcPackage: (pkg: AtcFlightPlanPackage) => Promise<void>;
  inspectTheatreRouteLua: (theatreFileName: string) => Promise<RoutePresetManifestInfo>;
  // Flight Plans API & Integrations
  memberFlightPlans: FlightPlanSummary[];
  memberFlightPlansMeta: { total: number; missions_count: number; authored_count: number; private_count: number };
  activeSortie: ActiveSortie | null;
  activeSortieFlightPlans: FlightPlanSummary[];
  filedFlightPlans: FlightPlanSummary[];
  isLoadingFlightPlans: boolean;
  syncFlightPlans: () => Promise<void>;
  upcomingCalendarEvents: CalendarEventItem[];
  syncCalendarEvents: () => Promise<void>;
  syncAnnouncements: () => Promise<void>;
  markAnnouncementSeen: (announcement: AnnouncementItem) => void;
  activeElectionSummary: ElectionSummary | null;
  refreshElectionsSummary: () => Promise<void>;
  yearInReviewVisibility: YearInReviewVisibilitySummary | null;
  selectedYearInReviewYear: number | null;
  setSelectedYearInReviewYear: (year: number | null) => void;
  refreshYearInReviewVisibility: () => Promise<void>;
  pendingHeroImagesCount: number;
  refreshPendingHeroImagesCount: () => Promise<void>;
  pendingKudosCount: number;
  refreshPendingKudosCount: () => Promise<void>;
  fetchFiledPlans: (options?: FetchFiledFlightPlansOptions) => Promise<FlightPlanSummary[]>;
  loadFlightPlanDetail: (idOrIdentifier: string | number) => Promise<FlightPlanDetail>;
  deleteFlightPlan: (idOrIdentifier: string | number) => Promise<void>;
  saveRouteToDcs: (theatre: string, luaContent: string) => Promise<RoutePresetInstallResult>;
  copyDcsRoutePresetsPathToClipboard: () => Promise<string>;
  saveDtcCartridgeDirect: (fileName: string, content: string, subfolder?: string) => Promise<string>;
  saveJf17AirspaceDirect: (fileName: string, content: string) => Promise<string>;
  copyJf17AirspacePathToClipboard: () => Promise<string>;
  openPdfKneeboardViewer: (pdfUrl: string, fileName?: string) => Promise<string>;
  loginModalOpen: boolean;
  setLoginModalOpen: (open: boolean) => void;
  selectedAsset: AssetItem | null;
  setSelectedAsset: (asset: AssetItem | null) => void;
  manualDownloadAsset: AssetItem | null;
  setManualDownloadAsset: (asset: AssetItem | null) => void;
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => void;
  installAsset: (asset: AssetItem) => Promise<void>;
  uninstallAsset: (assetId: string) => Promise<void>;
  verifyAsset: (assetId: string) => Promise<boolean>;
  verifyingAssetId: string | null;
  lastVerifyResults: Record<string, IntegrityCheckResult>;
  repairPrompt: RepairPromptState | null;
  setRepairPrompt: (prompt: RepairPromptState | null) => void;
  updateAllOutdated: () => Promise<void>;
  installAllRequiredForUser: () => Promise<void>;
  outdatedAssets: AssetItem[];
  missingRequiredAssets: AssetItem[];
  canAccessAsset: (asset: AssetItem) => boolean;
  isRequiredForCurrentUser: (asset: AssetItem) => boolean;
  isUpdateAvailable: (asset: AssetItem) => boolean;
  loginWithDiscordOAuth: () => Promise<void>;
  logoutDiscord: () => void;
  releaseChannel: ReleaseChannel;
  /** True when the signed-in Discord account holds the Beta Tester role (or in dev builds). */
  hasBetaAccess: boolean;
  setReleaseChannel: (channel: ReleaseChannel) => void;
  commitChannelSwitchForInstall: (channel: ReleaseChannel) => Promise<void>;
  selectedFlightPlanId: string | number | null;
  setSelectedFlightPlanId: (id: string | number | null) => void;
  efbFlightPlanId: string | number | null;
  setEfbFlightPlanId: (id: string | number | null) => void;
  openFlightPlanInEfb: (id: string | number) => void;
  selectedCalendarEventUid: string | null;
  setSelectedCalendarEventUid: (uid: string | null) => void;
  selectedAnnouncementId: number | null;
  setSelectedAnnouncementId: (id: number | null) => void;
  openNewsComposerRequested: boolean;
  setOpenNewsComposerRequested: (open: boolean) => void;
  openMyHeroSubmissionsRequested: boolean;
  setOpenMyHeroSubmissionsRequested: (open: boolean) => void;
  requestedRosterTab: 'leadership' | 'roster' | 'applicants' | 'kudos_queue' | null;
  setRequestedRosterTab: (
    tab: 'leadership' | 'roster' | 'applicants' | 'kudos_queue' | null
  ) => void;
  requestedTransferTab: 'mine' | 'leadership' | 'council' | null;
  setRequestedTransferTab: (tab: 'mine' | 'leadership' | 'council' | null) => void;
  requestedApplicantId: number | null;
  setRequestedApplicantId: (id: number | null) => void;
  highlightedCertId: number | null;
  setHighlightedCertId: (id: number | null) => void;
  hasConfirmedDcsPath: boolean;
  pathOnboardingOpen: boolean;
  setPathOnboardingOpen: (open: boolean) => void;
  confirmDcsPath: (confirmedPath: string, confirmedWorldPath?: string) => void;
  logs: TelemetryLogEntry[];
  clearLogs: () => void;
  addLog: (
    level: TelemetryLogEntry['level'],
    source: TelemetryLogEntry['source'],
    message: string
  ) => void;
  dcsNicknameInfo: DcsNicknameInfo | null;
  isLoadingNickname: boolean;
  refreshDcsNickname: () => Promise<void>;
  updateDcsNickname: (newNickname: string) => Promise<DcsNicknameInfo>;
  expectedDcsNickname: string;
  isNicknameMatching: boolean;
  installRequiredMods: () => Promise<void>;
  installRequiredLiveries: () => Promise<void>;
  checklistSummary: ChecklistSummary;
  currentAppVersion: string;
  appUpdate: AppUpdateInfo | null;
  devUpdatePreview: AppUpdateInfo | null;
  setDevUpdatePreview: (preview: AppUpdateInfo | null) => void;
  isCheckingAppUpdate: boolean;
  checkForAppUpdateAction: (options?: { force?: boolean }) => Promise<AppUpdateInfo>;
  // S1 & S3 Task Force extensions
  squadronsList: SquadronDetail[];
  taskForceRoster: TaskForceMember[];
  rosterCounts: { total: number; coreCount: number; communityCount: number };
  qualificationsCatalog: QualificationCourse[];
  isLoadingTaskforce: boolean;
  refreshTaskforceData: () => Promise<void>;
  rosterSquadronFilter: string | null;
  setRosterSquadronFilter: (filter: string | null) => void;
  selectedSquadronId: number | null;
  setSelectedSquadronId: (id: number | null) => void;
  openSquadron: (squadronId: number) => void;
  selectedRosterMemberId: number | null;
  setSelectedRosterMemberId: (id: number | null) => void;
  openRosterMember: (memberId: number) => void;
  navigateToRoster: (squadronFilter?: string | null) => void;
  toggleTrackedQualification: (certId: number) => void;
  toggleQualificationCheckpoint: (checkpointKey: string) => void;
  isQualificationTracked: (certId: number) => boolean;
  isUpdateModalOpen: boolean;
  setIsUpdateModalOpen: (open: boolean) => void;
  isBugReportModalOpen: boolean;
  setIsBugReportModalOpen: (open: boolean) => void;
  notifications: AppNotification[];
  unreadNotificationsCount: number;
  addNotification: (
    notification: Omit<AppNotification, 'id' | 'timestamp' | 'read'>,
    options?: { suppressDesktopToast?: boolean }
  ) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  clearNotification: (id: string) => void;
  clearAllNotifications: () => void;
  syncServerNotifications: () => Promise<void>;
  sendTestNotification: () => Promise<void>;
  // S2 Operations: Campaigns
  campaignsList: CampaignItem[];
  selectedCampaignId: number | null;
  setSelectedCampaignId: (id: number | null) => void;
  selectedCampaignMissionId: number | null;
  setSelectedCampaignMissionId: (id: number | null) => void;
  selectedCampaignMissionSection: CampaignMissionModalSection;
  setSelectedCampaignMissionSection: (section: CampaignMissionModalSection) => void;
  openCampaignMissionModal: (
    campaignId: number | null,
    missionId: number,
    section?: CampaignMissionModalSection
  ) => void;
  /** Pending flight plan the Campaign Map should open on next mount (deep link from ATC). */
  mapFocusFlightPlanId: number | null;
  clearMapFocusFlightPlan: () => void;
  openFlightPlanOnMap: (campaignId: number, flightPlanId: number) => void;
  mapFocusMissionId: number | null;
  setMapFocusMissionId: (id: number | null) => void;
  mapFocusCoords: { lat: number; lng: number } | null;
  setMapFocusCoords: (coords: { lat: number; lng: number } | null) => void;
  /** Pending AOR draw request handed from the mission briefing modal to the campaign map. */
  pendingMapAorDraw: MainMapAorDrawRequest | null;
  setPendingMapAorDraw: (req: MainMapAorDrawRequest | null) => void;
  selectedQualificationTarget: string | null;
  setSelectedQualificationTarget: (target: string | null) => void;
  handleDeepLinkUrl: (rawUrl: string) => boolean;
  /** Settings sub-tab requested by another view (consumed by SettingsView on mount). */
  requestedSettingsSubTab: string | null;
  openSettingsSubTab: (subTab: string) => void;
  clearRequestedSettingsSubTab: () => void;
  openSortieInCalendar: (
    sortieId: number,
    returnOverride?: {
      missionId?: number | null;
      missionSection?: CampaignMissionModalSection;
    }
  ) => void;
  calendarReturnContext: CalendarReturnContext | null;
  returnFromCalendarEvent: () => void;
  clearCalendarReturnContext: () => void;
  activeCampaignSubTab: CampaignSubTab;
  setActiveCampaignSubTab: (tab: CampaignSubTab) => void;
  isLoadingCampaigns: boolean;
  refreshCampaigns: () => Promise<void>;
  // S3 Training: Training Maps & Training Missions
  trainingMapsList: TrainingMapItem[];
  selectedTrainingMapId: number | null;
  setSelectedTrainingMapId: (id: number | null) => void;
  trainingMapFocusFlightPlanId: number | null;
  trainingMapFocusCoords: { lat: number; lng: number } | null;
  clearTrainingMapFocusTargets: () => void;
  trainingSortiesList: CalendarEventItem[];
  trainingSortiesPermissions: TrainingSortiesPermissions;
  trainingRsvpOptions: CalendarRsvpOptions | null;
  selectedTrainingSortieId: number | null;
  setSelectedTrainingSortieId: (id: number | null) => void;
  isLoadingTrainingMaps: boolean;
  isLoadingTrainingSorties: boolean;
  refreshTrainingMaps: () => Promise<void>;
  refreshTrainingSorties: () => Promise<void>;
  openTrainingMap: (
    trainingMapId: number,
    options?: {
      flightPlanId?: number | null;
      coords?: { lat: number; lng: number } | null;
    }
  ) => void;
  openTrainingMission: (sortieId: number) => void;
  // S3 Training: Statistical Analysis Centre
  activeStatisticsSubTab: StatisticsSubTab;
  setActiveStatisticsSubTab: (tab: StatisticsSubTab) => void;
  activeLearningZoneSubTab: LearningZoneSubTab;
  setActiveLearningZoneSubTab: (tab: LearningZoneSubTab) => void;
  pendingLessonPlanId: number | null;
  setPendingLessonPlanId: (id: number | null) => void;
  pendingLessonCertFilterId: number | null;
  setPendingLessonCertFilterId: (id: number | null) => void;
  pendingStatisticsPass: { board: GradingBoardType; passId: number } | null;
  clearPendingStatisticsPass: () => void;
  openStatisticsPass: (board: GradingBoardType, passId: number) => void;
  pinnedCampaignId: number | null;
  pinCampaignToHome: (campaignId: number | null) => void;
  homeLayout: HomeLayoutPreferences;
  updateHomeLayout: (widgets: HomeWidgetItem[]) => void;
  resetHomeLayout: () => void;
  isSyncingHomeLayout: boolean;
  isWalkthroughOpen: boolean;
  walkthroughState: WalkthroughState | null;
  startWalkthrough: () => void;
  dismissWalkthrough: () => void;
  completeWalkthrough: () => void;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

interface NavigationHistoryEntry {
  activeTab: NavigationTab;
  selectedCampaignId: number | null;
  activeCampaignSubTab: CampaignSubTab;
  selectedTrainingMapId: number | null;
  activeStatisticsSubTab: StatisticsSubTab;
  rosterSquadronFilter: string | null;
  selectedRosterMemberId: number | null;
  selectedAnnouncementId: number | null;
}

const MAX_NAVIGATION_HISTORY = 50;

const STORAGE_KEYS = {
  SETTINGS: 'gtfo_settings_v2',
  SESSION: 'gtfo_discord_session_v2',
  INSTALLED: 'gtfo_installed_assets_v2',
  INSTALLED_ATC: 'gtfo_installed_atc_v2',
  PORTAL_PROFILE: 'gtfo_member_profile_v5',
  DCS_PATH_CONFIRMED: 'gtfo_dcs_path_confirmed_v1',
  NOTIFICATIONS: 'gtfo_notifications_v1',
  DISMISSED_NOTIFICATIONS: 'gtfo_dismissed_notifications_v1',
  SEEN_ANNOUNCEMENTS: 'gtfo_seen_announcements_v1',
  SEEN_FLIGHT_PLANS: 'gtfo_seen_flight_plans_v1',
  SEEN_CALENDAR_EVENTS: 'gtfo_seen_calendar_events_v1',
  SEEN_SERVER_NOTIFICATIONS: 'gtfo_seen_server_notifications_v1',
  SEEN_ASSET_UPDATES: 'gtfo_seen_asset_updates_v1',
  EFB_FLIGHT_PLAN: 'gtfo_efb_flight_plan_v1',
};

function sanitizeSessionForStorage(session: DiscordUserSession): DiscordUserSession {
  const { accessToken: _stripped, ...rest } = session;
  return rest;
}

const DEFAULT_INSTALLED_ATC: InstalledAtcState = {
  installedDtcIds: {},
  mergedRoutePresets: {},
  installedKneeboardIds: {},
};

/**
 * One-time migration of flight path preferences that used to live in standalone
 * localStorage keys on the Campaign Map, so existing users keep their choices.
 */
function readLegacyMapPreferences(saved: Partial<AppSettings>): Partial<AppSettings> {
  const migrated: Partial<AppSettings> = {};
  try {
    if (!saved.mapRouteTicks) {
      const legacyTicks = localStorage.getItem('gtfo_tick_config');
      if (legacyTicks) {
        const ticks = JSON.parse(legacyTicks);
        if (ticks && ['off', 'time', 'range'].includes(ticks.type) && Number.isFinite(ticks.interval)) {
          migrated.mapRouteTicks = { type: ticks.type, interval: Number(ticks.interval) };
        }
      }
    }
    if (!saved.mapDoghouses) {
      const legacyDoghouse = localStorage.getItem('gtfo_doghouse_config');
      if (legacyDoghouse === 'on' || legacyDoghouse === 'off') {
        migrated.mapDoghouses = legacyDoghouse;
      }
    }
  } catch {
    // ignore storage / parse errors
  }
  return migrated;
}

interface SeenAnnouncementRecord {
  title: string;
  contentHash: string;
  combinedHash: string;
}

interface SeenAnnouncementsSnapshot {
  initialized: boolean;
  items: Record<string, SeenAnnouncementRecord>;
}

function hashStringFnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function buildAnnouncementRecord(
  item: Pick<AnnouncementItem, 'title' | 'content'>
): SeenAnnouncementRecord {
  const normTitle = (item.title || '').trim();
  const normContent = (item.content || '').replace(/\r\n/g, '\n').trim();
  const contentHash = hashStringFnv1a(normContent);
  const combinedHash = hashStringFnv1a(`${normTitle}\0${normContent}`);
  return { title: normTitle, contentHash, combinedHash };
}

function readSeenAnnouncementsSnapshot(): SeenAnnouncementsSnapshot {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.SEEN_ANNOUNCEMENTS);
    if (!raw) return { initialized: false, items: {} };
    const parsed = JSON.parse(raw) as Partial<SeenAnnouncementsSnapshot>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.items &&
      typeof parsed.items === 'object'
    ) {
      return { initialized: Boolean(parsed.initialized), items: parsed.items };
    }
  } catch {
    // ignore malformed storage
  }
  return { initialized: false, items: {} };
}

function writeSeenAnnouncementsSnapshot(snapshot: SeenAnnouncementsSnapshot): void {
  try {
    const entries = Object.entries(snapshot.items);
    const prunedItems =
      entries.length > 100
        ? Object.fromEntries(
            entries.sort((a, b) => Number(b[0]) - Number(a[0])).slice(0, 100)
          )
        : snapshot.items;
    localStorage.setItem(
      STORAGE_KEYS.SEEN_ANNOUNCEMENTS,
      JSON.stringify({ initialized: snapshot.initialized, items: prunedItems })
    );
  } catch {
    // ignore storage quota errors
  }
}

interface SeenFingerprintSnapshot {
  userId?: string;
  initialized: boolean;
  items: Record<string, string>;
}

function readSeenFingerprintSnapshot(
  storageKey: string,
  expectedUserId?: string
): SeenFingerprintSnapshot {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return { userId: expectedUserId, initialized: false, items: {} };
    }
    const parsed = JSON.parse(raw) as Partial<SeenFingerprintSnapshot>;
    if (
      parsed &&
      typeof parsed === 'object' &&
      parsed.items &&
      typeof parsed.items === 'object'
    ) {
      if (expectedUserId && parsed.userId !== expectedUserId) {
        return { userId: expectedUserId, initialized: false, items: {} };
      }
      return {
        userId: parsed.userId,
        initialized: Boolean(parsed.initialized),
        items: parsed.items,
      };
    }
  } catch {
    // ignore malformed storage
  }
  return { userId: expectedUserId, initialized: false, items: {} };
}

function writeSeenFingerprintSnapshot(
  storageKey: string,
  snapshot: SeenFingerprintSnapshot,
  maxEntries = 500,
  keepKeys?: Iterable<string>
): void {
  try {
    const entries = Object.entries(snapshot.items);
    let itemsToStore: Record<string, string> = snapshot.items;

    if (entries.length > maxEntries) {
      const keepSet = new Set(keepKeys ?? []);
      const keptEntries: Array<[string, string]> = [];
      const otherEntries: Array<[string, string]> = [];

      for (const entry of entries) {
        if (keepSet.has(entry[0])) {
          keptEntries.push(entry);
        } else {
          otherEntries.push(entry);
        }
      }

      const limit = Math.max(maxEntries, keptEntries.length);
      const remainingSlots = Math.max(0, limit - keptEntries.length);
      itemsToStore = Object.fromEntries([
        ...keptEntries,
        ...otherEntries.slice(-remainingSlots),
      ]);
    }

    localStorage.setItem(
      storageKey,
      JSON.stringify({
        userId: snapshot.userId,
        initialized: snapshot.initialized,
        items: itemsToStore,
      })
    );
  } catch {
    // ignore storage quota errors
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeTab, setActiveTab] = useState<NavigationTab>('home');
  const [manifest, setManifest] = useState<AssetManifest>(EMPTY_MANIFEST);
  const [isSyncingManifest, setIsSyncingManifest] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [installedAssets, setInstalledAssets] = useState<Record<string, InstalledAssetRecord>>({});
  const [hasCompletedAssetScan, setHasCompletedAssetScan] = useState(false);
  const [activeDownloads, setActiveDownloads] = useState<Record<string, DownloadProgressEvent>>({});
  const [installBatch, setInstallBatch] = useState<InstallBatchState | null>(null);
  const installQueueRef = useRef<Array<{ asset: AssetItem; resolve: () => void }>>([]);
  const isProcessingInstallQueueRef = useRef(false);
  const activeOrQueuedAssetIdsRef = useRef<Set<string>>(new Set());
  const installRunnerRef = useRef<(asset: AssetItem) => Promise<void>>(async () => {});
  const [dcsEnv, setDcsEnv] = useState<DcsEnvironmentInfo | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);
  const [selectedAsset, setSelectedAsset] = useState<AssetItem | null>(null);
  const [manualDownloadAsset, setManualDownloadAsset] = useState<AssetItem | null>(null);
  const [selectedFlightPlanId, setSelectedFlightPlanId] = useState<string | number | null>(null);
  const [efbFlightPlanId, setEfbFlightPlanIdState] = useState<string | number | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.EFB_FLIGHT_PLAN)?.trim();
      if (!raw) return null;
      return /^\d+$/.test(raw) ? Number(raw) : raw;
    } catch {
      return null;
    }
  });
  const setEfbFlightPlanId = useCallback((id: string | number | null) => {
    setEfbFlightPlanIdState(id);
    try {
      if (id === null || id === undefined || String(id).trim() === '') {
        localStorage.removeItem(STORAGE_KEYS.EFB_FLIGHT_PLAN);
      } else {
        localStorage.setItem(STORAGE_KEYS.EFB_FLIGHT_PLAN, String(id).trim());
      }
    } catch {
      // ignore storage errors
    }
  }, []);
  const openFlightPlanInEfb = useCallback(
    (id: string | number) => {
      setEfbFlightPlanId(id);
      setActiveTab('efb');
    },
    [setEfbFlightPlanId]
  );
  const [selectedCalendarEventUid, setSelectedCalendarEventUid] = useState<string | null>(null);
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<number | null>(null);
  const [openNewsComposerRequested, setOpenNewsComposerRequested] = useState(false);
  const [openMyHeroSubmissionsRequested, setOpenMyHeroSubmissionsRequested] = useState(false);
  const [requestedRosterTab, setRequestedRosterTab] = useState<
    'leadership' | 'roster' | 'applicants' | 'kudos_queue' | null
  >(null);
  const [requestedTransferTab, setRequestedTransferTab] = useState<
    'mine' | 'leadership' | 'council' | null
  >(null);
  const [requestedApplicantId, setRequestedApplicantId] = useState<number | null>(null);
  const [highlightedCertId, setHighlightedCertId] = useState<number | null>(null);
  const [logs, setLogs] = useState<TelemetryLogEntry[]>([]);
  const [isPortalLive, setIsPortalLive] = useState(false);
  const [atcPackages, setAtcPackages] = useState<AtcFlightPlanPackage[]>([]);
  const [verifyingAssetId, setVerifyingAssetId] = useState<string | null>(null);
  const [lastVerifyResults, setLastVerifyResults] = useState<Record<string, IntegrityCheckResult>>(
    {}
  );
  const [repairPrompt, setRepairPrompt] = useState<RepairPromptState | null>(null);

  // Flight Plans State
  const [memberFlightPlans, setMemberFlightPlans] = useState<FlightPlanSummary[]>([]);
  const [memberFlightPlansMeta, setMemberFlightPlansMeta] = useState({
    total: 0,
    missions_count: 0,
    authored_count: 0,
    private_count: 0,
  });
  const [activeSortie, setActiveSortie] = useState<ActiveSortie | null>(null);
  const [activeSortieFlightPlans, setActiveSortieFlightPlans] = useState<FlightPlanSummary[]>([]);
  const [filedFlightPlans, setFiledFlightPlans] = useState<FlightPlanSummary[]>([]);
  const [isLoadingFlightPlans, setIsLoadingFlightPlans] = useState(false);
  const [upcomingCalendarEvents, setUpcomingCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [activeElectionSummary, setActiveElectionSummary] = useState<ElectionSummary | null>(null);
  const [yearInReviewVisibility, setYearInReviewVisibility] =
    useState<YearInReviewVisibilitySummary | null>(null);
  const [selectedYearInReviewYear, setSelectedYearInReviewYear] = useState<number | null>(null);
  const [pendingHeroImagesCount, setPendingHeroImagesCount] = useState(0);
  const [pendingKudosCount, setPendingKudosCount] = useState(0);

  // S1 & S3 Task Force State
  const [squadronsList, setSquadronsList] = useState<SquadronDetail[]>([]);
  const [taskForceRoster, setTaskForceRoster] = useState<TaskForceMember[]>([]);
  const [rosterCounts, setRosterCounts] = useState({ total: 0, coreCount: 0, communityCount: 0 });
  const [qualificationsCatalog, setQualificationsCatalog] = useState<QualificationCourse[]>([]);
  const [isLoadingTaskforce, setIsLoadingTaskforce] = useState(false);
  const [rosterSquadronFilter, setRosterSquadronFilter] = useState<string | null>(null);
  const [selectedSquadronId, setSelectedSquadronId] = useState<number | null>(null);
  const [selectedRosterMemberId, setSelectedRosterMemberId] = useState<number | null>(null);

  // S2 Operations: Campaigns State
  const [campaignsList, setCampaignsList] = useState<CampaignItem[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);
  const [selectedCampaignMissionId, setSelectedCampaignMissionId] = useState<number | null>(null);
  const [selectedCampaignMissionSection, setSelectedCampaignMissionSection] =
    useState<CampaignMissionModalSection>('overview');
  const [activeCampaignSubTab, setActiveCampaignSubTab] = useState<CampaignSubTab>('overview');
  const [pendingMapAorDraw, setPendingMapAorDraw] = useState<MainMapAorDrawRequest | null>(null);
  const [calendarReturnContext, setCalendarReturnContext] =
    useState<CalendarReturnContext | null>(null);
  const [isLoadingCampaigns, setIsLoadingCampaigns] = useState(false);

  // S3 Training: Training Maps & Training Missions State
  const [trainingMapsList, setTrainingMapsList] = useState<TrainingMapItem[]>([]);
  const [selectedTrainingMapId, setSelectedTrainingMapId] = useState<number | null>(null);
  const [trainingMapFocusFlightPlanId, setTrainingMapFocusFlightPlanId] = useState<number | null>(null);
  const [trainingMapFocusCoords, setTrainingMapFocusCoords] = useState<{
    lat: number;
    lng: number;
  } | null>(null);
  const [trainingSortiesList, setTrainingSortiesList] = useState<CalendarEventItem[]>([]);
  const [trainingSortiesPermissions, setTrainingSortiesPermissions] =
    useState<TrainingSortiesPermissions>({ can_create: false, can_rsvp: false });
  const [trainingRsvpOptions, setTrainingRsvpOptions] = useState<CalendarRsvpOptions | null>(null);
  const [selectedTrainingSortieId, setSelectedTrainingSortieId] = useState<number | null>(null);
  const [isLoadingTrainingMaps, setIsLoadingTrainingMaps] = useState(false);
  const [isLoadingTrainingSorties, setIsLoadingTrainingSorties] = useState(false);

  // S3 Training: Statistical Analysis Centre State
  const [activeStatisticsSubTab, setActiveStatisticsSubTab] =
    useState<StatisticsSubTab>('overview');
  const [activeLearningZoneSubTab, setActiveLearningZoneSubTab] =
    useState<LearningZoneSubTab>('all');
  const [pendingLessonPlanId, setPendingLessonPlanId] = useState<number | null>(null);
  const [pendingLessonCertFilterId, setPendingLessonCertFilterId] = useState<number | null>(null);
  const [pendingStatisticsPass, setPendingStatisticsPass] = useState<{
    board: GradingBoardType;
    passId: number;
  } | null>(null);

  const clearPendingStatisticsPass = useCallback(() => {
    setPendingStatisticsPass(null);
  }, []);

  const openStatisticsPass = useCallback((board: GradingBoardType, passId: number) => {
    setActiveStatisticsSubTab(board === 'lso' ? 'lso_board' : 'rso_board');
    setPendingStatisticsPass({ board, passId });
    setActiveTab('statistics');
  }, []);

  const clearTrainingMapFocusTargets = useCallback(() => {
    setTrainingMapFocusFlightPlanId(null);
    setTrainingMapFocusCoords(null);
  }, []);

  const openTrainingMap = useCallback(
    (
      trainingMapId: number,
      options?: {
        flightPlanId?: number | null;
        coords?: { lat: number; lng: number } | null;
      }
    ) => {
      setSelectedTrainingMapId(trainingMapId);
      setTrainingMapFocusFlightPlanId(options?.flightPlanId ?? null);
      setTrainingMapFocusCoords(options?.coords ?? null);
      setActiveTab('training_maps');
    },
    []
  );

  const openTrainingMission = useCallback((sortieId: number) => {
    setSelectedTrainingSortieId(sortieId);
    setActiveTab('training_missions');
  }, []);

  const openCampaignMissionModal = useCallback(
    (
      campaignId: number | null,
      missionId: number,
      section: CampaignMissionModalSection = 'overview'
    ) => {
      if (campaignId !== null && campaignId > 0) {
        setSelectedCampaignId(campaignId);
      }
      setCalendarReturnContext(null);
      setActiveTab('campaigns');
      setActiveCampaignSubTab('missions');
      setSelectedCampaignMissionSection(section);
      setSelectedCampaignMissionId(missionId);
    },
    []
  );

  const [mapFocusFlightPlanId, setMapFocusFlightPlanId] = useState<number | null>(null);
  const [mapFocusMissionId, setMapFocusMissionId] = useState<number | null>(null);
  const [mapFocusCoords, setMapFocusCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedQualificationTarget, setSelectedQualificationTarget] = useState<string | null>(null);
  const lastDeepLinkRef = useRef<{ url: string; ts: number }>({ url: '', ts: 0 });

  const clearMapFocusFlightPlan = useCallback(() => {
    setMapFocusFlightPlanId(null);
  }, []);

  const openFlightPlanOnMap = useCallback(
    (campaignId: number, flightPlanId: number) => {
      const isTrainingMapTarget =
        trainingMapsList.some((m) => m.id === campaignId) &&
        !campaignsList.some((c) => c.id === campaignId);

      if (isTrainingMapTarget) {
        openTrainingMap(campaignId, { flightPlanId });
        return;
      }

      setSelectedCampaignId(campaignId);
      setSelectedCampaignMissionId(null);
      setCalendarReturnContext(null);
      setMapFocusMissionId(null);
      setMapFocusCoords(null);
      setMapFocusFlightPlanId(flightPlanId);
      setActiveCampaignSubTab('map');
      setActiveTab('campaigns');
    },
    [campaignsList, openTrainingMap, trainingMapsList]
  );

  const [requestedSettingsSubTab, setRequestedSettingsSubTab] = useState<string | null>(null);

  const openSettingsSubTab = useCallback((subTab: string) => {
    setRequestedSettingsSubTab(subTab);
    setActiveTab('settings');
  }, []);

  const clearRequestedSettingsSubTab = useCallback(() => {
    setRequestedSettingsSubTab(null);
  }, []);

  const openSortieInCalendar = useCallback(
    (
      sortieId: number,
      returnOverride?: {
        missionId?: number | null;
        missionSection?: CampaignMissionModalSection;
      }
    ) => {
      setCalendarReturnContext({
        tab: activeTab,
        campaignId: selectedCampaignId,
        campaignSubTab: activeCampaignSubTab,
        missionId:
          returnOverride?.missionId !== undefined
            ? returnOverride.missionId
            : selectedCampaignMissionId,
        missionSection:
          returnOverride?.missionSection ?? selectedCampaignMissionSection,
      });
      setSelectedCalendarEventUid(`campaign-${sortieId}`);
      setActiveTab('calendar');
    },
    [
      activeCampaignSubTab,
      activeTab,
      selectedCampaignId,
      selectedCampaignMissionId,
      selectedCampaignMissionSection,
    ]
  );

  const clearCalendarReturnContext = useCallback(() => {
    setCalendarReturnContext(null);
  }, []);

  const returnFromCalendarEvent = useCallback(() => {
    const ctx = calendarReturnContext;
    if (!ctx) return;
    if (ctx.campaignId !== null) {
      setSelectedCampaignId(ctx.campaignId);
    }
    setActiveCampaignSubTab(ctx.campaignSubTab);
    setSelectedCampaignMissionSection(ctx.missionSection);
    setSelectedCampaignMissionId(ctx.missionId);
    setCalendarReturnContext(null);
    setActiveTab(ctx.tab);
  }, [calendarReturnContext]);

  useEffect(() => {
    if (activeTab !== 'calendar') {
      setCalendarReturnContext(null);
    }
  }, [activeTab]);

  const navigateToRoster = useCallback((squadronFilter?: string | null) => {
    setSelectedRosterMemberId(null);
    if (squadronFilter !== undefined) {
      setRosterSquadronFilter(squadronFilter);
    }
    setActiveTab('roster');
  }, []);

  const openRosterMember = useCallback((memberId: number) => {
    setSelectedRosterMemberId(memberId);
    setActiveTab('roster');
  }, []);

  const openSquadron = useCallback((squadronId: number) => {
    setSelectedSquadronId(squadronId);
    setActiveTab('squadrons');
  }, []);

  const navHistoryRef = useRef<{ entries: NavigationHistoryEntry[]; index: number }>({
    entries: [
      {
        activeTab: 'home',
        selectedCampaignId: null,
        activeCampaignSubTab: 'overview',
        selectedTrainingMapId: null,
        activeStatisticsSubTab: 'overview',
        rosterSquadronFilter: null,
        selectedRosterMemberId: null,
        selectedAnnouncementId: null,
      },
    ],
    index: 0,
  });
  const isRestoringHistoryRef = useRef(false);
  const [navHistoryState, setNavHistoryState] = useState({
    canGoBack: false,
    canGoForward: false,
  });

  useEffect(() => {
    if (isRestoringHistoryRef.current) {
      isRestoringHistoryRef.current = false;
      return;
    }

    const next: NavigationHistoryEntry = {
      activeTab,
      selectedCampaignId: activeTab === 'campaigns' ? selectedCampaignId : null,
      activeCampaignSubTab: activeTab === 'campaigns' ? activeCampaignSubTab : 'overview',
      selectedTrainingMapId: activeTab === 'training_maps' ? selectedTrainingMapId : null,
      activeStatisticsSubTab: activeTab === 'statistics' ? activeStatisticsSubTab : 'overview',
      rosterSquadronFilter: activeTab === 'roster' ? rosterSquadronFilter : null,
      selectedRosterMemberId: activeTab === 'roster' ? selectedRosterMemberId : null,
      selectedAnnouncementId: activeTab === 'news' ? selectedAnnouncementId : null,
    };

    const { entries, index } = navHistoryRef.current;
    const prev = entries[index];

    if (
      prev &&
      prev.activeTab === next.activeTab &&
      prev.selectedCampaignId === next.selectedCampaignId &&
      prev.activeCampaignSubTab === next.activeCampaignSubTab &&
      prev.selectedTrainingMapId === next.selectedTrainingMapId &&
      prev.activeStatisticsSubTab === next.activeStatisticsSubTab &&
      prev.rosterSquadronFilter === next.rosterSquadronFilter &&
      prev.selectedRosterMemberId === next.selectedRosterMemberId &&
      prev.selectedAnnouncementId === next.selectedAnnouncementId
    ) {
      return;
    }

    // Update current entry in-place when hydrating an initial default ID on the same tab
    if (
      prev &&
      prev.activeTab === next.activeTab &&
      ((prev.activeTab === 'campaigns' &&
        prev.selectedCampaignId === null &&
        next.selectedCampaignId !== null &&
        prev.activeCampaignSubTab === next.activeCampaignSubTab) ||
        (prev.activeTab === 'training_maps' &&
          prev.selectedTrainingMapId === null &&
          next.selectedTrainingMapId !== null))
    ) {
      const updated = [...entries];
      updated[index] = next;
      navHistoryRef.current = { entries: updated, index };
      return;
    }

    const truncated = entries.slice(0, index + 1);
    truncated.push(next);
    const trimmed =
      truncated.length > MAX_NAVIGATION_HISTORY
        ? truncated.slice(truncated.length - MAX_NAVIGATION_HISTORY)
        : truncated;
    const nextIndex = trimmed.length - 1;

    navHistoryRef.current = { entries: trimmed, index: nextIndex };
    setNavHistoryState({
      canGoBack: nextIndex > 0,
      canGoForward: false,
    });
  }, [
    activeTab,
    selectedCampaignId,
    activeCampaignSubTab,
    selectedTrainingMapId,
    activeStatisticsSubTab,
    rosterSquadronFilter,
    selectedRosterMemberId,
    selectedAnnouncementId,
  ]);

  const applyHistoryEntry = useCallback((entry: NavigationHistoryEntry) => {
    isRestoringHistoryRef.current = true;
    setSelectedCampaignMissionId(null);
    setSelectedAsset(null);
    if (entry.activeTab === 'campaigns') {
      if (entry.selectedCampaignId !== null) {
        setSelectedCampaignId(entry.selectedCampaignId);
      }
      setActiveCampaignSubTab(entry.activeCampaignSubTab);
    } else if (entry.activeTab === 'training_maps') {
      if (entry.selectedTrainingMapId !== null) {
        setSelectedTrainingMapId(entry.selectedTrainingMapId);
      }
    } else if (entry.activeTab === 'statistics') {
      setActiveStatisticsSubTab(entry.activeStatisticsSubTab);
    } else if (entry.activeTab === 'roster') {
      setRosterSquadronFilter(entry.rosterSquadronFilter);
      setSelectedRosterMemberId(entry.selectedRosterMemberId);
    } else if (entry.activeTab === 'news') {
      setSelectedAnnouncementId(entry.selectedAnnouncementId);
    }
    if (entry.activeTab !== 'news') {
      setSelectedAnnouncementId(null);
    }
    if (entry.activeTab !== 'roster') {
      setSelectedRosterMemberId(null);
    }
    setActiveTab(entry.activeTab);
  }, []);

  const goBack = useCallback(() => {
    const { entries, index } = navHistoryRef.current;
    if (index <= 0) return;
    const nextIndex = index - 1;
    const entry = entries[nextIndex];
    if (!entry) return;
    navHistoryRef.current = { entries, index: nextIndex };
    setNavHistoryState({
      canGoBack: nextIndex > 0,
      canGoForward: nextIndex < entries.length - 1,
    });
    applyHistoryEntry(entry);
  }, [applyHistoryEntry]);

  const goForward = useCallback(() => {
    const { entries, index } = navHistoryRef.current;
    if (index >= entries.length - 1) return;
    const nextIndex = index + 1;
    const entry = entries[nextIndex];
    if (!entry) return;
    navHistoryRef.current = { entries, index: nextIndex };
    setNavHistoryState({
      canGoBack: nextIndex > 0,
      canGoForward: nextIndex < entries.length - 1,
    });
    applyHistoryEntry(entry);
  }, [applyHistoryEntry]);

  const [installedAtc, setInstalledAtc] = useState<InstalledAtcState>(() => {
    const raw = localStorage.getItem(STORAGE_KEYS.INSTALLED_ATC);
    if (raw) {
      try {
        return { ...DEFAULT_INSTALLED_ATC, ...JSON.parse(raw) };
      } catch {
        return DEFAULT_INSTALLED_ATC;
      }
    }
    return DEFAULT_INSTALLED_ATC;
  });

  const [settings, setSettings] = useState<AppSettings>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    let parsed: Partial<AppSettings> = {};
    if (saved) {
      try {
        parsed = JSON.parse(saved);
      } catch {
        parsed = {};
      }
    }
    return {
      ...DEFAULT_SETTINGS,
      ...readLegacyMapPreferences(parsed),
      ...parsed,
      ...(import.meta.env.DEV && import.meta.env.VITE_PORTAL_BASE_URL
        ? { memberPortalApiUrl: STATIC_CONFIG.portalBaseUrl }
        : {}),
    };
  });

  const [hasConfirmedDcsPath, setHasConfirmedDcsPath] = useState<boolean>(() => {
    const cached = localStorage.getItem(STORAGE_KEYS.DCS_PATH_CONFIRMED);
    if (cached === 'true') return true;
    const saved = localStorage.getItem(STORAGE_KEYS.SETTINGS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed.hasConfirmedDcsPath) return true;
      } catch {
        // ignore
      }
    }
    return false;
  });

  const [pathOnboardingOpen, setPathOnboardingOpen] = useState(false);

  const [userSession, setUserSession] = useState<DiscordUserSession | null>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.SESSION);
    if (saved) {
      try {
        return JSON.parse(saved) as DiscordUserSession;
      } catch {
        return null;
      }
    }
    return null;
  });

  const [homeLayout, setHomeLayout] = useState<HomeLayoutPreferences>(() => {
    return loadCachedHomeLayout(userSession?.id) || buildDefaultHomeLayout();
  });
  const [isSyncingHomeLayout, setIsSyncingHomeLayout] = useState(false);

  const [isWalkthroughOpen, setIsWalkthroughOpen] = useState(false);
  const [walkthroughState, setWalkthroughState] = useState<WalkthroughState | null>(() => {
    return loadCachedWalkthroughState(userSession?.id);
  });
  const [walkthroughRemoteCheckedForId, setWalkthroughRemoteCheckedForId] = useState<string | null>(
    null
  );
  const autoTriggeredWalkthroughForIdRef = useRef<string | null>(null);

  const baseDiscordTier: UserTier = useMemo(() => {
    if (!userSession || !userSession.isGuildMember) return 'guest';
    if (userSession.roleIds.includes(STATIC_CONFIG.coreRoleId)) {
      return 'core';
    }
    if (userSession.roleIds.includes(STATIC_CONFIG.communityRoleId)) {
      return 'community';
    }
    return 'guest';
  }, [userSession]);

  const [memberProfile, setMemberProfile] = useState<MemberPortalProfile>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.PORTAL_PROFILE);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as MemberPortalProfile;
        if (parsed && typeof parsed.grade === 'string' && parsed.gradeTitle) {
          return parsed;
        }
      } catch {
        // Ignore parse error
      }
    }
    return buildFallbackMemberProfile(
      userSession,
      baseDiscordTier === 'guest' ? 'core' : baseDiscordTier
    );
  });

  const [devPermissionOverrides, setDevPermissionOverridesState] =
    useState<DevPermissionOverrides>(() =>
      import.meta.env.DEV ? loadDevPermissionOverrides() : DEFAULT_DEV_PERMISSION_OVERRIDES
    );
  const [liveMapPermissions, setLiveMapPermissions] = useState<CampaignMapPermissions | null>(null);

  const isLiveSuperAdmin = Boolean(memberProfile?.permissions?.is_super_admin);
  const canUsePermissionPreview = import.meta.env.DEV || isLiveSuperAdmin;

  const setDevPermissionOverrides = useCallback(
    (next: DevPermissionOverrides) => {
      if (!import.meta.env.DEV && !isLiveSuperAdmin) return;
      setDevPermissionOverridesState(next);
      if (import.meta.env.DEV) {
        saveDevPermissionOverrides(next);
      }
    },
    [isLiveSuperAdmin]
  );

  const resetDevPermissionOverrides = useCallback(() => {
    if (!import.meta.env.DEV && !isLiveSuperAdmin) return;
    setDevPermissionOverridesState(DEFAULT_DEV_PERMISSION_OVERRIDES);
    if (import.meta.env.DEV) {
      saveDevPermissionOverrides(DEFAULT_DEV_PERMISSION_OVERRIDES);
    }
  }, [isLiveSuperAdmin]);

  useEffect(() => {
    if (!import.meta.env.DEV && !isLiveSuperAdmin && devPermissionOverrides.enabled) {
      setDevPermissionOverridesState(DEFAULT_DEV_PERMISSION_OVERRIDES);
    }
  }, [devPermissionOverrides.enabled, isLiveSuperAdmin]);

  const liveEffectiveTier: UserTier = useMemo(() => {
    if (!userSession || !userSession.isGuildMember || baseDiscordTier === 'guest') {
      return 'guest';
    }
    if (memberProfile?.rosterTier === 'CORE') {
      return 'core';
    }
    if (memberProfile?.rosterTier === 'Community') {
      return 'community';
    }
    return baseDiscordTier;
  }, [baseDiscordTier, memberProfile?.rosterTier, userSession]);

  const effectiveTier: UserTier = useMemo(() => {
    if (
      canUsePermissionPreview &&
      devPermissionOverrides.enabled &&
      devPermissionOverrides.tierOverride !== 'default'
    ) {
      return devPermissionOverrides.tierOverride;
    }
    return liveEffectiveTier;
  }, [canUsePermissionPreview, devPermissionOverrides, liveEffectiveTier]);

  const permissions: CompanionPermissions = useMemo(() => {
    const base = normalizeCompanionPermissions(memberProfile.permissions, effectiveTier, {
      isCouncil: Boolean(memberProfile.isCouncilMember),
      isSquadronLeader: Boolean(memberProfile.isSquadronLeader),
      isSpecialist: Boolean(memberProfile.isSpecialist),
    });

    if (!canUsePermissionPreview || !devPermissionOverrides.enabled) {
      return base;
    }

    if (devPermissionOverrides.impersonatedPermissions) {
      return normalizeCompanionPermissions(
        devPermissionOverrides.impersonatedPermissions,
        effectiveTier,
        {
          isCouncil: Boolean(devPermissionOverrides.impersonatedPermissions.is_council),
          isSquadronLeader: Boolean(devPermissionOverrides.impersonatedPermissions.is_squadron_leader),
          isSpecialist: Boolean(devPermissionOverrides.impersonatedPermissions.is_specialist),
        }
      );
    }

    const next: CompanionPermissions = {
      ...base,
      views: { ...base.views },
      crud: {
        announcements: { ...base.crud.announcements },
        elections: { ...base.crud.elections },
        training_sorties: { ...base.crud.training_sorties },
        calendar: { ...base.crud.calendar },
        flight_plans: { ...base.crud.flight_plans },
        campaign_map: { ...base.crud.campaign_map },
        statistics: { ...base.crud.statistics },
        roster: { ...base.crud.roster },
        hero_images: { ...base.crud.hero_images },
        awards: { ...base.crud.awards },
        qualifications: base.crud.qualifications
          ? { ...base.crud.qualifications }
          : {
              can_create: Boolean(base.is_super_admin || base.is_council || base.is_squadron_leader),
              can_update: Boolean(base.is_super_admin || base.is_council || base.is_squadron_leader),
              can_delete: Boolean(base.is_super_admin || base.is_council || base.is_squadron_leader),
              can_manage: Boolean(base.is_super_admin || base.is_council || base.is_squadron_leader),
            },
        missions: base.crud.missions
          ? { ...base.crud.missions }
          : {
              can_create: Boolean(base.is_super_admin || base.is_council),
              can_update: Boolean(base.is_super_admin || base.is_council),
              can_delete: Boolean(base.is_super_admin || base.is_council),
              can_manage: Boolean(base.is_super_admin || base.is_council),
            },
        airbase_procedures: base.crud.airbase_procedures
          ? { ...base.crud.airbase_procedures }
          : {
              can_view: Boolean(base.is_super_admin || base.is_council),
              can_create: Boolean(base.is_super_admin || base.is_council),
              can_update: Boolean(base.is_super_admin || base.is_council),
              can_delete: Boolean(base.is_super_admin || base.is_council),
              can_manage: Boolean(base.is_super_admin || base.is_council),
            },
        intel_reports: base.crud.intel_reports
          ? { ...base.crud.intel_reports }
          : {
              can_create: Boolean(base.is_super_admin || base.is_council || base.is_core),
              can_manage_any: Boolean(base.is_super_admin || base.is_council),
            },
        super_admin: base.crud.super_admin
          ? { ...base.crud.super_admin }
          : {
              can_manage_campaign_assets: Boolean(base.is_super_admin),
              can_manage_airframes: Boolean(base.is_super_admin),
              can_manage_ranks: Boolean(base.is_super_admin),
              can_manage_roles: Boolean(base.is_super_admin),
              can_manage_discord_sync: Boolean(base.is_super_admin),
            },
        transfer_requests: base.crud.transfer_requests
          ? { ...base.crud.transfer_requests }
          : {
              can_submit: false,
              can_approve_departing: false,
              can_approve_incoming: false,
              can_process: false,
              can_reject: false,
              can_view_queue: false,
              can_view_all: false,
            },
        member_notes: base.crud.member_notes
          ? { ...base.crud.member_notes }
          : {
              can_view_admin_notes: false,
              can_view_leadership_notes: false,
              can_view_instructor_notes: false,
              can_create_admin_note: false,
              can_create_leadership_note: false,
              can_create_instructor_note: false,
              can_nominate_kudos: true,
              can_create_direct_kudos: false,
              can_review_kudos_queue: false,
              can_veto: false,
              can_restore: false,
              can_view_audit: false,
            },
      },
    };

    if (devPermissionOverrides.tierOverride !== 'default') {
      const isOverrideCore = devPermissionOverrides.tierOverride === 'core';
      next.is_core = isOverrideCore;
      next.views.core_assets = isOverrideCore;
      if (devPermissionOverrides.tierOverride === 'guest') {
        next.crud.hero_images.can_submit = false;
        next.crud.transfer_requests.can_submit = false;
      }
    }

    const mp = devPermissionOverrides.mapPermissions || {};
    if (typeof mp.isSuperAdmin === 'boolean') {
      next.is_super_admin = mp.isSuperAdmin;
    }
    if (typeof mp.isCouncil === 'boolean') {
      next.is_council = mp.isCouncil;
      next.is_strict_council = mp.isCouncil;
    }
    if (typeof devPermissionOverrides.isSquadronLeader === 'boolean') {
      next.is_squadron_leader = devPermissionOverrides.isSquadronLeader;
    }
    if (typeof mp.canViewMap === 'boolean') next.views.campaign_map = mp.canViewMap;
    if (typeof mp.canCreateFlightPlan === 'boolean') next.crud.flight_plans.can_create = mp.canCreateFlightPlan;
    if (typeof mp.canManageFlightPlans === 'boolean') next.crud.flight_plans.can_manage_any = mp.canManageFlightPlans;
    if (typeof mp.canManageBothCoalitions === 'boolean') next.crud.flight_plans.can_manage_both_coalitions = mp.canManageBothCoalitions;
    if (typeof mp.canManageThreats === 'boolean') next.crud.campaign_map.can_manage_threats = mp.canManageThreats;
    if (typeof mp.canManageSupportAssets === 'boolean') next.crud.campaign_map.can_manage_support_assets = mp.canManageSupportAssets;
    if (typeof mp.canCreateTacticalMarkings === 'boolean') next.crud.campaign_map.can_create_tactical_markings = mp.canCreateTacticalMarkings;
    if (typeof mp.canManageCampaignTacticalMarkings === 'boolean') next.crud.campaign_map.can_manage_campaign_tactical_markings = mp.canManageCampaignTacticalMarkings;
    if (typeof mp.canManageMissionTacticalMarkings === 'boolean') next.crud.campaign_map.can_manage_mission_tactical_markings = mp.canManageMissionTacticalMarkings;
    if (typeof mp.canManageSortieTacticalMarkings === 'boolean') next.crud.campaign_map.can_manage_sortie_tactical_markings = mp.canManageSortieTacticalMarkings;
    if (typeof mp.canManageSharedTacticalMarkings === 'boolean') next.crud.campaign_map.can_manage_shared_tactical_markings = mp.canManageSharedTacticalMarkings;
    if (typeof mp.canViewIsr === 'boolean') next.crud.campaign_map.can_view_isr = mp.canViewIsr;
    if (typeof mp.canRequestIsr === 'boolean') next.crud.campaign_map.can_request_isr = mp.canRequestIsr;
    if (typeof mp.canMarkupIsr === 'boolean') next.crud.campaign_map.can_markup_isr = mp.canMarkupIsr;
    if (typeof mp.canManageIsr === 'boolean') next.crud.campaign_map.can_manage_isr = mp.canManageIsr;
    if (typeof mp.canEditMissionAor === 'boolean') next.crud.campaign_map.can_edit_mission_aor = mp.canEditMissionAor;
    if (typeof mp.canManageProcedures === 'boolean') {
      next.crud.campaign_map.can_manage_procedures = mp.canManageProcedures;
      next.views.airbase_operations = mp.canManageProcedures;
      next.crud.airbase_procedures = {
        can_view: mp.canManageProcedures,
        can_create: mp.canManageProcedures,
        can_update: mp.canManageProcedures,
        can_delete: mp.canManageProcedures,
        can_manage: mp.canManageProcedures,
      };
    }

    const tp = devPermissionOverrides.trainingPermissions || {};
    if (typeof tp.canCreateTrainingSortie === 'boolean') next.crud.training_sorties.can_create = tp.canCreateTrainingSortie;
    if (typeof tp.canEditTrainingSortie === 'boolean') next.crud.training_sorties.can_edit = tp.canEditTrainingSortie;
    if (typeof tp.canDeleteTrainingSortie === 'boolean') next.crud.training_sorties.can_delete = tp.canDeleteTrainingSortie;
    if (typeof tp.canCompleteTrainingSortie === 'boolean') next.crud.training_sorties.can_complete = tp.canCompleteTrainingSortie;
    if (typeof tp.canCompleteCampaignSortie === 'boolean') next.crud.calendar.can_complete_campaign_sortie = tp.canCompleteCampaignSortie;
    if (typeof tp.canManageSortieCallsigns === 'boolean') {
      next.crud.training_sorties.can_manage_callsigns = tp.canManageSortieCallsigns;
      next.crud.calendar.can_manage_callsigns = tp.canManageSortieCallsigns;
    }
    if (typeof tp.canInvalidateLsoPass === 'boolean') next.crud.statistics.can_manage_lso = tp.canInvalidateLsoPass;
    if (typeof tp.canInvalidateRsoPass === 'boolean') next.crud.statistics.can_manage_rso = tp.canInvalidateRsoPass;

    if (mp.isCouncil === false && mp.isSuperAdmin === false) {
      next.crud.roster = {
        can_manage_member: false,
        can_update_user: false,
        can_assign_squadron: false,
        can_dismiss_squadron: false,
        can_override_squadron_qualification: false,
        can_view_applicants: false,
        can_process_applicants: false,
      };
      next.views.hero_images = false;
      next.views.squadron_manage = false;
      next.views.admin_squadrons = false;
      next.crud.squadrons = {
        can_view_management: false,
        can_manage_leadership: false,
        can_manage_admin: false,
        can_assign_all_positions: false,
        can_manage_roster_membership: false,
        managed_squadron_ids: [],
      };
      next.crud.hero_images = {
        ...next.crud.hero_images,
        can_manage: false,
        can_approve: false,
        can_update: false,
        can_delete: false,
      };
      next.views.awards_manage = false;
      next.views.airbase_operations = false;
      next.crud.airbase_procedures = {
        can_view: false,
        can_create: false,
        can_update: false,
        can_delete: false,
        can_manage: false,
      };
      next.views.admin_campaign_assets = false;
      next.views.admin_airframes = false;
      next.views.admin_ranks = false;
      next.views.admin_rack_badges = false;
      next.views.admin_dcs_servers = false;
      next.views.admin_notification_templates = false;
      next.views.admin_companion_assets = false;
      next.views.admin_squadrons = false;
      next.views.admin_adoption = false;
      next.views.admin_roles = false;
      next.views.admin_discord_sync = false;
      next.views.admin_year_in_review = false;
      next.crud.awards = {
        can_view: false,
        can_create: false,
        can_update: false,
        can_delete: false,
        can_reorder: false,
        can_manage: false,
      };
      const isSqLeaderOverride = Boolean(next.is_squadron_leader);
      const isSpecialistOverride = devPermissionOverrides.presetId === 'specialist';
      next.is_specialist = isSpecialistOverride;
      next.views.instructor_zone = isSqLeaderOverride || isSpecialistOverride;
      next.views.squadron_manage = isSqLeaderOverride;
      next.crud.squadrons = {
        can_view_management: isSqLeaderOverride,
        can_manage_leadership: isSqLeaderOverride,
        can_manage_admin: false,
        can_assign_all_positions: false,
        can_manage_roster_membership: false,
        managed_squadron_ids: next.crud.squadrons?.managed_squadron_ids ?? [],
      };
      next.crud.announcements = {
        ...next.crud.announcements,
        canViewDrafts: false,
        canCreate: false,
        canUpdate: false,
        canDelete: false,
        canPublish: false,
        canManage: false,
      };
      next.crud.elections = {
        ...next.crud.elections,
        can_create: false,
        can_update: false,
        can_manage_nominations: false,
        can_manage_phases: false,
        can_manage_elections: false,
      };
      next.crud.qualifications = {
        can_create: isSqLeaderOverride,
        can_update: isSqLeaderOverride,
        can_delete: isSqLeaderOverride,
        can_manage: isSqLeaderOverride,
      };
      next.crud.calendar = {
        ...next.crud.calendar,
        can_create_event: isSqLeaderOverride || isSpecialistOverride,
        can_manage_events: isSqLeaderOverride,
        can_manage_event_attendance: isSqLeaderOverride || isSpecialistOverride,
        allowed_event_categories: isSqLeaderOverride
          ? ['meeting', 'community', 'administrative', 'briefing']
          : isSpecialistOverride
            ? ['community']
            : [],
      };
      next.crud.missions = {
        can_create: false,
        can_update: false,
        can_delete: false,
        can_manage: false,
      };
      next.crud.intel_reports = {
        can_create: Boolean(next.is_core),
        can_manage_any: false,
      };
      next.crud.super_admin = {
        can_manage_campaign_assets: false,
        can_manage_airframes: false,
        can_manage_ranks: false,
        can_manage_dcs_servers: false,
        can_manage_squadrons: false,
        can_view_adoption: false,
        can_manage_roles: false,
        can_manage_discord_sync: false,
      };
      next.crud.transfer_requests = {
        can_submit:
          devPermissionOverrides.tierOverride !== 'guest' &&
          !devPermissionOverrides.forceRecordsReadOnly,
        can_approve_departing: isSqLeaderOverride,
        can_approve_incoming: isSqLeaderOverride,
        can_process: false,
        can_reject: false,
        can_view_queue: isSqLeaderOverride,
        can_view_all: false,
      };
      next.crud.member_notes = {
        can_view_admin_notes: false,
        can_view_leadership_notes: isSqLeaderOverride,
        can_view_instructor_notes: isSqLeaderOverride || isSpecialistOverride,
        can_create_admin_note: false,
        can_create_leadership_note: isSqLeaderOverride,
        can_create_instructor_note: isSqLeaderOverride || isSpecialistOverride,
        can_nominate_kudos:
          devPermissionOverrides.tierOverride !== 'guest' &&
          !devPermissionOverrides.forceRecordsReadOnly,
        can_create_direct_kudos: isSqLeaderOverride || isSpecialistOverride,
        can_review_kudos_queue: false,
        can_veto: false,
        can_restore: false,
        can_view_audit: false,
      };
    } else if (mp.isCouncil === true || mp.isSuperAdmin === true) {
      next.crud.roster = {
        can_manage_member: true,
        can_update_user: true,
        can_assign_squadron: true,
        can_dismiss_squadron: true,
        can_override_squadron_qualification: true,
        can_view_applicants: true,
        can_process_applicants: true,
      };
      next.views.hero_images = true;
      next.crud.hero_images = {
        can_submit: true,
        can_manage: true,
        can_approve: true,
        can_update: true,
        can_delete: true,
      };
      next.views.awards_manage = true;
      next.crud.awards = {
        can_view: true,
        can_create: true,
        can_update: true,
        can_delete: true,
        can_reorder: true,
        can_manage: true,
      };
      next.crud.qualifications = {
        can_create: true,
        can_update: true,
        can_delete: true,
        can_manage: true,
      };
      next.crud.calendar = {
        ...next.crud.calendar,
        can_create_event: true,
        can_manage_events: true,
        can_manage_event_attendance: true,
        allowed_event_categories: ['meeting', 'community', 'administrative', 'briefing'],
      };
      next.crud.missions = {
        can_create: true,
        can_update: true,
        can_delete: true,
        can_manage: true,
      };
      next.crud.intel_reports = {
        can_create: true,
        can_manage_any: true,
      };
      next.crud.transfer_requests = {
        can_submit: true,
        can_approve_departing: true,
        can_approve_incoming: true,
        can_process: true,
        can_reject: true,
        can_view_queue: true,
        can_view_all: true,
      };
      next.crud.member_notes = {
        can_view_admin_notes: true,
        can_view_leadership_notes: true,
        can_view_instructor_notes: true,
        can_create_admin_note: true,
        can_create_leadership_note: true,
        can_create_instructor_note: true,
        can_nominate_kudos: true,
        can_create_direct_kudos: true,
        can_review_kudos_queue: true,
        can_veto: true,
        can_restore: true,
        can_view_audit: true,
      };
      next.views.squadron_manage = true;
      next.views.instructor_zone = true;
      next.crud.squadrons = {
        can_view_management: true,
        can_manage_leadership: true,
        can_manage_admin: Boolean(mp.isSuperAdmin === true),
        can_assign_all_positions: true,
        can_manage_roster_membership: Boolean(mp.isSuperAdmin === true),
        managed_squadron_ids: next.crud.squadrons?.managed_squadron_ids ?? [],
      };
      if (mp.isSuperAdmin === true) {
        next.views.admin_campaign_assets = true;
        next.views.admin_airframes = true;
        next.views.admin_ranks = true;
        next.views.admin_rack_badges = true;
        next.views.admin_dcs_servers = true;
        next.views.admin_notification_templates = true;
        next.views.admin_companion_assets = true;
        next.views.admin_squadrons = true;
        next.views.admin_adoption = true;
        next.views.admin_roles = true;
        next.views.admin_discord_sync = true;
        next.views.admin_year_in_review = true;
        next.crud.super_admin = {
          can_manage_campaign_assets: true,
          can_manage_airframes: true,
          can_manage_ranks: true,
          can_manage_dcs_servers: true,
          can_manage_notification_templates: true,
          can_manage_companion_assets: true,
          can_manage_squadrons: true,
          can_view_adoption: true,
          can_manage_roles: true,
          can_manage_discord_sync: true,
        };
      } else if (mp.isSuperAdmin === false) {
        next.views.admin_campaign_assets = false;
        next.views.admin_airframes = false;
        next.views.admin_ranks = false;
        next.views.admin_rack_badges = false;
        next.views.admin_dcs_servers = false;
        next.views.admin_notification_templates = false;
        next.views.admin_companion_assets = false;
        next.views.admin_squadrons = false;
        next.views.admin_adoption = false;
        next.views.admin_roles = false;
        next.views.admin_discord_sync = false;
        next.views.admin_year_in_review = false;
        next.crud.super_admin = {
          can_manage_campaign_assets: false,
          can_manage_airframes: false,
          can_manage_ranks: false,
          can_manage_dcs_servers: false,
          can_manage_notification_templates: false,
          can_manage_companion_assets: false,
          can_manage_squadrons: false,
          can_view_adoption: false,
          can_manage_roles: false,
          can_manage_discord_sync: false,
        };
      }
    }

    const rp = devPermissionOverrides.rosterPermissions || {};
    if (typeof rp.canManageMember === 'boolean') next.crud.roster.can_manage_member = rp.canManageMember;
    if (typeof rp.canUpdateUser === 'boolean') next.crud.roster.can_update_user = rp.canUpdateUser;
    if (typeof rp.canAssignSquadron === 'boolean') next.crud.roster.can_assign_squadron = rp.canAssignSquadron;
    if (typeof rp.canDismissSquadron === 'boolean') next.crud.roster.can_dismiss_squadron = rp.canDismissSquadron;
    if (typeof rp.canOverrideSquadronQualification === 'boolean') {
      next.crud.roster.can_override_squadron_qualification = rp.canOverrideSquadronQualification;
    }

    if (devPermissionOverrides.forceRecordsReadOnly) {
      next.is_council = false;
      next.is_strict_council = false;
      next.crud.announcements = {
        ...next.crud.announcements,
        canViewDrafts: false,
        canCreate: false,
        canUpdate: false,
        canDelete: false,
        canPublish: false,
        canManage: false,
      };
      next.crud.elections = {
        ...next.crud.elections,
        can_create: false,
        can_update: false,
        can_manage_nominations: false,
        can_manage_phases: false,
        can_manage_elections: false,
      };
      next.crud.roster = {
        can_manage_member: false,
        can_update_user: false,
        can_assign_squadron: false,
        can_dismiss_squadron: false,
        can_override_squadron_qualification: false,
        can_view_applicants: false,
        can_process_applicants: false,
      };
      next.views.hero_images = false;
      next.views.squadron_manage = false;
      next.views.admin_squadrons = false;
      next.crud.squadrons = {
        can_view_management: false,
        can_manage_leadership: false,
        can_manage_admin: false,
        can_assign_all_positions: false,
        can_manage_roster_membership: false,
        managed_squadron_ids: [],
      };
      next.crud.hero_images = {
        can_submit: false,
        can_manage: false,
        can_approve: false,
        can_update: false,
        can_delete: false,
      };
      next.crud.transfer_requests = {
        can_submit: false,
        can_approve_departing: false,
        can_approve_incoming: false,
        can_process: false,
        can_reject: false,
        can_view_queue: false,
        can_view_all: false,
      };
      next.crud.member_notes = {
        can_view_admin_notes: false,
        can_view_leadership_notes: false,
        can_view_instructor_notes: false,
        can_create_admin_note: false,
        can_create_leadership_note: false,
        can_create_instructor_note: false,
        can_nominate_kudos: false,
        can_create_direct_kudos: false,
        can_review_kudos_queue: false,
        can_veto: false,
        can_restore: false,
        can_view_audit: false,
      };
      next.crud.calendar = {
        ...next.crud.calendar,
        can_create_event: false,
        can_manage_events: false,
        can_manage_event_attendance: false,
        allowed_event_categories: [],
      };
    }

    return next;
  }, [
    devPermissionOverrides,
    effectiveTier,
    memberProfile.isCouncilMember,
    memberProfile.isSquadronLeader,
    memberProfile.permissions,
  ]);

  const latestPermissionsRef = useRef<CompanionPermissions>(permissions);
  latestPermissionsRef.current = permissions;

  const canViewSection = useCallback(
    (section: CompanionSectionKey): boolean => {
      if (permissions.is_super_admin) {
        return true;
      }
      return Boolean(permissions.views?.[section]);
    },
    [permissions.is_super_admin, permissions.views]
  );

  const addLog = useCallback(
    (
      level: TelemetryLogEntry['level'],
      source: TelemetryLogEntry['source'],
      message: string
    ) => {
      const entry: TelemetryLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toLocaleTimeString([], {
          hour12: false,
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        }),
        level,
        source,
        message,
      };
      appendAppLogCommand(level, source, message);
      setLogs((prev) => [entry, ...prev.slice(0, 149)]);
    },
    []
  );

  const clearLogs = useCallback(() => setLogs([]), []);

  const updateSettings = useCallback(
    (patch: Partial<AppSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
        return next;
      });
      addLog('info', 'SYSTEM', 'Settings saved.');
    },
    [addLog]
  );

  const persistInstalledAtc = useCallback((next: InstalledAtcState) => {
    localStorage.setItem(STORAGE_KEYS.INSTALLED_ATC, JSON.stringify(next));
  }, []);

  const refreshDcsEnv = useCallback(
    async (overridePath?: string, overrideWorldPath?: string) => {
      try {
        const custom =
          overridePath !== undefined
            ? overridePath
            : !settings.autoDetectDcsPath && settings.dcsSavedGamesPath
            ? settings.dcsSavedGamesPath
            : undefined;

        const customWorld =
          overrideWorldPath !== undefined
            ? overrideWorldPath
            : !settings.autoDetectDcsPath && settings.dcsWorldRootPath
            ? settings.dcsWorldRootPath
            : undefined;

        const envInfo = await detectDcsPaths(custom, customWorld);
        setDcsEnv(envInfo);

        const patch: Partial<AppSettings> = {};
        if (!settings.dcsSavedGamesPath && envInfo.activeSavedGamesPath) {
          patch.dcsSavedGamesPath = envInfo.activeSavedGamesPath;
        }
        if (!settings.dcsWorldRootPath && envInfo.activeWorldRootPath) {
          patch.dcsWorldRootPath = envInfo.activeWorldRootPath;
        }
        if (Object.keys(patch).length > 0) {
          setSettings((prev) => {
            const next = { ...prev, ...patch };
            localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
            return next;
          });
        }
        addLog(
          'info',
          'SYSTEM',
          `Active DCS directories: Saved Games (${envInfo.activeSavedGamesPath}) | World Root (${envInfo.activeWorldRootPath})`
        );
      } catch (err) {
        addLog('error', 'SYSTEM', `Failed to detect DCS directories: ${String(err)}`);
      }
    },
    [addLog, settings.autoDetectDcsPath, settings.dcsSavedGamesPath, settings.dcsWorldRootPath]
  );

  const reconcileRemoteHomeLayout = useCallback(
    (discordId: string | undefined | null, remote: HomeLayoutPreferences | null | undefined) => {
      if (!discordId || !remote) return;
      const cached = loadCachedHomeLayout(discordId);
      if (!cached) {
        setHomeLayout(remote);
        saveCachedHomeLayout(discordId, remote);
        return;
      }
      const remoteTs = new Date(remote.updatedAt).getTime();
      const cachedTs = new Date(cached.updatedAt).getTime();
      if (!Number.isNaN(remoteTs) && (Number.isNaN(cachedTs) || remoteTs >= cachedTs)) {
        setHomeLayout(remote);
        saveCachedHomeLayout(discordId, remote);
      }
    },
    []
  );

  const syncMemberPortal = useCallback(async () => {
    const tierForFallback = baseDiscordTier === 'guest' ? 'core' : baseDiscordTier;
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

    addLog('info', 'PORTAL', 'Syncing Member Dossier from GTFO Member Portal...');

    try {
      const profileRes = await fetchMemberPortalProfile(
        userSession,
        tierForFallback,
        baseUrl
      );

      setIsPortalLive(profileRes.fromLiveApi);

      if (profileRes.fromLiveApi) {
        if (profileRes.profile.permissions) {
          latestPermissionsRef.current = profileRes.profile.permissions;
        }
        setMemberProfile(profileRes.profile);
        localStorage.setItem(STORAGE_KEYS.PORTAL_PROFILE, JSON.stringify(profileRes.profile));
        if (
          profileRes.profile.avatarUrl &&
          (!profileRes.profile.discordId ||
            (userSession?.id && profileRes.profile.discordId === userSession.id))
        ) {
          const nextAvatarUrl = profileRes.profile.avatarUrl;
          setUserSession((prev) => {
            if (!prev || prev.avatarUrl === nextAvatarUrl) {
              return prev;
            }
            const nextSession = sanitizeSessionForStorage({
              ...prev,
              avatarUrl: nextAvatarUrl,
            });
            localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(nextSession));
            return nextSession;
          });
        }
        if (profileRes.profile.homeLayout) {
          reconcileRemoteHomeLayout(
            userSession?.id || profileRes.profile.discordId,
            profileRes.profile.homeLayout
          );
        }
        if (hasSeenCurrentWalkthrough(profileRes.profile.walkthroughState)) {
          const targetId = userSession?.id || profileRes.profile.discordId;
          const nextWalkthroughState = profileRes.profile.walkthroughState!;
          setWalkthroughState(nextWalkthroughState);
          saveCachedWalkthroughState(targetId, nextWalkthroughState);
        }
        addLog(
          'success',
          'PORTAL',
          `Member Dossier synced (${profileRes.profile.grade} // ${
            profileRes.profile.squadronAssignment?.code || 'Unassigned'
          }).`
        );
      } else {
        setMemberProfile((prev) => {
          const updated: MemberPortalProfile = {
            ...prev,
            discordId: userSession?.id || prev.discordId,
            callsign: userSession?.globalName || userSession?.username || prev.callsign,
            lastPortalSyncAt: new Date().toISOString(),
          };
          localStorage.setItem(STORAGE_KEYS.PORTAL_PROFILE, JSON.stringify(updated));
          return updated;
        });
        addLog('info', 'PORTAL', 'Member Dossier synchronized.');
      }
    } catch (err) {
      addLog('warn', 'PORTAL', `Portal sync notice: ${String(err)}`);
    }
  }, [addLog, baseDiscordTier, reconcileRemoteHomeLayout, settings.memberPortalApiUrl, userSession]);

  const overrideMemberProfile = useCallback(
    (patch: MemberProfileOverridePatch) => {
      setMemberProfile((prev) => {
        const gradeOrder: MemberGradeLevel[] = [
          'G0',
          'G1',
          'G2',
          'G3',
          'G4',
          'G5',
          'G6',
          'G7',
          'G8',
          'G9',
          'G10',
          'G11',
        ];
        const nextGradeKey = patch.grade ?? prev.grade;
        const meta = GTFO_GRADE_META[nextGradeKey];
        const idx = gradeOrder.indexOf(nextGradeKey);
        const nextStepKey =
          idx >= 0 && idx < gradeOrder.length - 1 ? gradeOrder[idx + 1] : undefined;

        const nextPrimarySq =
          patch.squadronCode === null
            ? null
            : patch.squadronCode !== undefined
            ? GTFO_SQUADRONS[patch.squadronCode] || null
            : prev.squadronAssignment;

        const nextSecondarySq =
          patch.secondarySquadronCode === null
            ? null
            : patch.secondarySquadronCode !== undefined
            ? GTFO_SQUADRONS[patch.secondarySquadronCode] || null
            : prev.secondarySquadronAssignment;

        const nextGradeXpRequired = nextStepKey
          ? GTFO_GRADE_META[nextStepKey].xpRequired
          : undefined;
        const nextTierPercentage = computeGradeTierPercentage(
          prev.xp,
          meta.xpRequired,
          nextGradeXpRequired
        );

        const next: MemberPortalProfile = {
          ...prev,
          rosterTier: patch.rosterTier ?? prev.rosterTier,
          position: patch.position ?? prev.position,
          grade: nextGradeKey,
          gradeTitle: meta.title,
          gradeIconUrl: meta.iconUrl,
          currentGradeXpRequired: meta.xpRequired,
          gradePercentage: nextTierPercentage,
          tierPercentage: nextTierPercentage,
          timeServedMonths:
            patch.timeServedMonths ??
            (patch.grade !== undefined ? Math.max(1, meta.monthsRequired) : prev.timeServedMonths),
          nextGrade: nextStepKey
            ? {
                grade: nextStepKey,
                xpRequired: nextGradeXpRequired!,
                monthsRequired: GTFO_GRADE_META[nextStepKey].monthsRequired,
              }
            : undefined,
          squadronAssignment: nextPrimarySq,
          secondarySquadronAssignment: nextSecondarySq,
          flightHoursLogged: patch.flightHoursLogged ?? prev.flightHoursLogged,
        };
        localStorage.setItem(STORAGE_KEYS.PORTAL_PROFILE, JSON.stringify(next));
        return next;
      });
      addLog(
        'info',
        'PORTAL',
        'Updated Member Dossier preview state (Grade / Squadron / Roster status).'
      );
    },
    [addLog]
  );

  const syncManifest = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.assets) {
      setManifest(EMPTY_MANIFEST);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    setIsSyncingManifest(true);
    addLog('info', 'MANIFEST', 'Syncing asset manifest from GTFO Member Portal...');
    try {
      const remote = await fetchStaticManifest(
        baseUrl,
        userSession?.accessToken
      );
      setManifest(remote);
      const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setLastSyncedAt(now);
      addLog(
        'success',
        'MANIFEST',
        `Manifest v${remote.manifestVersion} synced (${remote.assets.length} packages available).`
      );
    } catch (err) {
      addLog('warn', 'MANIFEST', `Manifest sync notice: ${String(err)}`);
    } finally {
      setIsSyncingManifest(false);
    }
  }, [addLog, settings.memberPortalApiUrl, userSession?.accessToken]);

  const persistInstalledMap = useCallback((nextMap: Record<string, InstalledAssetRecord>) => {
    localStorage.setItem(STORAGE_KEYS.INSTALLED, JSON.stringify(Object.values(nextMap)));
  }, []);

  const rescanLocalAssets = useCallback(async () => {
    const activePath =
      settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    if (!activePath) return;

    try {
      const records = await scanExistingInstallations(activePath, manifest.assets);
      const map: Record<string, InstalledAssetRecord> = {};
      for (const r of records) {
        map[r.assetId] = r;
      }
      setInstalledAssets(map);
      persistInstalledMap(map);
      if (manifest.assets.length > 0) {
        setHasCompletedAssetScan(true);
      }
      if (records.length > 0) {
        addLog(
          'info',
          'INSTALLER',
          `Detected ${records.length} installed GTFO package(s) in ${activePath}`
        );
      }
    } catch (err) {
      addLog('warn', 'INSTALLER', `Local DCS folder scan notice: ${String(err)}`);
    }
  }, [addLog, dcsEnv?.activeSavedGamesPath, manifest.assets, persistInstalledMap, settings.dcsSavedGamesPath]);

  const [currentAppVersion, setCurrentAppVersion] = useState<string>(STATIC_CONFIG.appVersion);
  const [appUpdate, setAppUpdate] = useState<AppUpdateInfo | null>(null);
  const [devUpdatePreview, setDevUpdatePreviewState] = useState<AppUpdateInfo | null>(null);
  const [isCheckingAppUpdate, setIsCheckingAppUpdate] = useState(false);
  const [isUpdateModalOpen, setIsUpdateModalOpenState] = useState(false);
  const [isBugReportModalOpen, setIsBugReportModalOpen] = useState(false);
  const isCheckingAppUpdateRef = useRef(false);
  const updateCheckSeqRef = useRef(0);
  const effectiveAppUpdate = useMemo(
    () => (import.meta.env.DEV && devUpdatePreview ? devUpdatePreview : appUpdate),
    [appUpdate, devUpdatePreview]
  );
  const appUpdateRef = useRef<AppUpdateInfo | null>(effectiveAppUpdate);
  appUpdateRef.current = effectiveAppUpdate;

  const setDevUpdatePreview = useCallback((preview: AppUpdateInfo | null) => {
    if (!import.meta.env.DEV) return;
    setDevUpdatePreviewState(preview);
    setIsUpdateModalOpenState(Boolean(preview));
  }, []);

  const setIsUpdateModalOpen = useCallback((open: boolean) => {
    if (!open && appUpdateRef.current?.available && appUpdateRef.current?.required) {
      setIsUpdateModalOpenState(true);
      return;
    }
    setIsUpdateModalOpenState(open);
  }, []);
  const lastAppUpdateCheckRef = useRef<number>(Date.now());
  const lastBackgroundSyncRef = useRef<number>(Date.now());
  const lastFocusSyncRef = useRef<number>(Date.now());

  useEffect(() => {
    getRuntimeAppVersion()
      .then((ver) => {
        if (ver) setCurrentAppVersion(ver);
      })
      .catch(() => {});
  }, []);

  const [notifications, setNotifications] = useState<AppNotification[]>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS);
    if (saved) {
      try {
        const parsed = JSON.parse(saved) as AppNotification[];
        return parsed.map((n) => {
          const fp = n.fingerprint || `${n.category}:${n.title}:${n.message}`;
          let actionEventUid = n.actionEventUid;
          let actionFlightPlanId = n.actionFlightPlanId;
          let actionAssetId = n.actionAssetId;
          let actionAnnouncementId = n.actionAnnouncementId;

          if (!actionEventUid && n.category === 'calendar') {
            if (fp.startsWith('calendar_event:') || fp.startsWith('calendar_reminder:')) {
              const parts = fp.split(':');
              if (parts[1]) actionEventUid = parts[1];
            }
          }
          if (!actionFlightPlanId && n.category === 'flight_plan') {
            if (fp.startsWith('flight_plan:') || fp.startsWith('atc_pkg:')) {
              const parts = fp.split(':');
              if (parts[1]) actionFlightPlanId = parts[1];
            }
          }
          if (!actionAssetId && (n.category === 'livery' || n.category === 'mod')) {
            if (fp.startsWith('asset_update:')) {
              const parts = fp.split(':');
              if (parts[1]) actionAssetId = parts[1];
            }
          }
          if (actionAnnouncementId === undefined && n.category === 'announcement') {
            if (fp.startsWith('news_post:') || fp.startsWith('news_update:')) {
              const parsedId = Number(fp.split(':')[1]);
              if (Number.isFinite(parsedId) && parsedId > 0) {
                actionAnnouncementId = parsedId;
              }
            }
          }

          return {
            ...n,
            fingerprint: fp,
            actionEventUid,
            actionFlightPlanId,
            actionAssetId,
            actionAnnouncementId,
          };
        });
      } catch {
        return [];
      }
    }
    return [];
  });

  const [dismissedFingerprints, setDismissedFingerprints] = useState<Record<string, number>>(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.DISMISSED_NOTIFICATIONS);
    if (saved) {
      try {
        return JSON.parse(saved) as Record<string, number>;
      } catch {
        return {};
      }
    }
    return {};
  });

  const activeFingerprintsRef = useRef<Set<string>>(
    new Set(notifications.map((n) => n.fingerprint || `${n.category}:${n.title}:${n.message}`))
  );

  useEffect(() => {
    activeFingerprintsRef.current = new Set(
      notifications.map((n) => n.fingerprint || `${n.category}:${n.title}:${n.message}`)
    );
  }, [notifications]);

  const unreadNotificationsCount = useMemo(() => {
    return notifications.filter((n) => !n.read).length;
  }, [notifications]);

  const persistNotifications = useCallback((items: AppNotification[]) => {
    localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(items.slice(0, 50)));
  }, []);

  const persistDismissedFingerprints = useCallback((map: Record<string, number>) => {
    const entries = Object.entries(map);
    if (entries.length > 500) {
      const trimmed = Object.fromEntries(
        entries.sort((a, b) => b[1] - a[1]).slice(0, 500)
      );
      localStorage.setItem(STORAGE_KEYS.DISMISSED_NOTIFICATIONS, JSON.stringify(trimmed));
    } else {
      localStorage.setItem(STORAGE_KEYS.DISMISSED_NOTIFICATIONS, JSON.stringify(map));
    }
  }, []);

  const shouldDispatchDesktopToast = useCallback(
    (category: NotificationCategory, fingerprint?: string): boolean => {
      if (!settings.enableDesktopNotifications) {
        return false;
      }
      if (category === 'app' && !settings.notifyAppUpdates) {
        return false;
      }
      if ((category === 'livery' || category === 'mod') && !settings.notifyAssetUpdates) {
        return false;
      }
      if (category === 'flight_plan' && !settings.notifyFlightPlans) {
        return false;
      }
      if (category === 'calendar' && !settings.notifyCalendarEvents) {
        return false;
      }
      if (
        category === 'announcement' &&
        !fingerprint?.startsWith('test_notification:') &&
        !settings.notifyAnnouncements
      ) {
        return false;
      }
      return true;
    },
    [
      settings.enableDesktopNotifications,
      settings.notifyAppUpdates,
      settings.notifyAssetUpdates,
      settings.notifyFlightPlans,
      settings.notifyCalendarEvents,
      settings.notifyAnnouncements,
    ]
  );

  const addNotification = useCallback(
    (
      item: Omit<AppNotification, 'id' | 'timestamp' | 'read'>,
      options?: { suppressDesktopToast?: boolean }
    ) => {
      const fingerprint = item.fingerprint || `${item.category}:${item.title}:${item.message}`;

      // 1. If previously cleared/dismissed by user and the info has not changed, do not re-add
      if (dismissedFingerprints[fingerprint]) {
        return;
      }

      // 2. If already active in the notifications tray, do not duplicate
      if (activeFingerprintsRef.current.has(fingerprint)) {
        return;
      }

      // Mark active immediately to prevent duplication during synchronous loops
      activeFingerprintsRef.current.add(fingerprint);

      const newNotification: AppNotification = {
        ...item,
        fingerprint,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
        read: false,
      };

      setNotifications((prev) => {
        const isDuplicate = prev.some(
          (n) => (n.fingerprint && n.fingerprint === fingerprint) ||
                 (n.title === item.title && n.message === item.message)
        );
        if (isDuplicate) return prev;

        const next = [newNotification, ...prev].slice(0, 50);
        persistNotifications(next);
        return next;
      });

      // Desktop OS Toast check - only dispatched for genuinely new, non-dismissed notifications
      if (!options?.suppressDesktopToast && shouldDispatchDesktopToast(item.category, item.fingerprint)) {
        dispatchDesktopToast(`GTFO: ${item.title}`, item.message);
      }
    },
    [
      dismissedFingerprints,
      persistNotifications,
      shouldDispatchDesktopToast,
    ]
  );

  const markNotificationAsRead = useCallback(
    (id: string) => {
      let targetServerId: string | undefined;
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        targetServerId = target?.serverId;
        const next = prev.map((n) => (n.id === id ? { ...n, read: true } : n));
        persistNotifications(next);
        return next;
      });
      if (targetServerId && userSession?.hasPortalToken) {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        void markServerNotificationRead(baseUrl, targetServerId, userSession.accessToken).catch(
          () => {}
        );
      }
    },
    [
      persistNotifications,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.hasPortalToken,
    ]
  );

  const markAllNotificationsAsRead = useCallback(() => {
    setNotifications((prev) => {
      const next = prev.map((n) => ({ ...n, read: true }));
      persistNotifications(next);
      return next;
    });
    if (userSession?.hasPortalToken) {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      void markAllServerNotificationsRead(baseUrl, userSession.accessToken).catch(() => {});
    }
  }, [
    persistNotifications,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
    userSession?.hasPortalToken,
  ]);

  const clearNotification = useCallback(
    (id: string) => {
      let targetServerId: string | undefined;
      setNotifications((prev) => {
        const target = prev.find((n) => n.id === id);
        if (target) {
          targetServerId = target.serverId;
          const fp = target.fingerprint || `${target.category}:${target.title}:${target.message}`;
          setDismissedFingerprints((dPrev) => {
            const next = { ...dPrev, [fp]: Date.now() };
            persistDismissedFingerprints(next);
            return next;
          });
          activeFingerprintsRef.current.delete(fp);
        }
        const next = prev.filter((n) => n.id !== id);
        persistNotifications(next);
        return next;
      });
      if (targetServerId && userSession?.hasPortalToken) {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        void deleteServerNotification(baseUrl, targetServerId, userSession.accessToken).catch(
          () => {}
        );
      }
    },
    [
      persistDismissedFingerprints,
      persistNotifications,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.hasPortalToken,
    ]
  );

  const clearAllNotifications = useCallback(() => {
    setNotifications((prev) => {
      setDismissedFingerprints((dPrev) => {
        const next = { ...dPrev };
        const now = Date.now();
        prev.forEach((n) => {
          const fp = n.fingerprint || `${n.category}:${n.title}:${n.message}`;
          next[fp] = now;
        });
        persistDismissedFingerprints(next);
        return next;
      });
      activeFingerprintsRef.current.clear();
      localStorage.removeItem(STORAGE_KEYS.NOTIFICATIONS);
      return [];
    });
    if (userSession?.hasPortalToken) {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      void clearServerNotifications(baseUrl, userSession.accessToken).catch(() => {});
    }
  }, [
    persistDismissedFingerprints,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
    userSession?.hasPortalToken,
  ]);

  const seenServerNotificationIdsRef = useRef<Set<string>>(new Set());

  const syncServerNotifications = useCallback(async () => {
    if (!userSession?.hasPortalToken) {
      return;
    }

    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const serverItems = await fetchServerNotifications(baseUrl, userSession.accessToken, 50);

      const scopeUserId = userSession?.id || '';
      const prevSnapshot = readSeenFingerprintSnapshot(
        STORAGE_KEYS.SEEN_SERVER_NOTIFICATIONS,
        scopeUserId || undefined
      );
      const nextItems: Record<string, string> = { ...prevSnapshot.items };
      const currentSids = new Set<string>();
      const newlyArrivedUnread: AppNotification[] = [];

      serverItems.forEach((item) => {
        const sid = item.serverId;
        if (!sid) return;
        currentSids.add(sid);
        const alreadyKnown =
          Boolean(prevSnapshot.items[sid]) || seenServerNotificationIdsRef.current.has(sid);
        seenServerNotificationIdsRef.current.add(sid);
        nextItems[sid] = item.timestamp || 'seen';
        if (prevSnapshot.initialized && !alreadyKnown && !item.read) {
          newlyArrivedUnread.push(item);
        }
      });

      writeSeenFingerprintSnapshot(
        STORAGE_KEYS.SEEN_SERVER_NOTIFICATIONS,
        { userId: scopeUserId || undefined, initialized: true, items: nextItems },
        500,
        currentSids
      );

      setNotifications((prev) => {
        const localOnly = prev.filter((item) => !item.serverId);
        const merged = [...serverItems, ...localOnly]
          .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
          .slice(0, 50);

        activeFingerprintsRef.current.clear();
        merged.forEach((n) => {
          const fp = n.fingerprint || `${n.category}:${n.title}:${n.message}`;
          activeFingerprintsRef.current.add(fp);
        });

        persistNotifications(merged);
        return merged;
      });

      if (newlyArrivedUnread.length > 0) {
        newlyArrivedUnread
          .filter((item) => shouldDispatchDesktopToast(item.category, item.fingerprint))
          .slice(0, 3)
          .forEach((item) => {
            void dispatchDesktopToast(`GTFO: ${item.title}`, item.message);
          });
      }
    } catch {
      // Non-fatal background sync error
    }
  }, [
    persistNotifications,
    settings.memberPortalApiUrl,
    shouldDispatchDesktopToast,
    userSession?.accessToken,
    userSession?.hasPortalToken,
    userSession?.id,
  ]);

  useEffect(() => {
    if (!userSession?.hasPortalToken) {
      return;
    }
    void syncServerNotifications();
    const intervalId = window.setInterval(() => {
      void syncServerNotifications();
    }, 60_000);
    return () => window.clearInterval(intervalId);
  }, [syncServerNotifications, userSession?.hasPortalToken]);

  const sendTestNotification = useCallback(async () => {
    const testFp = `test_notification:${Date.now()}`;
    addNotification({
      title: 'Tactical Uplink Connected',
      message: 'Desktop and in-app notifications are functioning properly. Ready for flight ops.',
      category: 'announcement',
      fingerprint: testFp,
    });
  }, [addNotification]);

  // Synchronize window minimization & tray preferences to Rust backend
  useEffect(() => {
    setWindowPreferencesCommand({
      startMinimized: settings.startMinimized,
      minimizeToTray: settings.minimizeToTray,
      closeToTray: settings.closeToTray,
    }).catch((err) => {
      console.warn('Failed to sync window preferences with Rust:', err);
    });
  }, [settings.startMinimized, settings.minimizeToTray, settings.closeToTray]);

  // Synchronize unread notifications badge to System Tray icon
  useEffect(() => {
    updateTrayNotificationBadgeCommand(unreadNotificationsCount);
  }, [unreadNotificationsCount]);

  // One-shot startup auto-cleanup for temp Open-PDF cache (3d) and stale FP-* exports
  const hasRunKneeboardAutoCleanRef = useRef(false);
  useEffect(() => {
    if (hasRunKneeboardAutoCleanRef.current || !isTauriRuntime()) return;
    const activePath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    if (!activePath) return;

    hasRunKneeboardAutoCleanRef.current = true;
    const retentionDays =
      typeof settings.kneeboardAutoCleanDays === 'number' &&
      Number.isFinite(settings.kneeboardAutoCleanDays)
        ? settings.kneeboardAutoCleanDays
        : 14;

    void (async () => {
      try {
        const tempResult = await clearKneeboardExportsCommand({
          dcsSavedGamesPath: activePath,
          olderThanDays: 3,
          clearExports: false,
          includeTempPdfs: true,
        });
        const exportResult =
          retentionDays > 0
            ? await clearKneeboardExportsCommand({
                dcsSavedGamesPath: activePath,
                olderThanDays: retentionDays,
                clearExports: true,
                includeTempPdfs: false,
              })
            : { deletedFiles: 0, freedBytes: 0, remainingFiles: 0, deletedTempPdfs: 0, freedTempBytes: 0 };

        if (exportResult.deletedFiles > 0 || tempResult.deletedTempPdfs > 0) {
          addLog(
            'info',
            'ATC',
            `Startup cleanup removed ${exportResult.deletedFiles} old flight plan export(s) (> ${retentionDays}d) and ${tempResult.deletedTempPdfs} stale temp PDF(s).`
          );
        }
      } catch (err) {
        console.warn('Startup kneeboard cleanup skipped:', err);
      }
    })();
  }, [
    addLog,
    dcsEnv?.activeSavedGamesPath,
    settings.dcsSavedGamesPath,
    settings.kneeboardAutoCleanDays,
  ]);

  const checkForAppUpdateAction = useCallback(
    async (options?: { force?: boolean }): Promise<AppUpdateInfo> => {
      if (!options?.force && isCheckingAppUpdateRef.current) {
        return appUpdateRef.current ?? { available: false, currentVersion: currentAppVersion };
      }
      const seq = ++updateCheckSeqRef.current;
      isCheckingAppUpdateRef.current = true;
      lastAppUpdateCheckRef.current = Date.now();
      setIsCheckingAppUpdate(true);
      try {
        const portalBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        const info = await checkForAppUpdate(portalBaseUrl, settings.releaseChannel);
        if (seq !== updateCheckSeqRef.current) {
          return info;
        }
        appUpdateRef.current = info;
        setAppUpdate(info);
        if (info.currentVersion) {
          setCurrentAppVersion(info.currentVersion);
        }
        if (info.available) {
          const versionLabel = info.version || info.minRequiredVersion || 'latest';
          if (info.required) {
            addLog(
              'warn',
              'SYSTEM',
              `Required Companion App update v${versionLabel} must be installed to continue.`
            );
            setIsUpdateModalOpenState(true);
          } else {
            addLog('info', 'SYSTEM', `Companion App update v${versionLabel} available!`);
          }
          addNotification({
            title: info.required
              ? `Required App Update: v${versionLabel}`
              : `App Update Available: v${versionLabel}`,
            message:
              info.requiredReason ||
              `A new version of GTFO Companion App is available. Click to review release notes and install.`,
            category: 'app',
            fingerprint: `app_update:v${versionLabel}`,
          });
        }
        return info;
      } finally {
        if (seq === updateCheckSeqRef.current) {
          isCheckingAppUpdateRef.current = false;
          setIsCheckingAppUpdate(false);
        }
      }
    },
    [addLog, addNotification, currentAppVersion, settings.memberPortalApiUrl, settings.releaseChannel]
  );

  // Listen for Tray "Check for Updates..." trigger
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauriRuntime()) {
      listen('trigger-check-updates', () => {
        checkForAppUpdateAction({ force: true }).then(() => {
          setIsUpdateModalOpenState(true);
        });
      }).then((fn) => {
        if (disposed) {
          fn();
        } else {
          unlisten = fn;
        }
      });
    }
    return () => {
      disposed = true;
      if (unlisten) unlisten();
    };
  }, [checkForAppUpdateAction]);

  const handleDeepLinkUrl = useCallback(
    (rawUrl: string): boolean => {
      const normalized = rawUrl.trim();
      if (!normalized) return false;

      const now = Date.now();
      if (
        lastDeepLinkRef.current.url === normalized &&
        now - lastDeepLinkRef.current.ts < 1500
      ) {
        return true;
      }

      const target = parseDeepLinkUrl(normalized);
      if (!target) {
        return false;
      }

      lastDeepLinkRef.current = { url: normalized, ts: now };

      switch (target.type) {
        case 'home':
          setActiveTab('home');
          break;

        case 'news':
          setActiveTab('news');
          setSelectedAnnouncementId(
            target.announcementId && Number(target.announcementId) > 0
              ? Number(target.announcementId)
              : null
          );
          break;

        case 'servers':
          setActiveTab('servers');
          break;

        case 'calendar':
          setCalendarReturnContext(null);
          setActiveTab('calendar');
          if (target.eventUid) {
            setSelectedCalendarEventUid(target.eventUid);
          }
          break;

        case 'qualifications':
          setActiveTab('qualifications_zone');
          if (target.target !== null && target.target !== undefined) {
            setSelectedQualificationTarget(String(target.target));
          }
          break;

        case 'campaigns':
          setCalendarReturnContext(null);
          if (target.campaignId && target.campaignId > 0) {
            setSelectedCampaignId(target.campaignId);
          }
          if (
            target.flightPlanId !== null &&
            target.flightPlanId !== undefined &&
            String(target.flightPlanId).trim() !== ''
          ) {
            const numericPlanId = Number(target.flightPlanId);
            if (target.campaignId && Number.isFinite(numericPlanId) && numericPlanId > 0) {
              openFlightPlanOnMap(target.campaignId, numericPlanId);
            } else {
              setSelectedFlightPlanId(target.flightPlanId);
              setActiveTab('atc');
            }
          } else if (target.missionId && target.missionId > 0 && target.subTab !== 'map') {
            openCampaignMissionModal(
              target.campaignId ?? null,
              target.missionId,
              target.missionSection ?? 'overview'
            );
          } else if (target.subTab) {
            setSelectedCampaignMissionId(null);
            setActiveTab('campaigns');
            setActiveCampaignSubTab(target.subTab);
            if (target.subTab === 'map') {
              setMapFocusFlightPlanId(null);
              if (
                typeof target.lat === 'number' &&
                typeof target.lng === 'number' &&
                Number.isFinite(target.lat) &&
                Number.isFinite(target.lng)
              ) {
                setMapFocusCoords({ lat: target.lat, lng: target.lng });
              } else {
                setMapFocusCoords(null);
              }
              if (target.missionId && target.missionId > 0) {
                setMapFocusMissionId(target.missionId);
              }
            }
          } else if (target.campaignId && target.campaignId > 0) {
            setSelectedCampaignMissionId(null);
            setActiveTab('campaigns');
            setActiveCampaignSubTab('overview');
          } else {
            setSelectedCampaignMissionId(null);
            setActiveTab('campaigns');
            setActiveCampaignSubTab('campaigns_grid');
          }
          break;

        case 'training_missions':
          setCalendarReturnContext(null);
          setActiveTab('training_missions');
          if (target.sortieId && target.sortieId > 0) {
            setSelectedTrainingSortieId(target.sortieId);
          }
          break;

        case 'instructor_zone':
          setCalendarReturnContext(null);
          setActiveTab('instructor_zone');
          break;

        case 'year_in_review':
          setCalendarReturnContext(null);
          setSelectedYearInReviewYear(target.year && target.year > 0 ? Number(target.year) : null);
          setActiveTab('year_in_review');
          break;

        case 'training_maps':
          setCalendarReturnContext(null);
          if (target.trainingMapId && target.trainingMapId > 0) {
            setSelectedTrainingMapId(target.trainingMapId);
            if (
              target.flightPlanId !== null &&
              target.flightPlanId !== undefined &&
              String(target.flightPlanId).trim() !== ''
            ) {
              const numericPlanId = Number(target.flightPlanId);
              if (Number.isFinite(numericPlanId) && numericPlanId > 0) {
                setTrainingMapFocusFlightPlanId(numericPlanId);
                setTrainingMapFocusCoords(null);
              } else {
                setSelectedFlightPlanId(target.flightPlanId);
                setActiveTab('atc');
                break;
              }
            } else if (
              typeof target.lat === 'number' &&
              typeof target.lng === 'number' &&
              Number.isFinite(target.lat) &&
              Number.isFinite(target.lng)
            ) {
              setTrainingMapFocusFlightPlanId(null);
              setTrainingMapFocusCoords({ lat: target.lat, lng: target.lng });
            } else {
              setTrainingMapFocusFlightPlanId(null);
              setTrainingMapFocusCoords(null);
            }
          } else {
            setTrainingMapFocusFlightPlanId(null);
            setTrainingMapFocusCoords(null);
          }
          setActiveTab('training_maps');
          break;

        case 'atc':
          setActiveTab('atc');
          if (
            target.flightPlanId !== null &&
            target.flightPlanId !== undefined &&
            String(target.flightPlanId).trim() !== ''
          ) {
            setSelectedFlightPlanId(target.flightPlanId);
          }
          break;

        case 'efb':
          if (
            target.flightPlanId !== null &&
            target.flightPlanId !== undefined &&
            String(target.flightPlanId).trim() !== ''
          ) {
            setEfbFlightPlanId(target.flightPlanId);
          }
          setActiveTab('efb');
          break;

        case 'roster':
          setSelectedRosterMemberId(target.memberId ?? null);
          setActiveTab('roster');
          break;

        case 'elections':
          setActiveTab('elections');
          break;

        case 'statistics':
          setActiveStatisticsSubTab(target.subTab || 'overview');
          if (
            target.passId &&
            target.passId > 0 &&
            (target.subTab === 'lso_board' || target.subTab === 'rso_board')
          ) {
            setPendingStatisticsPass({
              board: target.subTab === 'lso_board' ? 'lso' : 'rso',
              passId: target.passId,
            });
          } else {
            setPendingStatisticsPass(null);
          }
          setActiveTab('statistics');
          break;
      }

      addLog('info', 'SYSTEM', `Opened deep link: ${normalized}`);
      return true;
    },
    [addLog, openCampaignMissionModal, openFlightPlanOnMap, setEfbFlightPlanId]
  );

  const handleDeepLinkUrlRef = useRef(handleDeepLinkUrl);
  handleDeepLinkUrlRef.current = handleDeepLinkUrl;
  const hasProcessedWebDeepLinkRef = useRef(false);

  useEffect(() => {
    if (isTauriRuntime()) return;
    if (hasProcessedWebDeepLinkRef.current) return;

    const isVerifiedUser =
      userSession &&
      userSession.isGuildMember &&
      userSession.tier !== 'guest' &&
      Boolean(userSession.hasPortalToken);
    if (!isVerifiedUser) return;

    let pendingPath: string | null = null;
    try {
      const saved = window.sessionStorage?.getItem('gtfo_pending_web_path_v1');
      if (saved && saved.trim() && saved.trim() !== '/') {
        pendingPath = saved.trim();
        window.sessionStorage.removeItem('gtfo_pending_web_path_v1');
      }
    } catch {
      // ignore storage errors
    }

    if (!pendingPath && window.location.pathname && window.location.pathname !== '/') {
      pendingPath = `${window.location.pathname}${window.location.search}`;
    }

    hasProcessedWebDeepLinkRef.current = true;
    if (pendingPath) {
      handleDeepLinkUrlRef.current(`${window.location.origin}${pendingPath}`);
      window.history.replaceState({}, document.title, '/');
    }
  }, [userSession]);

  useEffect(() => {
    if (!isTauriRuntime()) return;

    let cancelled = false;
    let unlistenOpenUrl: (() => void) | undefined;
    let unlistenSingleInstance: (() => void) | undefined;

    getCurrentDeepLinks()
      .then((urls) => {
        if (cancelled || !Array.isArray(urls)) return;
        urls.forEach((u) => handleDeepLinkUrlRef.current(u));
      })
      .catch(() => {});

    onOpenDeepLinkUrl((urls) => {
      if (cancelled || !Array.isArray(urls)) return;
      urls.forEach((u) => handleDeepLinkUrlRef.current(u));
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlistenOpenUrl = fn;
      })
      .catch(() => {});

    listen<string>('deep-link-url', (event) => {
      if (!cancelled && event.payload) {
        handleDeepLinkUrlRef.current(event.payload);
      }
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlistenSingleInstance = fn;
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      if (unlistenOpenUrl) unlistenOpenUrl();
      if (unlistenSingleInstance) unlistenSingleInstance();
    };
  }, []);

  const refreshCampaigns = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.campaigns) {
      setCampaignsList([]);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const token = userSession?.accessToken;
    setIsLoadingCampaigns(true);
    try {
      const res = await fetchCampaigns(baseUrl, token, userSession?.id);
      setCampaignsList(res.campaigns);
      setSelectedCampaignId((prev) => {
        if (prev && res.campaigns.some((c) => c.id === prev)) {
          return prev;
        }
        return res.activeCampaignId ?? res.campaigns[0]?.id ?? null;
      });
    } catch (err) {
      console.warn('refreshCampaigns error:', err);
    } finally {
      setIsLoadingCampaigns(false);
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]);

  const refreshTrainingMaps = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.training_maps) {
      setTrainingMapsList([]);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const token = userSession?.accessToken;
    setIsLoadingTrainingMaps(true);
    try {
      const res = await fetchTrainingMaps(baseUrl, token);
      setTrainingMapsList(res.trainingMaps);
      setSelectedTrainingMapId((prev) => {
        if (prev && res.trainingMaps.some((m) => m.id === prev)) {
          return prev;
        }
        return res.defaultTrainingMapId ?? res.trainingMaps[0]?.id ?? null;
      });
    } catch (err) {
      console.warn('refreshTrainingMaps error:', err);
    } finally {
      setIsLoadingTrainingMaps(false);
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken]);

  const refreshTrainingSorties = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.training_missions) {
      setTrainingSortiesList([]);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const discordId = userSession?.id || memberProfile.discordId;
    const token = userSession?.accessToken;
    setIsLoadingTrainingSorties(true);
    try {
      const res = await fetchTrainingSorties(
        baseUrl,
        { discord_id: discordId || undefined },
        token
      );
      setTrainingSortiesList(res.sorties);
      setTrainingSortiesPermissions(res.permissions);
      if (res.rsvp_options) {
        setTrainingRsvpOptions(res.rsvp_options);
      }
      if (res.training_maps && res.training_maps.length > 0) {
        setTrainingMapsList(res.training_maps);
        setSelectedTrainingMapId((prev) => {
          if (prev && res.training_maps!.some((m) => m.id === prev)) {
            return prev;
          }
          return res.training_maps![0]?.id ?? null;
        });
      }
    } catch (err) {
      console.warn('refreshTrainingSorties error:', err);
    } finally {
      setIsLoadingTrainingSorties(false);
    }
  }, [memberProfile.discordId, settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]);

  useEffect(() => {
    addLog('info', 'SYSTEM', `${STATIC_CONFIG.appTitle} initialized.`);
    if (isTauriRuntime()) {
      refreshDcsEnv();
      checkForAppUpdateAction();
    }

    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

    const persistSanitizedSession = (next: DiscordUserSession) => {
      const sanitized = sanitizeSessionForStorage(next);
      setUserSession(sanitized);
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sanitized));
      return sanitized;
    };

    const clearInvalidSession = (reason?: string) => {
      setUserSession(null);
      localStorage.removeItem(STORAGE_KEYS.SESSION);
      if (reason) {
        addLog('warn', 'AUTH', reason);
      }
    };

    if (window.location.hash.includes('access_token=')) {
      const params = new URLSearchParams(window.location.hash.slice(1));
      const discordToken = params.get('access_token');
      const returnedState = params.get('state');
      window.history.replaceState({}, document.title, window.location.pathname);

      let expectedState: string | null = null;
      try {
        expectedState = window.sessionStorage?.getItem('gtfo_oauth_state') ?? null;
        window.sessionStorage?.removeItem('gtfo_oauth_state');
      } catch {
        expectedState = null;
      }

      if (expectedState && returnedState !== expectedState) {
        clearInvalidSession('OAuth state mismatch (possible CSRF). Please sign in again.');
        return;
      }

      if (discordToken) {
        verifyDiscordAccessToken(discordToken)
          .then(async (session) => {
            if (!session.isGuildMember || session.tier === 'guest') {
              persistSanitizedSession({ ...session, hasPortalToken: false, portalTokenExpiresAt: null });
              return;
            }
            const exchange = await exchangeDiscordTokenForPortalToken(baseUrl, discordToken);
            const sanitized = persistSanitizedSession({
              ...session,
              tier:
                exchange.tier === 'core' || exchange.tier === 'community'
                  ? exchange.tier
                  : session.tier,
              roleIds:
                exchange.roleIds && exchange.roleIds.length > 0
                  ? exchange.roleIds
                  : session.roleIds,
              serverNickname: exchange.serverNickname ?? session.serverNickname,
              hasPortalToken: true,
              portalTokenExpiresAt: exchange.expiresAt ?? null,
            });
            addLog(
              'success',
              'AUTH',
              `Authenticated as ${sanitized.globalName} — Assigned Tier: ${sanitized.tier.toUpperCase()}`
            );
          })
          .catch((err) => {
            clearInvalidSession(`Portal authentication error: ${String(err)}`);
          });
      }
    } else if (userSession) {
      const cachedSession = userSession;
      getPortalTokenStatusCommand()
        .then(async (status) => {
          if (status.hasToken) {
            const sanitized = persistSanitizedSession({
              ...cachedSession,
              hasPortalToken: true,
            });

            const expiresMs = sanitized.portalTokenExpiresAt
              ? Date.parse(sanitized.portalTokenExpiresAt)
              : NaN;
            const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
            const shouldRefresh =
              !Number.isFinite(expiresMs) || expiresMs - Date.now() <= sevenDaysMs;

            if (shouldRefresh) {
              try {
                const refreshed = await refreshPortalTokenCommand(baseUrl);
                persistSanitizedSession({
                  ...sanitized,
                  hasPortalToken: true,
                  portalTokenExpiresAt: refreshed.expiresAt ?? sanitized.portalTokenExpiresAt ?? null,
                });
              } catch (refreshErr) {
                if (isUnauthorizedError(refreshErr)) {
                  clearInvalidSession('Portal session expired or revoked. Please sign in with Discord.');
                }
              }
            } else {
              void syncPortalSessionTimezone(baseUrl);
            }
            return;
          }

          if (cachedSession.accessToken) {
            try {
              const fresh = await verifyDiscordAccessToken(cachedSession.accessToken);
              if (!fresh.isGuildMember || fresh.tier === 'guest') {
                persistSanitizedSession({ ...fresh, hasPortalToken: false, portalTokenExpiresAt: null });
                return;
              }
              const exchange = await exchangeDiscordTokenForPortalToken(
                baseUrl,
                cachedSession.accessToken
              );
              persistSanitizedSession({
                ...fresh,
                tier:
                  exchange.tier === 'core' || exchange.tier === 'community'
                    ? exchange.tier
                    : fresh.tier,
                roleIds:
                  exchange.roleIds && exchange.roleIds.length > 0
                    ? exchange.roleIds
                    : fresh.roleIds,
                serverNickname: exchange.serverNickname ?? fresh.serverNickname,
                hasPortalToken: true,
                portalTokenExpiresAt: exchange.expiresAt ?? null,
              });
              addLog('success', 'AUTH', 'Upgraded existing session to secure portal token.');
            } catch {
              clearInvalidSession('Saved Discord session expired. Please sign in again.');
            }
            return;
          }

          clearInvalidSession();
        })
        .catch(() => {
          // If secure store status check fails unexpectedly, keep cached only if already marked
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const unsubscribe = onPortalUnauthorized((reason) => {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      void logoutPortalSessionCommand(baseUrl);
      setUserSession(null);
      try {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        localStorage.removeItem('gtfo_cached_discord_user');
      } catch {
        // ignore storage errors
      }
      addLog('warn', 'AUTH', `${reason} Please sign in with Discord again.`);
    });
    return unsubscribe;
  }, [addLog, settings.memberPortalApiUrl]);

  useEffect(() => {
    let cancelled = false;

    if (
      userSession?.id &&
      userSession.isGuildMember &&
      userSession.tier !== 'guest' &&
      userSession.hasPortalToken
    ) {
      const cached = loadCachedHomeLayout(userSession.id);
      setHomeLayout(cached || buildDefaultHomeLayout());

      const cachedWalkthrough = loadCachedWalkthroughState(userSession.id);
      setWalkthroughState(cachedWalkthrough);

      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      setIsSyncingHomeLayout(true);
      fetchRemoteHomeLayout(baseUrl, userSession.id, userSession.accessToken)
        .then((remote) => {
          reconcileRemoteHomeLayout(userSession.id, remote);
        })
        .finally(() => {
          setIsSyncingHomeLayout(false);
        });

      if (hasSeenCurrentWalkthrough(cachedWalkthrough)) {
        setWalkthroughRemoteCheckedForId(userSession.id);
      } else {
        setWalkthroughRemoteCheckedForId(null);
        fetchRemoteWalkthroughState(baseUrl, userSession.id, userSession.accessToken)
          .then((remoteWalkthrough) => {
            if (cancelled) return;
            if (hasSeenCurrentWalkthrough(remoteWalkthrough)) {
              setWalkthroughState(remoteWalkthrough);
              saveCachedWalkthroughState(userSession.id, remoteWalkthrough!);
            }
          })
          .finally(() => {
            if (!cancelled) {
              setWalkthroughRemoteCheckedForId(userSession.id);
            }
          });
      }

      void syncMemberPortal().finally(() => {
        syncManifest();
        syncFlightPlans();
        syncCalendarEvents();
        syncAnnouncements();
        refreshTaskforceData();
        refreshElectionsSummary();
        refreshYearInReviewVisibility();
        refreshPendingHeroImagesCount();
        refreshPendingKudosCount();
        refreshCampaigns();
        refreshTrainingMaps();
        refreshTrainingSorties();
        const mentionBaseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        void ensureMentionCatalogLoaded(mentionBaseUrl, userSession.accessToken);
      });
    } else {
      setWalkthroughRemoteCheckedForId(null);
      invalidateMentionCatalog();
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    userSession?.id,
    userSession?.isGuildMember,
    userSession?.tier,
    userSession?.hasPortalToken,
  ]);

  const isPinnedCampaignWidgetEnabled = useMemo(() => {
    return (homeLayout.widgets || []).some((w) => w.id === 'pinned_campaign' && w.enabled);
  }, [homeLayout.widgets]);

  const pinnedCampaignId = useMemo(() => {
    if (!isPinnedCampaignWidgetEnabled) {
      return null;
    }

    const explicitId =
      homeLayout.pinnedCampaignId !== undefined
        ? homeLayout.pinnedCampaignId
        : (settings.pinnedCampaignId ?? null);

    const activeCampaigns = campaignsList.filter((c) => c.isActive);
    if (
      explicitId !== null &&
      (activeCampaigns.length === 0 || activeCampaigns.some((c) => c.id === explicitId))
    ) {
      return explicitId;
    }

    return activeCampaigns[0]?.id ?? null;
  }, [
    campaignsList,
    homeLayout.pinnedCampaignId,
    isPinnedCampaignWidgetEnabled,
    settings.pinnedCampaignId,
  ]);

  const updateHomeLayout = useCallback(
    (widgets: HomeWidgetItem[]) => {
      const normalizedWidgets = widgets.map((w, idx) => ({
        ...w,
        order: idx,
      }));
      const isPinnedEnabled = normalizedWidgets.some(
        (w) => w.id === 'pinned_campaign' && w.enabled
      );
      const nextPinnedId = isPinnedEnabled
        ? (pinnedCampaignId ?? campaignsList.find((c) => c.isActive)?.id ?? null)
        : null;

      setSettings((prev) => {
        const next: AppSettings = { ...prev, pinnedCampaignId: nextPinnedId };
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
        return next;
      });

      const nextLayout: HomeLayoutPreferences = {
        version: 1,
        updatedAt: new Date().toISOString(),
        pinnedCampaignId: nextPinnedId,
        widgets: normalizedWidgets,
      };
      const targetDiscordId = userSession?.id || memberProfile.discordId;
      setHomeLayout(nextLayout);
      saveCachedHomeLayout(targetDiscordId, nextLayout);

      if (targetDiscordId) {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        setIsSyncingHomeLayout(true);
        saveRemoteHomeLayout(baseUrl, targetDiscordId, nextLayout, userSession?.accessToken).finally(
          () => {
            setIsSyncingHomeLayout(false);
          }
        );
      }
    },
    [
      campaignsList,
      memberProfile.discordId,
      pinnedCampaignId,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const pinCampaignToHome = useCallback(
    (campaignId: number | null) => {
      setSettings((prev) => {
        const next: AppSettings = { ...prev, pinnedCampaignId: campaignId };
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
        return next;
      });

      const baseWidgets = homeLayout.widgets || [];
      const updatedWidgets = baseWidgets.map((w) =>
        w.id === 'pinned_campaign' ? { ...w, enabled: campaignId !== null } : w
      );
      const hasPinnedWidget = updatedWidgets.some((w) => w.id === 'pinned_campaign');
      const finalWidgets =
        campaignId !== null && !hasPinnedWidget
          ? [
              ...updatedWidgets,
              {
                id: 'pinned_campaign' as const,
                enabled: true,
                colSpan: 6 as const,
                order: updatedWidgets.length,
              },
            ]
          : updatedWidgets;

      const nextLayout: HomeLayoutPreferences = {
        version: homeLayout.version || 1,
        updatedAt: new Date().toISOString(),
        pinnedCampaignId: campaignId,
        widgets: finalWidgets.map((w, idx) => ({ ...w, order: idx })),
      };

      const targetDiscordId = userSession?.id || memberProfile.discordId;
      setHomeLayout(nextLayout);
      saveCachedHomeLayout(targetDiscordId, nextLayout);

      if (targetDiscordId) {
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        setIsSyncingHomeLayout(true);
        saveRemoteHomeLayout(baseUrl, targetDiscordId, nextLayout, userSession?.accessToken).finally(
          () => {
            setIsSyncingHomeLayout(false);
          }
        );
      }

      addLog(
        'info',
        'PORTAL',
        campaignId !== null
          ? `Pinned campaign #${campaignId} to Home dashboard.`
          : 'Unpinned campaign from Home dashboard.'
      );
    },
    [
      addLog,
      homeLayout,
      memberProfile.discordId,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const resetHomeLayout = useCallback(() => {
    const defaultLayout = buildDefaultHomeLayout();
    const targetDiscordId = userSession?.id || memberProfile.discordId;
    setSettings((prev) => {
      const next: AppSettings = { ...prev, pinnedCampaignId: null };
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
      return next;
    });
    setHomeLayout(defaultLayout);
    saveCachedHomeLayout(targetDiscordId, defaultLayout);

    if (targetDiscordId) {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      setIsSyncingHomeLayout(true);
      saveRemoteHomeLayout(baseUrl, targetDiscordId, defaultLayout, userSession?.accessToken).finally(
        () => {
          setIsSyncingHomeLayout(false);
        }
      );
    }
  }, [
    memberProfile.discordId,
    settings.memberPortalApiUrl,
    userSession?.accessToken,
    userSession?.id,
  ]);

  const backgroundSyncHandlersRef = useRef<{
    syncManifest: () => Promise<void>;
    syncMemberPortal: () => Promise<void>;
    syncFlightPlans: () => Promise<void>;
    syncCalendarEvents: () => Promise<void>;
    syncAnnouncements: () => Promise<void>;
    refreshCampaigns: () => Promise<void>;
    refreshTrainingMaps: () => Promise<void>;
    refreshTrainingSorties: () => Promise<void>;
    checkForAppUpdateAction: (options?: { force?: boolean }) => Promise<AppUpdateInfo>;
    isPortalAuthenticated: boolean;
    pollingIntervalMinutes: number;
    notifyAppUpdates: boolean;
  } | null>(null);

  // Native heartbeat + fallback interval + window resume sync (stays active when minimized to tray)
  useEffect(() => {
    const runDueBackgroundTasks = () => {
      const handlers = backgroundSyncHandlersRef.current;
      if (!handlers) return;
      const {
        syncManifest: doSyncManifest,
        syncMemberPortal: doSyncMemberPortal,
        syncFlightPlans: doSyncFlightPlans,
        syncCalendarEvents: doSyncCalendarEvents,
        syncAnnouncements: doSyncAnnouncements,
        refreshCampaigns: doRefreshCampaigns,
        refreshTrainingMaps: doRefreshTrainingMaps,
        refreshTrainingSorties: doRefreshTrainingSorties,
        checkForAppUpdateAction: doCheckUpdate,
        isPortalAuthenticated,
        pollingIntervalMinutes,
        notifyAppUpdates,
      } = handlers;

      const now = Date.now();
      if (
        pollingIntervalMinutes > 0 &&
        now - lastBackgroundSyncRef.current >= pollingIntervalMinutes * 60 * 1000
      ) {
        lastBackgroundSyncRef.current = now;
        doSyncManifest();
        if (isPortalAuthenticated) {
          doSyncMemberPortal();
          doSyncFlightPlans();
          doSyncCalendarEvents();
          doSyncAnnouncements();
          doRefreshCampaigns();
          doRefreshTrainingMaps();
          doRefreshTrainingSorties();
        }
      }

      const updateIntervalMinutes =
        pollingIntervalMinutes > 0
          ? Math.min(10, pollingIntervalMinutes)
          : notifyAppUpdates
          ? 10
          : 0;
      if (
        updateIntervalMinutes > 0 &&
        now - lastAppUpdateCheckRef.current >= updateIntervalMinutes * 60 * 1000
      ) {
        doCheckUpdate().catch(() => {});
      }
    };

    const handleResumeSync = () => {
      const handlers = backgroundSyncHandlersRef.current;
      if (!handlers) return;

      const now = Date.now();
      // Throttle resume sync to once every 2 minutes
      if (now - lastFocusSyncRef.current < 2 * 60 * 1000) return;
      lastFocusSyncRef.current = now;

      const {
        syncManifest: doSyncManifest,
        syncMemberPortal: doSyncMemberPortal,
        syncFlightPlans: doSyncFlightPlans,
        syncCalendarEvents: doSyncCalendarEvents,
        syncAnnouncements: doSyncAnnouncements,
        refreshCampaigns: doRefreshCampaigns,
        refreshTrainingMaps: doRefreshTrainingMaps,
        refreshTrainingSorties: doRefreshTrainingSorties,
        checkForAppUpdateAction: doCheckUpdate,
        isPortalAuthenticated,
        pollingIntervalMinutes,
        notifyAppUpdates,
      } = handlers;

      if (pollingIntervalMinutes > 0) {
        lastBackgroundSyncRef.current = now;
        doSyncManifest();
        if (isPortalAuthenticated) {
          doSyncMemberPortal();
          doSyncFlightPlans();
          doSyncCalendarEvents();
          doSyncAnnouncements();
          doRefreshCampaigns();
          doRefreshTrainingMaps();
          doRefreshTrainingSorties();
        }
      }

      if (pollingIntervalMinutes > 0 || notifyAppUpdates) {
        doCheckUpdate().catch(() => {});
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        handleResumeSync();
      }
    };

    const intervalId = setInterval(runDueBackgroundTasks, 60 * 1000);
    let disposed = false;
    let unlistenHeartbeat: (() => void) | undefined;
    let unlistenWindowRestored: (() => void) | undefined;

    if (isTauriRuntime()) {
      listen('background-heartbeat', () => {
        runDueBackgroundTasks();
      }).then((fn) => {
        if (disposed) {
          fn();
          return;
        }
        unlistenHeartbeat = fn;
      });

      listen('window-restored', () => {
        handleResumeSync();
      }).then((fn) => {
        if (disposed) {
          fn();
          return;
        }
        unlistenWindowRestored = fn;
      });
    }

    window.addEventListener('focus', handleResumeSync);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      clearInterval(intervalId);
      if (unlistenHeartbeat) unlistenHeartbeat();
      if (unlistenWindowRestored) unlistenWindowRestored();
      window.removeEventListener('focus', handleResumeSync);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Notify when new remote announcements are broadcast in manifest
  useEffect(() => {
    if (manifest.announcement?.message) {
      const annKey = `announcement:${manifest.announcement.title || ''}:${manifest.announcement.message}`;
      addNotification({
        title: manifest.announcement.title || 'GTFO Announcement',
        message: formatDiscordTimestampsInText(manifest.announcement.message),
        category: 'announcement',
        actionTab: 'home',
        fingerprint: annKey,
      });
    }
  }, [manifest.announcement, addNotification]);

  useEffect(() => {
    const activePath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    if (activePath && manifest.assets.length > 0) {
      rescanLocalAssets();
    } else if (manifest.assets.length === 0) {
      setInstalledAssets({});
      setHasCompletedAssetScan(false);
    }
  }, [dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath, manifest.assets, rescanLocalAssets]);

  const [dcsNicknameInfo, setDcsNicknameInfo] = useState<DcsNicknameInfo | null>(null);
  const [isLoadingNickname, setIsLoadingNickname] = useState<boolean>(false);

  const expectedDcsNickname = useMemo(() => {
    return formatExpectedDcsNickname(
      memberProfile?.callsign || userSession?.globalName || userSession?.username || 'Aviator',
      userSession?.serverNickname
    );
  }, [
    memberProfile?.callsign,
    userSession?.globalName,
    userSession?.username,
    userSession?.serverNickname,
  ]);

  const isNicknameMatching = useMemo(() => {
    if (!dcsNicknameInfo?.currentNickname) return false;
    return dcsNicknameInfo.currentNickname.trim() === expectedDcsNickname.trim();
  }, [dcsNicknameInfo?.currentNickname, expectedDcsNickname]);

  const refreshDcsNickname = useCallback(async () => {
    if (!isTauriRuntime()) return;
    const activePath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    if (!activePath) return;
    setIsLoadingNickname(true);
    try {
      const info = await getDcsNicknameCommand(activePath);
      setDcsNicknameInfo(info);
    } catch (err) {
      console.error('Failed to get DCS nickname:', err);
    } finally {
      setIsLoadingNickname(false);
    }
  }, [settings.dcsSavedGamesPath, dcsEnv?.activeSavedGamesPath]);

  const updateDcsNickname = useCallback(
    async (newNickname: string) => {
      const activePath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      if (!activePath) throw new Error('DCS Saved Games path not determined');
      setIsLoadingNickname(true);
      try {
        const info = await updateDcsNicknameCommand(newNickname, activePath);
        setDcsNicknameInfo(info);
        addLog('success', 'SYSTEM', `DCS nickname updated in slot #1: "${newNickname}"`);
        return info;
      } catch (err: any) {
        addLog('error', 'SYSTEM', `Failed to update DCS nickname: ${err?.message || err}`);
        throw err;
      } finally {
        setIsLoadingNickname(false);
      }
    },
    [settings.dcsSavedGamesPath, dcsEnv?.activeSavedGamesPath, addLog]
  );

  useEffect(() => {
    const activePath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    if (activePath) {
      refreshDcsNickname();
    }
  }, [dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath, refreshDcsNickname]);

  const canAccessAsset = useCallback(
    (asset: AssetItem): boolean => {
      if (!canViewSection('assets')) {
        return false;
      }
      if (asset.requiredTier === 'community') {
        return effectiveTier === 'community' || effectiveTier === 'core';
      }
      if (asset.requiredTier === 'core') {
        return Boolean(permissions.views.core_assets);
      }
      return false;
    },
    [canViewSection, effectiveTier, permissions.views.core_assets]
  );

  const isRequiredForCurrentUser = useCallback(
    (asset: AssetItem): boolean => {
      if (asset.requirementLevel === 'required_all') {
        return true;
      }
      if (asset.requirementLevel === 'required_core' && effectiveTier === 'core') {
        return true;
      }
      return false;
    },
    [effectiveTier]
  );

  const isUpdateAvailable = useCallback(
    (asset: AssetItem): boolean => {
      const installed = installedAssets[asset.id];
      if (!installed) return false;
      return installed.installedVersion !== asset.version;
    },
    [installedAssets]
  );

  const outdatedAssets = useMemo(() => {
    return manifest.assets.filter((asset) => isUpdateAvailable(asset));
  }, [manifest.assets, isUpdateAvailable]);

  // Notify when new updates for installed assets become available
  useEffect(() => {
    if (!hasCompletedAssetScan || manifest.assets.length === 0) {
      return;
    }

    const prevSnapshot = readSeenFingerprintSnapshot(STORAGE_KEYS.SEEN_ASSET_UPDATES);
    if (!prevSnapshot.initialized) {
      const seedItems: Record<string, string> = {};
      outdatedAssets.forEach((asset) => {
        seedItems[asset.id] = `asset_update:${asset.id}:${asset.version}`;
      });
      writeSeenFingerprintSnapshot(
        STORAGE_KEYS.SEEN_ASSET_UPDATES,
        { initialized: true, items: seedItems },
        300,
        Object.keys(seedItems)
      );
      return;
    }

    const nextItems: Record<string, string> = { ...prevSnapshot.items };
    const currentIds = new Set<string>();
    let toastedCount = 0;

    outdatedAssets.forEach((asset) => {
      const key = `asset_update:${asset.id}:${asset.version}`;
      currentIds.add(asset.id);
      const prevKey = prevSnapshot.items[asset.id];
      nextItems[asset.id] = key;

      if (settings.notifyAssetUpdates && prevKey !== key) {
        addNotification(
          {
            title: `Update Ready: ${asset.name}`,
            message: `Version v${asset.version} is now available in the GTFO manifest.`,
            category: asset.category === 'livery' ? 'livery' : 'mod',
            actionTab: 'library',
            actionAssetId: asset.id,
            fingerprint: key,
          },
          { suppressDesktopToast: toastedCount >= 3 }
        );
        toastedCount++;
      }
    });

    writeSeenFingerprintSnapshot(
      STORAGE_KEYS.SEEN_ASSET_UPDATES,
      { initialized: true, items: nextItems },
      300,
      currentIds
    );
  }, [
    outdatedAssets,
    settings.notifyAssetUpdates,
    addNotification,
    hasCompletedAssetScan,
    manifest.assets.length,
  ]);

  const missingRequiredAssets = useMemo(() => {
    return manifest.assets.filter(
      (asset) =>
        isRequiredForCurrentUser(asset) &&
        canAccessAsset(asset) &&
        (!installedAssets[asset.id] || isUpdateAvailable(asset))
    );
  }, [manifest.assets, isRequiredForCurrentUser, canAccessAsset, installedAssets, isUpdateAvailable]);

  const runSingleAssetInstall = useCallback(
    async (asset: AssetItem) => {
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      addLog(
        'info',
        'INSTALLER',
        `Starting deployment of "${asset.name}" (${asset.version}) -> ${targetBase}\\${asset.targetFolder.replace(
          /\//g,
          '\\'
        )}`
      );

      setInstallBatch((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          items: prev.items.map((item) =>
            item.assetId === asset.id
              ? { ...item, status: 'active', errorMessage: undefined }
              : item
          ),
        };
      });

      setActiveDownloads((prev) => ({
        ...prev,
        [asset.id]: {
          assetId: asset.id,
          stage: 'connecting',
          bytesDownloaded: 0,
          totalBytes: asset.fileSizeBytes,
          percent: 1,
          message: 'Initializing deployment...',
        },
      }));

      try {
        const record = await installAssetCommand(
          asset,
          targetBase,
          settings.verifyFileHash,
          (progress) => {
            setActiveDownloads((prev) => ({
              ...prev,
              [asset.id]: progress,
            }));
          }
        );

        setInstalledAssets((prev) => {
          const next = { ...prev, [asset.id]: record };
          persistInstalledMap(next);
          return next;
        });

        setLastVerifyResults((prev) => ({
          ...prev,
          [asset.id]: {
            valid: true,
            missingFiles: [],
            modifiedFiles: [],
            checkedCount: record.extractedFiles.length,
          },
        }));

        setRepairPrompt((prev) => (prev && prev.record.assetId === asset.id ? null : prev));

        setActiveDownloads((prev) => ({
          ...prev,
          [asset.id]: {
            assetId: asset.id,
            stage: 'completed',
            bytesDownloaded: asset.fileSizeBytes,
            totalBytes: asset.fileSizeBytes,
            percent: 100,
            message: `Installed ${asset.name}`,
          },
        }));

        setInstallBatch((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.assetId === asset.id
                ? { ...item, status: 'completed', errorMessage: undefined }
                : item
            ),
          };
        });

        addLog(
          'success',
          'INSTALLER',
          `Successfully deployed "${asset.name}" (${asset.version}) to ${record.installedPath}`
        );
      } catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        addLog('error', 'INSTALLER', `Deployment failed for "${asset.name}": ${errMsg}`);

        setActiveDownloads((prev) => ({
          ...prev,
          [asset.id]: {
            assetId: asset.id,
            stage: 'error',
            bytesDownloaded: 0,
            totalBytes: asset.fileSizeBytes,
            percent: 0,
            message: errMsg,
          },
        }));

        setInstallBatch((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            items: prev.items.map((item) =>
              item.assetId === asset.id
                ? { ...item, status: 'error', errorMessage: errMsg }
                : item
            ),
          };
        });
      } finally {
        activeOrQueuedAssetIdsRef.current.delete(asset.id);
        setTimeout(() => {
          if (activeOrQueuedAssetIdsRef.current.has(asset.id)) {
            return;
          }
          setActiveDownloads((prev) => {
            if (!prev[asset.id]) return prev;
            const copy = { ...prev };
            delete copy[asset.id];
            return copy;
          });
        }, 1000);
      }
    },
    [
      addLog,
      dcsEnv?.activeSavedGamesPath,
      persistInstalledMap,
      settings.dcsSavedGamesPath,
      settings.verifyFileHash,
    ]
  );

  useEffect(() => {
    installRunnerRef.current = runSingleAssetInstall;
  }, [runSingleAssetInstall]);

  const processInstallQueue = useCallback(async () => {
    if (isProcessingInstallQueueRef.current) {
      return;
    }
    isProcessingInstallQueueRef.current = true;
    try {
      while (installQueueRef.current.length > 0) {
        const task = installQueueRef.current.shift();
        if (!task) continue;
        await installRunnerRef.current(task.asset);
        task.resolve();
      }
    } finally {
      isProcessingInstallQueueRef.current = false;
      if (installQueueRef.current.length === 0) {
        setInstallBatch((prev) => {
          if (!prev) return prev;
          const stillBusy = prev.items.some(
            (item) => item.status === 'queued' || item.status === 'active'
          );
          if (stillBusy) return prev;
          return {
            ...prev,
            completedAt: Date.now(),
          };
        });
      }
    }
  }, []);

  const enqueueAssetsForInstall = useCallback(
    async (assets: AssetItem[], label: string): Promise<void> => {
      if (assets.length === 1 && !canAccessAsset(assets[0])) {
        const asset = assets[0];
        addLog(
          'warn',
          'AUTH',
          `Access denied for "${asset.name}": Requires ${
            asset.requiredTier === 'core' ? 'CORE Member' : 'Community Member'
          } Discord role.`
        );
        setLoginModalOpen(true);
        return;
      }

      const eligible = assets.filter(
        (asset) => canAccessAsset(asset) && !activeOrQueuedAssetIdsRef.current.has(asset.id)
      );
      if (eligible.length === 0) {
        return;
      }

      const newItems: InstallQueueItem[] = eligible.map((asset) => {
        activeOrQueuedAssetIdsRef.current.add(asset.id);
        return {
          assetId: asset.id,
          name: asset.name,
          category: asset.category,
          aircraftOrModule: asset.aircraftOrModule,
          version: asset.version,
          fileSizeBytes: asset.fileSizeBytes,
          status: 'queued',
        };
      });

      setActiveDownloads((prev) => {
        const next = { ...prev };
        for (const asset of eligible) {
          next[asset.id] = {
            assetId: asset.id,
            stage: 'queued',
            bytesDownloaded: 0,
            totalBytes: asset.fileSizeBytes,
            percent: 0,
            message: 'Queued for deployment...',
          };
        }
        return next;
      });

      setInstallBatch((prev) => {
        if (prev && prev.completedAt === null) {
          const incomingIds = new Set(newItems.map((i) => i.assetId));
          const mergedItems = [
            ...prev.items.filter((item) => !incomingIds.has(item.assetId)),
            ...newItems,
          ];
          const hasMods = mergedItems.some((item) => item.category !== 'livery');
          const hasLiveries = mergedItems.some((item) => item.category === 'livery');
          const nextLabel =
            hasMods && hasLiveries ? 'Installing Mods & Liveries' : prev.label || label;
          return {
            ...prev,
            label: nextLabel,
            items: mergedItems,
          };
        }
        return {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          label,
          items: newItems,
          startedAt: Date.now(),
          completedAt: null,
        };
      });

      const taskPromises = eligible.map(
        (asset) =>
          new Promise<void>((resolve) => {
            installQueueRef.current.push({ asset, resolve });
          })
      );

      void processInstallQueue();
      await Promise.all(taskPromises);
    },
    [addLog, canAccessAsset, processInstallQueue]
  );

  const installAsset = useCallback(
    async (asset: AssetItem) => {
      const label = asset.category === 'livery' ? 'Installing Livery' : 'Installing Mod';
      await enqueueAssetsForInstall([asset], label);
    },
    [enqueueAssetsForInstall]
  );

  const dismissInstallBatch = useCallback(() => {
    setInstallBatch((prev) => {
      if (!prev || prev.completedAt === null) return prev;
      return null;
    });
  }, []);

  const retryFailedInstalls = useCallback(async () => {
    if (!installBatch) return;
    const failedIds = new Set(
      installBatch.items.filter((item) => item.status === 'error').map((item) => item.assetId)
    );
    if (failedIds.size === 0) return;
    const failedAssets = manifest.assets.filter((asset) => failedIds.has(asset.id));
    if (failedAssets.length === 0) return;
    await enqueueAssetsForInstall(failedAssets, 'Retrying Failed Installs');
  }, [enqueueAssetsForInstall, installBatch, manifest.assets]);

  const uninstallAsset = useCallback(
    async (assetId: string) => {
      const record = installedAssets[assetId];
      if (!record) return;

      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      addLog('info', 'INSTALLER', `Removing "${record.name}" from ${record.installedPath}...`);
      try {
        await uninstallAssetCommand(record, targetBase);
        setInstalledAssets((prev) => {
          const next = { ...prev };
          delete next[assetId];
          persistInstalledMap(next);
          return next;
        });
        addLog('success', 'INSTALLER', `Cleanly uninstalled "${record.name}".`);
      } catch (err) {
        addLog('error', 'INSTALLER', `Failed to uninstall "${record.name}": ${String(err)}`);
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, installedAssets, persistInstalledMap, settings.dcsSavedGamesPath]
  );

  const verifyAsset = useCallback(
    async (assetId: string): Promise<boolean> => {
      const record = installedAssets[assetId];
      if (!record) return false;

      const remoteAsset = manifest.assets.find((a) => a.id === assetId);
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      setVerifyingAssetId(assetId);
      addLog('info', 'INSTALLER', `Verifying local file integrity for "${record.name}"...`);
      try {
        const res = await verifyAssetIntegrityCommand(record, remoteAsset, targetBase);
        setLastVerifyResults((prev) => ({
          ...prev,
          [assetId]: res,
        }));

        if (res.valid) {
          addLog(
            'success',
            'INSTALLER',
            `Integrity check passed for "${record.name}" (${
              res.checkedCount || record.extractedFiles.length
            } file(s) verified).`
          );
          return true;
        } else {
          const missingCount = res.missingFiles.length;
          const modifiedCount = res.modifiedFiles?.length || 0;
          addLog(
            'warn',
            'INSTALLER',
            `Integrity mismatch for "${record.name}": ${missingCount} missing, ${modifiedCount} modified file(s).`
          );
          setRepairPrompt({
            asset: remoteAsset,
            record,
            result: res,
          });
          return false;
        }
      } catch (err) {
        addLog('error', 'INSTALLER', `Integrity check error: ${String(err)}`);
        return false;
      } finally {
        setVerifyingAssetId(null);
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, installedAssets, manifest.assets, settings.dcsSavedGamesPath]
  );

  const updateAllOutdated = useCallback(async () => {
    const accessible = outdatedAssets.filter((asset) => canAccessAsset(asset));
    await enqueueAssetsForInstall(accessible, 'Updating Outdated Assets');
  }, [canAccessAsset, enqueueAssetsForInstall, outdatedAssets]);

  const installAllRequiredForUser = useCallback(async () => {
    await enqueueAssetsForInstall(missingRequiredAssets, 'Installing Required Assets');
  }, [enqueueAssetsForInstall, missingRequiredAssets]);

  const installRequiredMods = useCallback(async () => {
    const requiredMods = missingRequiredAssets.filter((a) => a.category === 'mod');
    await enqueueAssetsForInstall(requiredMods, 'Installing Required Mods');
  }, [enqueueAssetsForInstall, missingRequiredAssets]);

  const installRequiredLiveries = useCallback(async () => {
    const requiredLiveries = missingRequiredAssets.filter((a) => a.category === 'livery');
    await enqueueAssetsForInstall(requiredLiveries, 'Installing Required Liveries');
  }, [enqueueAssetsForInstall, missingRequiredAssets]);

  const checklistSummary: ChecklistSummary = useMemo(() => {
    const isDcsBotLinked = Boolean(
      memberProfile?.dcsUcid && memberProfile.dcsUcid.trim().length > 0
    );

    if (!isTauriRuntime()) {
      const totalSteps = 1;
      const completedSteps = isDcsBotLinked ? 1 : 0;
      return {
        isModsComplete: true,
        isLiveriesComplete: true,
        isNickComplete: true,
        isDcsBotLinked,
        completedSteps,
        totalSteps,
        pendingCount: totalSteps - completedSteps,
        allComplete: completedSteps === totalSteps,
      };
    }

    const requiredMods = manifest.assets.filter(
      (a) => a.category === 'mod' && isRequiredForCurrentUser(a) && canAccessAsset(a)
    );
    const missingRequiredMods = missingRequiredAssets.filter((a) => a.category === 'mod');
    const installedModsCount = Object.values(installedAssets).filter(
      (a) =>
        a.category === 'mod' ||
        manifest.assets.find((m) => m.id === a.assetId)?.category === 'mod'
    ).length;
    const isModsComplete =
      requiredMods.length > 0
        ? missingRequiredMods.length === 0
        : installedModsCount > 0 || manifest.assets.filter((a) => a.category === 'mod').length === 0;

    const requiredLiveries = manifest.assets.filter(
      (a) => a.category === 'livery' && isRequiredForCurrentUser(a) && canAccessAsset(a)
    );
    const missingRequiredLiveries = missingRequiredAssets.filter((a) => a.category === 'livery');
    const installedLiveriesCount = Object.values(installedAssets).filter(
      (a) =>
        a.category === 'livery' ||
        manifest.assets.find((m) => m.id === a.assetId)?.category === 'livery'
    ).length;
    const isLiveriesComplete =
      requiredLiveries.length > 0
        ? missingRequiredLiveries.length === 0
        : installedLiveriesCount > 0;

    const isNickComplete = isNicknameMatching;

    const totalSteps = 4;
    const completedSteps =
      (isModsComplete ? 1 : 0) +
      (isLiveriesComplete ? 1 : 0) +
      (isNickComplete ? 1 : 0) +
      (isDcsBotLinked ? 1 : 0);
    const pendingCount = totalSteps - completedSteps;
    const allComplete = completedSteps === totalSteps;

    return {
      isModsComplete,
      isLiveriesComplete,
      isNickComplete,
      isDcsBotLinked,
      completedSteps,
      totalSteps,
      pendingCount,
      allComplete,
    };
  }, [
    manifest.assets,
    isRequiredForCurrentUser,
    canAccessAsset,
    missingRequiredAssets,
    installedAssets,
    isNicknameMatching,
    memberProfile?.dcsUcid,
  ]);

  // --- ATC Deployment Actions ---
  const deployAtcDtc = useCallback(
    async (pkg: AtcFlightPlanPackage) => {
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      try {
        const writtenPath = await installAtcDtcFileCommand(targetBase, pkg.dtcPackage);
        setInstalledAtc((prev) => {
          const next: InstalledAtcState = {
            ...prev,
            installedDtcIds: {
              ...prev.installedDtcIds,
              [pkg.id]: {
                installedPath: writtenPath,
                installedAt: new Date().toISOString(),
              },
            },
          };
          persistInstalledAtc(next);
          return next;
        });
        addLog(
          'success',
          'ATC',
          `Deployed DTC cartridge "${pkg.dtcPackage.fileName}" -> ${writtenPath}`
        );
      } catch (err) {
        addLog('error', 'ATC', `Failed deploying DTC for "${pkg.missionTitle}": ${String(err)}`);
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, persistInstalledAtc, settings.dcsSavedGamesPath]
  );

  const mergeAtcRoutePreset = useCallback(
    async (pkg: AtcFlightPlanPackage): Promise<RoutePresetMergeResult | null> => {
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      try {
        const result = await mergeAtcRouteToolPresetCommand(targetBase, pkg.routePreset);
        setInstalledAtc((prev) => {
          const next: InstalledAtcState = {
            ...prev,
            mergedRoutePresets: {
              ...prev.mergedRoutePresets,
              [pkg.id]: {
                theatre: pkg.routePreset.theatre,
                filePath: result.filePath,
                mergedAt: new Date().toISOString(),
              },
            },
          };
          persistInstalledAtc(next);
          return next;
        });
        addLog(
          'success',
          'ATC',
          `Route Tool Preset ["${pkg.routePreset.presetName}"] ${result.action} in ${result.filePath} (${result.presetNames.length} total preset(s) in theatre manifest).`
        );
        return result;
      } catch (err) {
        addLog(
          'error',
          'ATC',
          `Failed merging Route Tool preset for "${pkg.missionTitle}": ${String(err)}`
        );
        return null;
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, persistInstalledAtc, settings.dcsSavedGamesPath]
  );

  const deployAtcKneeboards = useCallback(
    async (pkg: AtcFlightPlanPackage) => {
      if (!pkg.kneeboards.length) return;
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      try {
        for (const kb of pkg.kneeboards) {
          const writtenPath = await installAtcKneeboardCommand(targetBase, pkg, kb);
          setInstalledAtc((prev) => {
            const next: InstalledAtcState = {
              ...prev,
              installedKneeboardIds: {
                ...prev.installedKneeboardIds,
                [kb.id]: {
                  installedPath: writtenPath,
                  installedAt: new Date().toISOString(),
                },
              },
            };
            persistInstalledAtc(next);
            return next;
          });
          addLog('success', 'ATC', `Installed Kneeboard "${kb.title}" -> ${writtenPath}`);
        }
      } catch (err) {
        addLog('error', 'ATC', `Failed deploying Kneeboards for "${pkg.missionTitle}": ${String(err)}`);
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, persistInstalledAtc, settings.dcsSavedGamesPath]
  );

  const deployFullAtcPackage = useCallback(
    async (pkg: AtcFlightPlanPackage) => {
      addLog(
        'info',
        'ATC',
        `Deploying complete ATC Flight Package "${pkg.operationName} // ${pkg.missionTitle}"...`
      );
      await deployAtcDtc(pkg);
      await mergeAtcRoutePreset(pkg);
      await deployAtcKneeboards(pkg);
    },
    [addLog, deployAtcDtc, deployAtcKneeboards, mergeAtcRoutePreset]
  );

  const inspectTheatreRouteLua = useCallback(
    async (theatreFileName: string): Promise<RoutePresetManifestInfo> => {
      const targetBase =
        settings.dcsSavedGamesPath ||
        dcsEnv?.activeSavedGamesPath ||
        'C:\\Users\\Pilot\\Saved Games\\DCS';

      return await inspectAtcRouteToolPresetsCommand(targetBase, theatreFileName);
    },
    [dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath]
  );

  // --- Flight Plans API & Integrations Handlers ---
  const fetchFiledPlans = useCallback(
    async (options?: FetchFiledFlightPlansOptions): Promise<FlightPlanSummary[]> => {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      const token = userSession?.accessToken;
      try {
        const res = await fetchFiledFlightPlans(baseUrl, options || { limit: 50 }, token);
        if (res && Array.isArray(res.plans)) {
          setFiledFlightPlans(res.plans);
          return res.plans;
        }
      } catch (err) {
        console.warn('fetchFiledPlans error:', err);
      }
      return [];
    },
    [settings.memberPortalApiUrl, userSession?.accessToken]
  );

  const syncFlightPlans = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.atc) {
      setMemberFlightPlans([]);
      setFiledFlightPlans([]);
      return;
    }
    setIsLoadingFlightPlans(true);
    addLog('info', 'ATC', 'Fetching Member & Filed Flight Plans from Portal...');
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const discordId = userSession?.id || memberProfile.discordId || '112233445566778899';
    const token = userSession?.accessToken;

    try {
      const [memberRes, sortieRes, filedRes] = await Promise.all([
        fetchMemberFlightPlans(baseUrl, discordId, true, token),
        fetchActiveSortieFlightPlans(baseUrl, token),
        fetchFiledFlightPlans(baseUrl, { limit: 50 }, token),
      ]);

      setMemberFlightPlans(memberRes.plans);
      setMemberFlightPlansMeta({
        total: memberRes.total,
        missions_count: memberRes.missions_count,
        authored_count: memberRes.authored_count,
        private_count: memberRes.private_count,
      });

      const scopeUserId = userSession?.id || memberProfile.discordId || '';
      if (scopeUserId && Array.isArray(memberRes.plans)) {
        const prevSnapshot = readSeenFingerprintSnapshot(
          STORAGE_KEYS.SEEN_FLIGHT_PLANS,
          scopeUserId
        );
        const buildPlanIdentity = (plan: FlightPlanSummary) => {
          const itemId = String(plan.identifier || plan.id);
          const planKey = `flight_plan:${plan.identifier || plan.id}:${plan.updated_at || plan.filed_at || 'v1'}:${plan.is_filed ? '1' : '0'}:${plan.name || ''}`;
          return { itemId, planKey };
        };

        if (!prevSnapshot.initialized) {
          const seedItems: Record<string, string> = {};
          memberRes.plans.forEach((plan) => {
            const { itemId, planKey } = buildPlanIdentity(plan);
            seedItems[itemId] = planKey;
          });
          writeSeenFingerprintSnapshot(
            STORAGE_KEYS.SEEN_FLIGHT_PLANS,
            { userId: scopeUserId, initialized: true, items: seedItems },
            500,
            Object.keys(seedItems)
          );
        } else {
          const nextItems: Record<string, string> = { ...prevSnapshot.items };
          const currentIds = new Set<string>();
          let toastedCount = 0;

          memberRes.plans.forEach((plan) => {
            const { itemId, planKey } = buildPlanIdentity(plan);
            currentIds.add(itemId);
            const prevKey = prevSnapshot.items[itemId];
            nextItems[itemId] = planKey;

            if (settings.notifyFlightPlans && prevKey !== planKey) {
              const cleanTitle =
                plan.callsign && plan.name && plan.callsign !== plan.name
                  ? `${plan.callsign} (${plan.name})`
                  : plan.callsign || plan.name || plan.identifier;
              addNotification(
                {
                  title: cleanTitle,
                  message: `${plan.airframe?.name || 'Aircraft'} — ${plan.departure_airfield || 'DEP'} to ${plan.destination_airfield || 'ARR'}${plan.description ? ` • ${plan.description}` : ''}`,
                  category: 'flight_plan',
                  actionTab: 'atc',
                  actionFlightPlanId: plan.id || plan.identifier,
                  fingerprint: planKey,
                },
                { suppressDesktopToast: toastedCount >= 3 }
              );
              toastedCount++;
            }
          });

          writeSeenFingerprintSnapshot(
            STORAGE_KEYS.SEEN_FLIGHT_PLANS,
            { userId: scopeUserId, initialized: true, items: nextItems },
            500,
            currentIds
          );
        }
      }

      setActiveSortie(sortieRes.active_sortie);
      setActiveSortieFlightPlans(sortieRes.plans);
      if (filedRes && Array.isArray(filedRes.plans)) {
        setFiledFlightPlans(filedRes.plans);
      }

      addLog(
        'success',
        'ATC',
        `Flight Plans synchronized: ${memberRes.plans.length} member plan(s), ${filedRes?.plans?.length || 0} filed with ATC.`
      );
    } catch (err) {
      addLog('warn', 'ATC', `Flight Plans sync warning: ${String(err)}`);
    } finally {
      setIsLoadingFlightPlans(false);
    }
  }, [
    addLog,
    addNotification,
    memberProfile.discordId,
    settings.memberPortalApiUrl,
    settings.notifyFlightPlans,
    userSession?.accessToken,
    userSession?.id,
  ]);

  const syncCalendarEvents = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.calendar) {
      setUpcomingCalendarEvents([]);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const discordId = userSession?.id || memberProfile.discordId;
    const token = userSession?.accessToken;
    const now = new Date();
    const curYear = now.getFullYear();
    const curMonth = now.getMonth() + 1;
    const nextYear = curMonth === 12 ? curYear + 1 : curYear;
    const nextMonth = curMonth === 12 ? 1 : curMonth + 1;

    try {
      const [curRes, nextRes] = await Promise.all([
        fetchCalendarEvents(baseUrl, { year: curYear, month: curMonth, discord_id: discordId }, token),
        fetchCalendarEvents(baseUrl, { year: nextYear, month: nextMonth, discord_id: discordId }, token),
      ]);

      const mergedMap = new Map<string, CalendarEventItem>();
      [...(curRes.events || []), ...(nextRes.events || [])].forEach((ev) => {
        mergedMap.set(ev.uid, ev);
      });

      const nowMs = Date.now();
      const upcoming = Array.from(mergedMap.values())
        .filter((ev) => {
          if (!ev.scheduled_at || ev.is_concluded) return false;
          return new Date(ev.scheduled_at).getTime() >= nowMs - 2 * 60 * 60 * 1000;
        })
        .sort((a, b) => {
          const tA = a.scheduled_at ? new Date(a.scheduled_at).getTime() : 0;
          const tB = b.scheduled_at ? new Date(b.scheduled_at).getTime() : 0;
          return tA - tB;
        });

      setUpcomingCalendarEvents(upcoming);

      const scopeUserId = userSession?.id || memberProfile.discordId || '';
      const prevSnapshot = readSeenFingerprintSnapshot(
        STORAGE_KEYS.SEEN_CALENDAR_EVENTS,
        scopeUserId || undefined
      );

      if (!prevSnapshot.initialized) {
        const seedItems: Record<string, string> = {};
        upcoming.forEach((ev) => {
          seedItems[ev.uid] = `calendar_event:${ev.uid}:${ev.scheduled_at || 'tbd'}`;
        });
        writeSeenFingerprintSnapshot(
          STORAGE_KEYS.SEEN_CALENDAR_EVENTS,
          { userId: scopeUserId || undefined, initialized: true, items: seedItems },
          300,
          Object.keys(seedItems)
        );
      } else {
        const nextItems: Record<string, string> = { ...prevSnapshot.items };
        const currentUids = new Set<string>();
        let toastedCount = 0;

        upcoming.forEach((ev) => {
          const eventKey = `calendar_event:${ev.uid}:${ev.scheduled_at || 'tbd'}`;
          currentUids.add(ev.uid);
          const prevKey = prevSnapshot.items[ev.uid];
          nextItems[ev.uid] = eventKey;

          if (settings.notifyCalendarEvents && prevKey !== eventKey) {
            const dt = ev.scheduled_at ? new Date(ev.scheduled_at) : null;
            const dateLabel =
              dt && !Number.isNaN(dt.getTime())
                ? dt.toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : 'TBD';

            const badge = ev.type === 'campaign' ? 'Operation' : 'Training';

            addNotification(
              {
                title: `${badge}: ${ev.name}`,
                message: `${ev.subtitle ? `${ev.subtitle} • ` : ''}Scheduled for ${dateLabel}`,
                category: 'calendar',
                actionTab: 'calendar',
                actionEventUid: ev.uid,
                fingerprint: eventKey,
              },
              { suppressDesktopToast: toastedCount >= 3 }
            );
            toastedCount++;
          }
        });

        writeSeenFingerprintSnapshot(
          STORAGE_KEYS.SEEN_CALENDAR_EVENTS,
          { userId: scopeUserId || undefined, initialized: true, items: nextItems },
          300,
          currentUids
        );
      }
    } catch {
      // Non-blocking background sync
    }
  }, [
    addNotification,
    memberProfile.discordId,
    settings.memberPortalApiUrl,
    settings.notifyCalendarEvents,
    userSession?.accessToken,
    userSession?.id,
  ]);

  const markAnnouncementSeen = useCallback((announcement: AnnouncementItem) => {
    if (!announcement?.id || !announcement.is_published) return;
    const prevSnapshot = readSeenAnnouncementsSnapshot();
    const nextSnapshot: SeenAnnouncementsSnapshot = {
      initialized: prevSnapshot.initialized,
      items: {
        ...prevSnapshot.items,
        [String(announcement.id)]: buildAnnouncementRecord(announcement),
      },
    };
    writeSeenAnnouncementsSnapshot(nextSnapshot);
  }, []);

  const syncAnnouncements = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.news) {
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const discordId = userSession?.id || memberProfile.discordId;
    const token = userSession?.accessToken;

    try {
      const res = await fetchAnnouncements(
        baseUrl,
        {
          discordId,
          page: 1,
          perPage: 20,
          status: 'published',
        },
        token
      );

      const items = (res.announcements || []).filter((a) => a && a.id && a.is_published);
      const prevSnapshot = readSeenAnnouncementsSnapshot();

      if (!prevSnapshot.initialized) {
        const seedItems: Record<string, SeenAnnouncementRecord> = {};
        items.forEach((item) => {
          seedItems[String(item.id)] = buildAnnouncementRecord(item);
        });
        writeSeenAnnouncementsSnapshot({ initialized: true, items: seedItems });
        return;
      }

      const knownIds = Object.keys(prevSnapshot.items)
        .map(Number)
        .filter(Number.isFinite);
      const minKnownId = knownIds.length >= 20 ? Math.min(...knownIds) : 0;
      const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const nextItems: Record<string, SeenAnnouncementRecord> = { ...prevSnapshot.items };

      // Process oldest-to-newest so newer dispatches land at the top of the Notification Center
      [...items].reverse().forEach((item) => {
        const key = String(item.id);
        const nextRec = buildAnnouncementRecord(item);
        const prevRec = prevSnapshot.items[key];
        nextItems[key] = nextRec;

        if (!settings.notifyAnnouncements) return;

        if (!prevRec) {
          const publishedMs = item.published_at ? new Date(item.published_at).getTime() : 0;
          const isBackfill =
            minKnownId > 0 &&
            item.id <= minKnownId &&
            (!publishedMs || publishedMs < sevenDaysAgoMs);

          if (!isBackfill) {
            const formattedExcerpt = item.excerpt
              ? formatDiscordTimestampsInText(item.excerpt)
              : '';
            addNotification({
              title: `Task Force News: ${item.title}`,
              message: formattedExcerpt || 'A new Task Force announcement has been posted.',
              category: 'announcement',
              actionTab: 'news',
              actionAnnouncementId: item.id,
              fingerprint: `news_post:${item.id}:${nextRec.combinedHash}`,
            });
          }
        } else if (prevRec.combinedHash !== nextRec.combinedHash) {
          const titleChanged = prevRec.title !== nextRec.title;
          const contentChanged = prevRec.contentHash !== nextRec.contentHash;
          const changeSummary =
            titleChanged && contentChanged
              ? 'Title & content updated'
              : titleChanged
              ? 'Headline updated'
              : 'Content updated';
          const formattedExcerpt = item.excerpt
            ? formatDiscordTimestampsInText(item.excerpt)
            : '';

          addNotification({
            title: `News Updated: ${item.title}`,
            message: formattedExcerpt ? `${changeSummary} — ${formattedExcerpt}` : `${changeSummary}.`,
            category: 'announcement',
            actionTab: 'news',
            actionAnnouncementId: item.id,
            fingerprint: `news_update:${item.id}:${nextRec.combinedHash}`,
          });
        }
      });

      writeSeenAnnouncementsSnapshot({ initialized: true, items: nextItems });
    } catch {
      // Non-blocking background sync
    }
  }, [
    addNotification,
    memberProfile.discordId,
    settings.memberPortalApiUrl,
    settings.notifyAnnouncements,
    userSession?.accessToken,
    userSession?.id,
  ]);

  backgroundSyncHandlersRef.current = {
    syncManifest,
    syncMemberPortal,
    syncFlightPlans,
    syncCalendarEvents,
    syncAnnouncements,
    refreshCampaigns,
    refreshTrainingMaps,
    refreshTrainingSorties,
    checkForAppUpdateAction,
    isPortalAuthenticated: Boolean(userSession?.accessToken),
    pollingIntervalMinutes: settings.pollingIntervalMinutes,
    notifyAppUpdates: settings.notifyAppUpdates,
  };

  // Evaluate configurable pre-sortie launch reminders (24h, 2h, 30m, 15m before launch)
  useEffect(() => {
    if (!settings.notifyCalendarEvents || upcomingCalendarEvents.length === 0) return;

    const reminderWindows = Array.isArray(settings.calendarReminderMinutes)
      ? [...settings.calendarReminderMinutes].sort((a, b) => a - b)
      : [1440, 120, 30];

    if (reminderWindows.length === 0) return;

    const checkReminders = () => {
      const nowMs = Date.now();
      upcomingCalendarEvents.forEach((ev) => {
        if (ev.is_concluded || !ev.scheduled_at) return;
        if (settings.calendarRemindOnlyAttending && !ev.is_attending) return;

        const dt = new Date(ev.scheduled_at);
        if (Number.isNaN(dt.getTime())) return;

        const diffMin = Math.round((dt.getTime() - nowMs) / 60000);
        if (diffMin <= 0) return;

        // Find the smallest configured reminder window that the sortie has entered
        const activeThreshold = reminderWindows.find((thresholdMin) => diffMin <= thresholdMin);
        if (!activeThreshold) return;

        const dateLabel = dt.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });

        const badge = ev.type === 'campaign' ? 'Operation' : 'Training';
        const callsignInfo = ev.my_rsvp?.flight_callsign
          ? ` (${ev.my_rsvp.flight_callsign})`
          : '';
        const thresholdLabel =
          activeThreshold >= 60
            ? `${Math.round(activeThreshold / 60)}h`
            : `${activeThreshold}m`;
        const timeRemainingLabel =
          diffMin >= 60
            ? `${Math.floor(diffMin / 60)}h ${diffMin % 60}m`
            : `${diffMin}m`;

        addNotification({
          title: `Sortie Reminder (${thresholdLabel}): ${ev.name}`,
          message: `${badge} sortie${callsignInfo} launches at ${dateLabel} (in ~${timeRemainingLabel}).`,
          category: 'calendar',
          actionTab: 'calendar',
          actionEventUid: ev.uid,
          fingerprint: `calendar_reminder:${ev.uid}:${ev.scheduled_at}:${activeThreshold}m`,
        });
      });
    };

    checkReminders();
    const timer = setInterval(checkReminders, 60 * 1000);
    return () => clearInterval(timer);
  }, [
    upcomingCalendarEvents,
    settings.notifyCalendarEvents,
    settings.calendarReminderMinutes,
    settings.calendarRemindOnlyAttending,
    addNotification,
  ]);

  const loadFlightPlanDetail = useCallback(
    async (idOrIdentifier: string | number): Promise<FlightPlanDetail> => {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      const token = userSession?.accessToken;
      const discordId = userSession?.id || memberProfile.discordId || null;
      return await fetchFlightPlanDetail(baseUrl, idOrIdentifier, token, discordId);
    },
    [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id, memberProfile.discordId]
  );

  const deleteFlightPlan = useCallback(
    async (idOrIdentifier: string | number): Promise<void> => {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      const token = userSession?.accessToken;
      const discordId = userSession?.id || memberProfile.discordId || null;

      await deleteFlightPlanApi(baseUrl, idOrIdentifier, { discordId, token });

      const target = String(idOrIdentifier).toLowerCase();
      const matchesDeleted = (plan: FlightPlanSummary) =>
        String(plan.id).toLowerCase() === target ||
        (Boolean(plan.identifier) && plan.identifier.toLowerCase() === target);

      setMemberFlightPlans((prev) => prev.filter((p) => !matchesDeleted(p)));
      setFiledFlightPlans((prev) => prev.filter((p) => !matchesDeleted(p)));
      setActiveSortieFlightPlans((prev) => prev.filter((p) => !matchesDeleted(p)));
      setMemberFlightPlansMeta((prev) => ({
        ...prev,
        total: Math.max(0, prev.total - 1),
      }));
      setSelectedFlightPlanId((prev) =>
        prev !== null && prev !== undefined && String(prev).toLowerCase() === target ? null : prev
      );
      setEfbFlightPlanIdState((prev) => {
        if (prev !== null && prev !== undefined && String(prev).toLowerCase() === target) {
          try {
            localStorage.removeItem(STORAGE_KEYS.EFB_FLIGHT_PLAN);
          } catch {
            // ignore storage errors
          }
          return null;
        }
        return prev;
      });

      addLog('info', 'ATC', `Deleted flight plan ${idOrIdentifier}.`);
      void syncFlightPlans();
    },
    [
      addLog,
      memberProfile.discordId,
      settings.memberPortalApiUrl,
      syncFlightPlans,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  const refreshTaskforceData = useCallback(async () => {
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const token = userSession?.accessToken;
    setIsLoadingTaskforce(true);
    addLog('info', 'PORTAL', 'Fetching Task Force squadrons, roster, and qualifications catalog...');

    try {
      const views = latestPermissionsRef.current.views;
      const [sqs, rosterRes, quals] = await Promise.all([
        views?.squadrons ? fetchSquadrons(baseUrl, token) : Promise.resolve([]),
        views?.roster
          ? fetchTaskForceRoster(baseUrl, { tier: 'all' }, token)
          : Promise.resolve({ members: [], total: 0, coreCount: 0, communityCount: 0 }),
        views?.qualifications ? fetchQualificationsCatalog(baseUrl, token) : Promise.resolve([]),
      ]);

      setSquadronsList(sqs);
      setLiveSquadronsRegistry(sqs);
      setTaskForceRoster(rosterRes.members);
      setRosterCounts({
        total: rosterRes.total,
        coreCount: rosterRes.coreCount,
        communityCount: rosterRes.communityCount,
      });
      setQualificationsCatalog(quals);

      // Dynamically reconcile member's squadron assignment with live API data and CDN emblems
      setMemberProfile((prev) => {
        if (!prev.squadronAssignment) return prev;
        const curName = (prev.squadronAssignment.name || '').toLowerCase();
        const curCode = (prev.squadronAssignment.code || '').toLowerCase();
        const liveMatch = sqs.find((s) => {
          const sName = s.name.toLowerCase();
          const sCode = s.code.toLowerCase();
          const sAbbr = s.abbreviation.toLowerCase();
          return (
            sName === curName ||
            sCode === curCode ||
            sAbbr === curCode ||
            (curName.includes('449') && (sCode.includes('449') || sName.includes('449'))) ||
            (curName.includes('507') && (sCode.includes('507') || sName.includes('507'))) ||
            (curName.includes('141') && (sCode.includes('141') || sName.includes('141'))) ||
            (curName.includes('19th') && (sCode.includes('19th') || sName.includes('19th'))) ||
            (curName.includes('777') && (sCode.includes('777') || sName.includes('777')))
          );
        });

        if (liveMatch && liveMatch.emblemUrl) {
          const updatedSq = {
            ...prev.squadronAssignment,
            name: liveMatch.name,
            code: liveMatch.abbreviation || liveMatch.code,
            nickname: liveMatch.nickname || prev.squadronAssignment.nickname,
            role: liveMatch.role,
            primaryAirframe: liveMatch.primaryAirframe || prev.squadronAssignment.primaryAirframe,
            radioCallsign: Array.isArray(liveMatch.callsigns) && liveMatch.callsigns.length
              ? liveMatch.callsigns
                  .map((c: any) =>
                    typeof c === 'string'
                      ? c
                      : c && typeof c === 'object' && 'callsign' in c
                      ? String((c as Record<string, unknown>).callsign || '')
                      : ''
                  )
                  .filter(Boolean)
                  .join(' / ')
              : prev.squadronAssignment.radioCallsign,
            emblemUrl: liveMatch.emblemUrl,
          };
          const updated = { ...prev, squadronAssignment: updatedSq };
          localStorage.setItem(STORAGE_KEYS.PORTAL_PROFILE, JSON.stringify(updated));
          return updated;
        }
        return prev;
      });
      addLog(
        'success',
        'PORTAL',
        `Task Force data loaded: ${sqs.length} squadrons, ${rosterRes.total} roster members (${rosterRes.coreCount} CORE), ${quals.length} LMS qualifications.`
      );
    } catch (err) {
      console.warn('refreshTaskforceData error:', err);
      addLog('warn', 'PORTAL', `Task Force data sync warning: ${String(err)}`);
    } finally {
      setIsLoadingTaskforce(false);
    }
  }, [addLog, settings.memberPortalApiUrl, userSession?.accessToken]);

  const refreshElectionsSummary = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.elections) {
      setActiveElectionSummary(null);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const token = userSession?.accessToken;
    const discordId = memberProfile.discordId || userSession?.id;
    try {
      const res = await fetchElections(baseUrl, discordId, null, token);
      const ae = res.active_election;
      if (ae) {
        const qualifiedCount = (ae.nominations || []).filter((n) => n.status === 'qualified').length;
        setActiveElectionSummary({
          id: ae.id,
          title: ae.title,
          term_year: ae.term_year,
          status: ae.status,
          status_label: ae.status_label,
          open_seats: ae.open_seats,
          nominations_close_at: ae.nominations_close_at,
          voting_close_at: ae.voting_close_at,
          concluded_at: ae.concluded_at,
          qualified_count: qualifiedCount,
          total_ballots_cast: ae.total_ballots_cast,
        });
      } else {
        setActiveElectionSummary(null);
      }
    } catch {
      // Non-blocking background sync
    }
  }, [memberProfile.discordId, settings.memberPortalApiUrl, userSession?.accessToken, userSession?.id]);

  const refreshYearInReviewVisibility = useCallback(async () => {
    if (!userSession?.hasPortalToken) {
      setYearInReviewVisibility(null);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const token = userSession?.accessToken;
    try {
      const res = await fetchYearInReviewIndex(baseUrl, token);
      if (res?.success && res.visibility) {
        setYearInReviewVisibility(res.visibility);
      }
    } catch {
      // Non-blocking background sync
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.hasPortalToken]);

  const refreshPendingHeroImagesCount = useCallback(async () => {
    if (!latestPermissionsRef.current.views?.hero_images || !userSession?.hasPortalToken) {
      setPendingHeroImagesCount(0);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const res = await fetchManagedHeroImages(
        baseUrl,
        { status: 'pending' },
        userSession?.accessToken
      );
      if (res?.success && res.counts) {
        setPendingHeroImagesCount(
          Number(res.counts.pending || 0) + Number(res.counts.alteration_requests || 0)
        );
      }
    } catch {
      // Non-blocking background sync
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.hasPortalToken]);

  useEffect(() => {
    if (!permissions.views?.hero_images || !userSession?.hasPortalToken) {
      setPendingHeroImagesCount(0);
    }
  }, [permissions.views?.hero_images, userSession?.hasPortalToken]);

  const refreshPendingKudosCount = useCallback(async () => {
    if (
      !latestPermissionsRef.current.crud.member_notes?.can_review_kudos_queue ||
      !userSession?.hasPortalToken
    ) {
      setPendingKudosCount(0);
      return;
    }
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    try {
      const res = await fetchPendingKudosCount(baseUrl, userSession?.accessToken);
      if (res?.success) {
        setPendingKudosCount(Number(res.pending_count || 0));
      }
    } catch {
      // Non-blocking background sync
    }
  }, [settings.memberPortalApiUrl, userSession?.accessToken, userSession?.hasPortalToken]);

  useEffect(() => {
    if (!permissions.crud.member_notes?.can_review_kudos_queue || !userSession?.hasPortalToken) {
      setPendingKudosCount(0);
    }
  }, [permissions.crud.member_notes?.can_review_kudos_queue, userSession?.hasPortalToken]);

  const toggleTrackedQualification = useCallback((certId: number) => {
    setSettings((prev) => {
      const currentTracked = prev.trackedQualificationIds || [];
      const isTracked = currentTracked.includes(certId);
      const nextTracked = isTracked
        ? currentTracked.filter((id) => id !== certId)
        : [...currentTracked, certId];
      const next: AppSettings = { ...prev, trackedQualificationIds: nextTracked };
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const toggleQualificationCheckpoint = useCallback((checkpointKey: string) => {
    setSettings((prev) => {
      const currentCheckpoints = prev.completedQualificationCheckpoints || {};
      const nextCheckpoints = {
        ...currentCheckpoints,
        [checkpointKey]: !currentCheckpoints[checkpointKey],
      };
      const next: AppSettings = { ...prev, completedQualificationCheckpoints: nextCheckpoints };
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
      return next;
    });
  }, []);

  const isQualificationTracked = useCallback(
    (certId: number) => {
      return (settings.trackedQualificationIds || []).includes(certId);
    },
    [settings.trackedQualificationIds]
  );

  const saveRouteToDcs = useCallback(
    async (theatre: string, luaContent: string): Promise<RoutePresetInstallResult> => {
      const customDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      addLog('info', 'ATC', `Saving route preset to DCS theatre manifest "${theatre}"...`);
      try {
        const res = await installDcsRoutePresetCommand(theatre, luaContent, customDcsPath);
        addLog(
          'success',
          'ATC',
          `Route preset successfully ${res.action} in "${res.filePath}"!`
        );
        return res;
      } catch (err: any) {
        addLog('error', 'ATC', `Failed to save route preset to DCS: ${String(err)}`);
        throw err;
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath]
  );

  const copyDcsRoutePresetsPathToClipboard = useCallback(async (): Promise<string> => {
    const customDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
    const path = await getDcsRoutePresetsPath(customDcsPath);
    try {
      await navigator.clipboard.writeText(path);
      addLog('info', 'ATC', `Copied RouteToolPresets directory path to clipboard: ${path}`);
    } catch {
      // fallback
    }
    return path;
  }, [addLog, dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath]);

  const saveDtcCartridgeDirect = useCallback(
    async (fileName: string, content: string, subfolder = 'DTC'): Promise<string> => {
      const customDcsPath = settings.dcsSavedGamesPath || dcsEnv?.activeSavedGamesPath;
      addLog('info', 'ATC', `Deploying DTC Cartridge "${fileName}" directly to DCS...`);
      try {
        const fullPath = await installDtcCartridgeDirect(fileName, content, subfolder, customDcsPath);
        addLog('success', 'ATC', `Saved DTC Cartridge -> ${fullPath}`);
        return fullPath;
      } catch (err: any) {
        addLog('error', 'ATC', `Failed to save DTC Cartridge: ${String(err)}`);
        throw err;
      }
    },
    [addLog, dcsEnv?.activeSavedGamesPath, settings.dcsSavedGamesPath]
  );

  const openPdfKneeboardViewer = useCallback(
    async (pdfUrl: string, fileName?: string): Promise<string> => {
      const configuredViewer = settings.pdfViewerPath?.trim() || '';
      const viewerLabel = configuredViewer
        ? configuredViewer.split(/[\\/]/).pop() || configuredViewer
        : 'system default viewer';
      addLog('info', 'ATC', `Opening PDF Kneeboard for ${fileName || 'flight plan'} via ${viewerLabel}...`);
      const token = userSession?.accessToken;
      try {
        const opened = await openPdfExternalViewer(pdfUrl, fileName, token, configuredViewer || undefined);
        addLog('success', 'ATC', `Opened PDF Kneeboard in ${viewerLabel}.`);
        return opened;
      } catch (err: any) {
        addLog('error', 'ATC', `Failed opening PDF in ${viewerLabel}: ${String(err)}`);
        throw err;
      }
    },
    [addLog, settings.pdfViewerPath, userSession?.accessToken]
  );

  const saveJf17AirspaceDirect = useCallback(
    async (fileName: string, content: string): Promise<string> => {
      const worldPath = settings.dcsWorldRootPath || dcsEnv?.activeWorldRootPath;
      addLog('info', 'ATC', `Deploying JF-17 Custom Airspace "${fileName}" to DCS World core directory...`);
      try {
        const fullPath = await installJf17CustomAirspaceCommand(worldPath, fileName, content);
        addLog('success', 'ATC', `Saved JF-17 Custom Airspace -> ${fullPath}`);
        return fullPath;
      } catch (err: any) {
        addLog('error', 'ATC', `Failed to save JF-17 Custom Airspace: ${String(err)}`);
        throw err;
      }
    },
    [addLog, dcsEnv?.activeWorldRootPath, settings.dcsWorldRootPath]
  );

  const copyJf17AirspacePathToClipboard = useCallback(async (): Promise<string> => {
    const worldPath = settings.dcsWorldRootPath || dcsEnv?.activeWorldRootPath;
    const dir = await getJf17CustomAirspacePathCommand(worldPath);
    try {
      await navigator.clipboard.writeText(dir);
      addLog('info', 'ATC', `Copied JF-17 Custom Airspace path to clipboard: ${dir}`);
    } catch {
      // fallback
    }
    return dir;
  }, [addLog, dcsEnv?.activeWorldRootPath, settings.dcsWorldRootPath]);

  const confirmDcsPath = useCallback(
    (confirmedPath: string, confirmedWorldPath?: string) => {
      const clean = confirmedPath.trim();
      const cleanWorld = confirmedWorldPath?.trim();
      setHasConfirmedDcsPath(true);
      localStorage.setItem(STORAGE_KEYS.DCS_PATH_CONFIRMED, 'true');
      updateSettings({
        dcsSavedGamesPath: clean,
        ...(cleanWorld ? { dcsWorldRootPath: cleanWorld } : {}),
        hasConfirmedDcsPath: true,
      });
      refreshDcsEnv(clean, cleanWorld);
      setPathOnboardingOpen(false);
      addLog(
        'success',
        'SYSTEM',
        `DCS paths confirmed: Saved Games (${clean})${cleanWorld ? ` | World Root (${cleanWorld})` : ''}`
      );
    },
    [addLog, refreshDcsEnv, updateSettings]
  );

  const loginWithDiscordOAuth = useCallback(async () => {
    addLog('info', 'AUTH', 'Initiating Discord OAuth2 authentication...');
    const session = await startDiscordOAuthCommand();
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

    if (session.isGuildMember && session.tier !== 'guest') {
      if (!session.accessToken) {
        throw new Error('Discord OAuth did not provide an access token for portal exchange.');
      }

      const exchange = await exchangeDiscordTokenForPortalToken(baseUrl, session.accessToken);
      const sanitized = sanitizeSessionForStorage({
        ...session,
        tier:
          exchange.tier === 'core' || exchange.tier === 'community'
            ? exchange.tier
            : session.tier,
        roleIds:
          exchange.roleIds && exchange.roleIds.length > 0
            ? exchange.roleIds
            : session.roleIds,
        serverNickname: exchange.serverNickname ?? session.serverNickname,
        hasPortalToken: true,
        portalTokenExpiresAt: exchange.expiresAt ?? null,
      });

      setUserSession(sanitized);
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sanitized));
      const nextProfile = buildFallbackMemberProfile(sanitized, sanitized.tier);
      setMemberProfile(nextProfile);
      localStorage.setItem(STORAGE_KEYS.PORTAL_PROFILE, JSON.stringify(nextProfile));
      addLog(
        'success',
        'AUTH',
        `Authenticated as ${sanitized.globalName} (@${sanitized.username}) — Clearance: ${sanitized.tier.toUpperCase()}`
      );
      if (isTauriRuntime() && !hasConfirmedDcsPath) {
        setPathOnboardingOpen(true);
      }
      return;
    }

    const sanitizedGuest = sanitizeSessionForStorage({
      ...session,
      hasPortalToken: false,
      portalTokenExpiresAt: null,
    });
    setUserSession(sanitizedGuest);
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sanitizedGuest));
    addLog(
      'warn',
      'AUTH',
      `Discord sign-in completed for ${sanitizedGuest.globalName}, but no GTFO Community Member or CORE Member role was found.`
    );
  }, [addLog, hasConfirmedDcsPath, settings.memberPortalApiUrl]);

  useEffect(() => {
    const isVerifiedUser =
      userSession &&
      userSession.isGuildMember &&
      userSession.tier !== 'guest' &&
      userSession.hasPortalToken;

    if (isTauriRuntime() && isVerifiedUser && !hasConfirmedDcsPath) {
      setPathOnboardingOpen(true);
    }
  }, [userSession, hasConfirmedDcsPath]);

  const persistWalkthroughStatus = useCallback(
    (status: WalkthroughStatus) => {
      const targetDiscordId = userSession?.id || memberProfile.discordId;
      const nextState: WalkthroughState = {
        seen: true,
        version: CURRENT_WALKTHROUGH_VERSION,
        status,
        seenAt: new Date().toISOString(),
      };
      setWalkthroughState(nextState);
      if (targetDiscordId) {
        saveCachedWalkthroughState(targetDiscordId, nextState);
        const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
        void saveRemoteWalkthroughState(
          baseUrl,
          targetDiscordId,
          nextState,
          userSession?.accessToken
        );
      }
    },
    [
      memberProfile.discordId,
      settings.memberPortalApiUrl,
      userSession?.accessToken,
      userSession?.id,
    ]
  );

  useEffect(() => {
    const currentDiscordId = userSession?.id;
    const isVerifiedUser = Boolean(
      currentDiscordId &&
        userSession?.isGuildMember &&
        userSession.tier !== 'guest' &&
        userSession.hasPortalToken
    );

    if (!isVerifiedUser || !currentDiscordId) return;
    if (walkthroughRemoteCheckedForId !== currentDiscordId) return;
    if (hasSeenCurrentWalkthrough(walkthroughState)) return;
    if (autoTriggeredWalkthroughForIdRef.current === currentDiscordId) return;

    const blockedByOnboarding =
      isTauriRuntime() && (!hasConfirmedDcsPath || pathOnboardingOpen);
    const blockedByModal =
      blockedByOnboarding ||
      isUpdateModalOpen ||
      Boolean(isTauriRuntime() && appUpdate?.available && appUpdate.required) ||
      loginModalOpen ||
      isBugReportModalOpen;

    if (blockedByModal) return;

    const timer = window.setTimeout(() => {
      if (autoTriggeredWalkthroughForIdRef.current === currentDiscordId) return;
      autoTriggeredWalkthroughForIdRef.current = currentDiscordId;
      setActiveTab('home');
      const mainEl = document.querySelector('main');
      if (mainEl) {
        mainEl.scrollTo({ top: 0, behavior: 'auto' });
      }
      setIsWalkthroughOpen(true);
      persistWalkthroughStatus('shown');
    }, 350);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    appUpdate?.available,
    appUpdate?.required,
    hasConfirmedDcsPath,
    isBugReportModalOpen,
    isUpdateModalOpen,
    loginModalOpen,
    pathOnboardingOpen,
    persistWalkthroughStatus,
    userSession?.hasPortalToken,
    userSession?.id,
    userSession?.isGuildMember,
    userSession?.tier,
    walkthroughRemoteCheckedForId,
    walkthroughState,
  ]);

  const startWalkthrough = useCallback(() => {
    setActiveTab('home');
    const mainEl = document.querySelector('main');
    if (mainEl) {
      mainEl.scrollTo({ top: 0, behavior: 'auto' });
    }
    setIsWalkthroughOpen(true);
  }, []);

  const dismissWalkthrough = useCallback(() => {
    persistWalkthroughStatus('dismissed');
    setIsWalkthroughOpen(false);
  }, [persistWalkthroughStatus]);

  const completeWalkthrough = useCallback(() => {
    persistWalkthroughStatus('completed');
    setIsWalkthroughOpen(false);
  }, [persistWalkthroughStatus]);

  const logoutDiscord = useCallback(() => {
    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    void logoutPortalSessionCommand(baseUrl);
    setUserSession(null);
    invalidateMentionCatalog();
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    localStorage.removeItem(STORAGE_KEYS.PORTAL_PROFILE);
    setIsWalkthroughOpen(false);
    setWalkthroughState(null);
    setWalkthroughRemoteCheckedForId(null);
    autoTriggeredWalkthroughForIdRef.current = null;
    setMemberProfile(buildFallbackMemberProfile(null, 'guest'));
    latestPermissionsRef.current = buildDefaultCompanionPermissions('guest');
    setPendingKudosCount(0);
    seenServerNotificationIdsRef.current.clear();
    setMemberFlightPlans([]);
    setUpcomingCalendarEvents([]);
    setEfbFlightPlanId(null);
    setNotifications((prev) => {
      const next = prev.filter((n) => !n.serverId);
      persistNotifications(next);
      return next;
    });
    addLog('info', 'AUTH', 'Signed out of Discord and revoked portal token.');
  }, [addLog, persistNotifications, setEfbFlightPlanId, settings.memberPortalApiUrl]);

  const releaseChannel: ReleaseChannel = settings.releaseChannel === 'beta' ? 'beta' : 'live';
  const hasBetaAccess =
    import.meta.env.DEV ||
    Boolean(STATIC_CONFIG.betaRoleId && userSession?.roleIds?.includes(STATIC_CONFIG.betaRoleId));
  const previousChannelRef = useRef<ReleaseChannel>(releaseChannel);

  const setReleaseChannel = useCallback(
    (channel: ReleaseChannel) => {
      if (channel === releaseChannel) return;
      if (channel === 'beta' && !hasBetaAccess) {
        addLog('warn', 'SYSTEM', 'Beta channel requires the Beta Tester Discord role.');
        return;
      }
      const liveUrl = import.meta.env.VITE_PORTAL_BASE_URL || DEFAULT_SETTINGS.memberPortalApiUrl;
      const targetUrl =
        channel === 'beta' && STATIC_CONFIG.betaPortalBaseUrl
          ? STATIC_CONFIG.betaPortalBaseUrl
          : liveUrl;
      const environmentChanged = targetUrl !== settings.memberPortalApiUrl;
      updateSettings({ releaseChannel: channel, memberPortalApiUrl: targetUrl });
      addLog('info', 'SYSTEM', `Switched to the ${channel === 'beta' ? 'BETA' : 'LIVE'} release channel.`);
      if (environmentChanged) {
        if (userSession) {
          logoutDiscord();
          addLog('info', 'AUTH', 'Channel uses a different API environment; please sign in again.');
        } else {
          void logoutPortalSessionCommand(settings.memberPortalApiUrl).catch(() => {});
        }
      }
    },
    [addLog, hasBetaAccess, logoutDiscord, releaseChannel, settings.memberPortalApiUrl, updateSettings, userSession]
  );

  const commitChannelSwitchForInstall = useCallback(
    async (channel: ReleaseChannel) => {
      const liveUrl = import.meta.env.VITE_PORTAL_BASE_URL || DEFAULT_SETTINGS.memberPortalApiUrl;
      const targetUrl =
        channel === 'beta' && STATIC_CONFIG.betaPortalBaseUrl
          ? STATIC_CONFIG.betaPortalBaseUrl
          : liveUrl;
      const environmentChanged = targetUrl !== settings.memberPortalApiUrl;

      previousChannelRef.current = channel;
      localStorage.setItem(
        STORAGE_KEYS.SETTINGS,
        JSON.stringify({ ...settings, releaseChannel: channel, memberPortalApiUrl: targetUrl })
      );

      if (environmentChanged) {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        localStorage.removeItem(STORAGE_KEYS.PORTAL_PROFILE);
        await logoutPortalSessionCommand(settings.memberPortalApiUrl).catch(() => {});
      }

      updateSettings({ releaseChannel: channel, memberPortalApiUrl: targetUrl });
      addLog(
        'info',
        'SYSTEM',
        `Switched to the ${channel === 'beta' ? 'BETA' : 'LIVE'} release channel for update installation.`
      );
    },
    [addLog, settings, updateSettings]
  );

  useEffect(() => {
    if (releaseChannel === 'beta' && userSession && !hasBetaAccess) {
      setReleaseChannel('live');
    }
  }, [hasBetaAccess, releaseChannel, setReleaseChannel, userSession]);

  useEffect(() => {
    if (previousChannelRef.current === releaseChannel) return;
    previousChannelRef.current = releaseChannel;
    void checkForAppUpdateAction({ force: true });
  }, [checkForAppUpdateAction, releaseChannel]);

  return (
    <AppContext.Provider
      value={{
        activeTab,
        setActiveTab,
        canGoBack: navHistoryState.canGoBack,
        canGoForward: navHistoryState.canGoForward,
        goBack,
        goForward,
        manifest,
        isSyncingManifest,
        lastSyncedAt,
        syncManifest,
        installedAssets,
        rescanLocalAssets,
        activeDownloads,
        installBatch,
        dismissInstallBatch,
        retryFailedInstalls,
        dcsEnv,
        refreshDcsEnv,
        userSession,
        liveEffectiveTier,
        effectiveTier,
        permissions,
        canViewSection,
        devPermissionOverrides,
        setDevPermissionOverrides,
        resetDevPermissionOverrides,
        liveMapPermissions,
        setLiveMapPermissions,
        memberProfile,
        isPortalLive,
        syncMemberPortal,
        overrideMemberProfile,
        atcPackages,
        installedAtc,
        deployAtcDtc,
        mergeAtcRoutePreset,
        deployAtcKneeboards,
        deployFullAtcPackage,
        inspectTheatreRouteLua,
        memberFlightPlans,
        memberFlightPlansMeta,
        activeSortie,
        activeSortieFlightPlans,
        filedFlightPlans,
        isLoadingFlightPlans,
        syncFlightPlans,
        upcomingCalendarEvents,
        syncCalendarEvents,
        syncAnnouncements,
        markAnnouncementSeen,
        activeElectionSummary,
        refreshElectionsSummary,
        yearInReviewVisibility,
        selectedYearInReviewYear,
        setSelectedYearInReviewYear,
        refreshYearInReviewVisibility,
        pendingHeroImagesCount,
        refreshPendingHeroImagesCount,
        pendingKudosCount,
        refreshPendingKudosCount,
        fetchFiledPlans,
        loadFlightPlanDetail,
        deleteFlightPlan,
        saveRouteToDcs,
        copyDcsRoutePresetsPathToClipboard,
        saveDtcCartridgeDirect,
        saveJf17AirspaceDirect,
        copyJf17AirspacePathToClipboard,
        openPdfKneeboardViewer,
        loginModalOpen,
        setLoginModalOpen,
        selectedAsset,
        setSelectedAsset,
        manualDownloadAsset,
        setManualDownloadAsset,
        selectedFlightPlanId,
        setSelectedFlightPlanId,
        efbFlightPlanId,
        setEfbFlightPlanId,
        openFlightPlanInEfb,
        selectedCalendarEventUid,
        setSelectedCalendarEventUid,
        selectedAnnouncementId,
        setSelectedAnnouncementId,
        openNewsComposerRequested,
        setOpenNewsComposerRequested,
        openMyHeroSubmissionsRequested,
        setOpenMyHeroSubmissionsRequested,
        requestedRosterTab,
        setRequestedRosterTab,
        requestedTransferTab,
        setRequestedTransferTab,
        requestedApplicantId,
        setRequestedApplicantId,
        highlightedCertId,
        setHighlightedCertId,
        settings,
        updateSettings,
        installAsset,
        uninstallAsset,
        verifyAsset,
        verifyingAssetId,
        lastVerifyResults,
        repairPrompt,
        setRepairPrompt,
        updateAllOutdated,
        installAllRequiredForUser,
        outdatedAssets,
        missingRequiredAssets,
        canAccessAsset,
        isRequiredForCurrentUser,
        isUpdateAvailable,
        loginWithDiscordOAuth,
        logoutDiscord,
        releaseChannel,
        hasBetaAccess,
        setReleaseChannel,
        commitChannelSwitchForInstall,
        hasConfirmedDcsPath,
        pathOnboardingOpen,
        setPathOnboardingOpen,
        confirmDcsPath,
        logs,
        clearLogs,
        addLog,
        dcsNicknameInfo,
        isLoadingNickname,
        refreshDcsNickname,
        updateDcsNickname,
        expectedDcsNickname,
        isNicknameMatching,
        installRequiredMods,
        installRequiredLiveries,
        checklistSummary,
        currentAppVersion,
        appUpdate: effectiveAppUpdate,
        devUpdatePreview,
        setDevUpdatePreview,
        isCheckingAppUpdate,
        checkForAppUpdateAction,
        isUpdateModalOpen,
        setIsUpdateModalOpen,
        isBugReportModalOpen,
        setIsBugReportModalOpen,
        notifications,
        unreadNotificationsCount,
        addNotification,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        clearNotification,
        clearAllNotifications,
        syncServerNotifications,
        sendTestNotification,
        // S1 & S3 Task Force extensions
        squadronsList,
        taskForceRoster,
        rosterCounts,
        qualificationsCatalog,
        isLoadingTaskforce,
        refreshTaskforceData,
        rosterSquadronFilter,
        setRosterSquadronFilter,
        selectedSquadronId,
        setSelectedSquadronId,
        openSquadron,
        selectedRosterMemberId,
        setSelectedRosterMemberId,
        openRosterMember,
        navigateToRoster,
        toggleTrackedQualification,
        toggleQualificationCheckpoint,
        isQualificationTracked,
        campaignsList,
        selectedCampaignId,
        setSelectedCampaignId,
        selectedCampaignMissionId,
        setSelectedCampaignMissionId,
        selectedCampaignMissionSection,
        setSelectedCampaignMissionSection,
        openCampaignMissionModal,
        mapFocusFlightPlanId,
        clearMapFocusFlightPlan,
        openFlightPlanOnMap,
        mapFocusMissionId,
        setMapFocusMissionId,
        mapFocusCoords,
        setMapFocusCoords,
        pendingMapAorDraw,
        setPendingMapAorDraw,
        selectedQualificationTarget,
        setSelectedQualificationTarget,
        handleDeepLinkUrl,
        requestedSettingsSubTab,
        openSettingsSubTab,
        clearRequestedSettingsSubTab,
        openSortieInCalendar,
        calendarReturnContext,
        returnFromCalendarEvent,
        clearCalendarReturnContext,
        activeCampaignSubTab,
        setActiveCampaignSubTab,
        isLoadingCampaigns,
        refreshCampaigns,
        trainingMapsList,
        selectedTrainingMapId,
        setSelectedTrainingMapId,
        trainingMapFocusFlightPlanId,
        trainingMapFocusCoords,
        clearTrainingMapFocusTargets,
        trainingSortiesList,
        trainingSortiesPermissions,
        trainingRsvpOptions,
        selectedTrainingSortieId,
        setSelectedTrainingSortieId,
        isLoadingTrainingMaps,
        isLoadingTrainingSorties,
        refreshTrainingMaps,
        refreshTrainingSorties,
        openTrainingMap,
        openTrainingMission,
        activeStatisticsSubTab,
        setActiveStatisticsSubTab,
        activeLearningZoneSubTab,
        setActiveLearningZoneSubTab,
        pendingLessonPlanId,
        setPendingLessonPlanId,
        pendingLessonCertFilterId,
        setPendingLessonCertFilterId,
        pendingStatisticsPass,
        clearPendingStatisticsPass,
        openStatisticsPass,
        pinnedCampaignId,
        pinCampaignToHome,
        homeLayout,
        updateHomeLayout,
        resetHomeLayout,
        isSyncingHomeLayout,
        isWalkthroughOpen,
        walkthroughState,
        startWalkthrough,
        dismissWalkthrough,
        completeWalkthrough,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}
