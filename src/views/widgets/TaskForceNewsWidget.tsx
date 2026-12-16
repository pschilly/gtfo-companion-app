import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  Image as ImageIcon,
  Newspaper,
  Plus,
} from '@phosphor-icons/react';
import { DiscordTimestampText } from '../../components/DiscordTimestampBadge';
import { STATIC_CONFIG } from '../../config/constants';
import { useApp } from '../../context/AppContext';
import { fetchAnnouncements } from '../../services/announcementService';
import { AnnouncementItem, AnnouncementPermissions } from '../../types';
import { HomeWidgetProps } from './types';

function formatNewsDate(iso?: string | null): string {
  if (!iso) return 'Draft';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const TaskForceNewsWidget: React.FC<HomeWidgetProps> = ({ colSpan }) => {
  const {
    memberProfile,
    userSession,
    settings,
    setActiveTab,
    setSelectedAnnouncementId,
    setOpenNewsComposerRequested,
    devPermissionOverrides,
  } = useApp();

  const [posts, setPosts] = useState<AnnouncementItem[]>([]);
  const [permissions, setPermissions] = useState<AnnouncementPermissions | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
  const discordId = userSession?.id || memberProfile.discordId;
  const authToken = userSession?.accessToken;

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);

    fetchAnnouncements(
      baseUrl,
      {
        discordId,
        page: 1,
        perPage: 4,
        status: 'published',
      },
      authToken
    )
      .then((res) => {
        if (!isMounted) return;
        setPosts(Array.isArray(res.announcements) ? res.announcements : []);
        setPermissions(res.permissions || null);
      })
      .catch(() => {
        if (isMounted) setPosts([]);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [baseUrl, discordId, authToken]);

  const canQuickPost = useMemo(() => {
    const liveCanCreate = Boolean(permissions?.canCreate);
    if (!liveCanCreate) return false;
    if (
      import.meta.env.DEV &&
      devPermissionOverrides.enabled &&
      (devPermissionOverrides.forceRecordsReadOnly ||
        devPermissionOverrides.mapPermissions.isCouncil === false)
    ) {
      return false;
    }
    return true;
  }, [permissions?.canCreate, devPermissionOverrides]);

  const openStory = (id: number) => {
    setSelectedAnnouncementId(id);
    setActiveTab('news');
  };

  const handleQuickPost = () => {
    setOpenNewsComposerRequested(true);
    setActiveTab('news');
  };

  const isWide = colSpan >= 8;
  const leadPost = posts[0] || null;
  const secondaryPosts = isWide ? posts.slice(1, 4) : posts.slice(0, 4);

  return (
    <>
      <div>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Newspaper className="w-5 h-5" weight="duotone" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display font-bold text-stone-100 text-base truncate">
                Latest Task Force News
              </h3>
              <p className="text-xs text-stone-400 truncate">
                Council dispatches, directives &amp; operational updates
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {canQuickPost && (
              <button
                type="button"
                onClick={handleQuickPost}
                className="px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1 transition cursor-pointer"
                title="Post new Task Force announcement"
              >
                <Plus className="w-3.5 h-3.5" weight="bold" />
                <span>Post</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setSelectedAnnouncementId(null);
                setActiveTab('news');
              }}
              className="text-xs font-medium text-amber-400 hover:text-amber-300 flex items-center gap-1 transition cursor-pointer"
            >
              <span>All News</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="mt-4 py-10 text-center text-xs text-stone-500">
            Loading latest Task Force dispatches...
          </div>
        ) : posts.length === 0 ? (
          <div className="mt-4 py-10 text-center text-xs text-stone-500">
            No Task Force announcements published yet.
          </div>
        ) : isWide && leadPost ? (
          <div className="mt-3.5 grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Featured Lead Dispatch */}
            <div
              onClick={() => openStory(leadPost.id)}
              className="lg:col-span-7 rounded-2xl bg-stone-950/75 border border-stone-800 hover:border-amber-500/45 overflow-hidden cursor-pointer group transition-all flex flex-col justify-between shadow-lg"
            >
              <div
                className="h-1 w-full"
                style={{ backgroundColor: leadPost.color || '#deb553' }}
              />
              {leadPost.cover_image_url && (
                <div className="relative h-40 w-full overflow-hidden bg-stone-900 border-b border-stone-800/80">
                  <img
                    src={leadPost.cover_image_url}
                    alt={leadPost.title}
                    className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/20 to-transparent" />
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300 font-bold uppercase tracking-wider">
                      Latest Dispatch
                    </span>
                    <span className="text-stone-400 font-mono">
                      {formatNewsDate(leadPost.published_at || leadPost.created_at)}
                    </span>
                  </div>

                  <h4 className="font-display font-bold text-lg text-stone-100 group-hover:text-amber-300 transition-colors leading-snug">
                    {leadPost.title}
                  </h4>

                  <p className="text-xs text-stone-300/90 leading-relaxed line-clamp-3">
                    <DiscordTimestampText text={leadPost.excerpt} variant="inline" />
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-stone-800/70 text-xs">
                  <div className="flex items-center gap-3 text-stone-400">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-stone-500" />
                      <span>{leadPost.reading_time_minutes} min read</span>
                    </span>
                    {leadPost.images.length > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <ImageIcon className="w-3.5 h-3.5 text-stone-500" />
                        <span>{leadPost.images.length}</span>
                      </span>
                    )}
                  </div>
                  <span className="text-amber-400 font-semibold group-hover:translate-x-0.5 transition-transform inline-flex items-center gap-1">
                    <span>Read Dispatch</span>
                    <ArrowRight className="w-3 h-3" />
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Dispatches List */}
            <div className="lg:col-span-5 flex flex-col gap-2.5">
              {secondaryPosts.length === 0 ? (
                <div className="flex-1 rounded-2xl bg-stone-950/50 border border-dashed border-stone-800 p-6 flex flex-col items-center justify-center text-center text-xs text-stone-500">
                  <Newspaper className="w-6 h-6 text-stone-600 mb-1.5" />
                  <span>Additional dispatches will appear here as they are published.</span>
                </div>
              ) : (
                secondaryPosts.map((post) => (
                  <div
                    key={post.id}
                    onClick={() => openStory(post.id)}
                    className="p-3.5 rounded-2xl bg-stone-950/65 border border-stone-800/90 hover:border-amber-500/45 transition-all cursor-pointer group flex items-start gap-3"
                  >
                    <div
                      className="w-1 self-stretch rounded-full shrink-0"
                      style={{ backgroundColor: post.color || '#deb553' }}
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
                        <span className="font-mono shrink-0">
                          {formatNewsDate(post.published_at || post.created_at)}
                        </span>
                        <span className="inline-flex items-center gap-1 shrink-0 text-stone-500">
                          <Clock className="w-3 h-3" />
                          <span>{post.reading_time_minutes} min read</span>
                        </span>
                      </div>
                      <div className="font-display font-bold text-sm text-stone-100 group-hover:text-amber-300 transition-colors truncate">
                        {post.title}
                      </div>
                      <p className="text-xs text-stone-400 line-clamp-2 leading-relaxed">
                        <DiscordTimestampText text={post.excerpt} variant="inline" />
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* Compact layout (colSpan <= 6) */
          <div className="mt-3.5 space-y-2.5">
            {secondaryPosts.map((post) => (
              <div
                key={post.id}
                onClick={() => openStory(post.id)}
                className="p-3 rounded-2xl bg-stone-950/65 border border-stone-800/80 hover:border-amber-500/45 transition-all cursor-pointer group flex items-start gap-3"
              >
                <div
                  className="w-1 self-stretch rounded-full shrink-0"
                  style={{ backgroundColor: post.color || '#deb553' }}
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-stone-400">
                    <span className="font-mono shrink-0">
                      {formatNewsDate(post.published_at || post.created_at)}
                    </span>
                    <span className="inline-flex items-center gap-1 shrink-0 text-stone-500">
                      <Clock className="w-3 h-3" />
                      <span>{post.reading_time_minutes} min read</span>
                    </span>
                  </div>
                  <div className="font-bold text-xs text-stone-100 group-hover:text-amber-300 transition-colors truncate">
                    {post.title}
                  </div>
                  <p className="text-xs text-stone-400 line-clamp-1">
                    <DiscordTimestampText text={post.excerpt} variant="inline" />
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-stone-800 flex items-center justify-between text-xs text-stone-400">
        <span>Synced directly with GTFO Discord</span>
        <button
          type="button"
          onClick={() => {
            setSelectedAnnouncementId(null);
            setActiveTab('news');
          }}
          className="text-amber-400 hover:text-amber-300 font-semibold cursor-pointer"
        >
          Browse News Archive &rarr;
        </button>
      </div>
    </>
  );
};
