# websitekeuring.vlaanderen

Onafhankelijke websitekeuring (QA-dienst) voor kmo's door Jurgen De Feyter.

## Inhoud

- `site/` – de aanbodpagina (statische HTML, één bestand). Open `site/index.html` in een browser of zet de map op een statische host.
- `scantool/` – de keuringstool (Node.js + Playwright) die een site doorloopt en een Nederlandstalig rapport en een samenvatting van één pagina maakt. Zie `scantool/README.md`.

## Nog te doen

- E-mail, telefoon en ondernemingsnummer invullen op de aanbodpagina (staan nu op "nog in te vullen").

Rapporten van echte klanten horen niet in deze repo: `scantool/runs/` staat in `.gitignore`.

## Publicatie

De map `site/` wordt bij elke push naar `main` automatisch gepubliceerd via GitHub Pages (`.github/workflows/pages.yml`) op https://websitekeuring.vlaanderen.
