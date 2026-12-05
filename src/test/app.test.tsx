import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { SafeMarkdown } from '../components/SafeMarkdown';
import { validateUploadedFile } from '../lib/annotationSchema';
import { parseExpectedElements } from '../lib/expectedElements';
import * as fileIo from '../lib/fileIo';
import { createSyntheticWorkbookBuffer } from './syntheticWorkbook';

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
        content={'Texte **gras** et <script>alert(1)</script> et <img src=x onerror=alert(2) />'}
      />,
    );
    expect(container.querySelector('strong')?.textContent).toBe('gras');
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('img')).toBeNull();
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
  });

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
    const buffer = await createSyntheticWorkbookBuffer({ openpyxlTableTargets: true });
    vi.spyOn(fileIo, 'readFileAsArrayBuffer').mockResolvedValue(buffer);
    const downloadSpy = vi
      .spyOn(fileIo, 'downloadWorkbookBytes')
      .mockImplementation(() => {});

    render(<App />);
    const dropzone = screen.getByRole('button', {
      name: /Déposer ou sélectionner un fichier \.xlsx/i,
    });

    const xlsxFile = new File([buffer], 'campagne_fictive_T.xlsx', {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });

    fireEvent.drop(dropzone, {
      dataTransfer: { files: [xlsxFile] },
    });

    expect(await screen.findByText('campagne_fictive_T.xlsx')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Thème sombre' })).toBeInTheDocument();
    expect(screen.getByText(/Réponse 1 \/ 2/i)).toBeInTheDocument();

    // Blindness: opaque Code 'FICT-001' must not be displayed
    expect(screen.queryByText('FICT-001')).not.toBeInTheDocument();

    // Layout checks: Question heading + Comportement attendu badge, context inside Réponse de référence
    const questionArticle = screen.getByRole('article', { name: 'Question' });
    expect(questionArticle).toHaveTextContent('Question');
    expect(questionArticle).not.toHaveTextContent(/Texte de la question/i);
    expect(questionArticle).toHaveTextContent(/Comportement attendu : Répondre directement/i);

    const refArticle = screen.getByRole('article', { name: 'Réponse de référence' });
    expect(refArticle).toHaveTextContent(/Extrait fictif : Zorg est entourée/i);
    expect(refArticle.querySelector('.reference-context')).not.toBeNull();
    expect(screen.getByText("Réponse à noter (venant de l'IA)")).toBeInTheDocument();

    const expectedList = screen.getByRole('list', {
      name: /Liste des éléments attendus/i,
    });
    const listItems = expectedList.querySelectorAll('li');
    expect(listItems).toHaveLength(2);
    expect(listItems[0]).toHaveClass('is-critique');
    expect(listItems[0]?.querySelector('.expected-badge-critique')?.textContent).toBe('critique');
    expect(listItems[1]).toHaveClass('is-secondaire');
    expect(listItems[1]?.querySelector('.expected-badge-secondaire')?.textContent).toBe('secondaire');

    // Verify vertical order: Question -> Réponse à noter (venant de l'IA) -> Éléments attendus -> Réponse de référence
    const pane = screen.getByRole('region', {
      name: /Contenu de la réponse à annoter/i,
    });
    const articles = within(pane).getAllByRole('article');
    const articleLabels = [
      'Question',
      "Réponse à noter (venant de l'IA)",
      'Éléments attendus',
      'Réponse de référence',
    ];
    expect(articles).toHaveLength(articleLabels.length);
    articleLabels.forEach((label, index) => {
      expect(articles[index]).toHaveAccessibleName(label);
    });

    // Raw HTML in LLM answer is not rendered as DOM element
    expect(document.querySelector('script')).toBeNull();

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
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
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
  });
});
