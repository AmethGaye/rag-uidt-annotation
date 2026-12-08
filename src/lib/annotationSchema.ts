import type {
  AnnotationFieldSpec,
  CriterionGuideline,
  WorkbookRow,
  WorkbookSchema,
  WorkbookSchemaId,
  ReviewSection,
} from '../types/annotation';

export const ANNOTATION_FIELD_DEFAULTS: AnnotationFieldSpec[] = [
  {
    key: 'comportement',
    header: 'Comportement',
    kind: 'choice',
    options: ['0', '1', '2'],
  },
  {
    key: 'elementsPresents',
    header: 'Éléments attendus présents et exacts',
    kind: 'integer',
    min: 0,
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
    key: 'justesse',
    header: 'Justesse',
    kind: 'choice',
    options: ['0', '1', '2', '3', 'NA'],
  },
  {
    key: 'temporalite',
    header: 'Temporalité',
    kind: 'choice',
    options: ['0', '1', '2', 'NA'],
  },
  {
    key: 'bonService',
    header: 'Bon service',
    kind: 'choice',
    options: ['oui', 'non', 'NA'],
  },
  {
    key: 'clarte',
    header: 'Clarté',
    kind: 'choice',
    options: ['0', '1', '2', '3'],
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

const citationField: AnnotationFieldSpec = { key: 'citationExacte', header: 'Citation exacte', kind: 'choice', options: ['oui', 'non', 'NA'] };
const supportField: AnnotationFieldSpec = { key: 'elementSoutenu', header: 'Élément soutenu par la citation', kind: 'choice', options: ['oui', 'partiel', 'non'] };
const applicableField: AnnotationFieldSpec = { key: 'applicable', header: 'Applicable en 2026-2027', kind: 'choice', options: ['oui', 'non', 'NA'] };
const behaviorField: AnnotationFieldSpec = { key: 'comportementCorrect', header: 'Comportement attendu correct', kind: 'choice', options: ['oui', 'non', 'NA'] };
const remarkField: AnnotationFieldSpec = { key: 'remarque', header: 'Remarque', kind: 'text' };

const REVIEW_FIELDS: AnnotationFieldSpec[] = [
  citationField, supportField, applicableField,
  { key: 'typeCorrect', header: 'Critique ou secondaire correct', kind: 'choice', options: ['oui', 'non'] },
  behaviorField, remarkField,
];

const SOURCE_HEADERS = {
  ...COMMON_HEADERS,
  code: 'Code',
  element: 'Élément à vérifier',
  elementType: "Type d'élément",
  quote: 'Citation',
  document: 'Document',
  filePath: 'Fichier',
  page: 'Page',
  link: 'Lien',
};
const ELEMENT_HEADERS = { ...SOURCE_HEADERS, quoteFound: 'Citation retrouvée par le script' };
const QUESTION_HEADERS = {
  ...COMMON_HEADERS,
  caseType: 'Type de cas',
  selectionReasons: 'Motif de sélection',
  anomaly: 'Anomalie signalée',
};

function reviewWarnings(row: WorkbookRow): string[] {
  const needsReason = rowSchema(row).fields.some(({ key, kind }) =>
    kind === 'choice' && (row.values[key] === 'non' || row.values[key] === 'partiel') && !getFieldLockReason(row, key));
  if (!needsReason) return [];
  if (row.schemaId === 'relecture' && row.volet === 'questions') {
    return String(row.values.correction ?? '').trim() ? [] : ['Indiquez la correction attendue'];
  }
  return String(row.values.remarque ?? '').trim() ? [] : ['Écrivez la raison en une phrase dans Remarque'];
}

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
    readOnlyHeaders: SOURCE_HEADERS,
    requiredHeaders: [COMMON_HEADERS.questionText, 'Élément à vérifier', 'Citation', 'Question'],
    fields: REVIEW_FIELDS,
    lockReason: (row, key) => row.schemaId === 'relecture' && row.volet === 'legacy' && row.elementIndex > 1 && key === 'comportementCorrect'
      ? 'Jugé sur la première ligne de la question'
      : undefined,
    warnings: reviewWarnings,
  },
};

const disagreementHeaders = {
  questionText: COMMON_HEADERS.questionText, llmAnswer: 'Réponse notée',
  field: 'Champ', noteA: 'Note de A', noteB: 'Note de B', resolution: 'Résolution',
};

export const DISAGREEMENTS: WorkbookSchema = {
  ...WORKBOOK_SCHEMAS.annotation,
  label: 'Désaccords',
  readOnlyHeaders: { ...COMMON_HEADERS, ...disagreementHeaders, code: 'Code', role: 'Rôle' },
  requiredHeaders: [...Object.values(disagreementHeaders), 'Valeur retenue', 'Commentaire'],
  fields: [
    { key: 'retained', header: 'Valeur retenue', kind: 'choice', options: ['0', '1', '2', '3', 'NA', 'oui', 'non'] },
    { key: 'comment', header: 'Commentaire', kind: 'text' },
  ],
};

export const NA_REVISION: WorkbookSchema = {
  ...WORKBOOK_SCHEMAS.annotation,
  label: 'Révision des justesses NA',
  readOnlyHeaders: { ...WORKBOOK_SCHEMAS.annotation.readOnlyHeaders, previousScore: 'Justesse actuelle (A)', previousCount: 'Éléments présents actuels (A)', previousTime: 'Temporalité actuelle (A)' },
  requiredHeaders: [...WORKBOOK_SCHEMAS.annotation.requiredHeaders, 'Justesse retenue', 'Éléments présents retenus', 'Temporalité retenue', 'Commentaire'],
  fields: [
    { key: 'retainedScore', header: 'Justesse retenue', kind: 'choice', options: ['0','1','2','3','NA'] },
    { key: 'elementsPresents', header: 'Éléments présents retenus', kind: 'integer', min: 0 },
    { key: 'retainedTime', header: 'Temporalité retenue', kind: 'choice', options: ['0','1','2','NA'] },
    { key: 'comment', header: 'Commentaire', kind: 'text' },
  ],
};

const PASS2_HEADERS = {
  questionText: COMMON_HEADERS.questionText,
  llmAnswer: 'Réponse (avec ses marques)',
  citationMap: 'Marques → extraits',
  excerpts: 'Extraits envoyés au modèle',
};

const PASS2_FIELDS = ([
  ['affirmationsAppuyees', 'Affirmations appuyées', 'Affirmations appuyées / non étayées / fausses'],
  ['affirmationsNonEtayees', 'Affirmations non étayées', 'Affirmations appuyées / non étayées / fausses'],
  ['affirmationsFausses', 'Affirmations fausses', 'Affirmations appuyées / non étayées / fausses'],
  ['affirmationsCitees', 'Affirmations portant une citation valide'],
  ['citationsAppuient', 'Citations qui appuient', "Citations qui appuient / qui n'appuient pas"],
  ['citationsNAppuientPas', "Citations qui n'appuient pas", "Citations qui appuient / qui n'appuient pas"],
] as const).map(([key, header, helpHeading]): AnnotationFieldSpec => ({
  key, header, helpHeading, kind: 'integer', min: 0,
}));

export const ANNOTATION_PASS_2: WorkbookSchema = {
  ...WORKBOOK_SCHEMAS.annotation,
  annotationPass: 2,
  readOnlyHeaders: { ...PASS2_HEADERS, questionId: COMMON_HEADERS.questionId, role: 'Rôle' },
  requiredHeaders: [...Object.values(PASS2_HEADERS), ...PASS2_FIELDS.map(({ header }) => header)],
  fields: PASS2_FIELDS,
};

export const REVIEW_SECTIONS: Record<ReviewSection, WorkbookSchema> = {
  elements: {
    ...WORKBOOK_SCHEMAS.relecture,
    volet: 'elements',
    readOnlyHeaders: {
      ...ELEMENT_HEADERS,
      documentStatus: 'Statut du document',
      publicationDate: 'Date de publication',
      applicationPeriod: "Période d'application",
      targetYear: 'Année visée',
    },
    requiredHeaders: Object.values(ELEMENT_HEADERS),
    fields: [supportField, applicableField, { ...citationField, options: ['oui', 'non'], optionalColumn: true }, remarkField],
    lockReason: (row, key) => row.schemaId === 'relecture' && row.volet === 'elements' &&
      key === 'citationExacte' && key in row.initialValues && row.quoteFound === 'oui' ? 'Vérifiée automatiquement' : undefined,
  },
  questions: {
    ...WORKBOOK_SCHEMAS.relecture,
    volet: 'questions',
    readOnlyHeaders: QUESTION_HEADERS,
    requiredHeaders: Object.values(QUESTION_HEADERS),
    fields: [
      { ...behaviorField, options: ['oui', 'non'] },
      { key: 'statutsCorrects', header: 'Statuts critique ou secondaire corrects', kind: 'choice', options: ['oui', 'non'] },
      { key: 'correction', header: 'Correction proposée', kind: 'text' },
      remarkField,
    ],
    lockReason: () => undefined,
  },
};

function rowSchema(row: WorkbookRow): WorkbookSchema {
  if (row.schemaId === 'annotation' && 'retainedScore' in row.initialValues) return NA_REVISION;
  if (row.schemaId === 'annotation' && row.disagreement) return DISAGREEMENTS;
  if (row.schemaId === 'annotation' && row.pass2Evidence) return ANNOTATION_PASS_2;
  return row.schemaId === 'relecture' && row.volet !== 'legacy'
    ? REVIEW_SECTIONS[row.volet] : WORKBOOK_SCHEMAS[row.schemaId];
}

export function getFieldLockReason(row: WorkbookRow, key: string): string | undefined {
  return rowSchema(row).lockReason(row, key);
}

export function clearRowValues(row: WorkbookRow) {
  return Object.fromEntries(Object.keys(row.initialValues).map((key) => [
    key, getFieldLockReason(row, key) ? row.values[key] ?? null : null,
  ]));
}

export function isValueFilled(value: string | number | null | undefined): boolean {
  return value !== null && value !== undefined && value !== '';
}

export type RowCompletionStatus = 'empty' | 'partial' | 'complete' | 'warning';

function countedFields(row: WorkbookRow) {
  const schema = rowSchema(row);
  return schema.fields.filter(({ kind, key }) => (kind !== 'text' || schema === NA_REVISION) && key in row.initialValues &&
    (!schema.volet || !schema.lockReason(row, key)));
}

export function getRequiredFieldCount(row: WorkbookRow): number {
  return countedFields(row).length;
}

export function getRowFilledCount(row: WorkbookRow): number {
  return countedFields(row).filter(({ key }) => isValueFilled(row.values[key]) ||
    (row.schemaId === 'relecture' && row.volet === 'legacy' && Boolean(getFieldLockReason(row, key))),
  ).length;
}

export function getRowWarnings(row: WorkbookRow): string[] {
  return rowSchema(row).warnings(row);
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
  return Object.keys(row.initialValues).some(
    (key) => row.values[key] !== row.initialValues[key],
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
  const labels = [...new Set([...ANNOTATION_FIELD_DEFAULTS, ...REVIEW_FIELDS, ...REVIEW_SECTIONS.questions.fields].map((spec) => spec.header))].filter((label) =>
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
