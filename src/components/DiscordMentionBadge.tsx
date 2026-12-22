import React, { useEffect } from 'react';
import { AirplaneTilt, GraduationCap, Shield, User, UsersThree } from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { ensureMentionCatalogLoaded, useMentionCatalog } from '../services/mentionService';
import { MentionLookupRoleCategory } from '../utils/discordMentions';

interface DiscordMentionBadgeProps {
  kind: 'user' | 'role';
  id: string;
  compact?: boolean;
}

const CATEGORY_STYLES: Record<MentionLookupRoleCategory, string> = {
  user: 'bg-sky-500/15 border-sky-500/35 text-sky-200',
  group: 'bg-emerald-500/15 border-emerald-500/35 text-emerald-200',
  squadron: 'bg-amber-500/15 border-amber-500/35 text-amber-200',
  airframe: 'bg-cyan-500/15 border-cyan-500/35 text-cyan-200',
  qualification: 'bg-violet-500/15 border-violet-500/35 text-violet-200',
  role: 'bg-indigo-500/15 border-indigo-500/35 text-indigo-200',
};

const CATEGORY_TOOLTIP: Record<MentionLookupRoleCategory, string> = {
  user: 'Task Force Member',
  group: 'Task Force Group Role',
  squadron: 'Squadron Role',
  airframe: 'Airframe Role',
  qualification: 'Qualification In-Training Role',
  role: 'Discord Role',
};

function renderCategoryIcon(category: MentionLookupRoleCategory): React.ReactNode {
  const iconClass = 'w-3 h-3 inline-block align-[-0.14em] mr-1 opacity-85';
  switch (category) {
    case 'group':
      return <UsersThree className={iconClass} weight="bold" />;
    case 'squadron':
      return <Shield className={iconClass} weight="bold" />;
    case 'airframe':
      return <AirplaneTilt className={iconClass} weight="bold" />;
    case 'qualification':
      return <GraduationCap className={iconClass} weight="bold" />;
    case 'user':
    case 'role':
    default:
      return <User className={iconClass} weight="bold" />;
  }
}

export const DiscordMentionBadge: React.FC<DiscordMentionBadgeProps> = ({
  kind,
  id,
  compact = false,
}) => {
  const { settings, userSession } = useApp();
  const { catalog, loaded, loading, error } = useMentionCatalog();

  useEffect(() => {
    if (!loaded && !loading && !error && userSession?.accessToken) {
      const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
      void ensureMentionCatalogLoaded(baseUrl, userSession.accessToken);
    }
  }, [loaded, loading, error, userSession?.accessToken, settings.memberPortalApiUrl]);

  let label: string;
  let category: MentionLookupRoleCategory;

  if (kind === 'user') {
    label = catalog.lookup.users[id] ?? 'User';
    category = 'user';
  } else {
    const roleEntry = catalog.lookup.roles[id];
    label = roleEntry?.label ?? 'Role';
    category = roleEntry?.category ?? 'role';
  }

  const tooltip = `${CATEGORY_TOOLTIP[category]} (${kind === 'user' ? `<@${id}>` : `<@&${id}>`})`;

  return (
    <span
      title={tooltip}
      className={`inline items-baseline px-1.5 py-0.5 rounded-md border font-medium cursor-default ${
        CATEGORY_STYLES[category]
      } ${compact ? 'text-[11px]' : 'text-[0.92em]'}`}
    >
      {renderCategoryIcon(category)}
      <span>@{label}</span>
    </span>
  );
};
