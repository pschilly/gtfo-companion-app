import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AirplaneTilt,
  ArrowsClockwise,
  ChalkboardTeacher,
  GraduationCap,
  MagnifyingGlass,
  User,
  UsersThree,
  X,
} from '@phosphor-icons/react';
import { AvatarImage } from '../components/AvatarImage';
import { PageHeader } from '../components/PageHeader';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { fetchQualificationsFull } from '../services/qualificationService';
import { InstructorTopicGroup } from '../types';

export const InstructorsView: React.FC = () => {
  const { settings, userSession, setActiveTab, openRosterMember } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [topics, setTopics] = useState<InstructorTopicGroup[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadInstructors = useCallback(async () => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetchQualificationsFull(baseUrl, userSession?.accessToken);
      setTopics(res.instructor_topics || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load instructors.');
    } finally {
      setIsLoading(false);
    }
  }, [baseUrl, userSession?.accessToken]);

  useEffect(() => {
    void loadInstructors();
  }, [loadInstructors]);

  const filteredTopics = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return topics;
    return topics
      .map((topic) => {
        const topicMatch =
          (topic.topic || '').toLowerCase().includes(q) ||
          (topic.abbreviation || '').toLowerCase().includes(q);
        const matchedInstructors = (topic.instructors || []).filter(
          (inst) =>
            (inst.callsign || inst.name || '').toLowerCase().includes(q) ||
            (inst.squadron || '').toLowerCase().includes(q)
        );
        if (topicMatch) return topic;
        if (matchedInstructors.length > 0) {
          return { ...topic, instructors: matchedInstructors };
        }
        return null;
      })
      .filter((t): t is InstructorTopicGroup => t !== null);
  }, [topics, searchQuery]);

  const totalUniqueInstructors = useMemo(() => {
    const set = new Set<number>();
    topics.forEach((t) => (t.instructors || []).forEach((i) => set.add(i.id)));
    return set.size;
  }, [topics]);

  return (
    <div className="space-y-6 pb-8 w-full max-w-[2400px] mx-auto">
      <PageHeader
        ariaLabel="Instructors breadcrumb"
        breadcrumbs={[
          {
            label: 'S3 - Training',
            icon: <GraduationCap className="w-3.5 h-3.5" />,
            onClick: () => setActiveTab('training_overview'),
          },
          {
            label: 'Instructors',
            icon: <ChalkboardTeacher className="w-3.5 h-3.5" />,
            badge: totalUniqueInstructors || undefined,
          },
        ]}
        title="Instructors"
        subtitle="Directory of endorsed airframe instructors and support specialists (ATC, GCI, JTAC)."
        actions={
          <button
            type="button"
            onClick={() => void loadInstructors()}
            className="h-10 px-3.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 text-xs text-stone-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowsClockwise className={`w-3.5 h-3.5 text-amber-400 ${isLoading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="p-3 rounded-2xl bg-stone-900/80 border border-stone-800">
        <div className="relative">
          <MagnifyingGlass className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by callsign, airframe, specialty (ATC/GCI/JTAC), or squadron..."
            className="w-full pl-9 pr-8 py-2 rounded-xl bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-xs text-rose-200">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-sm text-stone-400 rounded-2xl bg-stone-900/75 border border-stone-800">
          <ArrowsClockwise className="w-6 h-6 text-amber-400 animate-spin" />
          <span>Loading instructors directory...</span>
        </div>
      ) : filteredTopics.length === 0 ? (
        <div className="p-10 rounded-2xl bg-stone-900/75 border border-dashed border-stone-800 text-center space-y-2">
          <UsersThree className="w-8 h-8 text-stone-600 mx-auto" />
          <p className="text-sm font-semibold text-stone-300">No instructors matched your search</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredTopics.map((topic) => (
            <div
              key={topic.specialty_key ? `spec-${topic.specialty_key}` : `af-${topic.airframe_id}`}
              className="p-5 rounded-2xl bg-stone-900/85 border border-stone-800 space-y-3"
            >
              <div className="flex items-center justify-between gap-3 pb-2 border-b border-stone-800">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AirplaneTilt className="w-5 h-5 text-amber-400 shrink-0" />
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-sm text-stone-100 truncate">
                      {topic.topic}
                    </h3>
                    {topic.abbreviation && (
                      <p className="text-[10px] font-mono uppercase text-stone-400">
                        {topic.abbreviation}
                      </p>
                    )}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[10px] font-bold shrink-0">
                  {(topic.instructors || []).length}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {(topic.instructors || []).map((inst) => (
                  <button
                    key={inst.id}
                    type="button"
                    onClick={() => openRosterMember(inst.id)}
                    className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-stone-950 hover:bg-stone-800 border border-stone-800 hover:border-amber-500/40 text-xs transition-colors cursor-pointer"
                  >
                    <AvatarImage
                      src={inst.avatar_url}
                      alt={inst.callsign || inst.name}
                      className="w-6 h-6 rounded-lg object-cover bg-stone-900 shrink-0"
                      fallback={
                        <div className="w-6 h-6 rounded-lg bg-stone-900 flex items-center justify-center shrink-0">
                          <User className="w-3.5 h-3.5 text-stone-500" />
                        </div>
                      }
                    />
                    <div className="text-left">
                      <div className="font-semibold text-stone-100 leading-tight">
                        {inst.callsign || inst.name}
                      </div>
                      {inst.squadron && (
                        <div className="text-[10px] text-stone-400 leading-tight">
                          {inst.squadron}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
