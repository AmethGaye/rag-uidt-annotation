import ExcelJS from 'exceljs';
import type { ReviewSection } from '../types/annotation';

const elementHeaders = [
  'Texte de la question', 'Réponse de référence', 'Éléments attendus', 'Comportement attendu',
  'Élément à vérifier', "Type d'élément", 'Citation', 'Citation retrouvée par le script',
  'Document', 'Fichier', 'Page', 'Lien', 'Partie absente du corpus', 'Contexte', 'Code', 'Question',
];
const questionHeaders = [
  'Question', 'Texte de la question', 'Type de cas', 'Motif de sélection', 'Anomalie signalée',
  'Comportement attendu', 'Éléments attendus', 'Réponse de référence', 'Partie absente du corpus', 'Contexte',
];
const expected = ['Choisir une date', 'Réserver une place', 'Conserver le ticket'];
const expectedText = expected.map((text, i) => '• [' + (i === 0 ? 'critique' : 'secondaire') + '] ' + text).join('\n');
const commonQuestion = 'Comment participer à l’atelier fictif ?';

type FixtureRow = (string | number | Date | null)[];

export async function createLightReview(
  volet: ReviewSection,
  { author = true, extraMeta = true, multipleReasons = false, includeDocumentMetadata = true } = {},
): Promise<ArrayBuffer> {
  let headers: string[];
  let rows: FixtureRow[];
  let validations: Record<string, string[]>;
  if (volet === 'elements') {
    const metadataHeaders = ['Statut du document', 'Date de publication', "Période d'application", 'Année visée'];
    const metadataRows: FixtureRow[] = [
      ['en_vigueur', new Date('2026-09-05T00:00:00Z'), '2026-2027', '2027-2028'],
      [null, '2026-10-04', null, null],
      ['  ', null, '', '  '],
      [null, '2024-09', 'depuis 2024-2025', 2026],
    ];
    headers = [...elementHeaders, ...(includeDocumentMetadata ? metadataHeaders : []),
      'Élément soutenu par la citation', 'Applicable en 2026-2027',
      ...(author ? ['Citation exacte'] : []), 'Remarque'];
    validations = {
      'Élément soutenu par la citation': ['partiel', 'non', 'oui'],
      'Applicable en 2026-2027': ['NA', 'non', 'oui'],
      'Citation exacte': ['non', 'oui'],
    };
    // Deux questions entrelacées. Seul l’élément 2 de T-002 fait partie de l’échantillon.
    const sample = [['T-001', 1], ['T-002', 2], ['T-001', 2], ['T-001', 3]] as const;
    rows = sample.map(([question, position], index) => {
      const automatic = index !== 2;
      return [
        commonQuestion, 'Le ticket confirme la réservation.', expectedText, 'repondre',
        expected[position - 1]!, position === 1 ? 'critique' : 'secondaire',
        'La salle des inventions garde les tickets.', automatic ? 'oui' : 'non',
        index === 3 ? null : 'Guide inventé', 'fictif/guide.pdf', 2, 'https://example.test/atelier', '', 'Contexte inventé.',
        question + '-e' + position, question, ...(includeDocumentMetadata ? metadataRows[index]! : []),
        null, null, ...(author ? [automatic ? 'oui' : null] : []), null,
      ];
    });
  } else {
    headers = [...questionHeaders, 'Comportement attendu correct', 'Statuts critique ou secondaire corrects',
      'Correction proposée', 'Remarque'];
    validations = {
      'Comportement attendu correct': ['non', 'oui'],
      'Statuts critique ou secondaire corrects': ['non', 'oui'],
    };
    rows = ['signalée par le script', 'petite catégorie', 'échantillon'].map((reason, index) => [
      'T-0' + (17 + index), ['Qui réserve la salle ?', 'Où récupérer le ticket ?', 'Quand finit l’atelier ?'][index]!,
      'Atelier fictif', multipleReasons && index === 0 ? reason + ' ; échantillon' : reason,
      index === 0 ? 'Le guide mentionne deux salles.' : '', 'orienter', expectedText,
      'Consulter le guide fictif.', '', 'Extrait de test.', null, null, null, null,
    ]);
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Notation', { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.addTable({ name: 'tblNotation', ref: 'A1', columns: headers.map((name) => ({ name })), rows });
  for (const [index, header] of headers.entries()) {
    for (let n = 2; n <= rows.length + 1; n++) {
      const cell = sheet.getRow(n).getCell(index + 1);
      cell.font = { name: 'Calibri', color: { argb: 'FF003355' } };
      const options = validations[header];
      if (options) cell.dataValidation = { type: 'list', formulae: ['"' + options.join(',') + '"'], allowBlank: true };
    }
  }
  const meta = workbook.addWorksheet('meta', { state: 'hidden' });
  meta.addRows([['passe', 'relecture'], ['volet', volet]]);
  if (extraMeta) {
    meta.addRows([['campagne', 'atelier'], ['evaluateur', author ? 'A' : 'B'], ['graine', 0],
      ['jeu_sha256', 'ab'.repeat(32)], ['nb_lignes', rows.length]]);
  }
  return await workbook.xlsx.writeBuffer() as ArrayBuffer;
}
