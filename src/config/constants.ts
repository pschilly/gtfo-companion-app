import packageJson from '../../package.json';
import { AppSettings, AssetManifest } from '../types';

export const STATIC_CONFIG = {
  appVersion: packageJson.version,
  appTitle: 'Companion App',
  shortName: 'GTFO',
  fullName: 'GLOBAL TASK FORCE OVERLORD',
  companionSubtitle: 'Companion App',
  logoUrl: import.meta.env.VITE_CDN_LOGO_URL || 'https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png',
  kbUrl: import.meta.env.VITE_KB_URL || 'https://kb.globaltaskforceoverlord.org',
  portalBaseUrl: import.meta.env.VITE_PORTAL_BASE_URL || 'https://members.globaltaskforceoverlord.org/api/v1/companion',
  manifestUrl: import.meta.env.VITE_MANIFEST_URL || 'https://members.globaltaskforceoverlord.org/api/v1/companion/manifest',
  discordClientId: import.meta.env.VITE_DISCORD_CLIENT_ID || '',
  discordGuildId: import.meta.env.VITE_DISCORD_GUILD_ID || '',
  communityRoleId: import.meta.env.VITE_DISCORD_COMMUNITY_ROLE_ID || '',
  coreRoleId: import.meta.env.VITE_DISCORD_CORE_ROLE_ID || '',
  oauthRedirectPort: Number(import.meta.env.VITE_OAUTH_REDIRECT_PORT) || 54321,
  cartoKey: (import.meta.env.CARTO_KEY as string | undefined) || (import.meta.env.VITE_CARTO_KEY as string | undefined) || '',
} as const;

export const EMPTY_MANIFEST: AssetManifest = {
  schemaVersion: 1,
  communityName: 'Global Task Force Overlord',
  manifestVersion: '0.0.0',
  generatedAt: '',
  assets: [],
};

export const DEFAULT_SETTINGS: AppSettings = {
  dcsSavedGamesPath: '',
  dcsWorldRootPath: '',
  autoDetectDcsPath: true,
  autoSyncOnStartup: true,
  verifyFileHash: true,
  memberPortalApiUrl: import.meta.env.VITE_PORTAL_BASE_URL || 'https://members.globaltaskforceoverlord.org/api/v1/companion',
  hasConfirmedDcsPath: false,
  startMinimized: false,
  minimizeToTray: true,
  closeToTray: false,
  enableDesktopNotifications: true,
  notifyAppUpdates: true,
  notifyAssetUpdates: true,
  notifyFlightPlans: true,
  notifyCalendarEvents: true,
  notifyAnnouncements: true,
  calendarReminderMinutes: [1440, 120, 30],
  calendarRemindOnlyAttending: true,
  pollingIntervalMinutes: 30,
  rosterShowAllMembers: false,
  trackedQualificationIds: [],
  completedQualificationCheckpoints: {},
  pinnedCampaignId: null,
  mapDistanceUnit: 'nm',
  mapRouteTicks: { type: 'off', interval: 5 },
  mapDoghouses: 'on',
  pdfViewerPath: '',
};
