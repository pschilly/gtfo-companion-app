import changelogRaw from '../../CHANGELOG.md?raw';

export interface ChangelogEntry {
  version: string;
  date: string | null;
  body: string;
}

const VERSION_HEADING_PATTERN = /^## \[([^\]]+)\](?:\s*-\s*([^\r\n]+))?\s*$/;

export function parseChangelog(markdown: string): ChangelogEntry[] {
  if (!markdown) return [];

  const lines = markdown.split(/\r?\n/);
  const entries: ChangelogEntry[] = [];
  let current: { version: string; date: string | null; lines: string[] } | null = null;

  const flush = () => {
    if (!current) return;
    const body = current.lines
      .join('\n')
      .replace(/(\r?\n---\s*)+$/g, '')
      .trim();
    if (body) {
      entries.push({
        version: current.version,
        date: current.date,
        body,
      });
    }
    current = null;
  };

  for (const line of lines) {
    const match = line.match(VERSION_HEADING_PATTERN);
    if (match) {
      flush();
      current = {
        version: match[1].trim(),
        date: match[2] ? match[2].trim() : null,
        lines: [],
      };
      continue;
    }

    if (current) {
      current.lines.push(line);
    }
  }

  flush();
  return entries;
}

export const APP_CHANGELOG_ENTRIES: ChangelogEntry[] = parseChangelog(changelogRaw);
