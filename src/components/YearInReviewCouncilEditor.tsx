import React, { useRef, useState } from 'react';
import {
  ArrowSquareOut,
  CheckCircle,
  FilmSlate,
  FloppyDisk,
  Image as ImageIcon,
  Megaphone,
  NotePencil,
  Plus,
  Trash,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import { openExternalUrl } from '../services/tauriBridge';
import { buildShareUrl } from '../utils/deepLinks';
import {
  addYearInReviewNote,
  addYearInReviewPhoto,
  addYearInReviewPhotosBatch,
  announceYearInReview,
  removeYearInReviewNote,
  removeYearInReviewPhoto,
  resolveVideoEmbed,
  updateYearInReview,
  updateYearInReviewPhoto,
  uploadYearInReviewImage,
  uploadYearInReviewMedia,
  YearInReviewDetail,
  YearInReviewNoteSection,
  YearInReviewPhotoSection,
  YearInReviewSectionKey,
} from '../services/yearInReviewService';

interface YearInReviewCouncilEditorProps {
  baseUrl: string;
  token?: string;
  review: YearInReviewDetail;
  onUpdated: (next: YearInReviewDetail) => void;
}

const SECTION_TOGGLE_LABELS: Array<{ key: YearInReviewSectionKey; label: string }> = [
  { key: 'teaser_video', label: 'Teaser Video Reel' },
  { key: 'servers', label: 'Per-Server Telemetry Table' },
  { key: 'tempo', label: 'Operational Tempo & Peaks' },
  { key: 'combat', label: 'Combat, Nemesis & Munitions' },
  { key: 'airframes', label: 'Airframes & Theatres' },
  { key: 'taxpayer_bill', label: 'Taxpayer Bill (Crash Cost)' },
  { key: 'refueling', label: 'Tanker Command (AAR)' },
  { key: 'lso_rso', label: 'LSO & RSO Grading Boards' },
  { key: 'superlatives', label: 'Pilot Superlatives' },
  { key: 'squadrons', label: 'Squadron Rollup' },
  { key: 'taskforce', label: 'Task Force Growth & Campaigns' },
  { key: 'council_highlights', label: 'Council Highlights' },
  { key: 'gallery', label: 'Visual Archive & Photos' },
];

const PHOTO_SECTION_OPTIONS: Array<{ value: YearInReviewPhotoSection; label: string }> = [
  { value: 'gallery', label: 'Visual Archive (End Slide)' },
  { value: 'teaser_video', label: 'Teaser Video Page' },
  { value: 'servers', label: 'Fleet Telemetry (Servers)' },
  { value: 'tempo', label: 'Operational Tempo' },
  { value: 'combat', label: 'Combat & Nemesis' },
  { value: 'airframes', label: 'Airframes & Theatres' },
  { value: 'refueling', label: 'Tanker Command' },
  { value: 'lso_rso', label: 'LSO & RSO Boards' },
  { value: 'superlatives', label: 'Superlatives & Squadrons' },
  { value: 'taskforce', label: 'Growth & Campaigns' },
];

const NOTE_SECTION_OPTIONS: Array<{ value: YearInReviewNoteSection; label: string }> = [
  { value: 'general', label: 'General Highlights' },
  { value: 'servers', label: 'Fleet Telemetry' },
  { value: 'tempo', label: 'Operational Tempo' },
  { value: 'combat', label: 'Combat & Nemesis' },
  { value: 'airframes', label: 'Airframes & Theatres' },
  { value: 'refueling', label: 'Tanker Command' },
  { value: 'lso_rso', label: 'LSO & RSO Boards' },
  { value: 'superlatives', label: 'Pilot Superlatives' },
  { value: 'squadrons', label: 'Squadron Rollup' },
  { value: 'taskforce', label: 'Task Force Growth' },
];

const COLOR_OPTIONS = [
  { value: '#deb553', label: 'GTFO Gold' },
  { value: '#52A9DE', label: 'Sky Blue' },
  { value: '#52DE80', label: 'Emerald' },
  { value: '#770000', label: 'Crimson' },
];

export const YearInReviewCouncilEditor: React.FC<YearInReviewCouncilEditorProps> = ({
  baseUrl,
  token,
  review,
  onUpdated,
}) => {
  const [title, setTitle] = useState(review.title);
  const [subtitle, setSubtitle] = useState(review.subtitle);
  const [intro, setIntro] = useState(review.intro_markdown);
  const [outro, setOutro] = useState(review.outro_markdown);
  const [isDirty, setIsDirty] = useState(false);

  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Add note form
  const [noteSection, setNoteSection] = useState<YearInReviewNoteSection>('general');
  const [noteTitle, setNoteTitle] = useState('');
  const [noteBody, setNoteBody] = useState('');
  const [noteImageUrl, setNoteImageUrl] = useState('');
  const [isUploadingNoteImg, setIsUploadingNoteImg] = useState(false);
  const [isAddingNote, setIsAddingNote] = useState(false);
  const noteFileRef = useRef<HTMLInputElement>(null);

  // Teaser video form
  const [videoTitle, setVideoTitle] = useState(
    review.teaser_video?.title || `${review.year} Teaser Reel`
  );
  const [videoSubtitle, setVideoSubtitle] = useState(review.teaser_video?.subtitle || '');
  const [videoUrl, setVideoUrl] = useState(review.teaser_video?.video_url || '');
  const [videoPosterUrl, setVideoPosterUrl] = useState(review.teaser_video?.poster_url || '');
  const [videoCaption, setVideoCaption] = useState(review.teaser_video?.caption || '');
  const [videoPlacement, setVideoPlacement] = useState<'after_cover' | 'before_archive'>(
    review.teaser_video?.placement || 'after_cover'
  );
  const [isVideoDirty, setIsVideoDirty] = useState(false);
  const [isUploadingVideo, setIsUploadingVideo] = useState(false);
  const [isUploadingPoster, setIsUploadingPoster] = useState(false);
  const [isSavingVideo, setIsSavingVideo] = useState(false);
  const videoFileRef = useRef<HTMLInputElement>(null);
  const posterFileRef = useRef<HTMLInputElement>(null);

  // Add photo form
  const [photoSection, setPhotoSection] = useState<YearInReviewPhotoSection>('gallery');
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoCredit, setPhotoCredit] = useState('');
  const [photoTheatre, setPhotoTheatre] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadProgressLabel, setUploadProgressLabel] = useState<string | null>(null);
  const [isAddingPhoto, setIsAddingPhoto] = useState(false);
  const [showHeroPicker, setShowHeroPicker] = useState(false);
  const [selectedHeroIds, setSelectedHeroIds] = useState<number[]>([]);
  const [photoFilterSection, setPhotoFilterSection] = useState<'all' | YearInReviewPhotoSection>('all');
  const [movingPhotoId, setMovingPhotoId] = useState<string | null>(null);
  const photoFileRef = useRef<HTMLInputElement>(null);

  // Announce to Discord form
  const [announceMessage, setAnnounceMessage] = useState('');
  const [announceColor, setAnnounceColor] = useState('#deb553');
  const [confirmAnnounce, setConfirmAnnounce] = useState(false);
  const [isAnnouncing, setIsAnnouncing] = useState(false);

  const deepLinkUrl = buildShareUrl({ type: 'year_in_review', year: review.year }, baseUrl);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleSaveText = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateYearInReview(
        baseUrl,
        review.year,
        {
          title: title.trim() || `${review.year} Year in Review`,
          subtitle: subtitle.trim(),
          intro_markdown: intro,
          outro_markdown: outro,
        },
        token
      );
      onUpdated(res.review);
      setIsDirty(false);
      showToast('Editorial text saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleSection = async (key: YearInReviewSectionKey) => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateYearInReview(
        baseUrl,
        review.year,
        {
          section_settings: { [key]: !review.section_settings[key] },
        },
        token
      );
      onUpdated(res.review);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to toggle section.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectCover = async (heroImageId: number | null) => {
    setIsSaving(true);
    setError(null);
    try {
      const res = await updateYearInReview(
        baseUrl,
        review.year,
        { featured_hero_image_id: heroImageId },
        token
      );
      onUpdated(res.review);
      showToast(heroImageId ? 'Cover image updated.' : 'Cover reset to automatic.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update cover image.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleUploadNoteImage = async (file: File) => {
    setIsUploadingNoteImg(true);
    setError(null);
    try {
      const uploaded = await uploadYearInReviewImage(baseUrl, file, token);
      setNoteImageUrl(uploaded.url);
      showToast('Note image uploaded.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload note image.');
    } finally {
      setIsUploadingNoteImg(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteTitle.trim() && !noteBody.trim()) {
      setError('Enter a note title or body.');
      return;
    }
    setIsAddingNote(true);
    setError(null);
    try {
      const res = await addYearInReviewNote(
        baseUrl,
        review.year,
        {
          section: noteSection,
          title: noteTitle.trim(),
          body: noteBody.trim(),
          image_url: noteImageUrl.trim() || null,
        },
        token
      );
      onUpdated(res.review);
      setNoteTitle('');
      setNoteBody('');
      setNoteImageUrl('');
      showToast('Council note added.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add note.');
    } finally {
      setIsAddingNote(false);
    }
  };

  const handleRemoveNote = async (noteId: string) => {
    setError(null);
    try {
      const res = await removeYearInReviewNote(baseUrl, review.year, noteId, token);
      onUpdated(res.review);
      showToast('Council note removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove note.');
    }
  };

  const handleUploadGalleryFiles = async (fileList: File[]) => {
    if (fileList.length === 0) return;

    if (fileList.length === 1) {
      const file = fileList[0];
      setIsUploadingPhoto(true);
      setUploadProgressLabel('Uploading...');
      setError(null);
      try {
        const uploaded = await uploadYearInReviewImage(baseUrl, file, token);
        setPhotoUrl(uploaded.url);
        if (!photoTitle.trim()) {
          setPhotoTitle(file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' '));
        }
        showToast('Image uploaded — add details and click Add Photo.');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to upload photo.');
      } finally {
        setIsUploadingPhoto(false);
        setUploadProgressLabel(null);
      }
      return;
    }

    setIsUploadingPhoto(true);
    setError(null);
    const uploadedPhotos: Array<{
      section: YearInReviewPhotoSection;
      image_url: string;
      title: string;
      credit?: string;
      theatre?: string;
    }> = [];
    const failedNames: string[] = [];

    try {
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        setUploadProgressLabel(`Uploading ${i + 1} / ${fileList.length}...`);
        try {
          const uploaded = await uploadYearInReviewImage(baseUrl, file, token);
          uploadedPhotos.push({
            section: photoSection,
            image_url: uploaded.url,
            title: file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || `Photo ${i + 1}`,
            credit: photoCredit.trim() || undefined,
            theatre: photoTheatre.trim() || undefined,
          });
        } catch {
          failedNames.push(file.name);
        }
      }

      if (uploadedPhotos.length > 0) {
        setUploadProgressLabel(`Saving ${uploadedPhotos.length} photos...`);
        const res = await addYearInReviewPhotosBatch(
          baseUrl,
          review.year,
          { section: photoSection, photos: uploadedPhotos },
          token
        );
        onUpdated(res.review);
        const targetLabel =
          PHOTO_SECTION_OPTIONS.find((o) => o.value === photoSection)?.label ?? photoSection;
        showToast(
          `Added ${uploadedPhotos.length} photo${uploadedPhotos.length === 1 ? '' : 's'} to ${targetLabel}.`
        );
      }

      if (failedNames.length > 0) {
        setError(`Failed to upload: ${failedNames.join(', ')}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save uploaded photos.');
    } finally {
      setIsUploadingPhoto(false);
      setUploadProgressLabel(null);
    }
  };

  const handleUploadTeaserVideo = async (file: File) => {
    setIsUploadingVideo(true);
    setError(null);
    try {
      const uploaded = await uploadYearInReviewMedia(baseUrl, file, token);
      if (uploaded.kind !== 'video') {
        setError('Please select an MP4 or WebM video file.');
        return;
      }
      setVideoUrl(uploaded.url);
      setIsVideoDirty(true);
      showToast('Teaser video uploaded — click Save Teaser Video to publish it.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload teaser video.');
    } finally {
      setIsUploadingVideo(false);
    }
  };

  const handleUploadTeaserPoster = async (file: File) => {
    setIsUploadingPoster(true);
    setError(null);
    try {
      const uploaded = await uploadYearInReviewImage(baseUrl, file, token);
      setVideoPosterUrl(uploaded.url);
      setIsVideoDirty(true);
      showToast('Poster image uploaded — click Save Teaser Video to apply.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload poster image.');
    } finally {
      setIsUploadingPoster(false);
    }
  };

  const handleSaveTeaserVideo = async () => {
    setIsSavingVideo(true);
    setError(null);
    try {
      const trimmedUrl = videoUrl.trim();
      const res = await updateYearInReview(
        baseUrl,
        review.year,
        {
          teaser_video: trimmedUrl
            ? {
                title: videoTitle.trim() || `${review.year} Teaser Reel`,
                subtitle: videoSubtitle.trim() || null,
                video_url: trimmedUrl,
                poster_url: videoPosterUrl.trim() || null,
                caption: videoCaption.trim() || null,
                placement: videoPlacement,
              }
            : null,
        },
        token
      );
      onUpdated(res.review);
      setIsVideoDirty(false);
      showToast(trimmedUrl ? 'Teaser video slide saved!' : 'Teaser video removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save teaser video.');
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleClearTeaserVideo = async () => {
    setIsSavingVideo(true);
    setError(null);
    try {
      const res = await updateYearInReview(
        baseUrl,
        review.year,
        { teaser_video: null },
        token
      );
      onUpdated(res.review);
      setVideoUrl('');
      setVideoPosterUrl('');
      setVideoCaption('');
      setVideoSubtitle('');
      setIsVideoDirty(false);
      showToast('Teaser video slide removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove teaser video.');
    } finally {
      setIsSavingVideo(false);
    }
  };

  const handleAddPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!photoUrl.trim() || !photoTitle.trim()) {
      setError('Upload an image (or enter an image URL) and provide a title.');
      return;
    }
    setIsAddingPhoto(true);
    setError(null);
    try {
      const res = await addYearInReviewPhoto(
        baseUrl,
        review.year,
        {
          section: photoSection,
          image_url: photoUrl.trim(),
          title: photoTitle.trim(),
          caption: photoCaption.trim() || undefined,
          credit: photoCredit.trim() || undefined,
          theatre: photoTheatre.trim() || undefined,
        },
        token
      );
      onUpdated(res.review);
      setPhotoUrl('');
      setPhotoTitle('');
      setPhotoCaption('');
      setPhotoCredit('');
      setPhotoTheatre('');
      const targetLabel =
        PHOTO_SECTION_OPTIONS.find((o) => o.value === photoSection)?.label ?? photoSection;
      showToast(`Photo added to ${targetLabel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add photo.');
    } finally {
      setIsAddingPhoto(false);
    }
  };

  const handleMovePhotoSection = async (photoId: string, nextSection: YearInReviewPhotoSection) => {
    setMovingPhotoId(photoId);
    setError(null);
    try {
      const res = await updateYearInReviewPhoto(
        baseUrl,
        review.year,
        photoId,
        { section: nextSection },
        token
      );
      onUpdated(res.review);
      const targetLabel =
        PHOTO_SECTION_OPTIONS.find((o) => o.value === nextSection)?.label ?? nextSection;
      showToast(`Moved photo to ${targetLabel}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move photo.');
    } finally {
      setMovingPhotoId(null);
    }
  };

  const toggleHeroSelection = (heroId: number) => {
    setSelectedHeroIds((prev) =>
      prev.includes(heroId) ? prev.filter((id) => id !== heroId) : [...prev, heroId]
    );
  };

  const handleAddSelectedHeroPhotos = async () => {
    const heroes = review.available_hero_images || [];
    const chosen = heroes.filter((img) => selectedHeroIds.includes(img.id));
    if (chosen.length === 0) return;

    setIsAddingPhoto(true);
    setError(null);
    try {
      const res = await addYearInReviewPhotosBatch(
        baseUrl,
        review.year,
        {
          section: photoSection,
          photos: chosen.map((img) => ({
            section: photoSection,
            image_url: img.image_url,
            title: img.title,
            credit: img.credit,
            theatre: img.theatre || undefined,
          })),
        },
        token
      );
      onUpdated(res.review);
      setSelectedHeroIds([]);
      const targetLabel =
        PHOTO_SECTION_OPTIONS.find((o) => o.value === photoSection)?.label ?? photoSection;
      showToast(
        `Added ${chosen.length} photo${chosen.length === 1 ? '' : 's'} to ${targetLabel}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to assign selected hero photos.');
    } finally {
      setIsAddingPhoto(false);
    }
  };

  const handleRemovePhoto = async (photoId: string) => {
    setError(null);
    try {
      const res = await removeYearInReviewPhoto(baseUrl, review.year, photoId, token);
      onUpdated(res.review);
      showToast('Photo removed.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove photo.');
    }
  };

  const handleAnnounce = async () => {
    setIsAnnouncing(true);
    setError(null);
    try {
      const res = await announceYearInReview(
        baseUrl,
        review.year,
        {
          message: announceMessage.trim() || undefined,
          color: announceColor,
        },
        token
      );
      onUpdated(res.review);
      setConfirmAnnounce(false);
      setAnnounceMessage('');
      showToast(
        res.posted_to_discord
          ? 'In-app link announcement posted to Discord!'
          : 'Announcement saved (Discord posting is disabled or pending).'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to announce in Discord.');
    } finally {
      setIsAnnouncing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200 flex items-center gap-2">
          <WarningCircle className="w-4 h-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3 text-xs text-emerald-200 flex items-center gap-2">
          <CheckCircle className="w-4 h-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Editorial Copy */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <NotePencil className="w-5 h-5 text-amber-400" weight="duotone" />
            <h2 className="font-display font-bold text-lg text-stone-100">
              Editorial Briefing ({review.year})
            </h2>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveText()}
            disabled={isSaving || !isDirty}
            className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 transition-colors disabled:opacity-45"
          >
            <FloppyDisk className="w-4 h-4" weight="bold" />
            {isSaving ? 'Saving...' : isDirty ? 'Save Changes' : 'Saved'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-stone-300">Edition Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setIsDirty(true);
              }}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-stone-300">Subtitle</span>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => {
                setSubtitle(e.target.value);
                setIsDirty(true);
              }}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-stone-300">Opening Intro (Markdown)</span>
            <textarea
              rows={4}
              value={intro}
              onChange={(e) => {
                setIntro(e.target.value);
                setIsDirty(true);
              }}
              placeholder="Write a commander's opening message for the cover slide..."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500 font-mono text-xs"
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-semibold text-stone-300">Closing Sign-Off (Markdown)</span>
            <textarea
              rows={4}
              value={outro}
              onChange={(e) => {
                setOutro(e.target.value);
                setIsDirty(true);
              }}
              placeholder="Thank the task force and tease next year..."
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500 font-mono text-xs"
            />
          </label>
        </div>
      </section>

      {/* Teaser Video Page */}
      <section className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-amber-950/15 via-stone-900/85 to-stone-900/85 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FilmSlate className="w-5 h-5 text-amber-400" weight="duotone" />
            <div>
              <h2 className="font-display font-bold text-lg text-stone-100">
                Teaser Video Slide ({review.year})
              </h2>
              <p className="text-xs text-stone-400">
                Paste a YouTube / Vimeo link or upload an MP4 / WebM video (up to 100 MB) to add a
                dedicated cinema slide.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {review.teaser_video?.video_url && (
              <button
                type="button"
                disabled={isSavingVideo}
                onClick={() => void handleClearTeaserVideo()}
                className="px-3 py-2 rounded-xl border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
            <button
              type="button"
              disabled={isSavingVideo || (!isVideoDirty && Boolean(review.teaser_video?.video_url) === Boolean(videoUrl.trim()))}
              onClick={() => void handleSaveTeaserVideo()}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-45"
            >
              <FloppyDisk className="w-4 h-4" weight="bold" />
              {isSavingVideo ? 'Saving...' : 'Save Teaser Video'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-stone-300">Slide Title</span>
            <input
              type="text"
              value={videoTitle}
              onChange={(e) => {
                setVideoTitle(e.target.value);
                setIsVideoDirty(true);
              }}
              placeholder={`${review.year} Teaser Reel`}
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </label>
          <label className="space-y-1 text-xs">
            <span className="font-semibold text-stone-300">Subtitle</span>
            <input
              type="text"
              value={videoSubtitle}
              onChange={(e) => {
                setVideoSubtitle(e.target.value);
                setIsVideoDirty(true);
              }}
              placeholder="Optional tagline above the player"
              className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 focus:outline-none focus:border-amber-500"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={videoFileRef}
            type="file"
            accept="video/mp4,video/webm"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleUploadTeaserVideo(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            disabled={isUploadingVideo}
            onClick={() => videoFileRef.current?.click()}
            className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
          >
            <UploadSimple className="w-4 h-4" />
            {isUploadingVideo ? 'Uploading Video...' : 'Upload MP4 / WebM'}
          </button>
          <input
            type="url"
            value={videoUrl}
            onChange={(e) => {
              setVideoUrl(e.target.value);
              setIsVideoDirty(true);
            }}
            placeholder="YouTube, Vimeo, or direct MP4/WebM URL..."
            className="flex-1 min-w-[220px] px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="flex items-center gap-2">
            <input
              ref={posterFileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadTeaserPoster(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isUploadingPoster}
              onClick={() => posterFileRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-stone-700 bg-stone-950 hover:bg-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
            >
              <UploadSimple className="w-3.5 h-3.5" />
              {isUploadingPoster ? 'Uploading...' : 'Poster Image'}
            </button>
            <input
              type="url"
              value={videoPosterUrl}
              onChange={(e) => {
                setVideoPosterUrl(e.target.value);
                setIsVideoDirty(true);
              }}
              placeholder="Optional poster thumbnail URL (for MP4/WebM)"
              className="flex-1 min-w-0 px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
          </div>

          <input
            type="text"
            value={videoCaption}
            onChange={(e) => {
              setVideoCaption(e.target.value);
              setIsVideoDirty(true);
            }}
            placeholder="Optional caption below the video"
            className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-stone-400 font-semibold">Slide Placement:</span>
          {(
            [
              { id: 'after_cover', label: 'Right After Cover (Opener)' },
              { id: 'before_archive', label: 'Before Visual Archive (Finale)' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setVideoPlacement(opt.id);
                setIsVideoDirty(true);
              }}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                videoPlacement === opt.id
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                  : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {(() => {
          const previewEmbed = resolveVideoEmbed(videoUrl);
          if (!previewEmbed) return null;
          return (
            <div className="rounded-xl overflow-hidden border border-stone-700 bg-black aspect-video max-w-2xl">
              {previewEmbed.kind === 'iframe' ? (
                <iframe
                  src={previewEmbed.embedUrl}
                  title={videoTitle || 'Teaser video preview'}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              ) : (
                <video
                  src={previewEmbed.src}
                  poster={videoPosterUrl.trim() || undefined}
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain bg-black"
                />
              )}
            </div>
          );
        })()}
      </section>

      {/* Chapter Visibility Toggles */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
        <h2 className="font-display font-bold text-lg text-stone-100">Chapter Toggles</h2>
        <p className="text-xs text-stone-400">
          Choose which sections appear in the walkthrough and full report.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {SECTION_TOGGLE_LABELS.map(({ key, label }) => {
            const enabled = Boolean(review.section_settings[key]);
            return (
              <button
                key={key}
                type="button"
                disabled={isSaving}
                onClick={() => void handleToggleSection(key)}
                className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                  enabled
                    ? 'bg-amber-500/10 border-amber-500/40 text-amber-200'
                    : 'bg-stone-950 border-stone-800 text-stone-500'
                }`}
              >
                <span className="truncate">{label}</span>
                <span
                  className={`w-2.5 h-2.5 rounded-full shrink-0 ${
                    enabled ? 'bg-amber-400' : 'bg-stone-700'
                  }`}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Featured Cover Hero Image */}
      {review.available_hero_images && review.available_hero_images.length > 0 && (
        <section className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display font-bold text-lg text-stone-100">Featured Cover Photo</h2>
            {review.featured_hero_image_id && (
              <button
                type="button"
                onClick={() => void handleSelectCover(null)}
                className="text-xs text-stone-400 hover:text-stone-200 underline"
              >
                Reset to Automatic
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {review.available_hero_images.map((img) => {
              const selected = review.featured_hero_image_id === img.id;
              return (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => void handleSelectCover(img.id)}
                  className={`group relative aspect-video rounded-xl overflow-hidden border-2 transition-all ${
                    selected
                      ? 'border-amber-400 ring-2 ring-amber-400/30'
                      : 'border-stone-800 hover:border-stone-600'
                  }`}
                >
                  <img
                    src={img.image_url}
                    alt={img.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent px-2 py-1 text-left">
                    <div className="text-[10px] font-semibold text-stone-100 truncate">
                      {img.title}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Council Notes / Highlights */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
        <div>
          <h2 className="font-display font-bold text-lg text-stone-100">
            Council Notes &amp; Highlights ({review.custom_notes.length})
          </h2>
          <p className="text-xs text-stone-400 mt-0.5">
            Attach custom stories, shoutouts, or photos directly to any walkthrough chapter.
          </p>
        </div>

        <form
          onSubmit={handleAddNote}
          className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={noteSection}
              onChange={(e) => setNoteSection(e.target.value as YearInReviewNoteSection)}
              className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            >
              {NOTE_SECTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={noteTitle}
              onChange={(e) => setNoteTitle(e.target.value)}
              placeholder="Headline (e.g. Operation Midnight Sun)"
              className="md:col-span-2 px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
          </div>
          <textarea
            rows={3}
            value={noteBody}
            onChange={(e) => setNoteBody(e.target.value)}
            placeholder="Write the note or highlight (Markdown supported)..."
            className="w-full px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={noteFileRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadNoteImage(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={isUploadingNoteImg}
              onClick={() => noteFileRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-stone-700 bg-stone-900 hover:bg-stone-800 text-stone-200 text-xs font-semibold flex items-center gap-1.5"
            >
              <UploadSimple className="w-3.5 h-3.5" />
              {isUploadingNoteImg ? 'Uploading...' : 'Attach Image'}
            </button>
            <input
              type="url"
              value={noteImageUrl}
              onChange={(e) => setNoteImageUrl(e.target.value)}
              placeholder="Optional image URL"
              className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={isAddingNote}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              Add Note
            </button>
          </div>
        </form>

        {review.custom_notes.length > 0 && (
          <div className="space-y-2.5">
            {review.custom_notes.map((note) => (
              <div
                key={note.id}
                className="rounded-xl border border-stone-800 bg-stone-950/60 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono uppercase px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-300">
                      {NOTE_SECTION_OPTIONS.find((o) => o.value === note.section)?.label ??
                        note.section}
                    </span>
                    <span className="text-xs font-bold text-stone-100">
                      {note.title || 'Untitled Note'}
                    </span>
                    <span className="text-[11px] text-stone-500">by {note.author_name}</span>
                  </div>
                  {note.body && (
                    <p className="text-xs text-stone-300 whitespace-pre-wrap">{note.body}</p>
                  )}
                  {note.image_url && (
                    <img
                      src={note.image_url}
                      alt={note.title}
                      className="mt-2 h-24 rounded-lg border border-stone-800 object-cover"
                    />
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemoveNote(note.id)}
                  className="p-1.5 rounded-lg text-stone-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0"
                  title="Remove note"
                >
                  <Trash className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Custom Photos & Per-Page Flare */}
      <section className="rounded-2xl border border-stone-800 bg-stone-900/80 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-amber-400" weight="duotone" />
            <div>
              <h2 className="font-display font-bold text-lg text-stone-100">
                Page Flare Photos &amp; Archive ({review.custom_photos.length})
              </h2>
              <p className="text-xs text-stone-400">
                Upload photos or pick from approved Hero Gallery shots and assign them to any chapter
                for visual flare.
              </p>
            </div>
          </div>

          {review.available_hero_images && review.available_hero_images.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHeroPicker((prev) => !prev)}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-colors ${
                showHeroPicker
                  ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                  : 'bg-stone-950 border-stone-700 text-stone-300 hover:bg-stone-800'
              }`}
            >
              {showHeroPicker ? 'Hide Hero Gallery Picker' : 'Pick from Approved Hero Gallery'}
            </button>
          )}
        </div>

        <form
          onSubmit={handleAddPhoto}
          className="rounded-xl border border-stone-800 bg-stone-950/70 p-4 space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              value={photoSection}
              onChange={(e) => setPhotoSection(e.target.value as YearInReviewPhotoSection)}
              className="px-3 py-2 rounded-xl bg-stone-900 border border-amber-500/35 text-amber-200 text-xs font-semibold focus:outline-none focus:border-amber-500"
            >
              {PHOTO_SECTION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Target: {opt.label}
                </option>
              ))}
            </select>
            <div className="md:col-span-2 flex flex-wrap items-center gap-2">
              <input
                ref={photoFileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = e.target.files ? Array.from(e.target.files) : [];
                  if (files.length > 0) void handleUploadGalleryFiles(files);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={isUploadingPhoto}
                onClick={() => photoFileRef.current?.click()}
                className="px-3.5 py-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <UploadSimple className="w-4 h-4" />
                {isUploadingPhoto ? uploadProgressLabel || 'Uploading...' : 'Upload Photo(s)'}
              </button>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="Or paste an image URL"
                className="flex-1 min-w-[180px] px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>

          {showHeroPicker && review.available_hero_images && review.available_hero_images.length > 0 && (
            <div className="rounded-xl border border-stone-800 bg-stone-900/70 p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] font-mono text-stone-400">
                  Select one or more approved screenshots ({review.available_hero_images.length}{' '}
                  available) for{' '}
                  <span className="text-amber-300 font-bold">
                    {PHOTO_SECTION_OPTIONS.find((o) => o.value === photoSection)?.label}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedHeroIds(review.available_hero_images!.map((img) => img.id))
                    }
                    className="px-2.5 py-1 rounded-lg border border-stone-700 bg-stone-950 hover:bg-stone-800 text-stone-300 text-[11px] font-semibold"
                  >
                    Select All
                  </button>
                  {selectedHeroIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setSelectedHeroIds([])}
                      className="px-2.5 py-1 rounded-lg border border-stone-700 bg-stone-950 hover:bg-stone-800 text-stone-400 text-[11px] font-semibold"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isAddingPhoto || selectedHeroIds.length === 0}
                    onClick={() => void handleAddSelectedHeroPhotos()}
                    className="px-3 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-[11px] flex items-center gap-1 disabled:opacity-40"
                  >
                    <Plus className="w-3.5 h-3.5" weight="bold" />
                    Add {selectedHeroIds.length || ''} Selected
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-72 overflow-y-auto pr-1">
                {review.available_hero_images.map((img) => {
                  const selIdx = selectedHeroIds.indexOf(img.id);
                  const isSelected = selIdx >= 0;
                  return (
                    <button
                      key={`pick-${img.id}`}
                      type="button"
                      disabled={isAddingPhoto}
                      onClick={() => toggleHeroSelection(img.id)}
                      className={`group relative aspect-video rounded-lg overflow-hidden border-2 transition-all disabled:opacity-50 ${
                        isSelected
                          ? 'border-amber-400 ring-2 ring-amber-400/35'
                          : 'border-stone-700 hover:border-stone-500'
                      }`}
                    >
                      <img
                        src={img.image_url}
                        alt={img.title}
                        className={`w-full h-full object-cover transition-transform ${
                          isSelected ? 'scale-105 brightness-90' : 'group-hover:scale-105'
                        }`}
                      />
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-amber-400 text-stone-950 font-mono text-[10px] font-bold flex items-center justify-center shadow">
                          {selIdx + 1}
                        </span>
                      )}
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 to-transparent px-1.5 py-1 text-left">
                        <div className="text-[10px] font-semibold text-stone-100 truncate">
                          {img.title}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={photoTitle}
              onChange={(e) => setPhotoTitle(e.target.value)}
              placeholder="Photo title *"
              className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={photoCredit}
              onChange={(e) => setPhotoCredit(e.target.value)}
              placeholder="Photographer credit"
              className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
            <input
              type="text"
              value={photoTheatre}
              onChange={(e) => setPhotoTheatre(e.target.value)}
              placeholder="Theatre (e.g. Syria)"
              className="px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={photoCaption}
              onChange={(e) => setPhotoCaption(e.target.value)}
              placeholder="Optional caption"
              className="flex-1 min-w-[200px] px-3 py-2 rounded-xl bg-stone-900 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-amber-500"
            />
            <button
              type="submit"
              disabled={isAddingPhoto}
              className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              <Plus className="w-3.5 h-3.5" weight="bold" />
              Add Photo
            </button>
          </div>
        </form>

        {review.custom_photos.length > 0 && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPhotoFilterSection('all')}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold ${
                  photoFilterSection === 'all'
                    ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                    : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                }`}
              >
                All ({review.custom_photos.length})
              </button>
              {PHOTO_SECTION_OPTIONS.map((opt) => {
                const count = review.custom_photos.filter(
                  (p) => (p.section || 'gallery') === opt.value
                ).length;
                if (count === 0) return null;
                return (
                  <button
                    key={`filter-${opt.value}`}
                    type="button"
                    onClick={() => setPhotoFilterSection(opt.value)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold ${
                      photoFilterSection === opt.value
                        ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                        : 'bg-stone-950 border-stone-800 text-stone-400 hover:text-stone-200'
                    }`}
                  >
                    {opt.label.split(' (')[0]} ({count})
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {review.custom_photos
                .filter(
                  (photo) =>
                    photoFilterSection === 'all' ||
                    (photo.section || 'gallery') === photoFilterSection
                )
                .map((photo) => (
                  <div
                    key={photo.id}
                    className="group relative rounded-xl overflow-hidden border border-stone-800 bg-stone-950 flex flex-col"
                  >
                    <img
                      src={photo.image_url}
                      alt={photo.title}
                      className="w-full aspect-video object-cover"
                    />
                    <div className="p-2.5 space-y-2 flex-1 flex flex-col justify-between">
                      <div className="space-y-0.5">
                        <div className="text-xs font-semibold text-stone-100 truncate">
                          {photo.title}
                        </div>
                        <div className="text-[11px] text-stone-400 truncate">
                          {photo.credit || photo.author_name}
                          {photo.theatre ? ` · ${photo.theatre}` : ''}
                        </div>
                      </div>
                      <select
                        value={photo.section || 'gallery'}
                        disabled={movingPhotoId === photo.id}
                        onChange={(e) =>
                          void handleMovePhotoSection(
                            photo.id,
                            e.target.value as YearInReviewPhotoSection
                          )
                        }
                        className="w-full px-2 py-1 rounded-lg bg-stone-900 border border-stone-700 text-[11px] text-amber-200 font-mono focus:outline-none focus:border-amber-500 disabled:opacity-50"
                      >
                        {PHOTO_SECTION_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemovePhoto(photo.id)}
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/75 text-stone-300 hover:text-rose-400 border border-stone-700"
                      title="Remove photo"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
            </div>
          </div>
        )}
      </section>

      {/* Optional Discord Teaser Announcement */}
      <section className="rounded-2xl border border-sky-500/30 bg-sky-950/15 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-sky-400" weight="duotone" />
            <div>
              <h2 className="font-display font-bold text-lg text-stone-100">
                Optional Discord Announcement
              </h2>
              <p className="text-xs text-stone-400">
                Posts only a short teaser with a link to view the full walkthrough inside the app.
              </p>
            </div>
          </div>

          {review.announcement_discord_jump_url && (
            <button
              type="button"
              onClick={() => openExternalUrl(review.announcement_discord_jump_url!)}
              className="px-3 py-1.5 rounded-xl border border-sky-500/40 bg-sky-500/15 text-sky-300 text-xs font-semibold flex items-center gap-1.5"
            >
              <ArrowSquareOut className="w-3.5 h-3.5" />
              View Last Post
            </button>
          )}
        </div>

        <textarea
          rows={2}
          value={announceMessage}
          onChange={(e) => setAnnounceMessage(e.target.value)}
          placeholder={`Our ${review.year} Year in Review is live! Come check out the full animated recap inside the app.`}
          className="w-full px-3 py-2 rounded-xl bg-stone-950 border border-stone-700 text-stone-100 text-xs focus:outline-none focus:border-sky-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="text-stone-400">Accent:</span>
            {COLOR_OPTIONS.map((c) => (
              <button
                key={c.value}
                type="button"
                onClick={() => setAnnounceColor(c.value)}
                title={c.label}
                className={`w-5 h-5 rounded-full border-2 ${
                  announceColor === c.value ? 'border-white scale-110' : 'border-stone-700'
                }`}
                style={{ backgroundColor: c.value }}
              />
            ))}
            <span className="ml-2 font-mono text-[11px] text-stone-500 hidden sm:inline">
              {deepLinkUrl}
            </span>
          </div>

          {confirmAnnounce ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmAnnounce(false)}
                className="px-3 py-2 rounded-xl border border-stone-700 bg-stone-900 text-stone-300 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isAnnouncing}
                onClick={() => void handleAnnounce()}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-stone-950 font-bold text-xs flex items-center gap-1.5 disabled:opacity-50"
              >
                <Megaphone className="w-3.5 h-3.5" weight="bold" />
                {isAnnouncing ? 'Posting...' : 'Confirm & Post'}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmAnnounce(true)}
              className="px-4 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/45 text-sky-200 font-bold text-xs flex items-center gap-1.5"
            >
              <Megaphone className="w-3.5 h-3.5" />
              Post Link to Discord
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
