import { invoke } from '@tauri-apps/api/core';
import {
  isPermissionGranted,
  requestPermission,
  sendNotification,
} from '@tauri-apps/plugin-notification';
import { isTauriRuntime, sendPortalApiRequest } from './tauriBridge';
import { normalizeCompanionBaseUrl } from './flightPlanService';
import { AppNotification, NavigationTab, NotificationCategory, WindowPreferences } from '../types';

const OPENABLE_DOWNLOAD_EXTENSIONS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'webp',
  'txt',
  'log',
  'json',
  'dtc',
  'acmi',
]);

/**
 * Returns the parent directory for a local file path.
 */
export function getParentDirectoryPath(filePath: string): string {
  const idx = Math.max(filePath.lastIndexOf('\\'), filePath.lastIndexOf('/'));
  return idx > 0 ? filePath.slice(0, idx) : filePath;
}

/**
 * Returns true if the local file extension is permitted by Tauri's open_local_path command.
 */
export function isOpenableDownloadFile(filePath: string): boolean {
  const lastDot = filePath.lastIndexOf('.');
  if (lastDot < 0) return false;
  const ext = filePath.slice(lastDot + 1).trim().toLowerCase();
  return OPENABLE_DOWNLOAD_EXTENSIONS.has(ext);
}

/**
 * Checks and requests desktop OS notification permission.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (isTauriRuntime()) {
    try {
      let granted = await isPermissionGranted();
      if (!granted) {
        const permission = await requestPermission();
        granted = permission === 'granted';
      }
      return granted;
    } catch (err) {
      console.warn('Failed to check/request Tauri notification permission:', err);
      return false;
    }
  }

  // Web API fallback
  if (typeof window !== 'undefined' && 'Notification' in window) {
    if (Notification.permission === 'granted') return true;
    if (Notification.permission !== 'denied') {
      const res = await Notification.requestPermission();
      return res === 'granted';
    }
  }

  return false;
}

/**
 * Sends a desktop OS toast notification.
 */
export async function dispatchDesktopToast(title: string, body: string): Promise<boolean> {
  try {
    const hasPermission = await ensureNotificationPermission();
    if (!hasPermission) {
      console.log('Desktop notification skipped: permission not granted.');
      return false;
    }

    if (isTauriRuntime()) {
      sendNotification({
        title,
        body,
      });
      return true;
    }

    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification(title, { body });
      return true;
    }
  } catch (error) {
    console.error('Failed to dispatch desktop toast notification:', error);
  }
  return false;
}

/**
 * Fetches window minimization and tray preferences from Rust backend.
 */
export async function getWindowPreferencesCommand(): Promise<WindowPreferences> {
  if (isTauriRuntime()) {
    return await invoke<WindowPreferences>('get_window_preferences');
  }
  return {
    startMinimized: false,
    minimizeToTray: true,
    closeToTray: true,
  };
}

/**
 * Persists window minimization and tray preferences to Rust backend.
 */
export async function setWindowPreferencesCommand(preferences: WindowPreferences): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('set_window_preferences', { preferences });
  }
}

/**
 * Brings main window to the foreground and unminimizes.
 */
export async function showMainWindowCommand(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('show_main_window');
  }
}

/**
 * Minimizes main window (to tray or taskbar depending on preferences).
 */
export async function minimizeMainWindowCommand(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('minimize_main_window');
  }
}

/**
 * Hides main window to tray.
 */
export async function hideMainWindowCommand(): Promise<void> {
  if (isTauriRuntime()) {
    await invoke('hide_main_window');
  }
}

/**
 * Updates the tray icon with a visual notification badge dot, dynamic tooltip, and context menu.
 */
export async function updateTrayNotificationBadgeCommand(unreadCount: number): Promise<void> {
  if (isTauriRuntime()) {
    try {
      await invoke('update_tray_notification_badge', { unreadCount });
    } catch (err) {
      console.warn('Failed to update system tray notification badge:', err);
    }
  }
}

export interface ServerNotificationApiItem {
  id: string;
  server_id: string;
  title: string;
  message: string;
  category: NotificationCategory;
  action_tab?: NavigationTab | null;
  metadata?: Record<string, unknown>;
  fingerprint?: string;
  read: boolean;
  read_at?: string | null;
  timestamp: string;
}

export interface FetchServerNotificationsResponse {
  success: boolean;
  unread_count: number;
  notifications: ServerNotificationApiItem[];
}

export async function fetchServerNotifications(
  baseUrl: string,
  token?: string,
  limit = 50
): Promise<AppNotification[]> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  const res = await sendPortalApiRequest<FetchServerNotificationsResponse>(
    `${cleanBase}/notifications?limit=${limit}`,
    'GET',
    undefined,
    token
  );
  if (!res?.success || !Array.isArray(res.notifications)) {
    return [];
  }
  return res.notifications.map((item) => ({
    id: item.id || `db:${item.server_id}`,
    serverId: item.server_id,
    fingerprint: item.fingerprint || `db:${item.server_id}`,
    title: item.title,
    message: item.message,
    category: item.category || 'app',
    timestamp: item.timestamp,
    read: Boolean(item.read),
    actionTab: item.action_tab || undefined,
    metadata: item.metadata || undefined,
  }));
}

export async function markServerNotificationRead(
  baseUrl: string,
  serverId: string,
  token?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(
    `${cleanBase}/notifications/${encodeURIComponent(serverId)}/read`,
    'POST',
    {},
    token
  );
}

export async function markAllServerNotificationsRead(
  baseUrl: string,
  token?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(`${cleanBase}/notifications/read-all`, 'POST', {}, token);
}

export async function deleteServerNotification(
  baseUrl: string,
  serverId: string,
  token?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(
    `${cleanBase}/notifications/${encodeURIComponent(serverId)}`,
    'DELETE',
    undefined,
    token
  );
}

export async function clearServerNotifications(
  baseUrl: string,
  token?: string
): Promise<void> {
  const cleanBase = normalizeCompanionBaseUrl(baseUrl);
  await sendPortalApiRequest(`${cleanBase}/notifications`, 'DELETE', undefined, token);
}

