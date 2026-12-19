# websitekeuring.vlaanderen

Onafhankelijke websitekeuring (QA-dienst) voor kmo's.

## Inhoud

- `site/` – de huidige site: aanvraagpagina voor een gratis websitekeuring (`index.html`) en de privacyverklaring (`privacy.html`).
- `archive/aanbod-v1/` – de vorige aanbodpagina (gratis screening, herkeuring, kwartaalcontrole, QA op maat), ook bewaard als branch `archief-aanbod-v1` (de volledige repo zoals ze toen online stond).
- `site/<onderwerp>/index.html` en `site/css/pagina.css` – tien themapagina's (website laten testen, audit, scan, veiligheid, snelheid, webshop, voorbeeldrapport ...). Ze worden gemaakt door `node paginas/bouw.js` uit de teksten in `paginas/inhoud.js`: pas de teksten daar aan, draai het script en commit de gewijzigde bestanden in `site/`.
- `site/voorbeeld/` – downloadbaar voorbeeldrapport en voorbeeldsamenvatting van een fictieve installateur. Hoe ze gemaakt zijn: `voorbeeld/README.md`.
- `scantool/` – de keuringstool (Node.js + Playwright) die een site doorloopt en een Nederlandstalig rapport en een samenvatting van één pagina maakt. Zie `scantool/README.md`.

## Nog te doen

- Het formulier verstuurt via Web3Forms naar info@websitekeuring.vlaanderen. De toegangssleutel staat in `WEB3FORMS_KEY` onderaan `site/index.html`.

Rapporten van echte klanten horen niet in deze repo: `scantool/runs/` staat in `.gitignore`.

## Publicatie

De map `site/` wordt bij elke push naar `main` automatisch gepubliceerd via GitHub Pages (`.github/workflows/pages.yml`) op https://websitekeuring.vlaanderen.

