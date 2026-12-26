import React from 'react';
import {
  AirplaneTilt,
  ChatTeardropText,
  Crosshair,
  Desktop,
  HardDrives,
  LockKey,
  Shield,
  ShieldCheck,
  Warning,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { NavigationTab } from '../types';
import { ClientAdoptionView } from './ClientAdoptionView';
import { NotificationTemplatesManageView } from './NotificationTemplatesManageView';
import { RolesManageView } from './RolesManageView';
import { SuperAdminManageView } from './SuperAdminManageView';

export type SuperAdminTabId =
  | 'admin_campaign_assets'
  | 'admin_airframes'
  | 'admin_ranks'
  | 'admin_dcs_servers'
  | 'admin_notification_templates'
  | 'admin_adoption'
  | 'admin_roles';

interface SuperAdminTabDef {
  id: SuperAdminTabId;
  label: string;
  icon: React.ReactNode;
}

const SUPER_ADMIN_TABS: SuperAdminTabDef[] = [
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
    id: 'admin_adoption',
    label: 'App Adoption',
    icon: <Desktop className="w-4 h-4 shrink-0" />,
  },
  {
    id: 'admin_roles',
    label: 'Roles & Permissions',
    icon: <LockKey className="w-4 h-4 shrink-0" />,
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
    : 'admin_campaign_assets';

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

  return (
    <div className="space-y-4 w-full max-w-[2400px] mx-auto">
      {/* Unified Super Admin Tab Bar */}
      <div className="sticky top-0 z-20 -mx-2 px-2 pt-1 pb-2 bg-[#0d1014]/90 backdrop-blur-md">
        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-zinc-950/90 border border-zinc-800/90 p-2 shadow-lg">
          <div className="inline-flex items-center gap-2 px-2.5 py-1.5 mr-1 border-r border-zinc-800 text-amber-400 shrink-0">
            <ShieldCheck className="w-4 h-4" weight="duotone" />
            <span className="text-[11px] font-bold uppercase tracking-wider">Super Admin</span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 flex-1">
            {SUPER_ADMIN_TABS.map((tab) => {
              const isSelected = resolvedTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                      : 'text-zinc-400 border border-transparent hover:text-zinc-200 hover:bg-zinc-900'
                  }`}
                >
                  <span className={isSelected ? 'text-amber-400' : 'text-zinc-500'}>
                    {tab.icon}
                  </span>
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Super Admin Section */}
      <div>
        {resolvedTab === 'admin_campaign_assets' && (
          <SuperAdminManageView section="campaign_assets" />
        )}
        {resolvedTab === 'admin_airframes' && <SuperAdminManageView section="airframes" />}
        {resolvedTab === 'admin_ranks' && <SuperAdminManageView section="ranks" />}
        {resolvedTab === 'admin_dcs_servers' && <SuperAdminManageView section="dcs_servers" />}
        {resolvedTab === 'admin_notification_templates' && <NotificationTemplatesManageView />}
        {resolvedTab === 'admin_adoption' && <ClientAdoptionView />}
        {resolvedTab === 'admin_roles' && <RolesManageView />}
      </div>
    </div>
  );
};
