import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowsClockwise,
  ChatTeardropText,
  CheckCircle,
  CircleNotch,
  EnvelopeSimple,
  LinkSimple,
  MagnifyingGlass,
  PaperPlaneTilt,
  PencilSimple,
  Plus,
  Prohibit,
  ShieldCheck,
  Trash,
  Warning,
} from '@phosphor-icons/react';
import { FloatingModalWindow } from '../components/FloatingModalWindow';
import { MarkdownEditor } from '../components/MarkdownEditor';
import { PageHeader } from '../components/PageHeader';
import { htmlToSimpleMarkdown } from '../utils/markdown';
import { STATIC_CONFIG } from '../config/constants';
import { useApp } from '../context/AppContext';
import {
  AdminNotificationTemplate,
  AdminNotificationTemplateOptions,
  createAdminRecord,
  deleteAdminRecord,
  fetchAdminList,
  previewAdminNotificationTemplate,
  updateAdminRecord,
} from '../services/superAdminService';

type DeliveryFilter = 'all' | 'dm' | 'channel' | 'webhook';

interface TemplateFormState {
  name: string;
  slug: string;
  description: string;
  is_dm: boolean;
  discord_channel_id: string;
  webhook_url: string;
  embed_title: string;
  embed_color: string;
  thumbnail_url: string;
  message_body: string;
  is_enabled: boolean;
}

const DEFAULT_COLORS = [
  { value: '#deb553', label: 'GTFO Branding Gold' },
  { value: '#770000', label: 'Red' },
  { value: '#52DE80', label: 'Green' },
  { value: '#52A9DE', label: 'Blue' },
];

const DEFAULT_PLACEHOLDERS = [
  { tag: '{user_name}', description: 'Pilot / User display name' },
  { tag: '{user_discord_id}', description: 'Pilot Discord user ID' },
  { tag: '{user_mention}', description: 'Discord @mention for user' },
  { tag: '{user_email}', description: 'Pilot email address' },
  { tag: '{user_rank}', description: 'Pilot current rank name' },
  { tag: '{squadron_name}', description: 'Squadron name' },
  { tag: '{squadron_discord_role}', description: 'Squadron Discord role ID' },
  { tag: '{squadron_mention}', description: 'Discord @mention for squadron role' },
  { tag: '{squadron_nickname}', description: 'Squadron nickname' },
  { tag: '{squadron_abbreviation}', description: 'Squadron abbreviation' },
];

const EMPTY_FORM: TemplateFormState = {
  name: '',
  slug: '',
  description: '',
  is_dm: false,
  discord_channel_id: '',
  webhook_url: '',
  embed_title: '',
  embed_color: '#deb553',
  thumbnail_url: '',
  message_body: '',
  is_enabled: true,
};

function templateBodyToMarkdown(raw: string): string {
  if (!raw) return '';
  const withDynamicTags = raw
    .replace(
      /<span(?=[^>]*data-type=["']mention["'])(?=[^>]*data-id=["']\{user_discord_id\}["'])[^>]*>(?:[\s\S]*?)<\/span>/gi,
      '{user_mention}'
    )
    .replace(
      /<span(?=[^>]*data-type=["']mention["'])(?=[^>]*data-id=["']\{squadron_discord_role\}["'])[^>]*>(?:[\s\S]*?)<\/span>/gi,
      '{squadron_mention}'
    )
    .replace(
      /<span(?=[^>]*data-type=["']mention["'])(?=[^>]*data-id=["']\{squadron_discord_id\}["'])[^>]*>(?:[\s\S]*?)<\/span>/gi,
      '{squadron_mention}'
    );
  return htmlToSimpleMarkdown(withDynamicTags);
}

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export const NotificationTemplatesManageView: React.FC<{ subNav?: React.ReactNode }> = ({ subNav }) => {
  const { settings, userSession, permissions } = useApp();
  const baseUrl = settings.memberPortalApiUrl || STATIC_CONFIG.portalBaseUrl;

  const [items, setItems] = useState<AdminNotificationTemplate[]>([]);
  const [options, setOptions] = useState<AdminNotificationTemplateOptions>({
    channels: [],
    placeholders: DEFAULT_PLACEHOLDERS,
    colors: DEFAULT_COLORS,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [deliveryFilter, setDeliveryFilter] = useState<DeliveryFilter>('all');
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ ok: boolean; message: string } | null>(null);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<TemplateFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingTemplate, setDeletingTemplate] = useState<AdminNotificationTemplate | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const isSuperAdmin = Boolean(
    permissions?.is_super_admin || permissions?.views?.admin_notification_templates
  );

  const loadTemplates = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      else setIsRefreshing(true);
      setErrorMsg(null);
      try {
        const res = await fetchAdminList<
          AdminNotificationTemplate,
          { options?: AdminNotificationTemplateOptions }
        >(baseUrl, 'notification-templates', userSession?.accessToken);
        setItems(res.items || []);
        if (res.options) {
          setOptions({
            channels: res.options.channels || [],
            placeholders: res.options.placeholders?.length
              ? res.options.placeholders
              : DEFAULT_PLACEHOLDERS,
            colors: res.options.colors?.length ? res.options.colors : DEFAULT_COLORS,
          });
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to load notification templates.');
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [baseUrl, userSession?.accessToken]
  );

  useEffect(() => {
    void loadTemplates(false);
  }, [loadTemplates]);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 4500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const groupedChannels = useMemo(() => {
    const groups: Record<string, Array<{ value: string; label: string }>> = {};
    for (const ch of options.channels) {
      if (!groups[ch.group]) groups[ch.group] = [];
      groups[ch.group].push({ value: ch.value, label: ch.label });
    }
    return groups;
  }, [options.channels]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (deliveryFilter === 'dm' && !item.is_dm) return false;
      if (deliveryFilter === 'channel' && !item.discord_channel_id) return false;
      if (deliveryFilter === 'webhook' && !item.webhook_url) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q) ||
        (item.discord_channel_label || '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, deliveryFilter]);

  const openCreateModal = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (item: AdminNotificationTemplate) => {
    setEditingId(item.id);
    setForm({
      name: item.name || '',
      slug: item.slug || '',
      description: item.description || '',
      is_dm: Boolean(item.is_dm),
      discord_channel_id: item.discord_channel_id || '',
      webhook_url: item.webhook_url || '',
      embed_title: item.embed_title || '',
      embed_color: item.embed_color || '',
      thumbnail_url: item.thumbnail_url || '',
      message_body: templateBodyToMarkdown(item.message_body || ''),
      is_enabled: Boolean(item.is_enabled),
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const insertPlaceholder = (tag: string) => {
    setForm((prev) => {
      const current = prev.message_body;
      const needsSpace = current.length > 0 && !/[\s\n]$/.test(current);
      return {
        ...prev,
        message_body: `${current}${needsSpace ? ' ' : ''}${tag}`,
      };
    });
    void navigator.clipboard?.writeText(tag).catch(() => undefined);
    setToast({ ok: true, message: `Inserted ${tag} (and copied to clipboard).` });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!form.name.trim() || !form.slug.trim() || !form.message_body.trim()) {
      setFormError('Name, slug, and message body are required.');
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug: form.slug.trim(),
        description: form.description.trim() || null,
        is_dm: form.is_dm,
        discord_channel_id: form.discord_channel_id || null,
        webhook_url: form.webhook_url.trim() || null,
        embed_title: form.embed_title.trim() || null,
        embed_color: form.embed_color.trim() || null,
        thumbnail_url: form.thumbnail_url.trim() || null,
        message_body: form.message_body,
        is_enabled: form.is_enabled,
      };

      if (editingId !== null) {
        await updateAdminRecord<AdminNotificationTemplate>(
          baseUrl,
          'notification-templates',
          editingId,
          payload,
          userSession?.accessToken
        );
        setToast({ ok: true, message: `Updated "${payload.name}".` });
      } else {
        await createAdminRecord<AdminNotificationTemplate>(
          baseUrl,
          'notification-templates',
          payload,
          userSession?.accessToken
        );
        setToast({ ok: true, message: `Created "${payload.name}".` });
      }

      setIsModalOpen(false);
      await loadTemplates(true);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save template.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleEnabled = async (item: AdminNotificationTemplate) => {
    setTogglingId(item.id);
    try {
      await updateAdminRecord<AdminNotificationTemplate>(
        baseUrl,
        'notification-templates',
        item.id,
        {
          name: item.name,
          slug: item.slug,
          description: item.description || null,
          is_dm: item.is_dm,
          discord_channel_id: item.discord_channel_id || null,
          webhook_url: item.webhook_url || null,
          embed_title: item.embed_title || null,
          embed_color: item.embed_color || null,
          thumbnail_url: item.thumbnail_url || null,
          message_body: item.message_body,
          is_enabled: !item.is_enabled,
        },
        userSession?.accessToken
      );
      setItems((prev) =>
        prev.map((row) => (row.id === item.id ? { ...row, is_enabled: !item.is_enabled } : row))
      );
      setToast({
        ok: true,
        message: `${item.name} ${!item.is_enabled ? 'enabled' : 'disabled'}.`,
      });
    } catch (err) {
      setToast({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to toggle template.',
      });
    } finally {
      setTogglingId(null);
    }
  };

  const handlePreview = async (item: AdminNotificationTemplate) => {
    setPreviewingId(item.id);
    try {
      const res = await previewAdminNotificationTemplate(baseUrl, item.id, userSession?.accessToken);
      setToast({
        ok: true,
        message:
          res.message ||
          (item.is_dm ? 'Test DM sent to your Discord.' : 'Preview posted to #bot-spam.'),
      });
    } catch (err) {
      setToast({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to send preview.',
      });
    } finally {
      setPreviewingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingTemplate) return;
    setIsDeleting(true);
    try {
      await deleteAdminRecord(
        baseUrl,
        'notification-templates',
        deletingTemplate.id,
        userSession?.accessToken
      );
      setToast({ ok: true, message: `Deleted "${deletingTemplate.name}".` });
      setDeletingTemplate(null);
      await loadTemplates(true);
    } catch (err) {
      setToast({
        ok: false,
        message: err instanceof Error ? err.message : 'Failed to delete template.',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="p-6 max-w-4xl mx-auto">
        <div className="bg-rose-950/30 border border-rose-500/30 rounded-xl p-6 text-rose-200 flex items-start gap-3">
          <Warning className="w-5 h-5 shrink-0 mt-0.5 text-rose-400" />
          <div>
            <h2 className="font-semibold text-rose-100">Super Admin Clearance Required</h2>
            <p className="text-sm text-rose-300/90 mt-1">
              You do not have permission to manage Discord notification templates.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-[1440px] mx-auto space-y-5">
      <PageHeader
        ariaLabel="S5 Administration breadcrumb"
        breadcrumbs={[
          { label: 'S5 - Administration', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
          {
            label: 'Notification Templates',
            icon: <ChatTeardropText className="w-3.5 h-3.5" />,
            badge: items.length || undefined,
          },
        ]}
        title="Notification Templates"
        subtitle="Edit automated Discord welcome, qualification, and squadron assignment/removal message templates."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadTemplates(true)}
              disabled={isRefreshing}
              className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-200 text-xs font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <ArrowsClockwise className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" weight="bold" />
              New Template
            </button>
          </div>
        }
      />

      {subNav}

      {toast && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs flex items-center gap-2 ${
            toast.ok
              ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-200'
              : 'bg-rose-950/40 border-rose-500/40 text-rose-200'
          }`}
        >
          {toast.ok ? (
            <CheckCircle className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Warning className="w-4 h-4 text-rose-400 shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-sm text-rose-200 flex items-center gap-2">
          <Warning className="w-4 h-4 text-rose-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/70 border border-zinc-800 rounded-xl p-3">
        <div className="relative flex-1 min-w-[240px]">
          <MagnifyingGlass className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search templates by name, slug, or channel..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 focus:border-amber-500/60 focus:outline-none text-sm text-zinc-100 placeholder:text-zinc-500"
          />
        </div>

        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'channel', label: 'Channel' },
              { id: 'dm', label: 'DM' },
              { id: 'webhook', label: 'Webhook' },
            ] as Array<{ id: DeliveryFilter; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDeliveryFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                deliveryFilter === tab.id
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                  : 'bg-zinc-950/60 text-zinc-400 border border-zinc-800 hover:text-zinc-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center text-zinc-400 gap-2">
            <CircleNotch className="w-6 h-6 animate-spin text-amber-400" />
            <span className="text-xs">Loading notification templates...</span>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-14 text-center text-zinc-500 text-sm">
            No notification templates match your current filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-800 bg-zinc-950/60 text-[11px] uppercase tracking-wider text-zinc-400">
                  <th className="py-3 px-4 font-semibold">Template</th>
                  <th className="py-3 px-4 font-semibold">Slug</th>
                  <th className="py-3 px-4 font-semibold">Delivery Target</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/70 text-sm">
                {filteredItems.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-800/30 transition-colors">
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-zinc-100">{item.name}</div>
                      {item.description && (
                        <div className="text-xs text-zinc-400 mt-0.5 max-w-md">
                          {item.description}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 align-top">
                      <code className="text-xs px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-amber-300/90 font-mono">
                        {item.slug}
                      </code>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="flex flex-wrap gap-1.5">
                        {item.is_dm && (
                          <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            <EnvelopeSimple className="w-3.5 h-3.5" />
                            Direct Message
                          </span>
                        )}
                        {item.discord_channel_id && (
                          <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-300 border border-sky-500/30">
                            <ChatTeardropText className="w-3.5 h-3.5" />#{' '}
                            {item.discord_channel_label || item.discord_channel_id}
                          </span>
                        )}
                        {item.webhook_url && (
                          <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30">
                            <LinkSimple className="w-3.5 h-3.5" />
                            Webhook URL
                          </span>
                        )}
                        {!item.is_dm && !item.discord_channel_id && !item.webhook_url && (
                          <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400 border border-zinc-700">
                            Dynamic / Unset
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <button
                        type="button"
                        onClick={() => void handleToggleEnabled(item)}
                        disabled={togglingId === item.id}
                        className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full border transition-colors ${
                          item.is_enabled
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                            : 'bg-zinc-800 text-zinc-400 border-zinc-700 hover:bg-zinc-700'
                        }`}
                      >
                        {togglingId === item.id ? (
                          <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                        ) : item.is_enabled ? (
                          <CheckCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Prohibit className="w-3.5 h-3.5" />
                        )}
                        {item.is_enabled ? 'Enabled' : 'Disabled'}
                      </button>
                    </td>
                    <td className="py-3 px-4 align-top text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handlePreview(item)}
                          disabled={previewingId === item.id}
                          title={item.is_dm ? 'Send test DM to yourself' : 'Preview in #bot-spam'}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-sky-500/60 text-sky-300 text-xs font-medium inline-flex items-center gap-1 transition-colors disabled:opacity-50"
                        >
                          {previewingId === item.id ? (
                            <CircleNotch className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <PaperPlaneTilt className="w-3.5 h-3.5" />
                          )}
                          {item.is_dm ? 'Test DM' : 'Preview'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(item)}
                          className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-amber-500/60 text-amber-300 text-xs font-medium inline-flex items-center gap-1 transition-colors"
                        >
                          <PencilSimple className="w-3.5 h-3.5" />
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingTemplate(item)}
                          title="Delete template"
                          className="p-1.5 rounded-lg bg-zinc-950 border border-zinc-700 hover:border-rose-500/60 text-rose-400 transition-colors"
                        >
                          <Trash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <FloatingModalWindow
          isOpen={isModalOpen}
          title={editingId !== null ? 'Edit Notification Template' : 'New Notification Template'}
          subtitle="Rich Discord editor with mentions, timestamps, and {merge_tags}."
          onClose={() => setIsModalOpen(false)}
          defaultWidth={920}
          defaultHeight={720}
        >
          <form onSubmit={handleSave} className="flex flex-col flex-1 min-h-0 text-sm">
            <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-5">
            {formError && (
              <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2.5 text-xs text-rose-200 flex items-center gap-2">
                <Warning className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Template Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    setForm((prev) => ({
                      ...prev,
                      name,
                      slug: editingId === null && !prev.slug ? toSlug(name) : prev.slug,
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Slug (Code Identifier) *
                </label>
                <input
                  type="text"
                  required
                  value={form.slug}
                  onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-amber-300 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300 mb-1">Description</label>
              <input
                type="text"
                value={form.description}
                onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                placeholder="Admin note about when this template fires."
                className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100"
              />
            </div>

            {/* Delivery Settings */}
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Delivery Settings
                </h3>
                <div className="flex items-center gap-4">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_dm}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          is_dm: e.target.checked,
                        }))
                      }
                      className="rounded border-zinc-600 bg-zinc-900 text-amber-500 focus:ring-amber-500"
                    />
                    Send as Direct Message (DM)
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.is_enabled}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, is_enabled: e.target.checked }))
                      }
                      className="rounded border-zinc-600 bg-zinc-900 text-emerald-500 focus:ring-emerald-500"
                    />
                    Enabled
                  </label>
                </div>
              </div>

              <p className="text-[11px] text-zinc-400">
                Enable <span className="text-zinc-200 font-medium">DM</span> and/or set a{' '}
                <span className="text-zinc-200 font-medium">Channel</span> /{' '}
                <span className="text-zinc-200 font-medium">Webhook</span> below. If both are
                configured, the template sends both.
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Discord Channel (Optional)
                  </label>
                  <select
                    value={form.discord_channel_id}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, discord_channel_id: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100 text-xs"
                  >
                    <option value="">None (use webhook or dynamic fallback)</option>
                    {Object.entries(groupedChannels).map(([group, chList]) => (
                      <optgroup key={group} label={group}>
                        {chList.map((ch) => (
                          <option key={ch.value} value={ch.value}>
                            # {ch.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Webhook URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={form.webhook_url}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, webhook_url: e.target.value }))
                    }
                    placeholder="https://discord.com/api/webhooks/..."
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Embed Settings */}
            <div className="bg-zinc-950/60 border border-zinc-800 rounded-xl p-4 space-y-3">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Embed Settings
              </h3>
              <div className="grid grid-cols-1 gap-4">
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1">
                    Embed Title (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.embed_title}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, embed_title: e.target.value }))
                    }
                    placeholder="e.g. New Pilot Assigned to {squadron_name}"
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-stone-300">
                    Embed Accent Color
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, embed_color: '' }))}
                      title="No embed color (plain message)"
                      className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer transition-all ${
                        !form.embed_color
                          ? 'bg-stone-800 border-amber-400 text-stone-100'
                          : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700'
                      }`}
                    >
                      <span className="w-3.5 h-3.5 rounded-full border border-dashed border-stone-500" />
                      <span>None</span>
                    </button>
                    {options.colors.map((opt) => {
                      const selected =
                        form.embed_color.toLowerCase() === opt.value.toLowerCase();
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, embed_color: opt.value }))}
                          title={opt.label}
                          className={`px-2.5 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer transition-all ${
                            selected
                              ? 'bg-stone-800 border-amber-400 text-stone-100'
                              : 'bg-stone-950 border-stone-800 text-stone-400 hover:border-stone-700'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-white/20"
                            style={{ backgroundColor: opt.value }}
                          />
                          <span>{opt.label.split(' ')[0]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1">
                  Thumbnail URL (Optional)
                </label>
                <input
                  type="url"
                  value={form.thumbnail_url}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, thumbnail_url: e.target.value }))
                  }
                  placeholder="https://cdn.globaltaskforceoverlord.org/GTFO-Logo.png"
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 focus:border-amber-500/60 focus:outline-none text-zinc-100 text-xs"
                />
              </div>
            </div>

            {/* Message Body + Quick Insert Merge Tags + Rich Markdown Editor */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-medium text-zinc-300">
                  Message Body *
                </label>
                <span className="text-[11px] text-zinc-500">
                  Click a tag to insert &amp; copy • Use @, #, !, % for Discord mentions
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {options.placeholders.map((p) => (
                  <button
                    key={p.tag}
                    type="button"
                    title={p.description}
                    onClick={() => insertPlaceholder(p.tag)}
                    className="text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-950 border border-zinc-700 hover:border-amber-500/60 text-amber-300/90 transition-colors cursor-pointer"
                  >
                    {p.tag}
                  </button>
                ))}
              </div>

              <MarkdownEditor
                value={form.message_body}
                onChange={(next) => setForm((prev) => ({ ...prev, message_body: next }))}
                placeholder="Write the Discord message... Use @ for mentions and {merge_tags} for dynamic values."
                minHeightClass="min-h-[240px]"
                required
              />
            </div>
            </div>

            <div className="shrink-0 flex items-center justify-end gap-2 px-5 py-3.5 border-t border-zinc-800 bg-zinc-950/95">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-zinc-900 border border-zinc-700 hover:border-zinc-500 text-zinc-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isSaving && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                {editingId !== null ? 'Save Changes' : 'Create Template'}
              </button>
            </div>
          </form>
        </FloatingModalWindow>
      )}

      {/* Delete Confirmation Modal */}
      {deletingTemplate && (
        <FloatingModalWindow
          isOpen={Boolean(deletingTemplate)}
          title="Delete Notification Template"
          subtitle="This soft-deletes the template so code will fall back if any."
          onClose={() => setDeletingTemplate(null)}
          defaultWidth={460}
          defaultHeight={240}
        >
          <div className="p-5 space-y-4">
            <p className="text-sm text-zinc-200">
              Delete <span className="font-semibold text-white">{deletingTemplate.name}</span> (
              <code className="text-xs text-amber-300">{deletingTemplate.slug}</code>)?
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeletingTemplate(null)}
                className="px-3.5 py-1.5 rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-300 text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={isDeleting}
                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {isDeleting && <CircleNotch className="w-3.5 h-3.5 animate-spin" />}
                Delete
              </button>
            </div>
          </div>
        </FloatingModalWindow>
      )}
    </div>
  );
};
