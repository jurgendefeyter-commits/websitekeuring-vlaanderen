#!/usr/bin/env node
// Bouwt de themapagina's (site/<slug>/index.html) uit paginas/inhoud.js.
// Gebruik: node paginas/bouw.js   (daarna de gewijzigde bestanden in site/ committen)
'use strict';
const fs = require('fs');
const path = require('path');
const { paginas, VOET } = require('./inhoud');

const SITE = 'https://websitekeuring.vlaanderen';
const OUT = path.join(__dirname, '..', 'site');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tekst = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
const bySlug = Object.fromEntries(paginas.map((p) => [p.slug, p]));

function schema(p, url) {
  const graph = [
    { '@type': 'WebPage', '@id': url + '#pagina', url, name: p.titel, description: p.beschrijving, inLanguage: 'nl-BE',
      isPartOf: { '@id': SITE + '/#website' }, about: { '@id': SITE + '/#dienst' }, breadcrumb: { '@id': url + '#kruimel' } },
    { '@type': 'BreadcrumbList', '@id': url + '#kruimel', itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Websitekeuring', item: SITE + '/' },
      { '@type': 'ListItem', position: 2, name: p.kruimel, item: url }] },
  ];
  if (p.faq?.length) graph.push({ '@type': 'FAQPage', mainEntity: p.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: tekst(a) } })) });
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c');
}

function pagina(p) {
  const url = `${SITE}/${p.slug}/`;
  const rel = p.verwant.map((s) => bySlug[s]).map((q) => `<a href="/${q.slug}/"><b>${esc(q.kruimel)}</b><span>${esc(q.kort)}</span></a>`).join('');
  const faq = p.faq?.length ? `<section class="tight"><div class="w"><h2>Vaak gestelde vragen</h2><div class="faq">${p.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join('')}</div></div></section>` : '';
  return `<!DOCTYPE html>
<html lang="nl-BE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(p.titel)}</title>
<meta name="description" content="${esc(p.beschrijving)}">
<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">
<link rel="canonical" href="${url}">
<meta property="og:type" content="website">
<meta property="og:locale" content="nl_BE">
<meta property="og:site_name" content="Websitekeuring">
<meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(p.titel)}">
<meta property="og:description" content="${esc(p.beschrijving)}">
<meta property="og:image" content="${SITE}/img/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Logo websitekeuring.vlaanderen">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.titel)}">
<meta name="twitter:description" content="${esc(p.beschrijving)}">
<meta name="twitter:image" content="${SITE}/img/og.png">
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/img/icon-192.png" type="image/png" sizes="192x192">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<meta name="theme-color" content="#ff4f00">
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/pagina.css">
<script type="application/ld+json">${schema(p, url)}</script>
</head><body>
<header><div class="w"><a class="logo" href="/"><picture><source srcset="/img/logo-licht.png" media="(prefers-color-scheme: dark)"><img src="/img/logo.png" alt="websitekeuring.vlaanderen" width="225" height="44"></picture></a><nav style="display:flex;gap:20px;flex-wrap:wrap"><a class="small" href="/voorbeeldrapport/">Voorbeeldrapport</a><a class="small" href="/#aanvragen">Rapport aanvragen</a></nav></div></header>

<main>
<div class="w"><p class="crumb"><a href="/">Websitekeuring</a> › ${esc(p.kruimel)}</p></div>
<div class="w hero">
<div>
<h1>${esc(p.h1)}</h1>
<p class="lead">${p.lead}</p>
${p.intro || ''}
</div>
<aside class="side" aria-label="Gratis websitekeuring aanvragen">
<b class="big">Gratis</b>
<p class="note" style="margin-top:6px">tijdens de proefperiode, volledig vrijblijvend</p>
<ul class="ticks">${(p.zijkant || ['Samenvatting voor u, technisch rapport voor uw webbouwer', 'Rapport binnen 5 werkdagen', 'Geen abonnement, geen verkoop van herstellingen']).map((x) => `<li>${x}</li>`).join('')}</ul>
<a class="btn" href="/#aanvragen">Vraag uw gratis keuring aan</a>
</aside>
</div>

${p.inhoud}

${faq}

<section class="dark"><div class="w cta">
<div><h2>${esc(p.ctaTitel || 'Vraag uw gratis websitekeuring aan')}</h2><p>${p.ctaTekst || 'Vul het korte formulier in met het adres van uw website. Ik bevestig uw aanvraag per e-mail en binnen 5 werkdagen daarna heeft u uw samenvatting en het technische rapport. Ik keur alleen websites waarvan de eigenaar het zelf vraagt.'}</p></div>
<a class="btn" href="/#aanvragen">Naar het aanvraagformulier</a>
</div></section>

<section><div class="w">
<h2>Lees ook</h2>
<div class="rel">${rel}</div>
</div></section>
</main>

${VOET}
</body></html>
`;
}

for (const p of paginas) {
  const dir = path.join(OUT, p.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), pagina(p));
  if (p.titel.length > 65) console.warn(`Titel te lang (${p.titel.length}): ${p.slug}`);
  if (p.beschrijving.length > 160) console.warn(`Beschrijving te lang (${p.beschrijving.length}): ${p.slug}`);
  console.log(`site/${p.slug}/index.html  ${tekst(p.inhoud).split(' ').length} woorden`);
}
