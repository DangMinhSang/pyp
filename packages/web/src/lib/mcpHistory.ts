export interface McpAuditEdit {
  version: 1;
  id: string;
  timestamp: string;
  language: string;
  section: string;
  path: string;
  before: { content: string; sha256: string };
  after: { content: string; sha256: string };
}

export interface McpAuditHistory {
  entries: McpAuditEdit[];
  truncated: boolean;
}

export interface McpDiffChunk {
  text: string;
  changed: boolean;
}

const MAX_DIFF_CELLS = 250_000;

function chunks(lines: string[], changed: Uint8Array): McpDiffChunk[] {
  const result: McpDiffChunk[] = [];
  let start = 0;
  for (let end = 1; end <= lines.length; end++) {
    if (changed[start] === changed[end]) continue;
    result.push({ text: lines.slice(start, end).join(''), changed: Boolean(changed[start]) });
    start = end;
  }
  return result;
}

export function diffMcpSnapshots(before: string, after: string) {
  const beforeLines = before.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+/g) ?? [];
  const afterLines = after.match(/[^\r\n]*(?:\r\n|\r|\n)|[^\r\n]+/g) ?? [];
  const beforeChanged = new Uint8Array(beforeLines.length);
  const afterChanged = new Uint8Array(afterLines.length);
  let start = 0;
  let beforeEnd = beforeLines.length;
  let afterEnd = afterLines.length;
  while (start < Math.min(beforeEnd, afterEnd) && beforeLines[start] === afterLines[start]) start++;
  while (beforeEnd > start && afterEnd > start && beforeLines[beforeEnd - 1] === afterLines[afterEnd - 1]) {
    beforeEnd--;
    afterEnd--;
  }
  beforeChanged.fill(1, start, beforeEnd);
  afterChanged.fill(1, start, afterEnd);
  const rows = beforeEnd - start + 1;
  const cols = afterEnd - start + 1;
  if (rows > 1 && cols > 1 && rows * cols <= MAX_DIFF_CELLS) {
    const lengths = new Uint32Array(rows * cols);
    for (let row = rows - 2; row >= 0; row--) {
      for (let col = cols - 2; col >= 0; col--) {
        const index = row * cols + col;
        lengths[index] = beforeLines[start + row] === afterLines[start + col]
          ? 1 + lengths[index + cols + 1]
          : Math.max(lengths[index + 1], lengths[index + cols]);
      }
    }
    let row = 0;
    let col = 0;
    while (row < rows - 1 && col < cols - 1) {
      const index = row * cols + col;
      if (beforeLines[start + row] === afterLines[start + col]) {
        beforeChanged[start + row++] = 0;
        afterChanged[start + col++] = 0;
      } else if (lengths[index + cols] >= lengths[index + 1]) {
        row++;
      } else {
        col++;
      }
    }
  }
  return { before: chunks(beforeLines, beforeChanged), after: chunks(afterLines, afterChanged) };
}
