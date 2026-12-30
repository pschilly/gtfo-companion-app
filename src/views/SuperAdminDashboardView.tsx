import React from 'react';
import {
  AirplaneTilt,
  ChatTeardropText,
  Crosshair,
  Desktop,
  DiscordLogo,
  HardDrives,
  LockKey,
  Medal,
  Package,
  Shield,
  Sparkle,
  Warning,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { NavigationTab } from '../types';
import { ClientAdoptionView } from './ClientAdoptionView';
import { CompanionAssetsManageView } from './CompanionAssetsManageView';
import { DiscordSyncView } from './DiscordSyncView';
import { NotificationTemplatesManageView } from './NotificationTemplatesManageView';
import { RolesManageView } from './RolesManageView';
import { SuperAdminManageView } from './SuperAdminManageView';
import { SuperAdminRackBadgesView } from './SuperAdminRackBadgesView';
import { YearInReviewManageView } from './YearInReviewManageView';

export type SuperAdminTabId =
  | 'admin_adoption'
  | 'admin_discord_sync'
  | 'admin_companion_assets'
  | 'admin_campaign_assets'
  | 'admin_airframes'
  | 'admin_ranks'
  | 'admin_rack_badges'
  | 'admin_dcs_servers'
  | 'admin_notification_templates'
  | 'admin_roles'
  | 'admin_year_in_review';

interface SuperAdminTabDef {
  id: SuperAdminTabId;
  label: string;
  icon: React.ReactNode;
}

const SUPER_ADMIN_TABS: SuperAdminTabDef[] = [
  {
    id: 'admin_adoption',
    label: 'App Adoption',
    icon: <Desktop className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_discord_sync',
    label: 'Discord Sync',
    icon: <DiscordLogo className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_companion_assets',
    label: 'Companion Assets',
    icon: <Package className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_campaign_assets',
    label: 'Campaign Assets',
    icon: <Crosshair className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_airframes',
    label: 'Airframes',
    icon: <AirplaneTilt className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_ranks',
    label: 'Ranks',
    icon: <Shield className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_rack_badges',
    label: 'Rack Badges',
    icon: <Medal className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_dcs_servers',
    label: 'DCS Servers',
    icon: <HardDrives className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_notification_templates',
    label: 'Notification Templates',
    icon: <ChatTeardropText className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_roles',
    label: 'Roles & Permissions',
    icon: <LockKey className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_year_in_review',
    label: 'Year in Review',
    icon: <Sparkle className="w-4 h-4 shrink-0" />,
  },
];

const VALID_TAB_IDS = new Set<string>(SUPER_ADMIN_TABS.map((t) => t.id));

interface SuperAdminDashboardViewProps {
  activeSubTab: NavigationTab;
}

export const SuperAdminDashboardView: React.FC<SuperAdminDashboardViewProps> = ({
  activeSubTab,
}) => {
  const { setActiveTab, permissions, canViewSection } = useApp();

  const resolvedTab: SuperAdminTabId = VALID_TAB_IDS.has(activeSubTab)
    ? (activeSubTab as SuperAdminTabId)
    : 'admin_adoption';

  const hasAccess = Boolean(
    permissions?.is_super_admin ||
      SUPER_ADMIN_TABS.some((tab) => canViewSection(tab.id))
  );

  if (!hasAccess) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-6 text-rose-200 flex items-start gap-3">
          <Warning className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <h2 className="font-semibold text-rose-100">Super Admin Clearance Required</h2>
            <p className="text-sm text-rose-300/90 mt-1">
              You do not have permission to access the Super Admin Dashboard.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const subNav = (
    <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl border border-stone-800 bg-stone-950/75 w-fit">
      {SUPER_ADMIN_TABS.map((tab) => {
        const isSelected = resolvedTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              isSelected
                ? 'bg-amber-500 text-stone-950 font-bold shadow-md shadow-amber-500/20'
                : 'text-stone-300 hover:text-stone-100 hover:bg-stone-900'
            }`}
          >
            <span className="shrink-0">{tab.icon}</span>
            <span className="whitespace-nowrap">{tab.label}</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <div className="space-y-4 w-full max-w-[2400px] mx-auto">
      {/* Active Super Admin Section */}
      <div>
        {resolvedTab === 'admin_companion_assets' && (
          <CompanionAssetsManageView subNav={subNav} />
        )}
        {resolvedTab === 'admin_campaign_assets' && (
          <SuperAdminManageView section="campaign_assets" subNav={subNav} />
        )}
        {resolvedTab === 'admin_airframes' && (
          <SuperAdminManageView section="airframes" subNav={subNav} />
        )}
        {resolvedTab === 'admin_ranks' && (
          <SuperAdminManageView section="ranks" subNav={subNav} />
        )}
        {resolvedTab === 'admin_rack_badges' && (
          <SuperAdminRackBadgesView subNav={subNav} />
        )}
        {resolvedTab === 'admin_dcs_servers' && (
          <SuperAdminManageView section="dcs_servers" subNav={subNav} />
        )}
        {resolvedTab === 'admin_notification_templates' && (
          <NotificationTemplatesManageView subNav={subNav} />
        )}
        {resolvedTab === 'admin_adoption' && <ClientAdoptionView subNav={subNav} />}
        {resolvedTab === 'admin_discord_sync' && <DiscordSyncView subNav={subNav} />}
        {resolvedTab === 'admin_roles' && <RolesManageView subNav={subNav} />}
        {resolvedTab === 'admin_year_in_review' && <YearInReviewManageView subNav={subNav} />}
      </div>
    </div>
  );
};
