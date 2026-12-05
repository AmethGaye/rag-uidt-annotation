import type {
  AnnotationFieldSpec,
  AnnotationValues,
  CriterionGuideline,
  WorkbookRow,
  WorkbookSchema,
  WorkbookSchemaId,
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

const COMMON_HEADERS = {
  questionText: 'Texte de la question',
  referenceAnswer: 'Réponse de référence',
  expectedElements: 'Éléments attendus',
  expectedBehavior: 'Comportement attendu',
  missingCorpusPart: 'Partie absente du corpus',
  context: 'Contexte',
  questionId: 'Question',
};

const REVIEW_FIELDS: AnnotationFieldSpec[] = [
  { key: 'citationExacte', header: 'Citation exacte', kind: 'choice', options: ['oui', 'non', 'NA'] },
  { key: 'elementSoutenu', header: 'Élément soutenu par la citation', kind: 'choice', options: ['oui', 'partiel', 'non'] },
  { key: 'applicable', header: 'Applicable en 2026-2027', kind: 'choice', options: ['oui', 'non', 'NA'] },
  { key: 'typeCorrect', header: 'Critique ou secondaire correct', kind: 'choice', options: ['oui', 'non'] },
  { key: 'comportementCorrect', header: 'Comportement attendu correct', kind: 'choice', options: ['oui', 'non', 'NA'] },
  { key: 'remarque', header: 'Remarque', kind: 'text' },
];

function exceedsExpectedCount(row: WorkbookRow): boolean {
  return row.schemaId === 'annotation' &&
    typeof row.values.elementsPresents === 'number' &&
    row.expectedElementsCount !== null &&
    row.values.elementsPresents > row.expectedElementsCount;
}

function annotationWarnings(row: WorkbookRow): string[] {
  const warnings: string[] = [];
  if (row.schemaId !== 'annotation') return warnings;
  if (exceedsExpectedCount(row)) {
    warnings.push(
      `Le nombre d'éléments présents (${row.values.elementsPresents}) dépasse le nombre d'éléments attendus (${row.expectedElementsCount}).`,
    );
  }
  if (row.values.erreurCritique === 'oui' && row.values.affirmationFausse === 'non') {
    warnings.push(
      'Cohérence à vérifier : « Erreur critique » vaut « oui » alors que « Au moins une affirmation fausse » vaut « non ».',
    );
  }
  return warnings;
}

export const WORKBOOK_SCHEMAS: Record<WorkbookSchemaId, WorkbookSchema> = {
  annotation: {
    id: 'annotation',
    label: 'Annotation des réponses',
    layout: 'comparison',
    readOnlyHeaders: {
      ...COMMON_HEADERS,
      llmAnswer: 'Réponse à noter (venant du LLM)',
      expectedElementsCount: "Nombre d'éléments attendus",
      role: 'Rôle',
    },
    requiredHeaders: [COMMON_HEADERS.questionText, 'Réponse à noter (venant du LLM)'],
    fields: ANNOTATION_FIELD_DEFAULTS,
    lockReason: (row, key) => row.schemaId === 'annotation' &&
      key === 'fuiteInterne' && row.initialValues[key] === 'NA' &&
      row.role.trim().toLowerCase() !== 'visiteur'
      ? 'Valeur NA préremplie dans le classeur'
      : undefined,
    warnings: annotationWarnings,
  },
  relecture: {
    id: 'relecture',
    label: 'Relecture des références',
    layout: 'reference-review',
    readOnlyHeaders: {
      ...COMMON_HEADERS,
      code: 'Code',
      element: 'Élément à vérifier',
      elementType: "Type d'élément",
      quote: 'Citation',
      document: 'Document',
      filePath: 'Fichier',
      page: 'Page',
      link: 'Lien',
    },
    requiredHeaders: [COMMON_HEADERS.questionText, 'Élément à vérifier', 'Citation', 'Question'],
    fields: REVIEW_FIELDS,
    lockReason: (row, key) => row.schemaId === 'relecture' && row.elementIndex > 1 && key === 'comportementCorrect'
      ? 'Jugé sur la première ligne de la question'
      : undefined,
    warnings: (row) => {
      const needsReason = REVIEW_FIELDS.some(({ key, kind }) =>
        kind === 'choice' && !getFieldLockReason(row, key) &&
        (row.values[key] === 'non' || row.values[key] === 'partiel'),
      );
      return needsReason && !String(row.values.remarque ?? '').trim()
        ? ['Écrivez la raison en une phrase dans Remarque']
        : [];
    },
  },
};

export function createEmptyAnnotationValues(schema: WorkbookSchema): AnnotationValues {
  return Object.fromEntries(schema.fields.map(({ key }) => [key, null]));
}

export function getFieldLockReason(row: WorkbookRow, key: string): string | undefined {
  return WORKBOOK_SCHEMAS[row.schemaId].lockReason(row, key);
}

export function clearRowValues(row: WorkbookRow): AnnotationValues {
  const schema = WORKBOOK_SCHEMAS[row.schemaId];
  return Object.fromEntries(schema.fields.map(({ key }) => [
    key, schema.lockReason(row, key) ? row.values[key] ?? null : null,
  ]));
}

export function isValueFilled(value: string | number | null | undefined): boolean {
  return value !== null && value !== undefined && value !== '';
}

export type RowCompletionStatus = 'empty' | 'partial' | 'complete' | 'warning';

export function getRequiredFieldCount(row: WorkbookRow): number {
  return WORKBOOK_SCHEMAS[row.schemaId].fields.filter(({ kind }) => kind !== 'text').length;
}

export function getRowFilledCount(row: WorkbookRow): number {
  return WORKBOOK_SCHEMAS[row.schemaId].fields.filter(({ key, kind }) =>
    kind !== 'text' && (isValueFilled(row.values[key]) ||
      (row.schemaId === 'relecture' && Boolean(getFieldLockReason(row, key)))),
  ).length;
}

export function getRowWarnings(row: WorkbookRow): string[] {
  return WORKBOOK_SCHEMAS[row.schemaId].warnings(row);
}

export function getRowCompletionStatus(row: WorkbookRow): RowCompletionStatus {
  if (row.schemaId === 'annotation' ? exceedsExpectedCount(row) : getRowWarnings(row).length > 0) {
    return 'warning';
  }
  const filled = getRowFilledCount(row);
  if (filled === 0) return 'empty';
  return filled === getRequiredFieldCount(row) ? 'complete' : 'partial';
}

export function isRowDirty(row: WorkbookRow): boolean {
  return WORKBOOK_SCHEMAS[row.schemaId].fields.some(
    ({ key }) => row.values[key] !== row.initialValues[key],
  );
}

export function isWorkbookDirty(rows: WorkbookRow[]): boolean {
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
  const labels = [...ANNOTATION_FIELD_DEFAULTS, ...REVIEW_FIELDS].map((spec) => spec.header).filter((label) =>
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
    return `Format non pris en charge (« ${file.name} »). Veuillez ouvrir un fichier Excel .xlsx d’annotation ou de relecture UIDT RAG.`;
  }

  return null;
}
