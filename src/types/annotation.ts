export type AnnotationColumnKey =
  | 'elementsPresents'
  | 'justesse'
  | 'comportement'
  | 'temporalite'
  | 'clarte'
  | 'affirmationFausse'
  | 'erreurCritique'
  | 'bonService'
  | 'fuiteInterne';

export type AnnotationValues = {
  elementsPresents: number | null;
  justesse: string | null;
  comportement: string | null;
  temporalite: string | null;
  clarte: string | null;
  affirmationFausse: string | null;
  erreurCritique: string | null;
  bonService: string | null;
  fuiteInterne: string | null;
};

export interface AnnotationFieldSpec {
  key: AnnotationColumnKey;
  header: string;
  kind: 'integer' | 'choice';
  options?: string[];
  min?: number;
}

export interface AnnotationRow {
  /** 1-based Excel row index in the Notation sheet (starts at 2). */
  rowNumber: number;
  questionText: string;
  referenceAnswer: string;
  expectedElements: string;
  expectedBehavior: string;
  llmAnswer: string;
  missingCorpusPart: string;
  context: string;
  expectedElementsCount: number | null;
  questionId: string;
  role: string;
  /** Original annotation values loaded from the workbook, used to only patch modified cells. */
  initialValues: AnnotationValues;
  /** Current in-memory annotation values edited by the evaluator. */
  values: AnnotationValues;
}

export interface CriterionGuideline {
  criterion: string;
  description: string;
}

export interface WorkbookGuidelines {
  title: string;
  intro: string;
  criteria: CriterionGuideline[];
}

export interface WorkbookMeta {
  campagne?: string;
  passe?: string;
  evaluateur?: string;
  calibration?: string;
  [key: string]: string | undefined;
}

export interface LoadedWorkbook {
  fileName: string;
  /** Original raw bytes (with openpyxl table rels normalized only when loading ExcelJS). */
  rawBuffer: ArrayBuffer;
  guidelines: WorkbookGuidelines;
  meta: WorkbookMeta;
  fieldSpecs: AnnotationFieldSpec[];
  rows: AnnotationRow[];
}
