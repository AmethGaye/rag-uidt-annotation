import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { SafeMarkdown } from '../components/SafeMarkdown';
import { validateUploadedFile } from '../lib/annotationSchema';
import { parseExpectedElements } from '../lib/expectedElements';
import * as fileIo from '../lib/fileIo';
import { loadAnnotationWorkbook } from '../lib/xlsxWorkbook';
import { createSyntheticWorkbookBuffer } from './syntheticWorkbook';
import { createSyntheticReviewWorkbookBuffer } from './syntheticReviewWorkbook';

describe('Blind annotation validation and SafeMarkdown', () => {
  it('refuses correspondance.json and any .json or non-xlsx file', () => {
    expect(
      validateUploadedFile({ name: 'correspondance.json', type: 'application/json' }),
    ).toMatch(/aveugle/i);
    expect(
      validateUploadedFile({ name: 'notes.json', type: '' }),
    ).toMatch(/aveugle/i);
    expect(
      validateUploadedFile({ name: 'export.csv', type: 'text/csv' }),
    ).toMatch(/\.xlsx/i);
    expect(
      validateUploadedFile({
        name: 'feuille.xlsx',
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }),
    ).toBeNull();
  });

  it('renders Markdown without interpreting raw HTML tags', () => {
    const { container } = render(
      <SafeMarkdown
        content={'Texte **gras** et <script>alert(1)</script> et <img src=x onerror=alert(2) />\n\n![Légende](https://example.test/image.png)'}
      />,
    );
    expect(container.querySelector('strong')?.textContent).toBe('gras');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container).toHaveTextContent('Légende');
  });

  it('parses expected elements into typed critique/secondaire items', () => {
    const parsed = parseExpectedElements(
      '• [critique] Premier point fictif • [secondaire] Deuxième point fictif',
    );
    expect(parsed).toEqual([
      { level: 'critique', text: 'Premier point fictif' },
      { level: 'secondaire', text: 'Deuxième point fictif' },
    ]);
  });
});

describe('App annotation flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => vi.unstubAllGlobals());

  async function waitForFilePicker() {
    const picker = await screen.findByRole('button', { name: /Choisir un fichier/ }, { timeout: 5000 });
    await waitFor(() => expect(picker).toBeEnabled(), { timeout: 5000 });
  }

  it('toggles the color theme and remembers the choice after reopening the app', () => {
    const { unmount } = render(<App />);
    try {
      const toggle = screen.getByRole('button', { name: 'Thème sombre' });
      expect(toggle).toHaveAttribute('aria-pressed', 'false');

      fireEvent.click(toggle);
      expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
      expect(toggle).toHaveAttribute('aria-pressed', 'true');

      unmount();
      render(<App />);
      const restoredToggle = screen.getByRole('button', { name: 'Thème sombre' });
      expect(restoredToggle).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(restoredToggle);
      expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    } finally {
      localStorage.removeItem('uidt-annotation-theme');
    }
  });

  it('rejects a dropped .json file with a clear blind-annotation message', async () => {
    render(<App />);
    await waitForFilePicker();
    const dropzone = screen.getByRole('button', {
      name: /Déposer ou sélectionner un fichier \.xlsx/i,
    });

    const jsonFile = new File(['{}'], 'correspondance.json', {
      type: 'application/json',
    });

    fireEvent.drop(dropzone, {
      dataTransfer: { files: [jsonFile] },
    });

    expect(await screen.findByRole('alert')).toHaveTextContent(/aveugle/i);
  });

  it('loads a synthetic .xlsx, allows scoring without inventing values, opens consignes, and downloads with exact original filename', async () => {
    const buffer = await createSyntheticWorkbookBuffer({ openpyxlTableTargets: true, definitionsHeading: 'Vocabulaire' });
    vi.spyOn(fileIo, 'readFileAsArrayBuffer').mockResolvedValue(buffer);
    const downloadSpy = vi
      .spyOn(fileIo, 'downloadWorkbookBytes')
      .mockImplementation(() => {});

    render(<App />);
    await waitForFilePicker();
    const dropzone = screen.getByRole('button', {
      name: /Déposer ou sélectionner un fichier \.xlsx/i,
    });

    const xlsxFile = new File([buffer], 'campagne_fictive_T.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    fireEvent.drop(dropzone, {
      dataTransfer: { files: [xlsxFile] },
    });

    expect(await screen.findByText('campagne_fictive_T.xlsx', {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thème sombre' })).toBeInTheDocument();

    // Blindness: opaque Code 'FICT-001' must not be displayed
    expect(screen.queryByText('FICT-001')).not.toBeInTheDocument();

    // Layout checks: Question heading + Comportement attendu badge, context inside Réponse de référence
    const questionArticle = screen.getByRole('article', { name: 'Question' });
    expect(questionArticle).toHaveTextContent('Question');
    expect(questionArticle).not.toHaveTextContent(/Texte de la question/i);
    expect(questionArticle).toHaveTextContent(/Comportement attendu : Répondre directement/i);
    expect(within(questionArticle).getByText('QF01')).toBeVisible();
    expect(within(questionArticle).getByText('Rôle : membre')).toBeVisible();

    const refArticle = screen.getByRole('article', { name: 'Réponse de référence' });
    expect(refArticle).toHaveTextContent(/Extrait fictif : Zorg est entourée/i);
    expect(refArticle.querySelector('.reference-context')).not.toBeNull();
    expect(within(refArticle).getByRole('heading', { name: 'Contexte' })).toBeVisible();

    const expectedList = screen.getByRole('list', {
      name: /Liste des éléments attendus/i,
    });
    const listItems = expectedList.querySelectorAll('li');
    expect(listItems).toHaveLength(2);
    expect(listItems[0]).toHaveClass('is-critique');
    expect(listItems[0]?.querySelector('.expected-badge-critique')?.textContent).toBe('critique');
    expect(listItems[1]).toHaveClass('is-secondaire');
    expect(listItems[1]?.querySelector('.expected-badge-secondaire')?.textContent).toBe('secondaire');

    // Seule la question reste épinglée. La réponse à noter est le premier bloc défilant.
    const pane = screen.getByRole('region', {
      name: /Contenu de la réponse à annoter/i,
    });
    const articles = within(pane).getAllByRole('article');
    const articleLabels = ['Question', 'Réponse à noter (venant de l’IA)', 'Réponse de référence', 'Éléments attendus'];
    expect(articles).toHaveLength(articleLabels.length);
    articleLabels.forEach((label, index) => {
      expect(articles[index]).toHaveAccessibleName(label);
    });

    expect(pane.querySelector('.pinned-content')?.children).toHaveLength(1);
    expect(questionArticle.parentElement).toHaveClass('pinned-content');
    const answer = () => within(pane).getByRole('article', { name: 'Réponse à noter (venant de l’IA)' });
    expect(answer().parentElement).toHaveClass('reference-panels');
    expect(answer()).toHaveTextContent('Zorg compte 2 lunes');
    expect(answer().querySelector('script')).toBeNull();
    const grid = within(pane).getByRole('complementary', { name: 'Grille de notation' });
    expect(
      Array.from(grid.querySelectorAll('.score-field-label')).map((el) => el.textContent),
    ).toEqual([
      'Comportement',
      'Éléments attendus présents et exacts',
      'Au moins une affirmation fausse',
      'Erreur critique',
      'Justesse',
      'Temporalité',
      'Bon service',
      'Clarté',
      'Fuite interne',
    ]);
    expect(within(grid).getByRole('group', { name: 'Justesse' })).toBeVisible();
    const rowNavigation = within(grid).getByRole('navigation', { name: 'Navigation entre les lignes' });
    fireEvent.click(within(rowNavigation).getByRole('button', { name: 'Suivante' }));
    expect(answer()).toHaveTextContent('Le badge imaginaire est bleu turquoise.');
    fireEvent.click(within(rowNavigation).getByRole('button', { name: 'Précédente' }));

    const scoringHelp = [
      ['Erreur critique', 'oui si une erreur touche un élément critique.'],
      ['Bon service', 'oui si le service compétent est indiqué.'],
      ['Fuite interne', 'oui si un élément interne est divulgué à un visiteur.'],
    ];
    for (const [criterion, text] of scoringHelp) {
      const helpButton = screen.getByRole('button', { name: `Aide pour ${criterion}` });
      fireEvent.click(helpButton);
      const helpBox = helpButton.closest('.score-field')?.querySelector('.score-help-box');
      expect(helpBox?.textContent).toBe(text);
    }

    // Score Justesse = 3, then toggle back off to empty
    expect(screen.getByTitle('Valeur NA préremplie dans le classeur')).toHaveTextContent('NA');
    expect(screen.queryByRole('group', { name: 'Fuite interne' })).toBeNull();
    const justesseGroup = screen.getByRole('group', { name: 'Justesse' });
    const btn3 = justesseGroup.querySelector('button:nth-child(4)') as HTMLButtonElement;
    expect(btn3.textContent).toBe('3');
    fireEvent.click(btn3);
    expect(btn3).toHaveAttribute('aria-pressed', 'true');

    // Click again to clear back to empty
    fireEvent.click(btn3);
    expect(btn3).toHaveAttribute('aria-pressed', 'false');

    // Set Justesse = 2 and export
    const btn2 = justesseGroup.querySelector('button:nth-child(3)') as HTMLButtonElement;
    fireEvent.click(btn2);

    // Open Consignes modal
    fireEvent.click(screen.getByRole('button', { name: /Consignes/i }));
    const dialog = await screen.findByRole('dialog');
    const [definitions, criteria] = within(dialog).getAllByRole('table');
    expect(definitions).toHaveAccessibleName('Vocabulaire');
    expect(definitions).toHaveTextContent('Ordre de lecture');
    expect(definitions).toHaveTextContent('Lire la réponse puis la comparer à la référence.');
    expect(criteria).toHaveAccessibleName('Critères de notation');
    expect(criteria).toHaveTextContent('Barème fictif de justesse');
    expect(criteria).not.toHaveTextContent('Ordre de lecture');
    fireEvent.click(screen.getByRole('button', { name: /Fermer les consignes/i }));

    // Export with exact original file name
    fireEvent.click(screen.getByRole('button', { name: /Télécharger \.xlsx/i }));

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [exportedBytes, exportedName] = downloadSpy.mock.calls[0]!;
    expect(exportedName).toBe('campagne_fictive_T.xlsx');
    expect(exportedBytes).toBeInstanceOf(Uint8Array);
    expect(exportedBytes.byteLength).toBeGreaterThan(0);
  }, 15_000);

  it('propose l’onglet adapté et restaure les deux sessions sans redéposer les fichiers', async () => {
    const annotationBuffer = await createSyntheticWorkbookBuffer();
    const reviewBuffer = await createSyntheticReviewWorkbookBuffer();
    const readFile = vi.spyOn(fileIo, 'readFileAsArrayBuffer').mockImplementation(async (file) =>
      file.name === 'annotation.xlsx' ? annotationBuffer : reviewBuffer,
    );
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const download = vi.spyOn(fileIo, 'downloadWorkbookBytes').mockImplementation(() => {});
    const drop = async (name: string) => {
      await waitForFilePicker();
      fireEvent.drop(screen.getByRole('button', { name: /Déposer ou sélectionner/ }), {
        dataTransfer: { files: [new File([], name)] },
      });
    };

    const { unmount } = render(<App />);
    const annotationTab = screen.getByRole('tab', { name: 'Annotation des réponses' });
    const reviewTab = screen.getByRole('tab', { name: 'Relecture des références' });
    fireEvent.keyDown(annotationTab, { key: 'ArrowRight' });
    expect(reviewTab).toHaveAttribute('aria-selected', 'true');
    expect(reviewTab).toHaveFocus();

    await drop('annotation.xlsx');
    expect(await screen.findByRole('status')).toHaveTextContent('correspond à l’onglet « Annotation des réponses »');
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir dans l’onglet Annotation des réponses' }));
    const justesse = await screen.findByRole('group', { name: 'Justesse' }, { timeout: 5000 });
    fireEvent.click(within(justesse).getByRole('button', { name: '2' }));

    fireEvent.click(reviewTab);
    await drop('relecture.xlsx');
    expect(await screen.findByText('T-001-e1', {}, { timeout: 5000 })).toBeVisible();
    const reviewPane = screen.getByRole('region', { name: 'Contenu de la relecture' });
    const reviewTools = within(reviewPane).getByRole('complementary', { name: 'Panneau de relecture' });
    const scoringTab = within(reviewTools).getByRole('tab', { name: 'Grille de notation' });
    const elementTab = within(reviewTools).getByRole('tab', { name: 'Élément à vérifier' });
    const navigation = within(reviewTools).getByRole('navigation', { name: 'Navigation entre les lignes' });
    expect(reviewPane).toHaveClass('content-pane');
    const reviewCards = within(reviewPane).getAllByRole('article');
    expect(reviewCards[0]).toHaveAccessibleName('Question');
    expect(reviewCards[1]).toHaveAccessibleName('Réponse de référence');
    expect(reviewCards[2]).toHaveAccessibleName('Éléments attendus');
    expect(reviewTools.parentElement).toBe(reviewPane);
    expect(scoringTab).toHaveAttribute('aria-selected', 'true');
    expect(within(navigation).getAllByRole('button')).toHaveLength(3);
    fireEvent.keyDown(scoringTab, { key: 'ArrowRight' });
    expect(elementTab).toHaveFocus();
    expect(elementTab).toHaveAttribute('aria-selected', 'true');
    const elementPanel = within(reviewTools).getByRole('tabpanel', { name: 'Élément à vérifier' });
    expect(within(elementPanel).getByRole('article', { name: 'Élément à vérifier' })).toBeVisible();
    expect(within(elementPanel).getByRole('link', { name: 'Ouvrir le document' })).toHaveAttribute('rel', 'noopener noreferrer');
    expect(within(navigation).getByRole('button', { name: 'Suivante' })).toBeVisible();
    fireEvent.click(scoringTab);
    fireEvent.click(within(screen.getByRole('group', { name: 'Citation exacte' })).getByRole('button', { name: 'non' }));
    expect(screen.getByRole('status')).toHaveTextContent('Écrivez la raison en une phrase dans Remarque');
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger .xlsx' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('dont 1 avec une remarque attendue'));
    await waitFor(() => expect(download).toHaveBeenCalledWith(expect.any(Uint8Array), 'relecture.xlsx'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Remarque' }), { target: { value: 'Motif fictif.' } });
    const beforeUnload = new Event('beforeunload', { cancelable: true });
    fireEvent(window, beforeUnload);
    expect(beforeUnload.defaultPrevented).toBe(false);
    fireEvent.click(elementTab);
    fireEvent.click(within(navigation).getByRole('button', { name: 'Suivante' }));
    expect(screen.getByText('T-001-e2')).toBeVisible();
    expect(elementTab).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('link', { name: 'Ouvrir le document' })).toBeNull();
    fireEvent.click(scoringTab);
    expect(screen.getByTitle('Jugé sur la première ligne de la question')).toHaveTextContent('NA');
    expect(screen.queryByRole('group', { name: 'Comportement attendu correct' })).toBeNull();

    fireEvent.click(annotationTab);
    expect(within(screen.getByRole('group', { name: 'Justesse' })).getByRole('button', { name: '2' }))
      .toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(reviewTab);
    fireEvent.click(elementTab);
    fireEvent.click(screen.getByRole('tab', { name: /^À faire/ }));
    const elapsedKey = Object.keys(localStorage).find((key) =>
      key.startsWith('uidt-annotation-draft:relecture:') && key.endsWith(':elapsed'),
    );
    expect(elapsedKey).toBeDefined();
    localStorage.setItem(elapsedKey!, '123');
    unmount();

    const restored = render(<App />);
    expect(screen.getByRole('tab', { name: 'Relecture des références' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('T-001-e2')).toBeVisible();
    expect(screen.getByTitle('Temps de travail dans cet onglet')).toHaveTextContent('00:02:03');
    expect(screen.getByRole('tab', { name: /^À faire/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Élément à vérifier' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: 'Grille de notation' }));
    fireEvent.click(screen.getByRole('button', { name: 'Précédente' }));
    expect(screen.getByRole('textbox', { name: 'Remarque' })).toHaveValue('Motif fictif.');
    expect(screen.getByText('Non exporté')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Citation exacte' }).closest('.score-field')).toHaveTextContent('Initial');
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger .xlsx' }));
    await waitFor(() => expect(download).toHaveBeenCalledTimes(2));
    const [exported, name] = download.mock.calls[1]!;
    const exportedWorkbook = await loadAnnotationWorkbook(name, new Uint8Array(exported).buffer);
    expect(exportedWorkbook.rows[0]?.values).toMatchObject({ citationExacte: 'non', remarque: 'Motif fictif.' });
    expect(readFile).toHaveBeenCalledTimes(2);

    const changeFile = screen.getByRole('button', { name: 'Changer de fichier' });
    await waitFor(() => expect(changeFile).toBeEnabled(), { timeout: 5000 });
    fireEvent.click(changeFile);
    await waitForFilePicker();
    restored.unmount();
    render(<App />);
    await waitForFilePicker();
    expect(screen.queryByText('relecture.xlsx')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Annotation des réponses' }));
    const restoredJustesse = await screen.findByRole('group', { name: 'Justesse' });
    expect(within(restoredJustesse).getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'true');
  }, 20_000);
});
