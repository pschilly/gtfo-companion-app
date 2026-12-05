import React from 'react';
import {
  AirplaneInFlight,
  AirplaneLanding,
  AirplaneTakeoff,
  CalendarCheck,
  Crosshair,
  Fire,
  GasPump,
  Parachute,
  Skull,
  UserCircle,
  Warning,
} from '@phosphor-icons/react';
import { PersonalFlightStats } from '../types';

export interface PersonalFlightRecordSectionProps {
  personal: PersonalFlightStats | null;
  dcsAvailable?: boolean;
  hideDcsWarning?: boolean;
  isLoading?: boolean;
  errorMessage?: string | null;
  title?: string;
  subtitle?: string;
  emptyUcidMessage?: string;
  variant?: 'compact' | 'expanded';
  headerAction?: React.ReactNode;
}

export const PersonalFlightRecordSection: React.FC<PersonalFlightRecordSectionProps> = ({
  personal,
  dcsAvailable = true,
  hideDcsWarning = false,
  isLoading = false,
  errorMessage = null,
  title = 'Your Flight Record',
  subtitle = 'Personal DCSServerBot flight telemetry & sortie attendance across selected servers',
  emptyUcidMessage = 'Your portal account does not have a linked DCS UCID yet. Link your DCS account via the DCS Server Bot to track your personal flight hours, takeoffs, landings, kills, and refuelings here.',
  variant = 'compact',
  headerAction,
}) => {
  const compactCards = [
    {
      label: 'Flight Hours',
      value: (personal?.flight_hours ?? 0).toLocaleString(),
      icon: <AirplaneInFlight className="w-4 h-4 text-sky-400" weight="duotone" />,
    },
    {
      label: 'Takeoffs',
      value: (personal?.takeoffs ?? 0).toLocaleString(),
      icon: <AirplaneTakeoff className="w-4 h-4 text-amber-400" weight="duotone" />,
    },
    {
      label: 'Landings',
      value: (personal?.landings ?? 0).toLocaleString(),
      icon: <AirplaneLanding className="w-4 h-4 text-emerald-400" weight="duotone" />,
    },
    {
      label: 'Ejections',
      value: (personal?.ejections ?? 0).toLocaleString(),
      icon: <Parachute className="w-4 h-4 text-orange-400" weight="duotone" />,
    },
    {
      label: 'Crashes',
      value: (personal?.crashes ?? 0).toLocaleString(),
      icon: <Fire className="w-4 h-4 text-red-400" weight="duotone" />,
    },
    {
      label: 'Kills',
      value: (personal?.kills ?? 0).toLocaleString(),
      icon: <Crosshair className="w-4 h-4 text-rose-400" weight="duotone" />,
    },
    {
      label: 'Deaths',
      value: (personal?.deaths ?? 0).toLocaleString(),
      icon: <Skull className="w-4 h-4 text-stone-300" weight="duotone" />,
    },
    {
      label: 'Refuelings',
      value: (personal?.refuelings ?? 0).toLocaleString(),
      icon: <GasPump className="w-4 h-4 text-cyan-400" weight="duotone" />,
    },
  ];

  const expandedCards = [
    {
      label: 'Flight Hours',
      value: (personal?.flight_hours ?? 0).toLocaleString(),
      icon: <AirplaneInFlight className="w-5 h-5 text-sky-400" weight="duotone" />,
      accent: 'border-sky-500/20 bg-sky-500/10',
    },
    {
      label: 'Takeoffs',
      value: (personal?.takeoffs ?? 0).toLocaleString(),
      icon: <AirplaneTakeoff className="w-5 h-5 text-amber-400" weight="duotone" />,
      accent: 'border-amber-500/20 bg-amber-500/10',
    },
    {
      label: 'Landings',
      value: (personal?.landings ?? 0).toLocaleString(),
      icon: <AirplaneLanding className="w-5 h-5 text-emerald-400" weight="duotone" />,
      accent: 'border-emerald-500/20 bg-emerald-500/10',
    },
    {
      label: 'Ejections',
      value: (personal?.ejections ?? 0).toLocaleString(),
      icon: <Parachute className="w-5 h-5 text-orange-400" weight="duotone" />,
      accent: 'border-orange-500/20 bg-orange-500/10',
    },
    {
      label: 'Crashes',
      value: (personal?.crashes ?? 0).toLocaleString(),
      icon: <Fire className="w-5 h-5 text-red-400" weight="duotone" />,
      accent: 'border-red-500/20 bg-red-500/10',
    },
    {
      label: 'Kills',
      value: (personal?.kills ?? 0).toLocaleString(),
      icon: <Crosshair className="w-5 h-5 text-rose-400" weight="duotone" />,
      accent: 'border-rose-500/20 bg-rose-500/10',
    },
    {
      label: 'Deaths',
      value: (personal?.deaths ?? 0).toLocaleString(),
      icon: <Skull className="w-5 h-5 text-stone-300" weight="duotone" />,
      accent: 'border-stone-700 bg-stone-800/80',
    },
    {
      label: 'Aerial Refuelings',
      value: (personal?.refuelings ?? 0).toLocaleString(),
      icon: <GasPump className="w-5 h-5 text-cyan-400" weight="duotone" />,
      accent: 'border-cyan-500/20 bg-cyan-500/10',
    },
  ];

  const landingTakeoffRatio =
    personal && personal.takeoffs > 0
      ? `${Math.round((personal.landings / personal.takeoffs) * 100)}%`
      : '—';

  const kdRatio =
    personal && personal.deaths > 0
      ? (personal.kills / personal.deaths).toFixed(2)
      : personal && personal.kills > 0
        ? `${personal.kills}.00`
        : '0.00';

  return (
    <section className="rounded-2xl border border-stone-800 bg-stone-900/75 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <UserCircle className="w-5 h-5 text-sky-400 shrink-0" weight="duotone" />
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-stone-100 truncate">{title}</h2>
            <p className="text-xs text-stone-400">{subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {personal && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-stone-950 border border-stone-800 text-xs">
              <CalendarCheck className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
              <span className="text-stone-400">Operational Attendance:</span>
              <span className="font-mono font-bold text-stone-100 tabular-nums">
                {personal.attendance.attended} / {personal.attendance.total_rsvps}
              </span>
              {personal.attendance.rate_formatted && personal.attendance.rate_formatted !== 'N/A' && (
                <span className="text-emerald-400 font-mono font-semibold tabular-nums">
                  ({personal.attendance.rate_formatted})
                </span>
              )}
            </div>
          )}
          {headerAction}
        </div>
      </div>

      {errorMessage && (
        <div className="rounded-xl border border-red-800/70 bg-red-950/30 p-3.5 text-xs text-red-300">
          {errorMessage}
        </div>
      )}

      {!hideDcsWarning && !dcsAvailable && (
        <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-3 flex items-center gap-2.5 text-xs text-amber-300">
          <Warning className="w-4 h-4 text-amber-400 shrink-0" weight="duotone" />
          <span>
            DCSServerBot live telemetry database is currently unreachable from this portal environment.
            Flight counters below may reflect default values until telemetry reconnects.
          </span>
        </div>
      )}

      {isLoading && !personal ? (
        <div className="rounded-xl border border-stone-800 bg-stone-950/60 py-8 text-center text-xs text-stone-400">
          Loading flight telemetry...
        </div>
      ) : personal && !personal.has_ucid ? (
        <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 text-xs text-stone-400">
          {emptyUcidMessage}
        </div>
      ) : variant === 'expanded' ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {expandedCards.map((card) => (
              <div
                key={card.label}
                className="rounded-xl border border-stone-800 bg-stone-950/80 p-4 flex items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-stone-400">{card.label}</div>
                  <div className="text-2xl font-display font-bold text-stone-100 mt-1 tabular-nums">
                    {card.value}
                  </div>
                </div>
                <div
                  className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${card.accent}`}
                >
                  {card.icon}
                </div>
              </div>
            ))}
          </div>

          {personal && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-amber-400">
                    Combat Record (Kills &amp; Losses)
                  </h3>
                  <span className="text-xs font-mono text-stone-400">
                    K/D Ratio: <strong className="text-stone-100">{kdRatio}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Air-to-Air</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.kills_planes}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.deaths_planes}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Helicopters</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.kills_helicopters}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.deaths_helicopters}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Ground Units</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.kills_ground}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.deaths_ground}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">SAM Sites</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.kills_sams}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.deaths_sams}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Naval / Ships</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.kills_ships}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.deaths_ships}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">PvP</div>
                    <div className="font-mono font-bold text-emerald-400 mt-0.5 tabular-nums">
                      {personal.pvp_kills}{' '}
                      <span className="text-stone-500 font-normal">/ {personal.pvp_deaths}L</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800 col-span-2 sm:col-span-2">
                    <div className="text-[11px] text-stone-400">Teamkills</div>
                    <div
                      className={`font-mono font-bold mt-0.5 tabular-nums ${
                        personal.teamkills > 0 ? 'text-amber-400' : 'text-stone-200'
                      }`}
                    >
                      {personal.teamkills}
                    </div>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-display font-semibold uppercase tracking-wider text-sky-400">
                    Operational Attendance &amp; Recovery Summary
                  </h3>
                  <span className="text-xs font-mono text-stone-400">
                    Recovery Rate: <strong className="text-emerald-400">{landingTakeoffRatio}</strong>
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Total RSVPs</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.attendance.total_rsvps}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Attended</div>
                    <div className="font-mono font-bold text-emerald-400 mt-0.5 tabular-nums">
                      {personal.attendance.attended}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Absent</div>
                    <div className="font-mono font-bold text-rose-400 mt-0.5 tabular-nums">
                      {personal.attendance.absent}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800">
                    <div className="text-[11px] text-stone-400">Pending AAR</div>
                    <div className="font-mono font-bold text-amber-300 mt-0.5 tabular-nums">
                      {personal.attendance.pending}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-stone-900/80 border border-stone-800 col-span-2">
                    <div className="text-[11px] text-stone-400">Attendance Rate</div>
                    <div className="font-mono font-bold text-stone-100 mt-0.5 tabular-nums">
                      {personal.attendance.rate_formatted || 'N/A'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2.5">
            {compactCards.map((c) => (
              <div
                key={c.label}
                className="rounded-xl border border-stone-800 bg-stone-950/80 p-3 space-y-1"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] text-stone-400 truncate">{c.label}</span>
                  {c.icon}
                </div>
                <div className="text-lg font-display font-bold text-stone-100 tabular-nums">
                  {c.value}
                </div>
              </div>
            ))}
          </div>

          {personal && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-2 border-t border-stone-800/80 text-xs text-stone-400 font-mono">
              <span>
                Air-to-Air: <strong className="text-stone-200">{personal.kills_planes}</strong>
              </span>
              <span>
                Helicopters: <strong className="text-stone-200">{personal.kills_helicopters}</strong>
              </span>
              <span>
                Ground: <strong className="text-stone-200">{personal.kills_ground}</strong>
              </span>
              <span>
                SAMs: <strong className="text-stone-200">{personal.kills_sams}</strong>
              </span>
              <span>
                Ships: <strong className="text-stone-200">{personal.kills_ships}</strong>
              </span>
              <span>
                PvP Kills: <strong className="text-emerald-400">{personal.pvp_kills}</strong>
              </span>
              <span>
                Teamkills:{' '}
                <strong className={personal.teamkills > 0 ? 'text-amber-400' : 'text-stone-200'}>
                  {personal.teamkills}
                </strong>
              </span>
            </div>
          )}
        </>
      )}
    </section>
  );
};
