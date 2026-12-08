export type WorkbookSchemaId = 'annotation' | 'relecture';
export type FieldValue = string | number | null;
export type AnnotationValues = Record<string, FieldValue>;

export interface AnnotationFieldSpec {
  key: string;
  header: string;
  kind: 'integer' | 'choice' | 'text';
  options?: string[];
  min?: number;
  optionalColumn?: boolean;
  helpHeading?: string;
}

interface BaseWorkbookRow {
  /** 1-based Excel row index in the Notation sheet (starts at 2). */
  rowNumber: number;
  questionText: string;
  referenceAnswer: string;
  expectedElements: string;
  expectedBehavior: string;
  missingCorpusPart: string;
  context: string;
  questionId: string;
  /** Original annotation values loaded from the workbook, used to only patch modified cells. */
  initialValues: AnnotationValues;
  /** Current in-memory annotation values edited by the evaluator. */
  values: AnnotationValues;
}

export interface AnnotationRow extends BaseWorkbookRow {
  schemaId: 'annotation';
  llmAnswer: string;
  expectedElementsCount: number | null;
  role: string;
  pass2Evidence?: { citationMap: string; excerpts: string };
  disagreement?: { field: string; noteA: string; noteB: string; resolution: string; code: string };
}

export type ReviewSection = 'elements' | 'questions';

export interface ElementReviewRow extends BaseWorkbookRow {
  schemaId: 'relecture';
  volet: 'legacy' | 'elements';
  code: string;
  element: string;
  elementType: string;
  quote: string;
  quoteFound: string;
  document: string;
  documentStatus: string;
  publicationDate: string;
  applicationPeriod: string;
  targetYear: string;
  filePath: string;
  page: string;
  link: string;
  elementIndex: number;
  elementTotal: number | null;
}

export interface QuestionReviewRow extends BaseWorkbookRow {
  schemaId: 'relecture';
  volet: 'questions';
  caseType: string;
  selectionReasons: string[];
  anomaly: string;
}

export type ReferenceReviewRow = ElementReviewRow | QuestionReviewRow;
export type WorkbookRow = AnnotationRow | ReferenceReviewRow;

export interface WorkbookSchema {
  id: WorkbookSchemaId;
  annotationPass?: 2;
  volet?: ReviewSection;
  label: string;
  readOnlyHeaders: Readonly<Record<string, string>>;
  requiredHeaders: readonly string[];
  fields: readonly AnnotationFieldSpec[];
  lockReason: (row: WorkbookRow, field: string) => string | undefined;
  warnings: (row: WorkbookRow) => string[];
}

export interface CriterionGuideline {
  criterion: string;
  description: string;
}

export type GuidelineRow = [string, string];

export interface WorkbookGuidelines {
  title: string;
  intro: string;
  definitions: { headings: GuidelineRow; rows: GuidelineRow[] } | null;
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
  schema: WorkbookSchema;
  fileName: string;
  /** Original raw bytes (with openpyxl table rels normalized only when loading ExcelJS). */
  rawBuffer: ArrayBuffer;
  guidelines: WorkbookGuidelines;
  meta: WorkbookMeta;
  fieldSpecs: AnnotationFieldSpec[];
  rows: WorkbookRow[];
}
