import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ReviewCitation } from '../components/ReviewCitation';
import * as fileIo from '../lib/fileIo';
import { createLightReview } from './syntheticLightReview';

async function openReview(bytes: ArrayBuffer) {
  const view = render(<App />);
  fireEvent.click(screen.getByRole('tab', { name: 'Relecture des références' }));
  await waitFor(() => expect(screen.getByRole('button', { name: /Choisir un fichier/ })).toBeEnabled());
  fireEvent.drop(screen.getByRole('button', { name: /Déposer ou sélectionner/ }), {
    dataTransfer: { files: [new File([bytes], 'atelier.xlsx')] },
  });
  await screen.findByText('atelier.xlsx');
  return view;
}

function choose(field: string, value: string) {
  fireEvent.click(within(screen.getByRole('group', { name: field })).getByRole('button', { name: value }));
}

describe('Parcours de relecture allégée', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.stubGlobal('indexedDB', new IDBFactory());
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('déplie puis replie la citation en lecture seule', () => {
    const quoteText = 'Une longue citation du guide.';
    // jsdom ne calcule pas les dimensions des paragraphes.
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(280);
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(120);
    render(<><style>{'.review-excerpt { line-height: 20px; }'}</style>
      <ReviewCitation row={{ volet: 'elements', quote: quoteText, quoteFound: 'oui' }} /></>);
    const quote = screen.getByText('« ' + quoteText + ' »');
    expect(quote).toHaveClass('is-collapsed');
    const expandQuote = screen.getByRole('button', { name: 'Déplier la citation' });
    expect(expandQuote).toHaveTextContent('Déplier');
    fireEvent.click(expandQuote);
    expect(quote).not.toHaveClass('is-collapsed');
    expect(expandQuote).toHaveAttribute('aria-expanded', 'true');
    expect(expandQuote).toHaveTextContent('Replier');
    fireEvent.click(expandQuote);
    expect(quote).toHaveClass('is-collapsed');
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it('présente la même citation dans les deux onglets et garde le texte de l’élément dans sa fiche', async () => {
    let wide = false;
    const width = new EventTarget();
    vi.stubGlobal('matchMedia', (media: string) => {
      const target = media === '(min-width: 1440px)' ? width : new EventTarget();
      return Object.assign(target, { matches: target === width && wide });
    });
    const resize = (value: boolean) => act(() => {
      wide = value;
      width.dispatchEvent(new Event('change'));
    });
    await openReview(await createLightReview('elements'));
    const citation = () => screen.getByRole('region', { name: 'Citation' });
    const checkCitation = () => {
      const section = citation();
      const title = within(section).getByRole('heading', { name: 'Citation' });
      const statusText = within(section).getByText('Texte retrouvé dans le document');
      expect(statusText.tagName).toBe('P');
      expect(statusText).not.toHaveClass('badge');
      expect(title.parentElement?.nextElementSibling).toBe(statusText);
      expect(statusText.nextElementSibling?.tagName).toBe('BLOCKQUOTE');
      expect(statusText.nextElementSibling).toHaveTextContent('La salle des inventions garde les tickets.');
    };
    checkCitation();
    choose('Élément soutenu par la citation', 'oui');
    fireEvent.click(screen.getByRole('tab', { name: 'Élément à vérifier' }));
    resize(true);
    checkCitation();
    expect(screen.getByRole('tab', { name: 'Élément à vérifier' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel', { name: 'Élément à vérifier' })).toHaveTextContent('Choisir une date');
    expect(screen.queryByRole('tabpanel', { name: 'Grille de notation' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Grille de notation' }));
    const grid = screen.getByRole('tabpanel', { name: 'Grille de notation' });
    expect(grid.querySelector('.scoring-scroll')?.firstElementChild).toBe(citation());
    expect(grid).not.toHaveTextContent('Élément à vérifier');
    expect(grid).not.toHaveTextContent('Choisir une date');
    expect(screen.queryByRole('article', { name: 'Élément à vérifier' })).toBeNull();
    expect(within(screen.getByRole('group', { name: 'Élément soutenu par la citation' })).getByRole('button', { name: 'oui' }))
      .toHaveAttribute('aria-pressed', 'true');
    resize(false);
    expect(screen.getByRole('tab', { name: 'Grille de notation' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
    fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
    expect(within(citation()).getByText('Texte introuvable : à vérifier')).toHaveClass('badge-warning');
  });

  it.each([true, false])('adapte les cartes et le compteur du volet Éléments (auteur : %s)', async (author) => {
    await openReview(await createLightReview('elements', { author }));
    expect(screen.getByText('Volet : Éléments')).toBeVisible();
    expect(screen.getByText('Graine : 0')).toBeVisible();
    expect(screen.getByText('Lignes : 4')).toBeVisible();
    expect(screen.getByTitle('ab'.repeat(32))).toBeVisible();
    expect(screen.getByText('0 / 2 critères renseignés')).toBeVisible();
    expect(screen.queryByText('Critique ou secondaire correct')).toBeNull();
    expect(screen.queryByText('Comportement attendu correct')).toBeNull();
    if (author) expect(screen.getByTitle('Vérifiée automatiquement')).toHaveTextContent('oui');
    else expect(screen.queryByText('Citation exacte')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Élément à vérifier' }));
    const found = screen.getByText('Texte retrouvé dans le document');
    expect(found).toHaveAttribute('title', "Présence vérifiée par le script ; le soutien de l'élément reste à juger");
    fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
    const title = screen.getByRole('heading', { name: 'Question' });
    expect(title.nextElementSibling).toBe(screen.getByText('T-002-e2'));
    expect(screen.queryByText('Question T-002 — élément 2')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
    expect(screen.getByText('Texte introuvable : à vérifier')).toHaveClass('badge-warning');
    fireEvent.click(screen.getByRole('tab', { name: 'Grille de notation' }));
    expect(screen.getByText('0 / ' + (author ? 3 : 2) + ' critères renseignés')).toBeVisible();
    if (author) choose('Citation exacte', 'oui');
    choose('Élément soutenu par la citation', 'partiel');
    choose('Applicable en 2026-2027', 'NA');
    expect(screen.getByText('Écrivez la raison en une phrase dans Remarque')).toBeVisible();
    expect(screen.getByRole('tab', { name: 'À faire (4)' })).toBeVisible();
    fireEvent.change(screen.getByRole('textbox', { name: 'Remarque' }), { target: { value: 'Une seule étape est citée.' } });
    expect(screen.getByRole('tab', { name: 'Faites (1)' })).toBeVisible();
  });

  it('affiche sous Document les seules métadonnées renseignées pour l’élément courant', async () => {
    await openReview(await createLightReview('elements'));
    const fullLine = 'en vigueur · publié le 05/09/2026 · s’applique en 2026-2027 · année visée : 2027-2028';
    const grid = screen.getByRole('tabpanel', { name: 'Grille de notation' });
    expect(within(grid).queryByText(fullLine)).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Élément à vérifier' }));
    const card = () => within(screen.getByRole('article', { name: 'Élément à vérifier' }));
    const next = () => fireEvent.click(screen.getByRole('button', { name: 'Suivante' }));
    const metadata = card().getByText(fullLine);
    expect(metadata.previousElementSibling).toBe(card().getByText('Guide inventé'));
    expect(metadata.parentElement?.firstElementChild).toBe(card().getByText('Document'));
    next();
    expect(card().getByText('publié le 04/10/2026')).toBeVisible();
    next();
    expect(card().getByText('Guide inventé').nextElementSibling).toBeNull();
    next();
    expect(card().getByText('Document').nextElementSibling)
      .toHaveTextContent('publié en 09/2024 · période d’application : depuis 2024-2025 · année visée : 2026');
  });

  it('filtre les questions par motif, restaure le filtre et permet un export avec correction en attente', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const download = vi.spyOn(fileIo, 'downloadWorkbookBytes').mockImplementation(() => {});
    const view = await openReview(await createLightReview('questions', { multipleReasons: true }));
    expect(screen.getByText('Volet : Questions')).toBeVisible();
    expect(screen.queryByRole('region', { name: 'Citation' })).toBeNull();
    expect(screen.getByText('Type de cas : Atelier fictif')).toBeVisible();
    expect(screen.queryByRole('tab', { name: 'Élément à vérifier' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Pourquoi cette question' }));
    const detail = screen.getByRole('article', { name: 'Pourquoi cette question' });
    expect(detail).toHaveTextContent('signalée par le script, échantillon');
    expect(detail).toHaveTextContent('Le guide mentionne deux salles.');
    const filter = screen.getByRole('combobox', { name: 'Motif de sélection' });
    const sidebar = screen.getByRole('complementary', { name: 'Liste des questions' });
    fireEvent.change(filter, { target: { value: 'échantillon' } });
    expect(within(sidebar).getAllByRole('button')).toHaveLength(2);
    fireEvent.change(filter, { target: { value: 'petite catégorie' } });
    expect(within(sidebar).getAllByRole('button')).toHaveLength(1);
    const question = screen.getByRole('article', { name: 'Question' });
    expect(within(question).getByText('T-018')).toBeVisible();
    expect(screen.queryByText('Anomalie signalée')).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Grille de notation' }));
    choose('Comportement attendu correct', 'oui');
    choose('Statuts critique ou secondaire corrects', 'non');
    expect(screen.getByText('Indiquez la correction attendue')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger .xlsx' }));
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining('dont 1 avec une correction attendue'));
    await waitFor(() => expect(download).toHaveBeenCalledWith(expect.any(Uint8Array), 'atelier.xlsx'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Correction proposée' }), { target: { value: 'Classer le ticket comme secondaire.' } });
    expect(screen.getByRole('tab', { name: 'Faites (1)' })).toBeVisible();
    view.unmount();
    render(<App />);
    expect(await screen.findByRole('combobox', { name: 'Motif de sélection' })).toHaveValue('petite catégorie');
    expect(screen.getByRole('textbox', { name: 'Correction proposée' })).toHaveValue('Classer le ticket comme secondaire.');
  }, 15_000);
});
