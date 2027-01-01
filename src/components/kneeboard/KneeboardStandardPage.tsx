import React, { useMemo } from 'react';
import type { LooseOutputData } from '@bloklabs/core';
import { blocksToHtml } from '@bloklabs/core/view';
import {
  KneeboardDataPayload,
  KneeboardStandardPage,
  KneeboardTheme,
} from '../../types/kneeboard';
import { sanitizeRichHtml } from '../../utils/sanitizeHtml';
import {
  renderSearchableTableToHtml,
  SEARCHABLE_TABLE_BLOCK_TYPE,
} from '../blok/SearchableTableBlock';
import {
  KneeboardContentBody,
  KneeboardFooter,
  KneeboardHeader,
  KneeboardPageShell,
} from './KneeboardChrome';
import { FONT_MONO, FONT_SANS, getKneeboardPalette, KneeboardPalette } from './KneeboardTheme';

export function getStandardPageScopeColor(
  scopeType: string | null | undefined,
  palette: KneeboardPalette
): string {
  switch (scopeType) {
    case 'taskforce':
      return '#f59e0b';
    case 'squadron':
      return '#7c3aed';
    case 'airframe':
      return '#059669';
    default:
      return palette.accent;
  }
}

function getScopeHeading(page: KneeboardStandardPage): string {
  const shortLabel = String(page.scope_short_label || '').toUpperCase();
  switch (page.scope_type) {
    case 'taskforce':
      return 'TASK FORCE STANDARD PAGE';
    case 'squadron':
      return `SQUADRON SOP · ${shortLabel}`;
    case 'airframe':
      return `${shortLabel} REFERENCE`;
    default:
      return shortLabel || 'STANDARD PAGE';
  }
}

function buildContentStyles(scopeClass: string, palette: KneeboardPalette, accent: string): string {
  const s = `.${scopeClass}`;
  return `
${s} { color: ${palette.textBody}; font-family: ${FONT_SANS}; font-size: 15px; line-height: 1.5; }
${s} > :first-child { margin-top: 0; }
${s} h1, ${s} h2, ${s} h3, ${s} h4 { color: ${palette.textPrimary}; font-weight: 700; line-height: 1.25; margin: 14px 0 6px; }
${s} h1 { font-size: 24px; border-bottom: 2px solid ${accent}; padding-bottom: 4px; }
${s} h2 { font-size: 20px; border-bottom: 1px solid ${palette.divider}; padding-bottom: 3px; }
${s} h3 { font-size: 17px; color: ${palette.accentText}; }
${s} h4 { font-size: 15px; text-transform: uppercase; letter-spacing: 0.04em; }
${s} p { margin: 6px 0; }
${s} ul, ${s} ol { margin: 6px 0; padding-left: 24px; }
${s} ul { list-style: disc; }
${s} ol { list-style: decimal; }
${s} li { margin: 2px 0; }
${s} strong { color: ${palette.textPrimary}; }
${s} a { color: ${palette.accentBlue}; text-decoration: underline; }
${s} blockquote { margin: 8px 0; padding: 6px 12px; border-left: 3px solid ${accent}; background: ${palette.remarksBg}; color: ${palette.remarksText}; }
${s} code { font-family: ${FONT_MONO}; font-size: 13px; background: ${palette.metarBg}; border: 1px solid ${palette.divider}; border-radius: 3px; padding: 0 4px; }
${s} pre { font-family: ${FONT_MONO}; font-size: 13px; background: ${palette.metarBg}; border: 1px solid ${palette.border}; border-radius: 4px; padding: 8px 10px; white-space: pre-wrap; margin: 8px 0; }
${s} pre code { border: none; background: transparent; padding: 0; }
${s} table { width: 100%; border-collapse: collapse; margin: 8px 0; font-size: 13px; }
${s} th { background: ${palette.tableHeaderBg}; color: ${palette.tableHeaderText}; text-align: left; font-weight: 700; text-transform: uppercase; font-size: 12px; }
${s} th, ${s} td { border: 1px solid ${palette.border}; padding: 4px 8px; vertical-align: top; }
${s} tr:nth-child(even) td { background: ${palette.zebraBg}; }
${s} hr { border: none; border-top: 1px solid ${palette.divider}; margin: 10px 0; }
${s} img, ${s} video { max-width: 100%; height: auto; display: block; margin: 8px auto; border-radius: 4px; }
${s} figure { margin: 8px 0; }
${s} figcaption { font-size: 11px; color: ${palette.textMuted}; text-align: center; margin-top: 4px; }
${s} mark { background: ${palette.remarksBg}; color: ${palette.textPrimary}; padding: 0 3px; border-radius: 2px; }
${s} details { margin: 6px 0; padding: 6px 10px; border: 1px solid ${palette.border}; border-radius: 4px; }
${s} summary { font-weight: 700; color: ${palette.textPrimary}; margin-bottom: 4px; }
${s} [data-blok-tool="callout"] { margin: 8px 0; padding: 8px 12px; border-left: 3px solid ${accent}; background: ${palette.remarksBg}; border-radius: 4px; }
${s} [data-blok-tool="columnList"] { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; margin: 8px 0; }
`;
}

export const StandardKneeboardPage: React.FC<{
  data: KneeboardDataPayload;
  page: KneeboardStandardPage;
  srcOverride?: string | null;
  theme: KneeboardTheme;
  pageNumber: number;
  totalPages: number;
}> = ({ data, page, srcOverride, theme, pageNumber, totalPages }) => {
  const palette = getKneeboardPalette(theme);
  const accent = getStandardPageScopeColor(page.scope_type, palette);
  const isImage = page.page_type === 'image';
  const src = srcOverride || page.image_base64 || page.url || '';
  const scopeClass = `kb-std-content-${page.id}`;
  const html = useMemo(() => {
    if (isImage) return '';
    const blokJson =
      page.content_json &&
      typeof page.content_json === 'object' &&
      Array.isArray((page.content_json as { blocks?: unknown }).blocks) &&
      (page.content_json as { blocks: unknown[] }).blocks.length > 0
        ? (page.content_json as unknown as LooseOutputData)
        : null;
    if (blokJson) {
      return sanitizeRichHtml(
        blocksToHtml(blokJson, {
          root: false,
          classes: false,
          toolAttributes: true,
          renderers: {
            [SEARCHABLE_TABLE_BLOCK_TYPE]: (data) => renderSearchableTableToHtml(data),
          },
        })
      );
    }
    return sanitizeRichHtml(page.content_html || '');
  }, [isImage, page.content_html, page.content_json]);
  const styles = useMemo(
    () => buildContentStyles(scopeClass, palette, accent),
    [scopeClass, palette, accent]
  );

  return (
    <KneeboardPageShell palette={palette} compact>
      <KneeboardHeader
        palette={palette}
        compact
        title={getScopeHeading(page)}
        subtitle={
          <>
            <strong>{page.title || 'Standard Page'}</strong>
            {page.scope_label ? <> | {page.scope_label}</> : null}
          </>
        }
        badgeText={String(page.scope_short_label || 'STD').toUpperCase()}
        badgeColor={accent}
        rightMetaLabel="Callsign"
        rightMetaValue={data.callsign}
        logoBase64={data.logo_base64}
        squadronLogoBase64={data.squadron_logo_base64}
      />

      <KneeboardContentBody compact>
        {isImage ? (
          <div
            style={{
              flex: '1 1 0%',
              minHeight: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden',
            }}
          >
            {src ? (
              <img
                src={src}
                alt={page.title || 'Standard Page'}
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'contain',
                  display: 'block',
                }}
              />
            ) : (
              <div style={{ color: palette.textMuted, fontSize: '13px', fontStyle: 'italic' }}>
                Page image unavailable.
              </div>
            )}
          </div>
        ) : (
          <div
            style={{
              flex: '1 1 0%',
              minHeight: 0,
              overflow: 'hidden',
              padding: '4px 6px',
            }}
          >
            <style>{styles}</style>
            {html ? (
              <div className={scopeClass} dangerouslySetInnerHTML={{ __html: html }} />
            ) : (
              <div style={{ color: palette.textMuted, fontSize: '13px', fontStyle: 'italic' }}>
                This page has no content.
              </div>
            )}
          </div>
        )}
      </KneeboardContentBody>

      <KneeboardFooter
        palette={palette}
        identifier={data.identifier}
        pageNumber={pageNumber}
        totalPages={totalPages}
        compact
      />
    </KneeboardPageShell>
  );
};
