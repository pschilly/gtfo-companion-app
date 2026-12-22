const HTML_TAG_PATTERN =
  /<\/?(p|div|br|ul|ol|li|h[1-6]|strong|b|em|i|u|s|del|strike|blockquote|pre|code|a|span|hr|table)\b[^>]*>/i;

const DISCORD_INLINE_TOKEN_PATTERN = /<t:-?\d{1,13}(?::[tTdDfFR])?>|<@!?\d+>|<@&\d+>/g;

/**
 * Detect whether a string contains actual HTML markup rather than plain Markdown
 * (and avoid false positives on Discord timestamps `<t:123456:F>` or autolinks `<https://...>`).
 */
export function isHtmlContent(content?: string | null): boolean {
  if (!content) return false;
  return HTML_TAG_PATTERN.test(content);
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function stripInnerTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ''));
}

/**
 * Convert legacy TipTap/Filament HTML into Discord-compatible Markdown.
 * If the input is already Markdown or plain text, returns it unchanged so
 * Discord timestamps, fenced code blocks, and subtext are preserved losslessly.
 */
export function htmlToSimpleMarkdown(html?: string | null): string {
  if (!html) return '';
  if (!isHtmlContent(html)) {
    return html;
  }

  // Convert TipTap mention spans to Discord mention tokens before stripping tags
  let text = html
    .replace(
      /<span(?=[^>]*data-type=["']mention["'])(?=[^>]*data-char=["']@["'])(?=[^>]*data-id=["'](\d+)["'])[^>]*>(?:[\s\S]*?)<\/span>/gi,
      '<@$1>'
    )
    .replace(
      /<span(?=[^>]*data-type=["']mention["'])(?=[^>]*data-char=["'][#!%$]["'])(?=[^>]*data-id=["'](\d+)["'])[^>]*>(?:[\s\S]*?)<\/span>/gi,
      '<@&$1>'
    );

  const discordTokens: string[] = [];
  text = text.replace(DISCORD_INLINE_TOKEN_PATTERN, (match) => {
    const token = `%%GTFO_TOK_${discordTokens.length}%%`;
    discordTokens.push(match);
    return token;
  });

  // Fenced code blocks
  text = text.replace(
    /<pre[^>]*>\s*<code(?:\s+class="language-([a-zA-Z0-9_+-]+)")?[^>]*>([\s\S]*?)<\/code>\s*<\/pre>/gi,
    (_m, lang: string | undefined, code: string) => {
      const cleanCode = decodeHtmlEntities(code).replace(/^\n+|\n+$/g, '');
      return `\n\`\`\`${lang || ''}\n${cleanCode}\n\`\`\`\n\n`;
    }
  );

  // Inline code
  text = text.replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, (_m, inner: string) => {
    return `\`${decodeHtmlEntities(inner)}\``;
  });

  // Headings
  text = text
    .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, (_m, inner: string) => `# ${stripInnerTags(inner).trim()}\n\n`)
    .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, (_m, inner: string) => `## ${stripInnerTags(inner).trim()}\n\n`)
    .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, (_m, inner: string) => `### ${stripInnerTags(inner).trim()}\n\n`)
    .replace(/<h4[^>]*>([\s\S]*?)<\/h4>/gi, (_m, inner: string) => `#### ${stripInnerTags(inner).trim()}\n\n`);

  // Horizontal rules
  text = text.replace(/<hr\s*\/?>/gi, '\n---\n\n');

  // Blockquotes
  text = text.replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, (_m, inner: string) => {
    const cleaned = inner
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      .replace(/<[^>]+>/g, '');
    const lines = decodeHtmlEntities(cleaned)
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => `> ${l}`);
    return lines.length ? `${lines.join('\n')}\n\n` : '';
  });

  // Links
  text = text.replace(
    /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi,
    (_m, href: string, label: string) => `[${stripInnerTags(label).trim() || href}](${href})`
  );

  // Inline emphasis / decoration
  text = text
    .replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, '**$2**')
    .replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, '*$2*')
    .replace(/<u\b[^>]*>([\s\S]*?)<\/u>/gi, '__$1__')
    .replace(/<(del|s|strike)\b[^>]*>([\s\S]*?)<\/\1>/gi, '~~$2~~');

  // Ordered lists
  text = text.replace(/<ol\b[^>]*>([\s\S]*?)<\/ol>/gi, (_m, inner: string) => {
    let idx = 1;
    const converted = inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, item: string) => {
      const cleanItem = item.replace(/<\/?p[^>]*>/gi, '').trim();
      return `${idx++}. ${cleanItem}\n`;
    });
    return `${converted}\n`;
  });

  // Unordered lists & stray list items
  text = text
    .replace(/<ul\b[^>]*>([\s\S]*?)<\/ul>/gi, (_m, inner: string) => {
      const converted = inner.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, item: string) => {
        const cleanItem = item.replace(/<\/?p[^>]*>/gi, '').trim();
        return `- ${cleanItem}\n`;
      });
      return `${converted}\n`;
    })
    .replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (_li, item: string) => {
      const cleanItem = item.replace(/<\/?p[^>]*>/gi, '').trim();
      return `- ${cleanItem}\n`;
    });

  // Line breaks & paragraphs
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n\n')
    .replace(/<p\b[^>]*>/gi, '')
    .replace(/<\/?div\b[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, '');

  text = decodeHtmlEntities(text);

  // Restore Discord timestamps & mentions
  discordTokens.forEach((tok, idx) => {
    text = text.replace(`%%GTFO_TOK_${idx}%%`, tok);
  });

  return text.replace(/\n{3,}/g, '\n\n').trim();
}
