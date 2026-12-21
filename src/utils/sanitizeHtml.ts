import DOMPurify from 'dompurify';

const TRUSTED_VIDEO_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'www.youtube-nocookie.com',
  'player.vimeo.com',
  'clips.twitch.tv',
  'player.twitch.tv',
]);

const RICH_HTML_CONFIG = {
  USE_PROFILES: { html: true, svg: true, svgFilters: true },
  ADD_TAGS: ['video', 'audio', 'source'],
  FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'input', 'button', 'textarea', 'select', 'meta', 'link', 'base', 'foreignObject', 'animate', 'set'],
  FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur', 'onchange', 'onsubmit', 'formaction'],
  ADD_ATTR: ['target', 'rel', 'loading', 'controls', 'preload', 'playsinline', 'decoding'],
  ALLOW_DATA_ATTR: false,
};

const SVG_CONFIG = {
  USE_PROFILES: { svg: true, svgFilters: true },
  FORBID_TAGS: ['script', 'foreignObject', 'iframe', 'object', 'embed', 'a', 'animate', 'set'],
  FORBID_ATTR: ['onload', 'onerror', 'onclick', 'onmouseover', 'onfocus', 'href', 'xlink:href'],
};

let domPurifyHookInstalled = false;

function ensureDomPurifyHooks(): void {
  if (domPurifyHookInstalled || typeof window === 'undefined') {
    return;
  }
  domPurifyHookInstalled = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const target = node.getAttribute('target');
      if (target === '_blank') {
        node.setAttribute('rel', 'noopener noreferrer');
      }
      const href = node.getAttribute('href') || '';
      if (/^\s*(javascript|data|vbscript):/i.test(href)) {
        node.removeAttribute('href');
      }
    }
  });
}

export function sanitizeRichHtml(html: string | null | undefined): string {
  if (!html) return '';
  ensureDomPurifyHooks();
  return DOMPurify.sanitize(String(html), RICH_HTML_CONFIG);
}

export function sanitizeSvgMarkup(svg: string | null | undefined): string {
  if (!svg) return '';
  ensureDomPurifyHooks();
  return DOMPurify.sanitize(String(svg), SVG_CONFIG);
}

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeCssColor(value: unknown, fallback = '#3b82f6'): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  if (/^hsla?\(\s*\d{1,3}(?:\.\d+)?\s*,\s*\d{1,3}(?:\.\d+)?%\s*,\s*\d{1,3}(?:\.\d+)?%(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function sanitizeVideoEmbedUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      TRUSTED_VIDEO_HOSTS.has(host) ||
      host === 'globaltaskforceoverlord.org' ||
      host.endsWith('.globaltaskforceoverlord.org')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isTrustedPortalAuthUrl(targetUrl: string): boolean {
  if (!targetUrl) return false;
  try {
    const parsed = new URL(targetUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol === 'https:' &&
      (host === 'globaltaskforceoverlord.org' || host.endsWith('.globaltaskforceoverlord.org'))
    ) {
      return true;
    }

    const configuredBase = import.meta.env.VITE_PORTAL_BASE_URL;
    if (typeof configuredBase === 'string' && configuredBase.trim() !== '') {
      try {
        const baseParsed = new URL(configuredBase.trim());
        if (
          baseParsed.protocol === 'https:' &&
          parsed.protocol === 'https:' &&
          baseParsed.host.toLowerCase() === parsed.host.toLowerCase()
        ) {
          return true;
        }
      } catch {
        // ignore invalid configured base
      }
    }

    if (
      import.meta.env.DEV &&
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      (host === 'localhost' || host === '127.0.0.1' || host.endsWith('.test'))
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
