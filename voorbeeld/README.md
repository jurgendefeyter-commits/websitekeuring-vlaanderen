# Voorbeeldrapport (fictieve installateur)

De voorbeeldrapporten op de site (`site/voorbeeld/`) komen van een echte keuring met de keuringstool
(veilige versie, 20 december 2026, met het blok Privacy en wettelijke vermeldingen, score 67) op een verzonnen website, `www.installateur-voorbeeld.be`. Dat domein bestaat niet.
Er staan geen gegevens van klanten in.

- `voorbeeldsite.js`: de fictieve site, met realistische fouten (dode menulink naar de offertepagina,
  ontbrekende foto, scriptfout in de galerij, trage pagina, serverversie zichtbaar, geen HSTS/CSP).
  Draait lokaal op poort 443 en 80 met een eigen certificaat (`site.key`, `site.crt` naast het script)
  en een regel in `/etc/hosts` die het domein naar 127.0.0.1 stuurt.
- `render.js`: zet een kader "Voorbeeld" bovenaan het rapport en de samenvatting en maakt de PDF's opnieuw.

Opnieuw maken: start `voorbeeldsite.js`, voer `npm run keuring -- https://www.installateur-voorbeeld.be/ --geen-vragen`
uit zonder proxy en met `NODE_EXTRA_CA_CERTS` naar het eigen CA-certificaat, en daarna
`node render.js <rundir> <uitvoermap>`.

De voorbeeldkaart bovenaan `site/index.html` (score en balken) moet dezelfde cijfers tonen als `scores.json` van die keuring.
De previews `voorbeeld-*.webp` zijn schermafbeeldingen van 640 x 640 px van de bovenkant van `s.html` en `r.html`.
