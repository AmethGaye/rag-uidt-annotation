export type ExpectedElementLevel = 'critique' | 'secondaire' | null;

export interface ExpectedElementItem {
  text: string;
  level: ExpectedElementLevel;
  selected?: true;
}

/**
 * Parses the "Éléments attendus" cell into distinct list items and extracts
 * `[critique]` / `[secondaire]` severity tags when present.
 */
export function parseExpectedElements(raw: string): ExpectedElementItem[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const rawLines = trimmed.split(/\r?\n/);
  const segments: string[] = [];

  for (const line of rawLines) {
    const cleanLine = line.trim();
    if (!cleanLine) continue;

    // Handle cases where multiple `•` bullets appear on the same line
    if (cleanLine.includes('•') || cleanLine.includes('→')) {
      const parts = cleanLine
        .split(/\s*•\s+|\s+(?=→\s*\[(?:critique|secondaire)\])/i)
        .map((p) => p.replace(/^•\s*/, '').trim())
        .filter(Boolean);
      segments.push(...parts);
    } else {
      segments.push(cleanLine);
    }
  }

  return segments
    .map((segment): ExpectedElementItem | null => {
      const selected = /^→/.test(segment);
      const marker = selected ? { selected: true as const } : {};
      const withoutBullet = segment.replace(/^[\s•→\-*]+/, '').trim();
      if (!withoutBullet) return null;

      const tagMatch = withoutBullet.match(/^\[(critique|secondaire)\]\s*(.*)$/i);
      if (tagMatch) {
        const rawLevel = tagMatch[1]?.toLowerCase();
        const text = (tagMatch[2] ?? '').trim();
        if (!text) return null;
        return {
          ...marker,
          text,
          level: rawLevel === 'critique' ? 'critique' : 'secondaire',
        };
      }

      return {
        ...marker,
        text: withoutBullet,
        level: null,
      };
    })
    .filter((item): item is ExpectedElementItem => item !== null);
}
