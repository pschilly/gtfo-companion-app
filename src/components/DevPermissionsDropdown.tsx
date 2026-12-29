import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowCounterClockwise,
  CaretDown,
  Check,
  SlidersHorizontal,
  UserSwitch,
  X,
} from '@phosphor-icons/react';
import { useApp } from '../context/AppContext';
import { DEV_PERMISSION_PRESETS } from '../utils/devPermissions';

/**
 * Persistent top-bar pill shown whenever a super admin is impersonating another member's permissions
 * (both in development and production).
 */
export const ImpersonationBanner: React.FC = () => {
  const { memberProfile, devPermissionOverrides, resetDevPermissionOverrides } = useApp();
  const isLiveSuperAdmin = Boolean(memberProfile?.permissions?.is_super_admin);
  const impersonatedUser = devPermissionOverrides.impersonatedUser ?? null;

  if ((!import.meta.env.DEV && !isLiveSuperAdmin) || !devPermissionOverrides.enabled || !impersonatedUser) {
    return null;
  }

  return (
    <div className="h-8 pl-2.5 pr-1.5 rounded-xl border border-violet-500/70 bg-violet-500/20 text-violet-100 text-xs font-semibold flex items-center gap-1.5 shadow-lg shadow-violet-950/40">
      <UserSwitch className="w-3.5 h-3.5 text-violet-300 shrink-0" weight="duotone" />
      <span className="truncate max-w-[160px]" title={`Viewing permissions as ${impersonatedUser.name}`}>
        As: {impersonatedUser.name}
      </span>
      <button
        type="button"
        onClick={resetDevPermissionOverrides}
        title="Exit impersonation and return to your live permissions"
        className="p-1 rounded-lg hover:bg-violet-500/30 text-violet-200 hover:text-white transition-colors cursor-pointer"
      >
        <X className="w-3 h-3" weight="bold" />
      </button>
    </div>
  );
};

export const DevPermissionsDropdown: React.FC = () => {
  if (!import.meta.env.DEV) {
    return null;
  }

  return <DevPermissionsDropdownInner />;
};

const DevPermissionsDropdownInner: React.FC = () => {
  const {
    currentAppVersion,
    devUpdatePreview,
    setDevUpdatePreview,
    devPermissionOverrides,
    setDevPermissionOverrides,
    resetDevPermissionOverrides,
  } = useApp();

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  const activePreset = DEV_PERMISSION_PRESETS.find((p) => p.id === devPermissionOverrides.presetId);
  const impersonatedUser = devPermissionOverrides.impersonatedUser ?? null;
  const triggerLabel = !devPermissionOverrides.enabled
    ? 'DEV: LIVE'
    : impersonatedUser
      ? `DEV AS: ${impersonatedUser.name}`
      : `DEV: ${activePreset ? activePreset.label : 'Custom'}`;

  const handleSelectPreset = (presetId: string) => {
    if (presetId === 'default') {
      resetDevPermissionOverrides();
      setIsOpen(false);
      return;
    }
    const preset = DEV_PERMISSION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setDevPermissionOverrides({
      enabled: true,
      presetId: preset.id,
      tierOverride: preset.tierOverride,
      isSquadronLeader: preset.isSquadronLeader,
      mapPermissions: { ...preset.mapPermissions },
      trainingPermissions: { ...preset.trainingPermissions },
      rosterPermissions: { ...(preset.rosterPermissions || {}) },
      forceRecordsReadOnly: preset.forceRecordsReadOnly,
      impersonatedUser: null,
      impersonatedPermissions: null,
    });
    setIsOpen(false);
  };

  const triggerUpdatePreview = (required: boolean) => {
    const sampleBody = [
      '### Highlights',
      '- **Mandatory Update Policy Enforcement**: Supports blocking outdated builds until updated.',
      '- **Isolated API Rate Limiting**: Prevents false `429` lockouts during heavy dashboard syncs.',
      '- **Granular Portal Permissions**: Refined S1 Member Record & AAR gates.',
    ].join('\n');

    setDevUpdatePreview({
      available: true,
      required,
      version: '0.0.99',
      minRequiredVersion: required ? '0.0.99' : null,
      requiredReason: required
        ? 'Security & API compatibility update required to continue using the GTFO Companion App.'
        : null,
      manualDownloadUrl: 'https://github.com/pschilly/gtfo-companion-app/releases/latest',
      currentVersion: currentAppVersion,
      date: new Date().toISOString(),
      body: sampleBody,
      rawUpdate: {} as any,
    });
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((o) => !o)}
        title="Dev Role Switcher (Development Mode Only)"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        className={`h-8 px-2.5 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer ${
          devPermissionOverrides.enabled
            ? 'bg-violet-500/20 hover:bg-violet-500/30 border-violet-500/70 text-violet-200 shadow-lg shadow-violet-950/40'
            : 'bg-stone-900/90 hover:bg-stone-800 border-stone-700/90 text-stone-300 hover:text-stone-100'
        }`}
      >
        <span
          className={`w-2 h-2 rounded-full shrink-0 ${
            devPermissionOverrides.enabled ? 'bg-violet-400 animate-pulse' : 'bg-emerald-400'
          }`}
        />
        <span className="truncate max-w-[160px]">{triggerLabel}</span>
        <CaretDown
          className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Dev Role Switcher"
          className="absolute right-0 top-full mt-2 w-[300px] max-w-[92vw] flex flex-col rounded-2xl border border-stone-700/90 bg-stone-950/95 backdrop-blur-xl shadow-2xl overflow-hidden z-50"
        >
          {/* Header */}
          <div className="px-3.5 py-2.5 border-b border-stone-800 bg-stone-900/90 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-4 h-4 text-violet-400 shrink-0" weight="duotone" />
              <span className="text-xs font-display font-bold text-stone-100 truncate">
                Dev Role Switcher
              </span>
            </div>

            <button
              type="button"
              onClick={() => handleSelectPreset('default')}
              disabled={!devPermissionOverrides.enabled}
              className="px-2 py-1 rounded-lg bg-stone-950 hover:bg-emerald-500/15 border border-stone-700 hover:border-emerald-500/50 text-[11px] font-bold text-emerald-300 disabled:opacity-40 flex items-center gap-1 transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowCounterClockwise className="w-3 h-3" />
              <span>Live</span>
            </button>
          </div>

          {/* Role List */}
          <div className="p-2.5 space-y-1">
            {DEV_PERMISSION_PRESETS.map((preset) => {
              const isActive =
                preset.id === 'default'
                  ? !devPermissionOverrides.enabled
                  : devPermissionOverrides.enabled &&
                    !impersonatedUser &&
                    devPermissionOverrides.presetId === preset.id;

              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectPreset(preset.id)}
                  title={preset.description}
                  className={`w-full px-3 py-2 rounded-xl border text-left flex items-center justify-between gap-2 transition-all cursor-pointer ${
                    isActive
                      ? preset.id === 'default'
                        ? 'bg-emerald-500/15 border-emerald-500/60 text-emerald-200'
                        : 'bg-violet-500/20 border-violet-500/70 text-violet-200'
                      : 'bg-stone-900/60 border-stone-800/80 hover:border-stone-700 text-stone-300 hover:text-stone-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{preset.label}</div>
                    <div className="text-[11px] text-stone-400 truncate">{preset.description}</div>
                  </div>
                  {isActive && <Check className="w-3.5 h-3.5 shrink-0" weight="bold" />}
                </button>
              );
            })}

            {/* App Update UI Preview */}
            <div className="pt-2 mt-2 border-t border-stone-800/80 space-y-1.5">
              <div className="flex items-center justify-between px-1 text-[10px]">
                <span className="font-bold uppercase tracking-wider text-stone-500">
                  Update Preview
                </span>
                {devUpdatePreview && (
                  <button
                    type="button"
                    onClick={() => setDevUpdatePreview(null)}
                    className="text-violet-300 hover:text-violet-200 font-semibold cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => triggerUpdatePreview(false)}
                  className="px-2 py-1.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-[11px] font-semibold transition-all cursor-pointer"
                >
                  Optional Modal
                </button>
                <button
                  type="button"
                  onClick={() => triggerUpdatePreview(true)}
                  className="px-2 py-1.5 rounded-xl border border-red-500/40 bg-red-500/15 hover:bg-red-500/25 text-red-200 text-[11px] font-semibold transition-all cursor-pointer"
                >
                  Required Gate
                </button>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div className="px-3.5 py-2 border-t border-stone-800 bg-stone-900/80 text-[11px] text-stone-400 leading-snug shrink-0">
            Previews frontend UI gating only; API writes still authorize against your server account.
          </div>
        </div>
      )}
    </div>
  );
};
