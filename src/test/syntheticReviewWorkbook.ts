import ExcelJS from 'exceljs';
import { WORKBOOK_SCHEMAS } from '../lib/annotationSchema';

export async function createSyntheticReviewWorkbookBuffer({ includePass = true } = {}): Promise<ArrayBuffer> {
  const workbook = new ExcelJS.Workbook();
  const consignes = workbook.addWorksheet('Consignes');
  consignes.addTable({
    name: 'tblCriteres',
    ref: 'A1',
    columns: [{ name: 'Critère' }, { name: 'Description' }],
    rows: [['Citation exacte', 'Vérifier la formulation de la citation.']],
  });

  const notation = workbook.addWorksheet('Notation', { views: [{ state: 'frozen', ySplit: 1 }] });
  const headers = [
    'Texte de la question', 'Réponse de référence', 'Éléments attendus', 'Comportement attendu',
    'Élément à vérifier', "Type d'élément", 'Citation', 'Document', 'Fichier', 'Page', 'Lien',
    'Partie absente du corpus', 'Contexte', 'Citation exacte', 'Élément soutenu par la citation',
    'Applicable en 2026-2027', 'Critique ou secondaire correct', 'Comportement attendu correct',
    'Remarque', 'Code', 'Question',
  ];
  notation.addTable({
    name: 'tblNotation',
    ref: 'A1',
    columns: headers.map((name) => ({ name })),
    rows: Array.from({ length: 4 }, (_, index) => {
      const first = index % 2 === 0;
      const question = index < 2 ? 'T-001' : 'T-002';
      return [
        'Où déposer le dossier fictif ?', 'Au bureau de test.',
        first ? '→ [critique] Déposer au bureau\n• [secondaire] Présenter la carte'
          : '• [critique] Déposer au bureau\n→ [secondaire] Présenter la carte',
        'repondre, orienter',
        first ? 'Déposer au bureau' : 'Présenter la carte',
        first ? 'critique' : 'secondaire',
        'Le dépôt se fait au bureau de test.', 'Guide fictif', 'documents/test/guide.pdf', 3,
        index === 0 ? 'https://example.test/guide' : 'ftp://example.test/guide',
        '', 'Contexte fictif',
        null, null, null, null, first ? null : 'NA', null, question + '-e' + (first ? '1' : '2'), question,
      ];
    }),
  });

  for (let row = 2; row <= 5; row++) {
    for (const spec of WORKBOOK_SCHEMAS.relecture.fields) {
      const cell = notation.getRow(row).getCell(headers.indexOf(spec.header) + 1);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFF4CC' } };
      if (spec.kind === 'choice') {
        const options = spec.key === 'elementSoutenu' ? ['partiel', 'oui', 'non'] : spec.options;
        cell.dataValidation = { type: 'list', formulae: ['"' + options?.join(',') + '"'], allowBlank: true };
      }
    }
  }

  const meta = workbook.addWorksheet('meta', { state: 'hidden' });
  meta.addRow(['campagne', 'campagne-fictive']);
  if (includePass) meta.addRow(['passe', 'relecture']);
  meta.addRow(['evaluateur', 'T']);
  return await workbook.xlsx.writeBuffer() as ArrayBuffer;
}
