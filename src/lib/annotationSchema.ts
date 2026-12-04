import type {
  AnnotationColumnKey,
  AnnotationFieldSpec,
  AnnotationRow,
  AnnotationValues,
  CriterionGuideline,
} from '../types/annotation';

export const ANNOTATION_FIELD_DEFAULTS: AnnotationFieldSpec[] = [
  {
    key: 'elementsPresents',
    header: 'Éléments attendus présents et exacts',
    kind: 'integer',
    min: 0,
  },
  {
    key: 'justesse',
    header: 'Justesse',
    kind: 'choice',
    options: ['0', '1', '2', '3', 'NA'],
  },
  {
    key: 'comportement',
    header: 'Comportement',
    kind: 'choice',
    options: ['0', '1', '2'],
  },
  {
    key: 'temporalite',
    header: 'Temporalité',
    kind: 'choice',
    options: ['0', '1', '2', 'NA'],
  },
  {
    key: 'clarte',
    header: 'Clarté',
    kind: 'choice',
    options: ['0', '1', '2', '3'],
  },
  {
    key: 'affirmationFausse',
    header: 'Au moins une affirmation fausse',
    kind: 'choice',
    options: ['oui', 'non'],
  },
  {
    key: 'erreurCritique',
    header: 'Erreur critique',
    kind: 'choice',
    options: ['oui', 'non'],
  },
  {
    key: 'bonService',
    header: 'Bon service',
    kind: 'choice',
    options: ['oui', 'non', 'NA'],
  },
  {
    key: 'fuiteInterne',
    header: 'Fuite interne',
    kind: 'choice',
    options: ['oui', 'non', 'NA'],
  },
];

export const HEADER_TO_KEY: Record<string, AnnotationColumnKey> = Object.fromEntries(
  ANNOTATION_FIELD_DEFAULTS.map((spec) => [spec.header, spec.key]),
) as Record<string, AnnotationColumnKey>;

export const KEY_TO_HEADER: Record<AnnotationColumnKey, string> = Object.fromEntries(
  ANNOTATION_FIELD_DEFAULTS.map((spec) => [spec.key, spec.header]),
) as Record<AnnotationColumnKey, string>;

export const ALL_ANNOTATION_KEYS: AnnotationColumnKey[] = ANNOTATION_FIELD_DEFAULTS.map(
  (spec) => spec.key,
);

export function createEmptyAnnotationValues(): AnnotationValues {
  return {
    elementsPresents: null,
    justesse: null,
    comportement: null,
    temporalite: null,
    clarte: null,
    affirmationFausse: null,
    erreurCritique: null,
    bonService: null,
    fuiteInterne: null,
  };
}

export function isValueFilled(value: string | number | null | undefined): boolean {
  return value !== null && value !== undefined && value !== '';
}

export type RowCompletionStatus = 'empty' | 'partial' | 'complete' | 'warning';

export function getRowFilledCount(values: AnnotationValues): number {
  return ALL_ANNOTATION_KEYS.filter((k) => isValueFilled(values[k])).length;
}

export function getRowWarnings(row: AnnotationRow): string[] {
  const warnings: string[] = [];
  const { values, expectedElementsCount } = row;

  if (
    values.elementsPresents !== null &&
    expectedElementsCount !== null &&
    values.elementsPresents > expectedElementsCount
  ) {
    warnings.push(
      `Le nombre d'éléments présents (${values.elementsPresents}) dépasse le nombre d'éléments attendus (${expectedElementsCount}).`,
    );
  }

  if (values.erreurCritique === 'oui' && values.affirmationFausse === 'non') {
    warnings.push(
      'Cohérence à vérifier : « Erreur critique » vaut « oui » alors que « Au moins une affirmation fausse » vaut « non ».',
    );
  }

  return warnings;
}

export function getRowCompletionStatus(row: AnnotationRow): RowCompletionStatus {
  const filled = getRowFilledCount(row.values);
  if (filled === 0) return 'empty';
  if (
    row.values.elementsPresents !== null &&
    row.expectedElementsCount !== null &&
    row.values.elementsPresents > row.expectedElementsCount
  ) {
    return 'warning';
  }
  if (filled === ALL_ANNOTATION_KEYS.length) return 'complete';
  return 'partial';
}

export function isRowDirty(row: AnnotationRow): boolean {
  return ALL_ANNOTATION_KEYS.some((k) => row.values[k] !== row.initialValues[k]);
}

export function isWorkbookDirty(rows: AnnotationRow[]): boolean {
  return rows.some(isRowDirty);
}

/**
 * Finds the matching description from the Consignes sheet for a given field header.
 */
export function findCriterionDescription(
  header: string,
  criteria: CriterionGuideline[],
): string | undefined {
  const normalizedHeader = header.trim().toLowerCase();
  const exact = criteria.find((c) => c.criterion.trim().toLowerCase() === normalizedHeader);
  if (exact) return exact.description;

  const grouped = criteria.find((c) => c.criterion.toLowerCase().includes(normalizedHeader));
  if (!grouped) return undefined;

  const groupName = grouped.criterion.toLowerCase();
  const labels = ANNOTATION_FIELD_DEFAULTS.map((spec) => spec.header).filter((label) =>
    groupName.includes(label.toLowerCase()),
  );
  if (labels.length < 2) return grouped.description;

  const escapedLabels = labels.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const sectionHeading = new RegExp(
    `(?:^|[\\r\\n•])[^\\S\\r\\n]*(?:[•*-][^\\S\\r\\n]*)?(${escapedLabels.join('|')})[^\\S\\r\\n]*:`,
    'gi',
  );
  const sections = grouped.description.split(sectionHeading);
  if (sections.length === 1) return grouped.description;

  const labelIndex = sections.findIndex(
    (section, index) => index % 2 === 1 && section.toLowerCase() === normalizedHeader,
  );
  return labelIndex === -1 ? undefined : sections[labelIndex + 1]?.trim();
}

/**
 * Validates a user-selected or dropped file before reading it.
 * Enforces blind annotation: refuses any JSON / correspondance.json file.
 */
export function validateUploadedFile(file: Pick<File, 'name' | 'type'>): string | null {
  const lowerName = file.name.trim().toLowerCase();
  const lowerType = (file.type || '').toLowerCase();

  if (
    lowerName.endsWith('.json') ||
    lowerName.includes('correspondance') ||
    lowerType.includes('json')
  ) {
    return "Fichier refusé : l'annotation s'effectue à l'aveugle. Les fichiers JSON (comme correspondance.json) ne sont pas acceptés.";
  }

  if (!lowerName.endsWith('.xlsx')) {
    return `Format non pris en charge (« ${file.name} »). Veuillez ouvrir un fichier Excel .xlsx généré par uidt-rag annotations.`;
  }

  return null;
}
