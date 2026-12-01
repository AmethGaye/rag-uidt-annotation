# UIDT RAG — Application d’annotation

Application web statique (100 % côté navigateur) dédiée à l’annotation humaine à l’aveugle des classeurs `.xlsx` générés par `uidt-rag annotations` dans le cadre du mémoire de Master sur le chatbot RAG de l’Université Iba Der Thiam de Thiès (UIDT).

## Garanties

- **Aucune donnée ne quitte le navigateur** : aucun backend, aucune API, aucune télémétrie. Le fichier `.xlsx` est lu en mémoire via `FileReader` / File System Access API puis téléchargé directement depuis le navigateur.
- **Annotation à l’aveugle** : les fichiers `.json` (notamment `correspondance.json`) sont refusés à l’ouverture et aucune information sur la configuration ayant produit une réponse n’est affichée.
- **Conservation exacte du classeur** : à l’export, seules les cellules modifiées des colonnes de notation (lignes `2..n` de la feuille `Notation`) sont mises à jour. Les feuilles (`Consignes`, `Notation`, feuille cachée `meta`), les tableaux (`tblCriteres`, `tblNotation`), les validations de données, les styles, les largeurs et les volets figés sont conservés, avec le nom de fichier d’origine.
- **Aucune valeur inventée** : toute cellule laissée vide reste vide.

## Stack technique

- Vite + React 18 + TypeScript (`strict`)
- ExcelJS (+ JSZip pour la normalisation des relations de tableaux `openpyxl`)
- `react-markdown` + `remark-gfm` (sans HTML brut)
- Vitest + Testing Library

## Développement et tests

```bash
npm install
npm run dev      # Serveur de développement local
npm test         # Tests unitaires et d'intégration (Vitest, sur classeur factice)
npm run build    # Vérification TypeScript et build statique dans dist/
```

## Déploiement sur Vercel

Le dépôt est configuré pour un déploiement statique sur Vercel via `vercel.json` (`npm run build` -> `dist/`).
