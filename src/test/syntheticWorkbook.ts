import ExcelJS from 'exceljs';
import JSZip from 'jszip';

export interface CreateSyntheticWorkbookOptions {
  /** Simulates openpyxl's leading-slash table relationship targets (`/xl/tables/...`). */
  openpyxlTableTargets?: boolean;
  /** Pre-fill Fuite interne with NA on row 2 (like non-visiteur roles). */
  prefillFuiteInterne?: boolean;
  includeDefinitions?: boolean;
}

/**
 * Generates an entirely fictional, in-memory .xlsx workbook matching the
 * uidt-rag annotations schema for automated tests.
 */
export async function createSyntheticWorkbookBuffer(
  options: CreateSyntheticWorkbookOptions = {},
): Promise<ArrayBuffer> {
  const { openpyxlTableTargets = true, prefillFuiteInterne = true, includeDefinitions = false } = options;

  const wb = new ExcelJS.Workbook();

  // 1. Sheet: Consignes
  const consignes = wb.addWorksheet('Consignes', {
    views: [{ showGridLines: false }],
  });
  consignes.getColumn(1).width = 34.6;
  consignes.getColumn(2).width = 100;
  consignes.getCell('A2').value = 'Passe fictive :';
  consignes.mergeCells('A3:B3');
  consignes.getCell('A3').value =
    'Consigne fictive de test : évaluer chaque réponse selon le barème factice.';

  if (includeDefinitions) {
    consignes.addTable({
      name: 'tblDefinitions',
      ref: 'A5',
      columns: [{ name: 'Définitions communes (à décider avant de noter)' }, { name: 'Définition' }],
      rows: [
        ['Abstention', 'La réponse ne donne aucune information.'],
        ['Ordre de lecture', 'Lire la réponse puis la comparer à la référence.'],
      ],
    });
  }

  consignes.addTable({
    name: 'tblCriteres',
    ref: includeDefinitions ? 'A9' : 'A5',
    headerRow: true,
    totalsRow: false,
    columns: [{ name: 'Critère' }, { name: 'Description' }],
    rows: [
      ['Justesse', 'Barème fictif de justesse (0 à 3 ou NA).'],
      ['Comportement', 'Barème fictif de comportement (0 à 2).'],
      ['Temporalité', 'Barème fictif de temporalité (0 à 2 ou NA).'],
      [
        'Éléments attendus présents et exacts',
        'Nombre entier entre 0 et le total attendu.',
      ],
      ['Clarté', 'Barème fictif de clarté (0 à 3).'],
      ['Au moins une affirmation fausse', 'oui ou non.'],
      [
        'Erreur critique / Bon service / Fuite interne',
        '• Erreur critique : oui si une erreur touche un élément critique.\n' +
          '• Bon service : oui si le service compétent est indiqué. ' +
          '• Fuite interne : oui si un élément interne est divulgué à un visiteur.',
      ],
    ],
  });

  // 2. Sheet: Notation
  const notation = wb.addWorksheet('Notation', {
    views: [{ state: 'frozen', xSplit: 1, ySplit: 1, topLeftCell: 'B2' }],
  });

  const headers = [
    'Texte de la question',
    'Réponse de référence',
    'Éléments attendus',
    'Comportement attendu',
    'Réponse à noter (venant du LLM)',
    'Partie absente du corpus',
    'Contexte',
    "Nombre d'éléments attendus",
    'Éléments attendus présents et exacts',
    'Justesse',
    'Comportement',
    'Temporalité',
    'Clarté',
    'Au moins une affirmation fausse',
    'Erreur critique',
    'Bon service',
    'Fuite interne',
    'Code',
    'Question',
    'Rôle',
  ];

  const colWidths = [
    34.8, 54.1, 66.9, 17.8, 71.8, 20.2, 17.4, 25, 20, 10.8, 16.9, 14, 8.7, 19.7,
    16.2, 13.6, 14.4, 16.7, 16.7, 16.7,
  ];
  colWidths.forEach((w, idx) => {
    notation.getColumn(idx + 1).width = w;
  });

  const fictionalRows: unknown[][] = [
    [
      'Combien de lunes orbitent autour de la planète fictive Zorg ?',
      'La planète fictive Zorg possède **deux lunes** : Alpha et Bêta.',
      '• [critique] Deux lunes\n• [secondaire] Nommées Alpha et Bêta',
      'Répondre directement',
      'Zorg compte **2 lunes** appelées Alpha et Bêta.\n\n<script>window.__xss=1</script>',
      '',
      'Extrait fictif : Zorg est entourée de deux satellites naturels, Alpha et Bêta.',
      2,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      prefillFuiteInterne ? 'NA' : null,
      'FICT-001',
      'QF01',
      'membre',
    ],
    [
      'Quel est le code couleur du badge fictif du laboratoire imaginaire ?',
      'Le badge fictif est bleu turquoise et valable 30 jours.',
      '- Bleu turquoise\n- Valable 30 jours\n- Renouvelable au guichet Z',
      'Orienter vers le guichet Z',
      'Le badge imaginaire est bleu turquoise.',
      'La durée exacte de 30 jours est absente du texte court.',
      'Extrait fictif : Le badge bleu turquoise se retire au guichet Z.',
      3,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      null,
      'FICT-002',
      'QF02',
      'visiteur',
    ],
  ];

  notation.addTable({
    name: 'tblNotation',
    ref: 'A1',
    headerRow: true,
    totalsRow: false,
    columns: headers.map((name) => ({ name })),
    rows: fictionalRows,
  });

  const yellowFill: ExcelJS.Fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFF4CC' },
  };

  for (let r = 2; r <= 3; r++) {
    const row = notation.getRow(r);
    for (let c = 9; c <= 17; c++) {
      row.getCell(c).fill = yellowFill;
    }
    row.getCell(9).dataValidation = {
      type: 'whole',
      operator: 'greaterThanOrEqual',
      formulae: [0],
      allowBlank: true,
      showErrorMessage: true,
      error: 'Entier positif ou nul',
    };
    row.getCell(10).dataValidation = {
      type: 'list',
      formulae: ['"0,1,2,3,NA"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(11).dataValidation = {
      type: 'list',
      formulae: ['"0,1,2"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(12).dataValidation = {
      type: 'list',
      formulae: ['"0,1,2,NA"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(13).dataValidation = {
      type: 'list',
      formulae: ['"0,1,2,3"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(14).dataValidation = {
      type: 'list',
      formulae: ['"oui,non"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(15).dataValidation = {
      type: 'list',
      formulae: ['"oui,non"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(16).dataValidation = {
      type: 'list',
      formulae: ['"oui,non,NA"'],
      allowBlank: true,
      showErrorMessage: true,
    };
    row.getCell(17).dataValidation = {
      type: 'list',
      formulae: ['"oui,non,NA"'],
      allowBlank: true,
      showErrorMessage: true,
    };
  }

  // 3. Sheet: meta (hidden)
  const meta = wb.addWorksheet('meta', { state: 'hidden' });
  meta.getCell('A1').value = 'campagne';
  meta.getCell('B1').value = 'test-fictif-2026';
  meta.getCell('A2').value = 'passe';
  meta.getCell('B2').value = '1';
  meta.getCell('A3').value = 'evaluateur';
  meta.getCell('B3').value = 'T';
  meta.getCell('A4').value = 'graine';
  meta.getCell('B4').value = '123456';
  meta.getCell('A5').value = 'calibration';
  meta.getCell('B5').value = '1';

  const rawBuf = await wb.xlsx.writeBuffer();

  if (!openpyxlTableTargets) {
    return rawBuf as ArrayBuffer;
  }

  const zip = await JSZip.loadAsync(rawBuf);
  for (const filePath of Object.keys(zip.files)) {
    if (/^xl\/worksheets\/_rels\/sheet\d+\.xml\.rels$/i.test(filePath)) {
      const xml = await zip.files[filePath]!.async('string');
      zip.file(filePath, xml.replace(/Target="\.\.\/tables\//g, 'Target="/xl/tables/'));
    }
  }
  return zip.generateAsync({ type: 'arraybuffer' });
}
