import React, { useMemo, useRef, useState } from 'react';
import { createReactBlock } from '@bloklabs/react';
import {
  ArrowDown,
  ArrowUp,
  ArrowsDownUp,
  CaretLeft,
  CaretRight,
  ColumnsPlusRight,
  Eye,
  MagnifyingGlass,
  PencilSimple,
  Plus,
  RowsPlusBottom,
  Trash,
  UploadSimple,
  X,
} from '@phosphor-icons/react';
import { escapeHtml } from '../../utils/sanitizeHtml';

export const SEARCHABLE_TABLE_BLOCK_TYPE = 'searchableTable';

export interface SearchableTableData extends Record<string, unknown> {
  title: string;
  columns: string[];
  rows: string[][];
  pageSize: number;
}

const PAGE_SIZE_OPTIONS = [5, 10, 25, 50, 100] as const;

const TABLE_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="3" y1="15" x2="21" y2="15"/><line x1="9" y1="9" x2="9" y2="21"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>';

export function normalizeSearchableTableData(raw: unknown): SearchableTableData {
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const title = typeof obj.title === 'string' ? obj.title : '';
  const columns =
    Array.isArray(obj.columns) && obj.columns.length > 0
      ? obj.columns.map((c) => String(c ?? ''))
      : ['Column 1', 'Column 2', 'Column 3'];
  const colCount = columns.length;
  const rows = Array.isArray(obj.rows)
    ? obj.rows.map((r) => {
        const arr = Array.isArray(r) ? r.map((cell) => String(cell ?? '')) : [];
        if (arr.length < colCount) {
          return [...arr, ...Array<string>(colCount - arr.length).fill('')];
        }
        return arr.slice(0, colCount);
      })
    : [];
  const rawPageSize = Number(obj.pageSize);
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize > 0
      ? Math.min(200, Math.round(rawPageSize))
      : 10;

  return { title, columns, rows, pageSize };
}

/**
 * Parse CSV or TSV text into a 2D array of trimmed strings, handling quoted fields.
 */
function parseDelimitedText(input: string): string[][] {
  const text = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!text) return [];

  const firstLine = text.split('\n')[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;
  const delimiter = tabCount > commaCount ? '\t' : ',';

  const result: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c !== '')) {
        result.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c !== '')) {
    result.push(row);
  }

  return result;
}

function compareCells(a: string, b: string): number {
  const na = Number(a.replace(/,/g, ''));
  const nb = Number(b.replace(/,/g, ''));
  if (a.trim() !== '' && b.trim() !== '' && Number.isFinite(na) && Number.isFinite(nb)) {
    return na - nb;
  }
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}

/**
 * Interactive read-only searchable, sortable, paginated table used in both
 * the EFB viewer and BlokEditor's viewComponent preview.
 */
export const SearchableTableView: React.FC<{ data: SearchableTableData }> = ({ data }) => {
  const normalized = useMemo(() => normalizeSearchableTableData(data), [data]);
  const [query, setQuery] = useState('');
  const [sortCol, setSortCol] = useState<number | null>(null);
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [pageSize, setPageSize] = useState<number>(normalized.pageSize);
  const [pageIndex, setPageIndex] = useState(0);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = q
      ? normalized.rows.filter((row) => row.some((cell) => cell.toLowerCase().includes(q)))
      : normalized.rows;

    if (sortCol === null) {
      return matched;
    }

    const sorted = [...matched].sort((a, b) => {
      const cmp = compareCells(a[sortCol] ?? '', b[sortCol] ?? '');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [normalized.rows, query, sortCol, sortDir]);

  const effectivePageSize = pageSize <= 0 ? Math.max(1, filteredRows.length) : pageSize;
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / effectivePageSize));
  const safePageIndex = Math.min(pageIndex, totalPages - 1);
  const startIdx = safePageIndex * effectivePageSize;
  const pageRows = filteredRows.slice(startIdx, startIdx + effectivePageSize);

  const handleSort = (colIdx: number) => {
    if (sortCol !== colIdx) {
      setSortCol(colIdx);
      setSortDir('asc');
    } else if (sortDir === 'asc') {
      setSortDir('desc');
    } else {
      setSortCol(null);
    }
    setPageIndex(0);
  };

  return (
    <div className="my-3 rounded-xl border border-stone-800 bg-stone-950/85 overflow-hidden">
      {/* Header / Search / Page size */}
      <div className="px-3.5 py-2.5 border-b border-stone-800 bg-stone-900/80 flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-2">
          {normalized.title ? (
            <h4 className="font-display font-bold text-sm text-stone-100 truncate">
              {normalized.title}
            </h4>
          ) : null}
          <span className="px-2 py-0.5 rounded-md bg-stone-950 border border-stone-800 font-mono text-[10px] text-stone-400 shrink-0">
            {query.trim()
              ? `${filteredRows.length} / ${normalized.rows.length} rows`
              : `${normalized.rows.length} rows`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <MagnifyingGlass className="w-3.5 h-3.5 text-stone-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPageIndex(0);
              }}
              placeholder="Search table..."
              className="w-48 sm:w-56 pl-8 pr-7 py-1.5 rounded-lg bg-stone-950 border border-stone-800 text-xs text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
            />
            {query && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setPageIndex(0);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-200 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPageIndex(0);
            }}
            aria-label="Rows per page"
            className="h-7 px-2 rounded-lg bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-300 focus:outline-none focus:border-amber-500/60"
          >
            {PAGE_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz} / page
              </option>
            ))}
            <option value={0}>All</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="bg-stone-950 border-b border-stone-800">
              {normalized.columns.map((col, colIdx) => {
                const isSorted = sortCol === colIdx;
                return (
                  <th
                    key={colIdx}
                    className="px-3 py-2 font-mono font-bold uppercase tracking-wider text-amber-300 whitespace-nowrap select-none"
                  >
                    <button
                      type="button"
                      onClick={() => handleSort(colIdx)}
                      className="inline-flex items-center gap-1.5 hover:text-amber-200 cursor-pointer"
                    >
                      <span>{col || `Col ${colIdx + 1}`}</span>
                      {isSorted ? (
                        sortDir === 'asc' ? (
                          <ArrowUp className="w-3 h-3 text-amber-400" weight="bold" />
                        ) : (
                          <ArrowDown className="w-3 h-3 text-amber-400" weight="bold" />
                        )
                      ) : (
                        <ArrowsDownUp className="w-3 h-3 text-stone-600" />
                      )}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-800/70">
            {pageRows.length === 0 ? (
              <tr>
                <td
                  colSpan={normalized.columns.length}
                  className="px-4 py-6 text-center text-stone-500 italic"
                >
                  {normalized.rows.length === 0
                    ? 'No rows in this table yet.'
                    : `No rows match "${query.trim()}".`}
                </td>
              </tr>
            ) : (
              pageRows.map((row, rIdx) => (
                <tr key={startIdx + rIdx} className="hover:bg-stone-900/60 odd:bg-transparent even:bg-stone-900/25">
                  {normalized.columns.map((_, cIdx) => (
                    <td
                      key={cIdx}
                      className="px-3 py-2 text-stone-200 align-top whitespace-pre-wrap"
                    >
                      {row[cIdx] ?? ''}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      {totalPages > 1 && (
        <div className="px-3.5 py-2 border-t border-stone-800 bg-stone-900/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-stone-400">
          <span>
            Showing {startIdx + 1}–{Math.min(startIdx + effectivePageSize, filteredRows.length)} of{' '}
            {filteredRows.length}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePageIndex === 0}
              onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
              className="px-2 py-1 rounded-md bg-stone-950 border border-stone-800 text-stone-300 hover:border-stone-600 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
            >
              <CaretLeft className="w-3 h-3" weight="bold" />
              <span>Prev</span>
            </button>
            <span className="px-2 text-stone-300">
              {safePageIndex + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePageIndex >= totalPages - 1}
              onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
              className="px-2 py-1 rounded-md bg-stone-950 border border-stone-800 text-stone-300 hover:border-stone-600 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Next</span>
              <CaretRight className="w-3 h-3" weight="bold" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

interface SearchableTableEditorProps {
  data: Readonly<SearchableTableData>;
  commit: (patch: Partial<SearchableTableData>) => void;
  readOnly: boolean;
}

const SearchableTableEditor: React.FC<SearchableTableEditorProps> = ({
  data,
  commit,
  readOnly,
}) => {
  const normalized = useMemo(() => normalizeSearchableTableData(data), [data]);
  const [previewMode, setPreviewMode] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFirstRowHeader, setImportFirstRowHeader] = useState(true);
  const [importMode, setImportMode] = useState<'replace' | 'append'>('replace');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (readOnly || previewMode) {
    return (
      <div className="space-y-1.5">
        {!readOnly && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPreviewMode(false)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200 cursor-pointer"
            >
              <PencilSimple className="w-3.5 h-3.5" />
              <span>Edit Data</span>
            </button>
          </div>
        )}
        <SearchableTableView data={normalized} />
      </div>
    );
  }

  const updateColumn = (colIdx: number, value: string) => {
    const nextCols = normalized.columns.map((c, i) => (i === colIdx ? value : c));
    commit({ columns: nextCols });
  };

  const addColumn = () => {
    const nextCols = [...normalized.columns, `Column ${normalized.columns.length + 1}`];
    const nextRows = normalized.rows.map((r) => [...r, '']);
    commit({ columns: nextCols, rows: nextRows });
  };

  const removeColumn = (colIdx: number) => {
    if (normalized.columns.length <= 1) return;
    const nextCols = normalized.columns.filter((_, i) => i !== colIdx);
    const nextRows = normalized.rows.map((r) => r.filter((_, i) => i !== colIdx));
    commit({ columns: nextCols, rows: nextRows });
  };

  const updateCell = (rowIdx: number, colIdx: number, value: string) => {
    const nextRows = normalized.rows.map((r, ri) =>
      ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? value : c)) : r
    );
    commit({ rows: nextRows });
  };

  const addRow = () => {
    commit({ rows: [...normalized.rows, Array<string>(normalized.columns.length).fill('')] });
  };

  const removeRow = (rowIdx: number) => {
    commit({ rows: normalized.rows.filter((_, i) => i !== rowIdx) });
  };

  const applyImport = (rawText: string) => {
    const parsed = parseDelimitedText(rawText);
    if (parsed.length === 0) return;

    const maxCols = Math.max(...parsed.map((r) => r.length));
    const padRow = (r: string[], count: number) =>
      r.length < count ? [...r, ...Array<string>(count - r.length).fill('')] : r.slice(0, count);

    if (importMode === 'append') {
      const targetCols = Math.max(normalized.columns.length, maxCols);
      const nextCols =
        targetCols > normalized.columns.length
          ? [
              ...normalized.columns,
              ...Array.from(
                { length: targetCols - normalized.columns.length },
                (_, i) => `Column ${normalized.columns.length + i + 1}`
              ),
            ]
          : normalized.columns;
      const incomingRows = (importFirstRowHeader && parsed.length > 1 ? parsed.slice(1) : parsed).map(
        (r) => padRow(r, targetCols)
      );
      const existingPadded = normalized.rows.map((r) => padRow(r, targetCols));
      commit({ columns: nextCols, rows: [...existingPadded, ...incomingRows] });
    } else if (importFirstRowHeader) {
      const headers = padRow(parsed[0], maxCols).map((h, i) => h || `Column ${i + 1}`);
      const bodyRows = parsed.slice(1).map((r) => padRow(r, maxCols));
      commit({ columns: headers, rows: bodyRows });
    } else {
      const headers = Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`);
      const bodyRows = parsed.map((r) => padRow(r, maxCols));
      commit({ columns: headers, rows: bodyRows });
    }

    setImportText('');
    setImportOpen(false);
  };

  const handleImportFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setImportText(content);
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="my-2 rounded-xl border border-stone-700 bg-stone-950 overflow-hidden"
      onKeyDown={(e) => {
        // Keep Blok from hijacking Enter/Arrow/Backspace while typing inside table inputs
        e.stopPropagation();
      }}
    >
      {/* Editor Toolbar */}
      <div className="px-3 py-2 bg-stone-900 border-b border-stone-800 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[200px]">
          <input
            type="text"
            value={normalized.title}
            onChange={(e) => commit({ title: e.target.value })}
            placeholder="Table title (optional)"
            className="flex-1 min-w-[140px] max-w-xs px-2.5 py-1 rounded-lg bg-stone-950 border border-stone-800 text-xs font-semibold text-stone-100 placeholder:text-stone-500 focus:outline-none focus:border-amber-500/60"
          />
          <select
            value={normalized.pageSize}
            onChange={(e) => commit({ pageSize: Number(e.target.value) })}
            title="Default rows per page in the EFB"
            className="h-7 px-2 rounded-lg bg-stone-950 border border-stone-800 text-[11px] font-mono text-stone-300 focus:outline-none focus:border-amber-500/60"
          >
            {PAGE_SIZE_OPTIONS.map((sz) => (
              <option key={sz} value={sz}>
                {sz} / page
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setImportOpen((o) => !o)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200 cursor-pointer"
          >
            <UploadSimple className="w-3.5 h-3.5" />
            <span>Import CSV</span>
          </button>
          <button
            type="button"
            onClick={addColumn}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-stone-800 hover:bg-stone-700 text-[11px] font-semibold text-stone-200 cursor-pointer"
          >
            <ColumnsPlusRight className="w-3.5 h-3.5" />
            <span>Col</span>
          </button>
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-semibold text-amber-200 cursor-pointer"
          >
            <RowsPlusBottom className="w-3.5 h-3.5" />
            <span>Row</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewMode(true)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-500/40 text-[11px] font-semibold text-sky-200 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {/* CSV/TSV Import Drawer */}
      {importOpen && (
        <div className="p-3 border-b border-stone-800 bg-stone-900/60 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-stone-300">
              Paste CSV / TSV (or paste directly from Excel / Google Sheets)
            </span>
            <div className="flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
                className="hidden"
                onChange={(e) => handleImportFile(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="px-2 py-1 rounded-md bg-stone-800 hover:bg-stone-700 text-[11px] text-stone-200 cursor-pointer"
              >
                Load file...
              </button>
            </div>
          </div>
          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={4}
            placeholder={'Callsign,Freq,Task\nViper 1,251.000,SEAD\nColt 2,254.500,CAS'}
            className="w-full p-2 rounded-lg bg-stone-950 border border-stone-800 font-mono text-[11px] text-stone-100 placeholder:text-stone-600 focus:outline-none focus:border-amber-500/60"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-3 text-stone-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importFirstRowHeader}
                  onChange={(e) => setImportFirstRowHeader(e.target.checked)}
                  className="accent-amber-500"
                />
                <span>First row is headers</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={importMode === 'replace'}
                  onChange={() => setImportMode('replace')}
                  className="accent-amber-500"
                />
                <span>Replace</span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="radio"
                  checked={importMode === 'append'}
                  onChange={() => setImportMode('append')}
                  className="accent-amber-500"
                />
                <span>Append</span>
              </label>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-2.5 py-1 rounded-lg bg-stone-800 text-stone-300 hover:text-stone-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!importText.trim()}
                onClick={() => applyImport(importText)}
                className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold disabled:opacity-40 cursor-pointer"
              >
                Apply Import
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Editable Grid */}
      <div className="overflow-x-auto max-h-[380px] overflow-y-auto">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 bg-stone-900">
            <tr className="border-b border-stone-800">
              {normalized.columns.map((col, colIdx) => (
                <th key={colIdx} className="p-1.5 border-r border-stone-800 min-w-[120px]">
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={col}
                      onChange={(e) => updateColumn(colIdx, e.target.value)}
                      placeholder={`Col ${colIdx + 1}`}
                      className="w-full px-2 py-1 rounded bg-stone-950 border border-stone-800 font-mono font-bold text-amber-300 text-[11px] focus:outline-none focus:border-amber-500/60"
                    />
                    {normalized.columns.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeColumn(colIdx)}
                        title="Remove column"
                        className="p-1 text-stone-500 hover:text-rose-300 cursor-pointer shrink-0"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </th>
              ))}
              <th className="w-8 p-1" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-800/70">
            {normalized.rows.length === 0 ? (
              <tr>
                <td
                  colSpan={normalized.columns.length + 1}
                  className="px-4 py-5 text-center text-stone-500"
                >
                  No rows yet. Click{' '}
                  <button
                    type="button"
                    onClick={addRow}
                    className="text-amber-300 underline cursor-pointer"
                  >
                    + Row
                  </button>{' '}
                  or use <strong>Import CSV</strong> to bulk-load data.
                </td>
              </tr>
            ) : (
              normalized.rows.map((row, rowIdx) => (
                <tr key={rowIdx} className="hover:bg-stone-900/40">
                  {normalized.columns.map((_, colIdx) => (
                    <td key={colIdx} className="p-1 border-r border-stone-800/70">
                      <input
                        type="text"
                        value={row[colIdx] ?? ''}
                        onChange={(e) => updateCell(rowIdx, colIdx, e.target.value)}
                        className="w-full px-2 py-1 rounded bg-transparent hover:bg-stone-900 focus:bg-stone-950 border border-transparent focus:border-amber-500/50 text-stone-200 text-xs focus:outline-none"
                      />
                    </td>
                  ))}
                  <td className="p-1 text-center">
                    <button
                      type="button"
                      onClick={() => removeRow(rowIdx)}
                      title="Delete row"
                      className="p-1 text-stone-600 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Add Row */}
      <div className="px-3 py-1.5 bg-stone-900/50 border-t border-stone-800 flex items-center justify-between text-[11px] text-stone-400">
        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 font-semibold cursor-pointer"
        >
          <Plus className="w-3 h-3" weight="bold" />
          <span>Add row</span>
        </button>
        <span className="font-mono">
          {normalized.rows.length} row{normalized.rows.length === 1 ? '' : 's'} ·{' '}
          {normalized.columns.length} col{normalized.columns.length === 1 ? '' : 's'}
        </span>
      </div>
    </div>
  );
};

export const SearchableTable = createReactBlock<SearchableTableData>({
  type: SEARCHABLE_TABLE_BLOCK_TYPE,
  toolbox: {
    title: 'Searchable Table',
    icon: TABLE_ICON_SVG,
    searchTerms: ['table', 'search', 'filter', 'paginate', 'pagination', 'csv', 'data', 'grid'],
  },
  propSchema: {
    title: { default: '' },
    columns: { default: ['Column 1', 'Column 2', 'Column 3'] },
    rows: { default: [['', '', '']] },
    pageSize: { default: 10 },
  },
  component: ({ data, commit, readOnly }) => (
    <SearchableTableEditor data={data} commit={commit} readOnly={readOnly} />
  ),
  viewComponent: ({ data }) => (
    <SearchableTableView data={normalizeSearchableTableData(data)} />
  ),
});

/**
 * Render a SearchableTable block to static escaped HTML for kneeboard PNG/PDF exports.
 */
export function renderSearchableTableToHtml(raw: Record<string, unknown>): string {
  const { title, columns, rows } = normalizeSearchableTableData(raw);
  const heading = title ? `<h4>${escapeHtml(title)}</h4>` : '';
  const thead = `<thead><tr>${columns.map((c) => `<th>${escapeHtml(c)}</th>`).join('')}</tr></thead>`;
  const tbody =
    rows.length === 0
      ? `<tbody><tr><td colspan="${columns.length}">No rows.</td></tr></tbody>`
      : `<tbody>${rows
          .map(
            (r) => `<tr>${columns.map((_, i) => `<td>${escapeHtml(r[i] ?? '')}</td>`).join('')}</tr>`
          )
          .join('')}</tbody>`;
  return `${heading}<table>${thead}${tbody}</table>`;
}

/**
 * Serialize a SearchableTable block to a standard GFM pipe table for markdown storage.
 */
export function searchableTableToMarkdown(raw: Record<string, unknown>): string {
  const { title, columns, rows } = normalizeSearchableTableData(raw);
  const esc = (cell: string) => cell.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
  const lines: string[] = [];
  if (title.trim()) {
    lines.push(`#### ${title.trim()}`, '');
  }
  lines.push(`| ${columns.map(esc).join(' | ')} |`);
  lines.push(`| ${columns.map(() => '---').join(' | ')} |`);
  for (const row of rows) {
    lines.push(`| ${columns.map((_, i) => esc(row[i] ?? '')).join(' | ')} |`);
  }
  return lines.join('\n');
}
