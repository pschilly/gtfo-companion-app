import { CompanionSectionKey } from '../types';

export type WalkthroughIconKey =
  | 'welcome'
  | 'nav'
  | 'search'
  | 'actions'
  | 'home'
  | 'dossier'
  | 'ops'
  | 'training'
  | 'logistics'
  | 'settings';

export type WalkthroughPlacement = 'right' | 'bottom' | 'left' | 'top';

export interface WalkthroughStep {
  id: string;
  eyebrow: string;
  title: string;
  description: string;
  highlights?: string[];
  tip?: string;
  targetSelector?: string;
  preferredPlacement?: WalkthroughPlacement;
  iconKey: WalkthroughIconKey;
}

export interface BuildWalkthroughStepsOptions {
  isDesktop: boolean;
  canViewSection: (section: CompanionSectionKey) => boolean;
  callsign?: string | null;
}

export function buildWalkthroughSteps({
  isDesktop,
  canViewSection,
  callsign,
}: BuildWalkthroughStepsOptions): WalkthroughStep[] {
  const cleanCallsign = callsign?.trim() || 'Pilot';
  const appLabel = isDesktop ? 'GTFO Companion' : 'GTFO Member Portal';

  const canViewS2 = canViewSection('campaigns') || canViewSection('atc');
  const canViewS3 =
    canViewSection('statistics') ||
    canViewSection('training_missions') ||
    canViewSection('training_maps') ||
    canViewSection('qualifications');
  const canViewS1 =
    canViewSection('squadrons') ||
    canViewSection('roster') ||
    canViewSection('elections') ||
    canViewSection('transfer_requests');

  const steps: WalkthroughStep[] = [
    {
      id: 'welcome',
      eyebrow: 'Interface Briefing',
      title: `Welcome to the New ${appLabel}, ${cleanCallsign}`,
      description:
        'Everything for Task Force operations, training, your pilot dossier, and DCS readiness now lives in one unified tactical workspace. Here is a quick tour of the new layout—it takes less than a minute.',
      highlights: [
        'Staff-organized sidebar navigation with a collapsible icon rail',
        'Global omnisearch and browser-style Back/Forward history',
        'Customizable Home dashboard synced across your profile',
      ],
      tip: 'You can dismiss this tour anytime and replay it whenever you want from Settings → About.',
      iconKey: 'welcome',
    },
    {
      id: 'sidebar-nav',
      eyebrow: 'Navigation',
      title: 'Sidebar & Staff Sections',
      description:
        'Use the top quick links for Home, Event Calendar, Task Force News, and Servers. Below them, modules are grouped into Your Dossier and Task Force staff sections (S1–S4).',
      highlights: [
        'Click any section header to expand or collapse its links',
        'Use the top-right sidebar button to collapse down to a compact icon rail with hover popouts',
      ],
      targetSelector: '[data-tour="sidebar-nav"]',
      preferredPlacement: 'right',
      iconKey: 'nav',
    },
    {
      id: 'topbar-search',
      eyebrow: 'Search & History',
      title: 'Global Omnisearch & History',
      description:
        isDesktop
          ? 'Jump straight to flight plans (by name, FP- ID, or ID), campaigns, qualifications (by name or code), members, squadrons, training maps/missions, awards, airframes, liveries, or technical mods from one search bar.'
          : 'Jump straight to flight plans (by name, FP- ID, or ID), campaigns, qualifications (by name or code), members, squadrons, training maps/missions, awards, and airframes from one search bar.',
      highlights: [
        'Press ESC anytime to clear and close search results',
        'Navigate back and forward with the top-left arrows, Alt+Left/Right, or mouse side buttons',
      ],
      targetSelector: '[data-tour="topbar-search"]',
      preferredPlacement: 'bottom',
      iconKey: 'search',
    },
    {
      id: 'topbar-actions',
      eyebrow: 'Top Bar Shortcuts',
      title: 'Readiness, Calendar, Bug Reports & Alerts',
      description:
        'Keep tabs on your task force status at a glance without leaving your current screen.',
      highlights: [
        'Member Readiness badge shows pending onboarding checks (or a green check when ready)',
        'Event Calendar shortcut displays upcoming scheduled sorties',
        'Report a Bug lets you send screenshots and diagnostics directly to the dev team',
        'Notification Center tracks announcements, flight plans, and sortie reminders',
      ],
      targetSelector: '[data-tour="topbar-actions"]',
      preferredPlacement: 'bottom',
      iconKey: 'actions',
    },
    {
      id: 'home-customize',
      eyebrow: 'Home Dashboard',
      title: 'Customize Your Home Widgets',
      description:
        'Tailor the Home view to match your role. Click Customize Home to toggle widgets on or off, drag cards to reorder them, and pick column widths from 1/3 to Full.',
      tip: 'Your Home widget layout and pinned campaign automatically sync to your GTFO Member Profile.',
      targetSelector: '[data-tour="home-customize"]',
      preferredPlacement: 'bottom',
      iconKey: 'home',
    },
    {
      id: 'sidebar-dossier',
      eyebrow: 'Your Dossier',
      title: 'Pilot Dossier, Flight Log & Service Record',
      description:
        'Track your personal progression—from rank/XP overview, flight log, and personal Tacview replays to qualified airframes, certifications, awards, and your official service record.',
      targetSelector: '[data-tour="sidebar-section-dossier"]',
      preferredPlacement: 'right',
      iconKey: 'dossier',
    },
  ];

  if (canViewS2) {
    steps.push({
      id: 'sidebar-s2',
      eyebrow: 'S2 - Operations',
      title: 'Campaigns, Tactical Map & Flight Plans',
      description:
        'Plan and fly Task Force operations from S2. Inspect campaign briefings, intel, airframe pools, and the interactive Campaign Map, or open Flight Plans to file ATC clearances and grab kneeboard PDFs.',
      highlights: isDesktop
        ? [
            'Deploy DTC cartridges and DCS Route Tool presets directly into your Saved Games folder',
          ]
        : undefined,
      targetSelector: '[data-tour="sidebar-section-s2"]',
      preferredPlacement: 'right',
      iconKey: 'ops',
    });
  }

  if (canViewS3 || canViewS1) {
    steps.push({
      id: 'sidebar-s3-s1',
      eyebrow: canViewS3 && canViewS1 ? 'S3 Training & S1 Personnel' : canViewS3 ? 'S3 - Training' : 'S1 - Personnel',
      title: 'Training, Grading Boards & Personnel',
      description:
        'Review LSO/RSO grading passes in the Statistical Analysis Centre, download Tacview replays, sign up for Training Missions, explore Training Maps, track Qualifications, or browse Squadrons, Roster, Elections, and Transfers.',
      targetSelector: canViewS3
        ? '[data-tour="sidebar-section-s3"]'
        : '[data-tour="sidebar-section-s1"]',
      preferredPlacement: 'right',
      iconKey: 'training',
    });
  }

  steps.push({
    id: 'sidebar-s4',
    eyebrow: 'S4 - Logistics',
    title: isDesktop ? 'Asset Manager & Hero Gallery' : 'Hero Gallery & Desktop Sync',
    description: isDesktop
      ? 'Keep your DCS liveries and required technical mods synchronized with one click in Asset Manager, and browse or submit screenshots to the Hero Spotlight Gallery.'
      : 'Browse and submit screenshots to the Hero Spotlight Gallery. Need 1-click DCS mod/livery sync, direct DTC exports, or server auto-connect? Grab the Windows Desktop App from the bottom of the sidebar.',
    targetSelector: '[data-tour="sidebar-section-s4"]',
    preferredPlacement: 'right',
    iconKey: 'logistics',
  });

  steps.push({
    id: 'sidebar-settings',
    eyebrow: 'Settings & Profile',
    title: 'Preferences, Profile & Replaying This Tour',
    description:
      'Manage map display preferences, notification rules, and your Discord membership clearance card right here at the bottom of the sidebar.',
    tip: 'Want to see this walkthrough again later? Open Settings → About and click Launch Walkthrough anytime.',
    targetSelector: '[data-tour="sidebar-settings"]',
    preferredPlacement: 'right',
    iconKey: 'settings',
  });

  return steps;
}
