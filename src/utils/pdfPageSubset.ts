/**
 * Zero-dependency PDF page subsetter using ISO 32000-1 incremental updates.
 *
 * Appends updated /Pages (and reparented /Page objects when multi-level page
 * trees exist) plus a new xref section and /Prev trailer so original binary
 * streams, fonts, images, and byte offsets remain untouched.
 */

interface IndirectRef {
  objNum: number;
  gen: number;
}

interface XrefEntry {
  offset: number;
  gen: number;
}

interface DictEntry {
  key: string;
  keyStart: number;
  valueStart: number;
  valueEnd: number;
  rawValue: string;
}

interface LeafPageNode {
  ref: IndirectRef;
  dictText: string;
  parentRef: IndirectRef | null;
  inherited: Partial<Record<InheritablePageKey, string>>;
}

type InheritablePageKey = 'MediaBox' | 'CropBox' | 'Resources' | 'Rotate';

const INHERITABLE_KEYS: readonly InheritablePageKey[] = [
  'MediaBox',
  'CropBox',
  'Resources',
  'Rotate',
];

function isPdfWhitespace(code: number): boolean {
  return (
    code === 0x00 ||
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0c ||
    code === 0x0d ||
    code === 0x20
  );
}

function isPdfDelimiter(code: number): boolean {
  return (
    isPdfWhitespace(code) ||
    code === 0x28 || // (
    code === 0x29 || // )
    code === 0x3c || // <
    code === 0x3e || // >
    code === 0x5b || // [
    code === 0x5d || // ]
    code === 0x7b || // {
    code === 0x7d || // }
    code === 0x2f || // /
    code === 0x25 // %
  );
}

function bytesToLatin1(bytes: Uint8Array): string {
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode(...chunk));
  }
  return chunks.join('');
}

function latin1ToBytes(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0xff;
  }
  return bytes;
}

function skipWsAndComments(text: string, start: number): number {
  let i = start;
  const len = text.length;
  while (i < len) {
    const code = text.charCodeAt(i);
    if (isPdfWhitespace(code)) {
      i++;
      continue;
    }
    if (code === 0x25) {
      // % comment runs until EOL
      while (i < len && text.charCodeAt(i) !== 0x0a && text.charCodeAt(i) !== 0x0d) {
        i++;
      }
      continue;
    }
    break;
  }
  return i;
}

function skipLiteralString(text: string, start: number): number {
  let i = start + 1; // skip opening '('
  let depth = 1;
  const len = text.length;
  while (i < len && depth > 0) {
    const ch = text.charCodeAt(i);
    if (ch === 0x5c) {
      // backslash escape skips next char
      i += 2;
      continue;
    }
    if (ch === 0x28) {
      depth++;
    } else if (ch === 0x29) {
      depth--;
    }
    i++;
  }
  return i;
}

function skipHexString(text: string, start: number): number {
  let i = start + 1; // skip opening '<'
  const len = text.length;
  while (i < len) {
    if (text.charCodeAt(i) === 0x3e) {
      return i + 1;
    }
    i++;
  }
  return len;
}

function skipBalancedDict(text: string, start: number): number {
  let i = start + 2; // skip '<<'
  let depth = 1;
  const len = text.length;
  while (i < len && depth > 0) {
    const ch = text.charCodeAt(i);
    if (ch === 0x25) {
      i = skipWsAndComments(text, i);
      continue;
    }
    if (ch === 0x28) {
      i = skipLiteralString(text, i);
      continue;
    }
    if (ch === 0x3c) {
      if (text.charCodeAt(i + 1) === 0x3c) {
        depth++;
        i += 2;
      } else {
        i = skipHexString(text, i);
      }
      continue;
    }
    if (ch === 0x3e && text.charCodeAt(i + 1) === 0x3e) {
      depth--;
      i += 2;
      continue;
    }
    i++;
  }
  return i;
}

function skipBalancedArray(text: string, start: number): number {
  let i = start + 1; // skip '['
  let depth = 1;
  const len = text.length;
  while (i < len && depth > 0) {
    const ch = text.charCodeAt(i);
    if (ch === 0x25) {
      i = skipWsAndComments(text, i);
      continue;
    }
    if (ch === 0x28) {
      i = skipLiteralString(text, i);
      continue;
    }
    if (ch === 0x3c) {
      if (text.charCodeAt(i + 1) === 0x3c) {
        i = skipBalancedDict(text, i);
      } else {
        i = skipHexString(text, i);
      }
      continue;
    }
    if (ch === 0x5b) {
      depth++;
    } else if (ch === 0x5d) {
      depth--;
    }
    i++;
  }
  return i;
}

function readSimpleTokenEnd(text: string, start: number): number {
  let i = start;
  const len = text.length;
  if (i < len && text.charCodeAt(i) === 0x2f) {
    i++;
  }
  while (i < len && !isPdfDelimiter(text.charCodeAt(i))) {
    i++;
  }
  return i;
}

/**
 * Reads the end index of a complete PDF value starting at `start`, including indirect refs `N G R`.
 */
function readValueEnd(text: string, start: number): number {
  const idx = skipWsAndComments(text, start);
  if (idx >= text.length) return idx;

  const ch = text.charCodeAt(idx);
  if (ch === 0x3c) {
    return text.charCodeAt(idx + 1) === 0x3c
      ? skipBalancedDict(text, idx)
      : skipHexString(text, idx);
  }
  if (ch === 0x5b) {
    return skipBalancedArray(text, idx);
  }
  if (ch === 0x28) {
    return skipLiteralString(text, idx);
  }
  if (ch === 0x2f) {
    return readSimpleTokenEnd(text, idx);
  }

  const firstEnd = readSimpleTokenEnd(text, idx);
  const firstToken = text.slice(idx, firstEnd);

  if (/^\d+$/.test(firstToken)) {
    const afterFirstWs = skipWsAndComments(text, firstEnd);
    const secondEnd = readSimpleTokenEnd(text, afterFirstWs);
    const secondToken = text.slice(afterFirstWs, secondEnd);
    if (/^\d+$/.test(secondToken)) {
      const afterSecondWs = skipWsAndComments(text, secondEnd);
      const thirdEnd = readSimpleTokenEnd(text, afterSecondWs);
      if (text.slice(afterSecondWs, thirdEnd) === 'R') {
        return thirdEnd;
      }
    }
  }

  return firstEnd;
}

function extractBalancedDict(text: string, start: number): string {
  const dictStart = skipWsAndComments(text, start);
  if (text.slice(dictStart, dictStart + 2) !== '<<') {
    throw new Error('Expected PDF dictionary opening "<<"');
  }
  const dictEnd = skipBalancedDict(text, dictStart);
  return text.slice(dictStart, dictEnd);
}

/**
 * Parses ONLY depth-0 entries of a `<< ... >>` PDF dictionary with exact character spans.
 */
function parseTopLevelDictEntries(dictText: string): DictEntry[] {
  const start = skipWsAndComments(dictText, 0);
  if (dictText.slice(start, start + 2) !== '<<') {
    throw new Error('Expected PDF dictionary starting with "<<"');
  }

  const entries: DictEntry[] = [];
  let i = start + 2;
  const len = dictText.length;

  while (i < len) {
    i = skipWsAndComments(dictText, i);
    if (i >= len || dictText.slice(i, i + 2) === '>>') {
      break;
    }

    if (dictText.charCodeAt(i) !== 0x2f) {
      i = readValueEnd(dictText, i);
      continue;
    }

    const keyStart = i;
    const keyEnd = readSimpleTokenEnd(dictText, i);
    const key = dictText.slice(keyStart + 1, keyEnd);

    const valueStart = skipWsAndComments(dictText, keyEnd);
    if (valueStart >= len || dictText.slice(valueStart, valueStart + 2) === '>>') {
      break;
    }
    const valueEnd = readValueEnd(dictText, valueStart);
    const rawValue = dictText.slice(valueStart, valueEnd);

    entries.push({
      key,
      keyStart,
      valueStart,
      valueEnd,
      rawValue,
    });

    i = valueEnd;
  }

  return entries;
}

function getDictEntry(entries: DictEntry[], key: string): DictEntry | undefined {
  for (let i = entries.length - 1; i >= 0; i--) {
    if (entries[i].key === key) {
      return entries[i];
    }
  }
  return undefined;
}

function parseIndirectRef(raw: string | undefined): IndirectRef | null {
  if (!raw) return null;
  const m = raw.trim().match(/^(\d+)\s+(\d+)\s+R$/);
  if (!m) return null;
  return { objNum: Number(m[1]), gen: Number(m[2]) };
}

function parseRefArray(raw: string): IndirectRef[] {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return [];
  }
  const refs: IndirectRef[] = [];
  const regex = /(\d+)\s+(\d+)\s+R\b/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(trimmed)) !== null) {
    refs.push({ objNum: Number(m[1]), gen: Number(m[2]) });
  }
  return refs;
}

function findLastStartXrefOffset(pdfText: string): number {
  const regex = /startxref\s+(\d+)\s*%%EOF/g;
  let match: RegExpExecArray | null;
  let lastOffset: number | null = null;
  while ((match = regex.exec(pdfText)) !== null) {
    lastOffset = Number(match[1]);
  }
  if (lastOffset === null || !Number.isFinite(lastOffset)) {
    throw new Error('Could not locate PDF startxref / %%EOF marker.');
  }
  return lastOffset;
}

function parseXrefChain(pdfText: string, lastXrefOffset: number): {
  objects: Map<number, XrefEntry>;
  latestTrailerDict: string;
} {
  const objects = new Map<number, XrefEntry>();
  const freedObjects = new Set<number>();
  const visitedOffsets = new Set<number>();
  let latestTrailerDict = '';
  let currentOffset: number | null = lastXrefOffset;

  while (currentOffset !== null) {
    if (visitedOffsets.has(currentOffset)) {
      throw new Error('Detected circular /Prev reference in PDF xref table.');
    }
    visitedOffsets.add(currentOffset);

    let cursor = skipWsAndComments(pdfText, currentOffset);
    if (pdfText.slice(cursor, cursor + 4) !== 'xref') {
      throw new Error('PDF cross-reference streams are not supported for page subsetting.');
    }
    cursor += 4;

    while (cursor < pdfText.length) {
      cursor = skipWsAndComments(pdfText, cursor);
      if (pdfText.slice(cursor, cursor + 7) === 'trailer') {
        cursor += 7;
        break;
      }

      const firstEnd = readSimpleTokenEnd(pdfText, cursor);
      const firstObj = Number(pdfText.slice(cursor, firstEnd));
      cursor = skipWsAndComments(pdfText, firstEnd);
      const countEnd = readSimpleTokenEnd(pdfText, cursor);
      const count = Number(pdfText.slice(cursor, countEnd));
      cursor = countEnd;

      if (!Number.isInteger(firstObj) || !Number.isInteger(count) || count < 0) {
        throw new Error('Malformed subsection header in PDF xref table.');
      }

      for (let i = 0; i < count; i++) {
        cursor = skipWsAndComments(pdfText, cursor);
        const offEnd = readSimpleTokenEnd(pdfText, cursor);
        const objOffset = Number(pdfText.slice(cursor, offEnd));
        cursor = skipWsAndComments(pdfText, offEnd);
        const genEnd = readSimpleTokenEnd(pdfText, cursor);
        const gen = Number(pdfText.slice(cursor, genEnd));
        cursor = skipWsAndComments(pdfText, genEnd);
        const flagEnd = readSimpleTokenEnd(pdfText, cursor);
        const flag = pdfText.slice(cursor, flagEnd);
        cursor = flagEnd;

        const objNum = firstObj + i;
        if (!objects.has(objNum) && !freedObjects.has(objNum)) {
          if (flag === 'n') {
            objects.set(objNum, { offset: objOffset, gen });
          } else if (flag === 'f') {
            freedObjects.add(objNum);
          }
        }
      }
    }

    const trailerDict = extractBalancedDict(pdfText, cursor);
    if (!latestTrailerDict) {
      latestTrailerDict = trailerDict;
    }

    const trailerEntries = parseTopLevelDictEntries(trailerDict);
    const prevEntry = getDictEntry(trailerEntries, 'Prev');
    if (prevEntry && /^\d+$/.test(prevEntry.rawValue.trim())) {
      currentOffset = Number(prevEntry.rawValue.trim());
    } else {
      currentOffset = null;
    }
  }

  if (!latestTrailerDict) {
    throw new Error('PDF trailer dictionary not found.');
  }

  return { objects, latestTrailerDict };
}

function readIndirectObjectValue(
  pdfText: string,
  objects: Map<number, XrefEntry>,
  ref: IndirectRef
): string {
  const entry = objects.get(ref.objNum);
  if (!entry) {
    throw new Error(`Missing PDF object ${ref.objNum} ${ref.gen} in xref table.`);
  }

  const pos = skipWsAndComments(pdfText, entry.offset);
  const headerSlice = pdfText.slice(pos, pos + 48);
  const match = headerSlice.match(/^(\d+)\s+(\d+)\s+obj\b/);
  if (!match) {
    throw new Error(`Invalid object header at offset ${entry.offset} for object ${ref.objNum}.`);
  }

  const valueStart = skipWsAndComments(pdfText, pos + match[0].length);
  const valueEnd = readValueEnd(pdfText, valueStart);
  return pdfText.slice(valueStart, valueEnd);
}

function replaceDictValues(
  dictText: string,
  replacements: Array<{ key: string; newValue: string }>,
  appendIfMissing: Array<{ key: string; newValue: string }> = []
): string {
  const entries = parseTopLevelDictEntries(dictText);
  const spanEdits: Array<{ start: number; end: number; replacement: string }> = [];
  const missingAppend: string[] = [];

  for (const item of replacements) {
    const existing = getDictEntry(entries, item.key);
    if (existing) {
      spanEdits.push({
        start: existing.valueStart,
        end: existing.valueEnd,
        replacement: item.newValue,
      });
    } else if (appendIfMissing.some((a) => a.key === item.key)) {
      missingAppend.push(`/${item.key} ${item.newValue}`);
    }
  }

  for (const item of appendIfMissing) {
    const alreadyHandled =
      replacements.some((r) => r.key === item.key) || Boolean(getDictEntry(entries, item.key));
    if (!alreadyHandled) {
      missingAppend.push(`/${item.key} ${item.newValue}`);
    }
  }

  spanEdits.sort((a, b) => b.start - a.start);
  let result = dictText;
  for (const edit of spanEdits) {
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
  }

  if (missingAppend.length > 0) {
    const closingIdx = result.lastIndexOf('>>');
    if (closingIdx === -1) {
      throw new Error('Malformed PDF dictionary: missing closing ">>".');
    }
    const prefix = result.slice(0, closingIdx).replace(/\s+$/, '');
    result = `${prefix}\n${missingAppend.join('\n')} >>`;
  }

  return result;
}

function stripTopLevelDictKeys(dictText: string, keysToStrip: Set<string>): string {
  const entries = parseTopLevelDictEntries(dictText);
  const removals: Array<{ start: number; end: number }> = [];

  for (const entry of entries) {
    if (keysToStrip.has(entry.key)) {
      removals.push({ start: entry.keyStart, end: entry.valueEnd });
    }
  }

  removals.sort((a, b) => b.start - a.start);
  let result = dictText;
  for (const rem of removals) {
    let end = rem.end;
    while (end < result.length && isPdfWhitespace(result.charCodeAt(end))) {
      end++;
    }
    result = result.slice(0, rem.start) + result.slice(end);
  }
  return result;
}

/**
 * Produces a new PDF byte buffer containing only the 1-based `selectedPages`
 * from `pdfBytes`, preserving exact original content streams, fonts, and layout.
 */
export function subsetPdfPages(pdfBytes: Uint8Array, selectedPages: number[]): Uint8Array {
  const normalizedPages = Array.from(
    new Set(selectedPages.filter((n) => Number.isInteger(n) && n > 0))
  ).sort((a, b) => a - b);

  if (normalizedPages.length === 0) {
    throw new Error('Select at least one valid page to include.');
  }

  const pdfText = bytesToLatin1(pdfBytes);
  const lastXrefOffset = findLastStartXrefOffset(pdfText);
  const { objects, latestTrailerDict } = parseXrefChain(pdfText, lastXrefOffset);

  const trailerEntries = parseTopLevelDictEntries(latestTrailerDict);
  const rootRef = parseIndirectRef(getDictEntry(trailerEntries, 'Root')?.rawValue);
  if (!rootRef) {
    throw new Error('PDF trailer is missing /Root catalog reference.');
  }

  const catalogDict = readIndirectObjectValue(pdfText, objects, rootRef);
  const catalogEntries = parseTopLevelDictEntries(catalogDict);
  const rootPagesRef = parseIndirectRef(getDictEntry(catalogEntries, 'Pages')?.rawValue);
  if (!rootPagesRef) {
    throw new Error('PDF catalog is missing /Pages reference.');
  }

  const rootPagesDict = readIndirectObjectValue(pdfText, objects, rootPagesRef);
  const leafPages: LeafPageNode[] = [];
  const visitedPageNodes = new Set<number>();

  const collectPages = (
    nodeRef: IndirectRef,
    inherited: Partial<Record<InheritablePageKey, string>>
  ) => {
    if (visitedPageNodes.has(nodeRef.objNum)) {
      throw new Error('Detected circular reference in PDF /Pages tree.');
    }
    visitedPageNodes.add(nodeRef.objNum);

    const dictText =
      nodeRef.objNum === rootPagesRef.objNum
        ? rootPagesDict
        : readIndirectObjectValue(pdfText, objects, nodeRef);
    const entries = parseTopLevelDictEntries(dictText);
    const typeVal = getDictEntry(entries, 'Type')?.rawValue.trim();
    const kidsEntry = getDictEntry(entries, 'Kids');

    const nextInherited: Partial<Record<InheritablePageKey, string>> = { ...inherited };
    for (const key of INHERITABLE_KEYS) {
      const entry = getDictEntry(entries, key);
      if (entry) {
        nextInherited[key] = entry.rawValue;
      }
    }

    if (typeVal === '/Pages' || (typeVal !== '/Page' && kidsEntry)) {
      if (!kidsEntry) {
        return;
      }
      const kidsRef = parseIndirectRef(kidsEntry.rawValue);
      const kidsArrayRaw = kidsRef
        ? readIndirectObjectValue(pdfText, objects, kidsRef)
        : kidsEntry.rawValue;
      const kidRefs = parseRefArray(kidsArrayRaw);
      for (const kidRef of kidRefs) {
        collectPages(kidRef, nextInherited);
      }
      return;
    }

    const parentRef = parseIndirectRef(getDictEntry(entries, 'Parent')?.rawValue);
    leafPages.push({
      ref: nodeRef,
      dictText,
      parentRef,
      inherited,
    });
  };

  collectPages(rootPagesRef, {});

  if (leafPages.length === 0) {
    throw new Error('PDF contains no pages.');
  }

  for (const pageNum of normalizedPages) {
    if (pageNum < 1 || pageNum > leafPages.length) {
      throw new Error(`Requested page ${pageNum} is out of range (1–${leafPages.length}).`);
    }
  }

  // Keeping every page in original order needs no modification
  if (normalizedPages.length === leafPages.length) {
    return pdfBytes;
  }

  const keptLeaves = normalizedPages.map((pageNum) => leafPages[pageNum - 1]);
  const updatedObjects: Array<{ objNum: number; gen: number; body: string }> = [];

  const updatedRootPagesBody = replaceDictValues(
    rootPagesDict,
    [
      {
        key: 'Kids',
        newValue: `[ ${keptLeaves.map((leaf) => `${leaf.ref.objNum} ${leaf.ref.gen} R`).join(' ')} ]`,
      },
      {
        key: 'Count',
        newValue: String(keptLeaves.length),
      },
    ],
    [
      {
        key: 'Kids',
        newValue: `[ ${keptLeaves.map((leaf) => `${leaf.ref.objNum} ${leaf.ref.gen} R`).join(' ')} ]`,
      },
      {
        key: 'Count',
        newValue: String(keptLeaves.length),
      },
    ]
  );

  updatedObjects.push({
    objNum: rootPagesRef.objNum,
    gen: rootPagesRef.gen,
    body: updatedRootPagesBody,
  });

  const rootPagesRefValue = `${rootPagesRef.objNum} ${rootPagesRef.gen} R`;

  for (const leaf of keptLeaves) {
    if (leaf.parentRef && leaf.parentRef.objNum === rootPagesRef.objNum) {
      continue;
    }

    const injectInherited: Array<{ key: string; newValue: string }> = [];
    for (const key of INHERITABLE_KEYS) {
      const val = leaf.inherited[key];
      if (val) {
        injectInherited.push({ key, newValue: val });
      }
    }

    const updatedLeafBody = replaceDictValues(
      leaf.dictText,
      [{ key: 'Parent', newValue: rootPagesRefValue }],
      [{ key: 'Parent', newValue: rootPagesRefValue }, ...injectInherited]
    );

    updatedObjects.push({
      objNum: leaf.ref.objNum,
      gen: leaf.ref.gen,
      body: updatedLeafBody,
    });
  }

  updatedObjects.sort((a, b) => a.objNum - b.objNum);

  let patch = pdfBytes.length > 0 && pdfBytes[pdfBytes.length - 1] !== 0x0a ? '\n' : '';
  const recordedOffsets: Array<{ objNum: number; gen: number; offset: number }> = [];

  for (const obj of updatedObjects) {
    const absOffset = pdfBytes.length + patch.length;
    recordedOffsets.push({ objNum: obj.objNum, gen: obj.gen, offset: absOffset });
    patch += `${obj.objNum} ${obj.gen} obj\n${obj.body}\nendobj\n`;
  }

  const newXrefOffset = pdfBytes.length + patch.length;
  patch += 'xref\n';
  for (const rec of recordedOffsets) {
    const offStr = String(rec.offset).padStart(10, '0');
    const genStr = String(rec.gen).padStart(5, '0');
    patch += `${rec.objNum} 1\n${offStr} ${genStr} n \n`;
  }

  const cleanTrailerBase = stripTopLevelDictKeys(latestTrailerDict, new Set(['Prev', 'XRefStm']));
  const newTrailerDict = replaceDictValues(
    cleanTrailerBase,
    [{ key: 'Prev', newValue: String(lastXrefOffset) }],
    [{ key: 'Prev', newValue: String(lastXrefOffset) }]
  );

  patch += `trailer\n${newTrailerDict}\nstartxref\n${newXrefOffset}\n%%EOF\n`;

  const patchBytes = latin1ToBytes(patch);
  const out = new Uint8Array(pdfBytes.length + patchBytes.length);
  out.set(pdfBytes, 0);
  out.set(patchBytes, pdfBytes.length);
  return out;
}
