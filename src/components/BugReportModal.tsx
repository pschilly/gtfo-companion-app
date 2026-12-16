import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowSquareOut,
  ArrowsClockwise,
  Bug,
  CaretDown,
  CaretRight,
  CheckCircle,
  CircleNotch,
  FileText,
  Image as ImageIcon,
  PaperPlaneTilt,
  Trash,
  UploadSimple,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import { BugReportIssue, submitBugReport } from '../services/bugReportService';
import {
  AppLogSnapshot,
  openExternalUrl,
  readAppLogCommand,
} from '../services/tauriBridge';

const MAX_SCREENSHOTS = 5;
const MAX_SCREENSHOT_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

interface AttachedScreenshot {
  id: string;
  name: string;
  sizeBytes: number;
  dataUrl: string;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Unable to read ${file.name}`));
      }
    };
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export const BugReportModal: React.FC = () => {
  const {
    isBugReportModalOpen,
    setIsBugReportModalOpen,
    activeTab,
    currentAppVersion,
    settings,
    userSession,
    memberProfile,
    logs,
    addLog,
    addNotification,
  } = useApp();

  const [title, setTitle] = useState('');
  const [comments, setComments] = useState('');
  const [stepsToReproduce, setStepsToReproduce] = useState('');
  const [includeLog, setIncludeLog] = useState(true);
  const [showLogPreview, setShowLogPreview] = useState(false);

  const [screenshots, setScreenshots] = useState<AttachedScreenshot[]>([]);
  const [screenshotError, setScreenshotError] = useState<string | null>(null);
  const [isDraggingScreenshots, setIsDraggingScreenshots] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [logSnapshot, setLogSnapshot] = useState<AppLogSnapshot | null>(null);
  const [isLoadingLog, setIsLoadingLog] = useState(false);
  const [logReadError, setLogReadError] = useState<string | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdIssue, setCreatedIssue] = useState<BugReportIssue | null>(null);

  const logsRef = useRef(logs);
  logsRef.current = logs;

  const buildFallbackInMemoryLog = useCallback((): AppLogSnapshot => {
    const lines = [...logsRef.current]
      .reverse()
      .map(
        (entry) =>
          `[${entry.timestamp}] [${entry.level.toUpperCase()}] [${entry.source.toUpperCase()}] ${entry.message}`
      );
    const content = lines.join('\n');
    return {
      fileName: 'gtfo-app.log',
      filePath: 'In-memory session console',
      content,
      totalBytes: new Blob([content]).size,
      lineCount: lines.length,
      truncated: false,
    };
  }, []);

  const loadLogSnapshot = useCallback(async () => {
    setIsLoadingLog(true);
    setLogReadError(null);
    try {
      const snapshot = await readAppLogCommand(120000);
      if (snapshot && snapshot.content.trim().length > 0) {
        setLogSnapshot(snapshot);
      } else {
        setLogSnapshot(buildFallbackInMemoryLog());
      }
    } catch (err) {
      setLogReadError(err instanceof Error ? err.message : String(err));
      setLogSnapshot(buildFallbackInMemoryLog());
    } finally {
      setIsLoadingLog(false);
    }
  }, [buildFallbackInMemoryLog]);

  const addScreenshotFiles = useCallback(
    async (incomingFiles: FileList | File[]) => {
      const files = Array.from(incomingFiles);
      if (files.length === 0) return;

      setScreenshotError(null);
      const remainingSlots = MAX_SCREENSHOTS - screenshots.length;
      if (remainingSlots <= 0) {
        setScreenshotError(`Maximum of ${MAX_SCREENSHOTS} screenshots reached.`);
        return;
      }

      const toProcess = files.slice(0, remainingSlots);
      const errors: string[] = [];
      if (files.length > remainingSlots) {
        errors.push(`Only ${MAX_SCREENSHOTS} screenshots can be attached per report.`);
      }

      const added: AttachedScreenshot[] = [];

      for (const file of toProcess) {
        const mime = (file.type || '').toLowerCase();
        if (!ALLOWED_IMAGE_TYPES.has(mime)) {
          errors.push(`"${file.name}" skipped — only PNG, JPG, and WEBP images are supported.`);
          continue;
        }
        if (file.size > MAX_SCREENSHOT_BYTES) {
          errors.push(`"${file.name}" skipped — exceeds the 8 MB limit.`);
          continue;
        }

        try {
          const dataUrl = await readFileAsDataUrl(file);
          const fallbackName = `screenshot-${Date.now()}-${added.length + 1}.${
            mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg'
          }`;
          added.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            name: file.name && file.name.trim() ? file.name.trim() : fallbackName,
            sizeBytes: file.size,
            dataUrl,
          });
        } catch (err) {
          errors.push(err instanceof Error ? err.message : `Failed to read ${file.name}`);
        }
      }

      if (added.length > 0) {
        setScreenshots((prev) => [...prev, ...added].slice(0, MAX_SCREENSHOTS));
      }
      if (errors.length > 0) {
        setScreenshotError(errors.join(' '));
      }
    },
    [screenshots.length]
  );

  const removeScreenshot = useCallback((id: string) => {
    setScreenshots((prev) => prev.filter((item) => item.id !== id));
    setScreenshotError(null);
  }, []);

  useEffect(() => {
    if (!isBugReportModalOpen) return;
    setSubmitError(null);
    setScreenshotError(null);
    setCreatedIssue(null);
    setShowLogPreview(false);
    void loadLogSnapshot();
  }, [isBugReportModalOpen, loadLogSnapshot]);

  const handleClose = useCallback(() => {
    if (isSubmitting) return;
    setIsBugReportModalOpen(false);
  }, [isSubmitting, setIsBugReportModalOpen]);

  useEffect(() => {
    if (!isBugReportModalOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };
    const handlePaste = (e: ClipboardEvent) => {
      if (createdIssue || isSubmitting) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedImages: File[] = [];
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            pastedImages.push(file);
          }
        }
      }
      if (pastedImages.length > 0) {
        e.preventDefault();
        void addScreenshotFiles(pastedImages);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('paste', handlePaste);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('paste', handlePaste);
    };
  }, [isBugReportModalOpen, handleClose, addScreenshotFiles, createdIssue, isSubmitting]);

  if (!isBugReportModalOpen) return null;

  const trimmedTitle = title.trim();
  const trimmedComments = comments.trim();
  const canSubmit = !isSubmitting && trimmedTitle.length >= 4 && trimmedComments.length >= 10;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    setIsSubmitting(true);
    setSubmitError(null);

    const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;
    const platformInfo =
      typeof navigator !== 'undefined'
        ? navigator.platform || navigator.userAgent.slice(0, 100)
        : 'Desktop';

    try {
      const response = await submitBugReport(baseUrl, {
        title: trimmedTitle,
        comments: trimmedComments,
        steps_to_reproduce: stepsToReproduce.trim() || undefined,
        app_version: currentAppVersion,
        active_view: activeTab,
        platform: platformInfo,
        include_log: includeLog,
        log_file_name: includeLog ? logSnapshot?.fileName || 'gtfo-app.log' : undefined,
        log_content: includeLog ? logSnapshot?.content || '' : undefined,
        log_truncated: includeLog ? Boolean(logSnapshot?.truncated) : false,
        discord_id: userSession?.id,
        reporter_name:
          memberProfile?.callsign || userSession?.globalName || userSession?.username,
        screenshots:
          screenshots.length > 0
            ? screenshots.map((shot) => ({
                name: shot.name,
                data_url: shot.dataUrl,
              }))
            : undefined,
      });

      if (!response.success || !response.issue) {
        throw new Error(response.error || 'Failed to create GitHub bug report issue.');
      }

      setCreatedIssue(response.issue);
      setTitle('');
      setComments('');
      setStepsToReproduce('');
      setScreenshots([]);
      setScreenshotError(null);
      addLog(
        'success',
        'PORTAL',
        `Submitted GitHub bug report #${response.issue.number}: ${response.issue.title}`
      );
      addNotification({
        title: `Bug Report Submitted (#${response.issue.number})`,
        message: `"${response.issue.title}" has been filed on GitHub.`,
        category: 'app',
        fingerprint: `bug_report:${response.issue.number}`,
        metadata: response.issue.html_url
          ? { externalUrl: response.issue.html_url }
          : undefined,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setSubmitError(message);
      addLog('error', 'PORTAL', `Bug report submission failed: ${message}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-stone-900 border border-stone-800 shadow-2xl overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Header */}
        <div className="px-5 py-4 bg-stone-950 border-b border-stone-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400 shrink-0">
              <Bug className="w-4 h-4" weight="duotone" />
            </div>
            <div>
              <h3 className="font-display text-base font-bold text-stone-100">
                Report a Bug
              </h3>
              <p className="text-xs text-stone-400">
                Creates a GitHub issue with your comments, screenshots, and application log
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-stone-400 hover:text-stone-200 border border-stone-800 transition-colors disabled:opacity-40"
            aria-label="Close bug report modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        {createdIssue ? (
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-5 flex items-start gap-3.5">
              <CheckCircle
                className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5"
                weight="fill"
              />
              <div className="space-y-1.5 min-w-0">
                <h4 className="font-display font-bold text-base text-emerald-300">
                  Bug Report Submitted (#{createdIssue.number})
                </h4>
                <p className="text-xs text-stone-300 leading-relaxed">
                  Your bug report has been filed in the GTFO Companion App GitHub repository.
                  Thank you for helping improve the app.
                </p>
                <p className="text-xs font-mono text-stone-400 truncate pt-1">
                  {createdIssue.title}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  setCreatedIssue(null);
                  setSubmitError(null);
                  setScreenshotError(null);
                  void loadLogSnapshot();
                }}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-stone-200 text-xs font-semibold transition-colors cursor-pointer"
              >
                Submit Another
              </button>
              <div className="flex flex-wrap items-center gap-2.5">
                {createdIssue.html_url && (
                  <button
                    type="button"
                    onClick={() => void openExternalUrl(createdIssue.html_url)}
                    className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 border border-stone-700 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <span>View Issue on GitHub</span>
                    <ArrowSquareOut className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-stone-950 text-xs font-bold transition-colors cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
            <div className="p-5 space-y-4 overflow-y-auto flex-1">
              {submitError && (
                <div className="flex items-start gap-2.5 p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300 leading-relaxed">
                  <WarningCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              {/* Summary / Title */}
              <div className="space-y-1.5">
                <label
                  htmlFor="bug-report-title"
                  className="block text-xs font-semibold text-stone-200"
                >
                  Summary <span className="text-amber-400">*</span>
                </label>
                <input
                  id="bug-report-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  maxLength={160}
                  required
                  placeholder="Short description of the issue (e.g., Flight plan export fails for F-16C)"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/70 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500 transition-colors"
                />
              </div>

              {/* Comments */}
              <div className="space-y-1.5">
                <label
                  htmlFor="bug-report-comments"
                  className="block text-xs font-semibold text-stone-200"
                >
                  Comments / What happened? <span className="text-amber-400">*</span>
                </label>
                <textarea
                  id="bug-report-comments"
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  rows={4}
                  maxLength={8000}
                  required
                  placeholder="Describe what went wrong, what you expected to happen, and any error messages you saw..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/70 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500 resize-y transition-colors leading-relaxed"
                />
                <div className="flex items-center justify-between text-[11px] text-stone-500">
                  <span>Minimum 10 characters</span>
                  <span className="font-mono tabular-nums">{comments.length} / 8000</span>
                </div>
              </div>

              {/* Steps to Reproduce (Optional) */}
              <div className="space-y-1.5">
                <label
                  htmlFor="bug-report-steps"
                  className="block text-xs font-semibold text-stone-200"
                >
                  Steps to Reproduce <span className="text-stone-500 font-normal">(optional)</span>
                </label>
                <textarea
                  id="bug-report-steps"
                  value={stepsToReproduce}
                  onChange={(e) => setStepsToReproduce(e.target.value)}
                  rows={2}
                  maxLength={4000}
                  placeholder="1. Go to...&#10;2. Click on...&#10;3. Observe error..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950 border border-stone-800 focus:border-amber-500/70 focus:outline-none text-xs text-stone-100 placeholder:text-stone-500 resize-y transition-colors leading-relaxed"
                />
              </div>

              {/* Screenshots Attachment */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-stone-200 flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      Screenshots <span className="text-stone-500 font-normal">(optional)</span>
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-stone-500">
                    {screenshots.length} / {MAX_SCREENSHOTS}
                  </span>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) {
                      void addScreenshotFiles(e.target.files);
                    }
                    e.target.value = '';
                  }}
                />

                {screenshots.length < MAX_SCREENSHOTS && (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDraggingScreenshots(true);
                    }}
                    onDragLeave={(e) => {
                      e.preventDefault();
                      setIsDraggingScreenshots(false);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDraggingScreenshots(false);
                      if (e.dataTransfer.files?.length) {
                        void addScreenshotFiles(e.dataTransfer.files);
                      }
                    }}
                    className={`rounded-xl border border-dashed px-4 py-3 text-center transition-colors cursor-pointer ${
                      isDraggingScreenshots
                        ? 'border-amber-400 bg-amber-500/10'
                        : 'border-stone-700/90 bg-stone-950/70 hover:border-amber-500/50 hover:bg-stone-950'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-2 text-xs text-stone-300">
                      <UploadSimple className="w-4 h-4 text-amber-400 shrink-0" />
                      <span>
                        Click to browse, drag &amp; drop, or{' '}
                        <kbd className="px-1.5 py-0.5 rounded bg-stone-900 border border-stone-700 font-mono text-[10px] text-amber-300">
                          Ctrl+V
                        </kbd>{' '}
                        to paste screenshots
                      </span>
                    </div>
                    <p className="text-[11px] text-stone-500 mt-1">
                      PNG, JPG, or WEBP • up to 8 MB each
                    </p>
                  </div>
                )}

                {screenshotError && (
                  <p className="text-[11px] text-amber-400 flex items-center gap-1.5">
                    <WarningCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{screenshotError}</span>
                  </p>
                )}

                {screenshots.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {screenshots.map((shot) => (
                      <div
                        key={shot.id}
                        className="group relative rounded-xl overflow-hidden border border-stone-800 bg-stone-950"
                      >
                        <img
                          src={shot.dataUrl}
                          alt={shot.name}
                          className="w-full h-24 object-cover bg-stone-900"
                        />
                        <button
                          type="button"
                          onClick={() => removeScreenshot(shot.id)}
                          title="Remove screenshot"
                          aria-label={`Remove ${shot.name}`}
                          className="absolute top-1.5 right-1.5 p-1 rounded-lg bg-stone-950/90 hover:bg-red-600 text-stone-300 hover:text-white border border-stone-700/80 transition-colors cursor-pointer"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                        <div className="px-2 py-1.5 flex items-center justify-between gap-1.5 text-[10px] font-mono text-stone-400">
                          <span className="truncate">{shot.name}</span>
                          <span className="shrink-0 text-stone-500">
                            {formatBytes(shot.sizeBytes)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Application Log Attachment */}
              <div className="rounded-xl bg-stone-950/80 border border-stone-800 p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-3">
                  <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                    <input
                      type="checkbox"
                      checked={includeLog}
                      onChange={(e) => setIncludeLog(e.target.checked)}
                      className="mt-0.5 rounded border-stone-700 bg-stone-900 text-amber-500 focus:ring-amber-500/40"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-200">
                        <FileText className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span>Attach application log</span>
                        <code className="text-[11px] font-mono text-amber-300/90 bg-stone-900 px-1.5 py-0.5 rounded border border-stone-800">
                          {logSnapshot?.fileName || 'gtfo-app.log'}
                        </code>
                      </div>
                      <p className="text-[11px] text-stone-400 mt-0.5">
                        {isLoadingLog
                          ? 'Reading current session log file...'
                          : logSnapshot
                          ? `${logSnapshot.lineCount.toLocaleString()} lines (${formatBytes(logSnapshot.totalBytes)})${
                              logSnapshot.truncated ? ' • most recent tail attached' : ''
                            }. Auth tokens are automatically redacted.`
                          : 'No log file found for this session.'}
                      </p>
                      {logReadError && (
                        <p className="text-[11px] text-amber-400/90 mt-0.5">
                          Falling back to in-memory console log ({logReadError}).
                        </p>
                      )}
                    </div>
                  </label>

                  <button
                    type="button"
                    onClick={() => void loadLogSnapshot()}
                    disabled={isLoadingLog}
                    title="Reload log file"
                    className="p-1.5 rounded-lg bg-stone-900 hover:bg-stone-800 border border-stone-800 text-stone-400 hover:text-amber-300 transition-colors disabled:opacity-40 shrink-0 cursor-pointer"
                  >
                    <ArrowsClockwise
                      className={`w-3.5 h-3.5 ${isLoadingLog ? 'animate-spin' : ''}`}
                    />
                  </button>
                </div>

                {includeLog && logSnapshot && logSnapshot.content.trim().length > 0 && (
                  <div className="pt-1 border-t border-stone-800/80">
                    <button
                      type="button"
                      onClick={() => setShowLogPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-400 hover:text-amber-300 transition-colors cursor-pointer"
                    >
                      {showLogPreview ? (
                        <CaretDown className="w-3 h-3" />
                      ) : (
                        <CaretRight className="w-3 h-3" />
                      )}
                      <span>{showLogPreview ? 'Hide log preview' : 'Preview attached log'}</span>
                    </button>

                    {showLogPreview && (
                      <pre className="mt-2 p-2.5 rounded-lg bg-stone-900 border border-stone-800 max-h-40 overflow-auto text-[11px] font-mono text-stone-300 whitespace-pre-wrap break-all">
                        {logSnapshot.content}
                      </pre>
                    )}
                  </div>
                )}
              </div>

              {/* Diagnostic Metadata Strip */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-stone-500 px-1">
                <span>Version: v{currentAppVersion}</span>
                <span>View: {activeTab}</span>
                {userSession && (
                  <span>
                    Reporter: {memberProfile?.callsign || userSession.globalName || userSession.username}
                  </span>
                )}
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-3.5 bg-stone-950 border-t border-stone-800 flex items-center justify-end gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleClose}
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 transition-colors disabled:opacity-40 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!canSubmit}
                className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:bg-stone-800 disabled:text-stone-500 text-stone-950 text-xs font-bold inline-flex items-center gap-1.5 shadow-lg shadow-amber-500/15 transition-all cursor-pointer disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                    <span>Submitting to GitHub...</span>
                  </>
                ) : (
                  <>
                    <PaperPlaneTilt className="w-3.5 h-3.5" weight="bold" />
                    <span>Submit Bug Report</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
