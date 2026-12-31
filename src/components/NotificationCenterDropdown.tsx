import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  Bell,
  CalendarBlank,
  Check,
  Checks,
  DownloadSimple,
  File as FileIcon,
  FolderOpen,
  Trash,
  X,
  Sparkle,
  PaintBrush,
  Package,
  AirplaneTilt,
  Megaphone,
  ArrowSquareOut,
} from '@phosphor-icons/react';
import { listen } from '@tauri-apps/api/event';
import { isTauriRuntime, openExternalUrl, openLocalPath } from '../services/tauriBridge';
import { DiscordTimestampText } from './DiscordTimestampBadge';
import { useApp } from '../context/AppContext';
import { AppNotification, NotificationCategory } from '../types';

interface NotificationCenterDropdownProps {
  onClose?: () => void;
}

export const NotificationCenterDropdown: React.FC<NotificationCenterDropdownProps> = () => {
  const {
    notifications,
    unreadNotificationsCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    clearNotification,
    clearAllNotifications,
    setActiveTab,
    setSelectedAsset,
    setSelectedFlightPlanId,
    setSelectedCalendarEventUid,
    setSelectedAnnouncementId,
    upcomingCalendarEvents,
    memberFlightPlans,
    filedFlightPlans,
    activeSortieFlightPlans,
    manifest,
    appUpdate,
    checkForAppUpdateAction,
    setIsUpdateModalOpen,
    canViewSection,
    permissions,
    setOpenMyHeroSubmissionsRequested,
    setRequestedRosterTab,
    setRequestedTransferTab,
    setRequestedApplicantId,
    syncServerNotifications,
  } = useApp();

  const isDesktop = isTauriRuntime();
  const [isOpen, setIsOpen] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<'all' | NotificationCategory>('all');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  // Open notification dropdown when triggered from Tray Menu "🔔 X New Notifications"
  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | undefined;
    if (isTauriRuntime()) {
      listen('open-notifications', () => {
        setIsOpen(true);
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
  }, []);

  const counts = useMemo(() => {
    let app = 0;
    let assets = 0;
    let flightPlan = 0;
    let calendar = 0;
    let announcement = 0;
    let download = 0;
    notifications.forEach((n) => {
      if (n.category === 'app') app++;
      else if (n.category === 'livery' || n.category === 'mod') assets++;
      else if (n.category === 'flight_plan') flightPlan++;
      else if (n.category === 'calendar') calendar++;
      else if (n.category === 'announcement') announcement++;
      else if (n.category === 'download') download++;
    });
    return { all: notifications.length, announcement, app, assets, flightPlan, calendar, download };
  }, [notifications]);

  const filteredNotifications = notifications.filter((item) => {
    if (categoryFilter === 'all') return true;
    if (categoryFilter === 'livery' || categoryFilter === 'mod') {
      return item.category === 'livery' || item.category === 'mod';
    }
    return item.category === categoryFilter;
  });

  const formatRelativeTime = (timestamp: string): string => {
    try {
      const diffMs = Date.now() - new Date(timestamp).getTime();
      const diffSec = Math.floor(diffMs / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHours = Math.floor(diffMin / 60);
      if (diffHours < 24) return `${diffHours}h ago`;
      const diffDays = Math.floor(diffHours / 24);
      return `${diffDays}d ago`;
    } catch {
      return 'Recently';
    }
  };

  const getCategoryIcon = (category: NotificationCategory) => {
    switch (category) {
      case 'app':
        return <Sparkle className="w-4 h-4 text-amber-400" />;
      case 'livery':
        return <PaintBrush className="w-4 h-4 text-cyan-400" />;
      case 'mod':
        return <Package className="w-4 h-4 text-emerald-400" />;
      case 'flight_plan':
        return <AirplaneTilt className="w-4 h-4 text-sky-400" />;
      case 'calendar':
        return <CalendarBlank className="w-4 h-4 text-amber-400" />;
      case 'announcement':
        return <Megaphone className="w-4 h-4 text-rose-400" />;
      case 'download':
        return <DownloadSimple className="w-4 h-4 text-emerald-400" />;
      default:
        return <Bell className="w-4 h-4 text-stone-400" />;
    }
  };

  const handleNotificationClick = (item: AppNotification) => {
    markNotificationAsRead(item.id);

    if (item.category === 'download') {
      const filePath =
        typeof item.metadata?.filePath === 'string' && item.metadata.filePath.trim()
          ? item.metadata.filePath.trim()
          : undefined;
      const folderPath =
        typeof item.metadata?.folderPath === 'string' && item.metadata.folderPath.trim()
          ? item.metadata.folderPath.trim()
          : undefined;
      const canOpenFile = item.metadata?.canOpenFile !== false;

      if (isDesktop && filePath && canOpenFile) {
        void openLocalPath(filePath);
        setIsOpen(false);
        return;
      }
      if (isDesktop && folderPath) {
        void openLocalPath(folderPath);
        setIsOpen(false);
        return;
      }
      if (item.actionTab) {
        setActiveTab(item.actionTab);
      }
      setIsOpen(false);
      return;
    }

    const isAppUpdateNotification =
      item.category === 'app' &&
      !item.actionTab &&
      (item.fingerprint?.startsWith('app_update:') ||
        /\bapp update\b/i.test(item.title));

    if (isAppUpdateNotification) {
      setIsUpdateModalOpen(true);
      setIsOpen(false);
      if (!appUpdate?.available || !appUpdate.rawUpdate) {
        checkForAppUpdateAction().catch(() => {});
      }
      return;
    }

    const wantsApplicantsTab =
      item.metadata?.rosterTab === 'applicants' ||
      item.metadata?.kind === 'enlistment_application_submitted';

    if (wantsApplicantsTab) {
      setRequestedRosterTab('applicants');
      const applicantId =
        typeof item.metadata?.applicantId === 'number' ? item.metadata.applicantId : null;
      setRequestedApplicantId(applicantId);
      setActiveTab('roster');
      setIsOpen(false);
      return;
    }

    if (
      item.metadata?.rosterTab === 'kudos_queue' ||
      item.metadata?.kind === 'kudos_nomination_submitted'
    ) {
      setRequestedRosterTab('kudos_queue');
      setActiveTab('roster');
      setIsOpen(false);
      return;
    }

    if (item.metadata?.openBravoZulu || item.metadata?.kind === 'kudos_approved') {
      setActiveTab('dashboard');
      setIsOpen(false);
      return;
    }

    const trimmedTitle = item.title.trim();
    const metaTransferTab = item.metadata?.transferTab;
    const metaKind = typeof item.metadata?.kind === 'string' ? item.metadata.kind : '';
    const isTransferRequestNotification =
      item.actionTab === 'transfer_requests' ||
      typeof metaTransferTab === 'string' ||
      metaKind.startsWith('transfer_request') ||
      /^transfer request approved by leadership$/i.test(trimmedTitle) ||
      /^new group transfer request$/i.test(trimmedTitle) ||
      /^new transfer request(?:\s*\(incoming\))?$/i.test(trimmedTitle) ||
      /^transfer (?:approved by leadership|request (?:processed|rejected|submitted))$/i.test(
        trimmedTitle
      );

    if (isTransferRequestNotification) {
      let resolvedTransferTab: 'mine' | 'leadership' | 'council' = 'mine';
      if (
        metaTransferTab === 'mine' ||
        metaTransferTab === 'leadership' ||
        metaTransferTab === 'council'
      ) {
        resolvedTransferTab = metaTransferTab;
      } else if (metaKind === 'transfer_request_ready_to_process') {
        resolvedTransferTab = 'council';
      } else if (metaKind === 'transfer_request_pending_leadership') {
        resolvedTransferTab = 'leadership';
      } else if (
        /^(?:transfer request approved by leadership|new group transfer request)$/i.test(
          trimmedTitle
        )
      ) {
        resolvedTransferTab = 'council';
      } else if (/^new transfer request(?:\s*\(incoming\))?$/i.test(trimmedTitle)) {
        resolvedTransferTab = 'leadership';
      }

      setRequestedTransferTab(resolvedTransferTab);
      setActiveTab('transfer_requests');
      setIsOpen(false);
      return;
    }

    const wantsMyHeroSubmissions = Boolean(item.metadata?.openHeroSubmissions);
    const isHeroGalleryNotification =
      item.actionTab === 'hero_images' ||
      wantsMyHeroSubmissions ||
      (!item.actionTab && /^(screenshot|hero (image|screenshot))/i.test(item.title));

    if (isHeroGalleryNotification) {
      if (wantsMyHeroSubmissions) {
        setOpenMyHeroSubmissionsRequested(true);
      }
      setActiveTab('hero_images');
      setIsOpen(false);
      return;
    }

    if (item.category === 'calendar' || item.actionEventUid) {
      let resolvedEventUid = item.actionEventUid;
      if (
        !resolvedEventUid &&
        (item.fingerprint?.startsWith('calendar_event:') ||
          item.fingerprint?.startsWith('calendar_reminder:'))
      ) {
        resolvedEventUid = item.fingerprint.split(':')[1] || undefined;
      }
      if (!resolvedEventUid) {
        const titleLower = item.title.toLowerCase();
        const matchedEv = upcomingCalendarEvents.find(
          (ev) => ev.name && titleLower.includes(ev.name.toLowerCase())
        );
        if (matchedEv) {
          resolvedEventUid = matchedEv.uid;
        }
      }
      if (resolvedEventUid) {
        setSelectedCalendarEventUid(resolvedEventUid);
      }
      setActiveTab(item.actionTab || 'calendar');
      setIsOpen(false);
      return;
    }

    const hasFlightPlanAction =
      item.actionFlightPlanId !== undefined ||
      Boolean(item.actionTab) ||
      Boolean(
        item.fingerprint?.startsWith('flight_plan:') || item.fingerprint?.startsWith('atc_pkg:')
      );

    if (
      item.actionFlightPlanId !== undefined ||
      (item.category === 'flight_plan' && hasFlightPlanAction)
    ) {
      let resolvedFpId: string | number | undefined = item.actionFlightPlanId;
      if (
        resolvedFpId === undefined &&
        (item.fingerprint?.startsWith('flight_plan:') || item.fingerprint?.startsWith('atc_pkg:'))
      ) {
        resolvedFpId = item.fingerprint.split(':')[1] || undefined;
      }
      if (resolvedFpId === undefined) {
        const titleLower = item.title.toLowerCase();
        const matchedPlan = [
          ...memberFlightPlans,
          ...filedFlightPlans,
          ...activeSortieFlightPlans,
        ].find(
          (p) =>
            (p.identifier && titleLower.includes(p.identifier.toLowerCase())) ||
            (p.callsign && titleLower.includes(p.callsign.toLowerCase())) ||
            (p.name && titleLower.includes(p.name.toLowerCase()))
        );
        if (matchedPlan) {
          resolvedFpId = matchedPlan.id || matchedPlan.identifier;
        }
      }
      if (resolvedFpId !== undefined) {
        setSelectedFlightPlanId(resolvedFpId);
      }
      setActiveTab(item.actionTab || 'atc');
      setIsOpen(false);
      return;
    }

    if (item.actionAssetId || item.category === 'livery' || item.category === 'mod') {
      const assetId =
        item.actionAssetId ||
        (item.fingerprint?.startsWith('asset_update:')
          ? item.fingerprint.split(':')[1]
          : undefined);
      const strippedTitle = item.title.replace(/^Update Ready:\s*/i, '').trim().toLowerCase();
      const match =
        (assetId ? manifest.assets.find((a) => a.id === assetId) : undefined) ||
        (strippedTitle
          ? manifest.assets.find((a) => a.name.toLowerCase() === strippedTitle)
          : undefined);
      if (isDesktop) {
        if (match) {
          setSelectedAsset(match);
        }
        if (item.actionTab) {
          setActiveTab(item.actionTab);
        }
      }
      setIsOpen(false);
      return;
    }

    if (item.category === 'announcement' || item.actionAnnouncementId !== undefined) {
      let resolvedAnnouncementId = item.actionAnnouncementId;
      if (
        resolvedAnnouncementId === undefined &&
        (item.fingerprint?.startsWith('news_post:') ||
          item.fingerprint?.startsWith('news_update:'))
      ) {
        const parsedId = Number(item.fingerprint.split(':')[1]);
        if (Number.isFinite(parsedId) && parsedId > 0) {
          resolvedAnnouncementId = parsedId;
        }
      }
      if (resolvedAnnouncementId !== undefined) {
        setSelectedAnnouncementId(resolvedAnnouncementId);
        setActiveTab('news');
        setIsOpen(false);
        return;
      }
    }

    const externalUrl =
      typeof item.metadata?.externalUrl === 'string' ? item.metadata.externalUrl : undefined;
    if (externalUrl && (externalUrl.startsWith('https://') || externalUrl.startsWith('http://'))) {
      void openExternalUrl(externalUrl);
      setIsOpen(false);
      return;
    }

    if (item.actionTab) {
      setActiveTab(item.actionTab);
    }

    setIsOpen(false);
  };

  return (
    <div className="relative z-50" ref={dropdownRef}>
      {/* Bell Trigger Button */}
      <button
        onClick={() => {
          setIsOpen((prev) => {
            const next = !prev;
            if (next) {
              void syncServerNotifications();
            }
            return next;
          });
        }}
        className={`relative p-2 rounded-xl border transition-all ${
          isOpen
            ? 'bg-amber-500/20 border-amber-500/50 text-amber-300'
            : 'bg-stone-900/90 hover:bg-stone-800 border-stone-800 text-stone-300 hover:text-amber-400'
        }`}
        title="Notifications"
        aria-label="Toggle notifications"
      >
        <Bell className="w-4 h-4" />
        {unreadNotificationsCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-[18px] min-w-[18px] px-1 items-center justify-center rounded-full bg-amber-500 text-[10px] font-bold tabular-nums text-stone-950 shadow-sm animate-pulse">
            {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
          </span>
        )}
      </button>

      {/* Popover Dropdown Panel */}
      {isOpen && (
        <div className="fixed inset-x-3 top-[4.25rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-[460px] lg:w-[500px] rounded-2xl bg-stone-950 border border-stone-800 shadow-2xl shadow-black z-[100] flex flex-col overflow-hidden ring-1 ring-white/10 animate-in fade-in zoom-in-95 duration-150">
          {/* Header */}
          <div className="p-3.5 border-b border-stone-800 flex items-center justify-between gap-2 bg-stone-900">
            <div className="flex items-center gap-2">
              <span className="font-display text-sm font-bold tracking-wider text-stone-200 uppercase">
                Notifications
              </span>
              {unreadNotificationsCount > 0 && (
                <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[11px] font-semibold tabular-nums">
                  {unreadNotificationsCount} new
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {unreadNotificationsCount > 0 && (
                <button
                  onClick={markAllNotificationsAsRead}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-stone-300 hover:text-stone-100 bg-stone-800/80 hover:bg-stone-750 border border-stone-700 transition-colors flex items-center gap-1.5"
                  title="Mark all as read"
                >
                  <Checks className="w-3.5 h-3.5 text-amber-400" />
                  <span>Mark read</span>
                </button>
              )}
              {notifications.length > 0 && (
                <button
                  onClick={clearAllNotifications}
                  className="p-1.5 rounded-lg text-stone-400 hover:text-rose-400 hover:bg-rose-950/30 border border-stone-700/60 transition-colors"
                  title="Clear all notifications"
                >
                  <Trash className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Filter Pills */}
          <div className="px-3 py-2 border-b border-stone-800 bg-stone-900/95 flex items-center gap-1.5 overflow-x-auto scrollbar-none text-xs">
            <button
              onClick={() => setCategoryFilter('all')}
              className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                categoryFilter === 'all'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
              }`}
            >
              <span>All</span>
              <span className="text-[11px] tabular-nums opacity-80">({counts.all})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('announcement')}
              className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                categoryFilter === 'announcement'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
              }`}
            >
              <Megaphone className="w-3 h-3" />
              <span>News</span>
              <span className="text-[11px] tabular-nums opacity-80">({counts.announcement})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('calendar')}
              className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                categoryFilter === 'calendar'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
              }`}
            >
              <CalendarBlank className="w-3 h-3" />
              <span>Sorties</span>
              <span className="text-[11px] tabular-nums opacity-80">({counts.calendar})</span>
            </button>
            <button
              onClick={() => setCategoryFilter('flight_plan')}
              className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                categoryFilter === 'flight_plan'
                  ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                  : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
              }`}
            >
              <AirplaneTilt className="w-3 h-3" />
              <span>Flight Plans</span>
              <span className="text-[11px] tabular-nums opacity-80">({counts.flightPlan})</span>
            </button>
            {(isDesktop || counts.assets > 0) && (
              <button
                onClick={() => setCategoryFilter('livery')}
                className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                  categoryFilter === 'livery'
                    ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
                }`}
              >
                <Package className="w-3 h-3" />
                <span>Liveries &amp; Mods</span>
                <span className="text-[11px] tabular-nums opacity-80">({counts.assets})</span>
              </button>
            )}
            {(isDesktop || counts.download > 0) && (
              <button
                onClick={() => setCategoryFilter('download')}
                className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                  categoryFilter === 'download'
                    ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
                }`}
              >
                <DownloadSimple className="w-3 h-3" />
                <span>Downloads</span>
                <span className="text-[11px] tabular-nums opacity-80">({counts.download})</span>
              </button>
            )}
            {(isDesktop || counts.app > 0) && (
              <button
                onClick={() => setCategoryFilter('app')}
                className={`px-2.5 py-1 rounded-lg transition-all shrink-0 whitespace-nowrap flex items-center gap-1.5 ${
                  categoryFilter === 'app'
                    ? 'bg-amber-500 text-stone-950 font-bold shadow-sm'
                    : 'text-stone-400 hover:text-stone-200 hover:bg-stone-800 border border-transparent'
                }`}
              >
                <Sparkle className="w-3 h-3" />
                <span>App</span>
                <span className="text-[11px] tabular-nums opacity-80">({counts.app})</span>
              </button>
            )}
          </div>

          {/* Notification List */}
          <div className="max-h-[480px] overflow-y-auto divide-y divide-stone-800 bg-stone-950">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-10 h-10 mx-auto mb-3 rounded-full bg-stone-900 border border-stone-800 flex items-center justify-center text-stone-500">
                  <Bell className="w-5 h-5 text-stone-600" />
                </div>
                <div className="text-sm font-medium text-stone-400">
                  No notifications
                </div>
                <div className="text-xs text-stone-500 mt-0.5">
                  All systems operating at standard readiness
                </div>
              </div>
            ) : (
              filteredNotifications.map((item) => (
                <div
                  key={item.id}
                  className={`group relative p-3.5 transition-colors flex items-start gap-3.5 cursor-pointer ${
                    item.read
                      ? 'bg-stone-950 hover:bg-stone-900/80 text-stone-300'
                      : 'bg-stone-900/60 hover:bg-stone-900 border-l-2 border-l-amber-500'
                  }`}
                  onClick={() => handleNotificationClick(item)}
                >
                  {/* Category Icon Badge */}
                  <div className="mt-0.5 p-2 rounded-xl bg-stone-900 border border-stone-800 shrink-0">
                    {getCategoryIcon(item.category)}
                  </div>

                  {/* Text Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {!item.read && (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                        )}
                        <h4
                          className={`text-sm font-semibold leading-snug truncate ${
                            item.read ? 'text-stone-300' : 'text-stone-100 font-bold'
                          }`}
                        >
                          {item.title}
                        </h4>
                      </div>
                      <span className="text-[11px] font-mono text-stone-500 shrink-0">
                        {formatRelativeTime(item.timestamp)}
                      </span>
                    </div>

                    <p className="text-xs text-stone-400 mt-1 line-clamp-2 leading-relaxed">
                      <DiscordTimestampText text={item.message} variant="inline" />
                    </p>

                    <div className="flex items-center justify-between gap-2 mt-2 pt-1 border-t border-stone-800/80">
                      <span className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-800 text-[11px] font-medium uppercase text-stone-400">
                        {item.category === 'flight_plan'
                          ? 'Flight Plan'
                          : item.category === 'app'
                          ? 'System'
                          : item.category === 'livery'
                          ? 'Livery'
                          : item.category === 'mod'
                          ? 'Mod'
                          : item.category === 'announcement'
                          ? 'News'
                          : item.category === 'download'
                          ? 'Download'
                          : item.category}
                      </span>

                      {item.category === 'download' && isDesktop && (
                        <div className="flex items-center gap-1.5">
                          {typeof item.metadata?.filePath === 'string' &&
                            item.metadata.filePath.trim() &&
                            item.metadata.canOpenFile !== false && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markNotificationAsRead(item.id);
                                  void openLocalPath(String(item.metadata!.filePath));
                                  setIsOpen(false);
                                }}
                                className="px-2 py-0.5 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileIcon className="w-3 h-3" />
                                <span>Open File</span>
                              </button>
                            )}
                          {typeof item.metadata?.folderPath === 'string' &&
                            item.metadata.folderPath.trim() && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  markNotificationAsRead(item.id);
                                  void openLocalPath(String(item.metadata!.folderPath));
                                  setIsOpen(false);
                                }}
                                className="px-2 py-0.5 rounded-md bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FolderOpen className="w-3 h-3 text-amber-400" />
                                <span>Folder</span>
                              </button>
                            )}
                        </div>
                      )}

                      {item.category !== 'download' && (item.actionTab || item.category === 'app') && (
                        <span className="text-xs text-amber-400 hover:text-amber-300 flex items-center gap-1 font-semibold">
                          <span>
                            {item.category === 'flight_plan'
                              ? 'View Flight Plan'
                              : item.actionTab === 'awards'
                              ? 'View Award'
                              : item.category === 'announcement' &&
                                (item.actionAnnouncementId !== undefined ||
                                  item.actionTab === 'news')
                              ? 'Read Dispatch'
                              : 'Open'}
                          </span>
                          <ArrowSquareOut className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Dismiss Single Notification Button */}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      clearNotification(item.id);
                    }}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded-md text-stone-500 hover:text-rose-400 hover:bg-stone-800 transition-all shrink-0 -mr-1"
                    title="Dismiss"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>

          {/* Footer note */}
          <div className="px-3.5 py-2 bg-stone-900 border-t border-stone-800 text-xs text-stone-500 flex items-center justify-between">
            <span>GTFO Tactical Comm Link</span>
            <span className="text-stone-500 font-mono">v{manifest.manifestVersion}</span>
          </div>
        </div>
      )}
    </div>
  );
};
