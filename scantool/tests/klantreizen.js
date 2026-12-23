// Uitvoering van de klantreizen en eigen testcases in Playwright.
// Harde grens: elke reis stopt vlak vóór de laatste klik (bestellen, betalen, verzenden, bevestigen).
// Alle verzoeken lopen door src/veiligheid.js; knoppen worden alleen aangeklikt als magKlikken() ja zegt.
const { test, expect } = require('@playwright/test');
const { magVerzoek, magKlikken } = require('../src/veiligheid');

const ROBOT = /wacht terwijl|wordt gecontroleerd|checking your browser|just a moment|verify you are human/i;
const note = (description) => test.info().annotations.push({ type: 'niet-te-beoordelen', description });

// Zet de veiligheidsgrens op een browsercontext of pagina. Geblokkeerde verzoeken worden bijgehouden.
async function bewaak(target, { mandje = false } = {}) {
  const log = { geblokkeerd: [], mandje: [] };
  await target.route('**/*', (r) => {
    const req = r.request();
    const v = magVerzoek({ method: req.method(), url: req.url(), postData: req.postData() || '' }, { mandje });
    if (!v.ok) { log.geblokkeerd.push(`${req.method()} ${req.url().slice(0, 120)} (${v.reden})`); return r.abort('blockedbyclient'); }
    if (v.mandje) log.mandje.push(`${req.method()} ${req.url().slice(0, 120)}`);
    return r.continue();
  });
  return log;
}

async function open(page, url, wat) {
  const res = await page.goto(url, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
  const txt = (await page.locator('body').innerText().catch(() => '')).slice(0, 400);
  if (ROBOT.test(txt) || /wsidchk|challenge-platform/i.test(await page.content().catch(() => ''))) {
    note(`De server toonde de testbrowser een robotcontrole op ${wat || url}. Deze klantreis is daardoor niet getest.`);
    test.skip(true, 'robotcontrole');
  }
  expect(res?.status() ?? 0, `${wat || url} geeft HTTP ${res?.status()}`).toBeLessThan(400);
  return res;
}

// Ga naar een link met deze tekst of dit adres (alleen GET, nooit een knop die iets verstuurt).
async function volgLink(page, { tekst, href }) {
  if (tekst) {
    const a = page.locator('a[href]').filter({ hasText: tekst }).filter({ visible: true }).first();
    if (await a.count()) { const h = await a.getAttribute('href'); if (h && !/^(javascript|#)/.test(h)) return new URL(h, page.url()).toString(); }
  }
  return href || null;
}

// Vul een formulier met duidelijke testgegevens, zonder het te versturen.
async function vulIn(form) {
  const inTwee = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  return form.evaluate((f, datum) => {
    const ingevuld = []; const set = (e, v) => { e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true })); ingevuld.push(e.name || e.id || e.type); };
    for (const e of f.querySelectorAll('input, textarea, select')) {
      if (e.disabled || e.readOnly || ['hidden', 'submit', 'button', 'reset', 'file', 'image', 'password'].includes(e.type)) continue;
      const n = `${e.name} ${e.id} ${e.getAttribute('placeholder') || ''} ${e.getAttribute('autocomplete') || ''}`.toLowerCase();
      if (/captcha|honeypot|website_url|hp_|_wpcf7_ak/.test(n)) continue; // spamvallen en captcha niet aanraken
      if (e.tagName === 'SELECT') { const o = [...e.options].find((x) => x.value && !x.disabled); if (o) { e.value = o.value; e.dispatchEvent(new Event('change', { bubbles: true })); ingevuld.push(e.name || 'keuzelijst'); } continue; }
      if (e.type === 'checkbox') { if (e.required) { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); ingevuld.push(e.name || 'vinkje'); } continue; }
      if (e.type === 'radio') { if (!f.querySelector(`input[type=radio][name="${CSS.escape(e.name)}"]:checked`)) { e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); ingevuld.push(e.name || 'keuze'); } continue; }
      if (e.value && e.type !== 'number') continue;
      if (e.type === 'email' || /mail/.test(n)) set(e, 'test@websitekeuring.vlaanderen');
      else if (e.type === 'tel' || /tel|gsm|phone|mobiel/.test(n)) set(e, '0470000000');
      else if (e.type === 'date') set(e, datum);
      else if (e.type === 'datetime-local') set(e, `${datum}T19:00`);
      else if (e.type === 'time' || /\buur\b|tijd|time/.test(n)) set(e, '19:00');
      else if (e.type === 'number' || /personen|aantal|guests|qty/.test(n)) set(e, String(Math.max(Number(e.min) || 0, 2)));
      else if (/postcode|zip/.test(n)) set(e, '9000');
      else if (/gemeente|stad|city|plaats/.test(n)) set(e, 'Gent');
      else if (/straat|adres|address/.test(n)) set(e, 'Teststraat 1');
      else if (/btw|vat/.test(n)) set(e, 'BE0000000000');
      else if (/datum|date/.test(n)) set(e, datum.split('-').reverse().join('/'));
      else if (/voornaam|first/.test(n)) set(e, 'Test');
      else if (/achternaam|familienaam|last|surname/.test(n)) set(e, 'Websitekeuring');
      else if (/naam|name/.test(n)) set(e, 'Test Websitekeuring');
      else if (e.tagName === 'TEXTAREA') set(e, 'TEST door websitekeuring.vlaanderen: dit formulier wordt niet verstuurd.');
      else if (e.type === 'url') set(e, 'https://websitekeuring.vlaanderen');
      else set(e, 'Test');
    }
    const ongeldig = [...f.elements].filter((x) => x.willValidate && !x.checkValidity()).map((x) => x.name || x.id || x.type);
    return { ingevuld, ongeldig };
  }, inTwee);
}

const KNOP = 'button[type=submit], input[type=submit], button:not([type])';

async function klaarOmTeVersturen(form, wat) {
  const knop = form.locator(KNOP).filter({ visible: true }).first();
  expect(await knop.count(), `${wat}: geen knop om te versturen gevonden.`).toBeGreaterThan(0);
  const tekst = ((await knop.innerText().catch(() => '')) || (await knop.getAttribute('value')) || '').trim();
  expect(await knop.isEnabled(), `${wat}: de knop "${tekst}" blijft uitgeschakeld na het invullen.`).toBe(true);
  return tekst;
}

async function formMetVelden(page, selector, filter) {
  if (selector) { const f = page.locator(selector).first(); if (await f.isVisible().catch(() => false)) return f; }
  const forms = page.locator('form').filter({ visible: true }); const n = await forms.count();
  let best = null; let max = 0;
  for (let i = 0; i < n; i++) {
    const f = forms.nth(i); const info = await f.evaluate((x) => ({ n: x.querySelectorAll('input:not([type=hidden]):not([type=submit]), textarea, select').length, html: x.innerHTML.slice(0, 4000) }));
    if (filter && !filter(info.html)) continue;
    if (info.n > max) { max = info.n; best = f; }
  }
  return max >= 2 ? best : null;
}

async function webshopZoeken(page, c) {
  await open(page, c.pagina, 'de pagina met de zoekfunctie');
  const input = page.locator(c.data.selector).first().locator('input[type=search], input[type=text], input:not([type])').first();
  await test.step(`Zoeken naar "${c.data.term}"`, async () => {
    await input.fill(c.data.term);
    const nav = page.waitForNavigation({ timeout: 15000 }).catch(() => null);
    await input.press('Enter'); const res = await nav;
    if (res) expect(res.status(), `De zoekpagina geeft HTTP ${res.status()}`).toBeLessThan(400);
    await page.waitForLoadState('load');
  });
  const wat = c.data.wat || 'product';
  await test.step(`Het ${wat} staat in de resultaten`, async () => {
    const pad = new URL(c.data.productUrl).pathname;
    const link = await page.locator(`a[href*="${pad.replace(/"/g, '')}"]`).count();
    const tekst = (await page.locator('body').innerText()).toLowerCase();
    expect(link > 0 || tekst.includes(c.data.term.toLowerCase()), `Zoeken naar "${c.data.term}" toont het ${wat} niet (verwacht: ${pad}).`).toBe(true);
  });
}

async function webshopBestellen(page, c, log) {
  let productNaam = '';
  await test.step('Productpagina openen', async () => {
    await open(page, c.data.productUrl, 'de productpagina');
    productNaam = ((await page.locator('h1').first().innerText().catch(() => '')) || '').trim();
  });
  await test.step('Product in het mandje leggen (geen bestelling)', async () => {
    const form = page.locator('form.cart, form.variations_form, form[action*="cart"], form:has([name="add-to-cart"]), form:has([name=quantity])').filter({ visible: true }).first();
    expect(await form.count(), 'Op de productpagina staat geen knop om te bestellen.').toBeGreaterThan(0);
    for (const sel of await form.locator('select').all()) { const v = await sel.evaluate((s) => [...s.options].find((o) => o.value && !o.disabled)?.value); if (v) await sel.selectOption(v).catch(() => {}); }
    await page.waitForTimeout(500);
    const knop = form.locator('.single_add_to_cart_button, button[name="add-to-cart"], button[type=submit], input[type=submit], button:not([type])').filter({ visible: true }).first();
    const tekst = ((await knop.innerText().catch(() => '')) || (await knop.getAttribute('value')) || '').trim();
    expect(magKlikken(tekst, { mandje: true }), `De knop "${tekst}" lijkt geen mandjesknop; de test klikt hem niet aan.`).toBe(true);
    expect(await knop.isEnabled(), `De knop "${tekst}" blijft uitgeschakeld (bv. uitverkocht of een keuze ontbreekt).`).toBe(true);
    const nav = page.waitForNavigation({ timeout: 10000 }).catch(() => null);
    await knop.click(); await nav; await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  });
  await test.step('Winkelmandje openen', async () => {
    const cartUrl = c.data.cartUrl || await volgLink(page, { tekst: /winkelmand|winkelwagen|mandje|cart/i });
    expect(cartUrl, 'Geen link naar het winkelmandje gevonden.').toBeTruthy();
    if (page.url().split('#')[0] !== cartUrl) await open(page, cartUrl, 'het winkelmandje');
    const tekst = (await page.locator('body').innerText()).toLowerCase();
    const leeg = /(winkel)?(mandje|wagen) is (nog )?leeg|cart is (currently )?empty|geen producten in/.test(tekst);
    if (leeg && log.geblokkeerd.length) note(`Het mandje bleef leeg. De test blokkeerde ${log.geblokkeerd[0]}; mogelijk gebruikt de webshop een manier van toevoegen die de test uit voorzorg niet toelaat.`);
    expect(!leeg, 'Na "in het mandje" is het winkelmandje leeg.').toBe(true);
    if (productNaam) expect.soft(tekst.includes(productNaam.toLowerCase().slice(0, 25)), `Het product "${productNaam}" staat niet in het mandje.`).toBe(true);
  });
  await test.step('Naar de kassa (alleen openen)', async () => {
    const kassa = await volgLink(page, { tekst: /afrekenen|kassa|checkout|doorgaan|bestellen/i, href: c.data.checkoutUrl });
    expect(kassa, 'In het mandje staat geen knop of link naar afrekenen.').toBeTruthy();
    await open(page, kassa, 'de kassa');
  });
  await test.step('Kassa controleren: niets ingevuld, niet besteld', async () => {
    const velden = await page.locator('form.checkout, form[name=checkout], .wc-block-checkout, input[name^=billing], input[autocomplete=email], input[type=email]').filter({ visible: true }).count();
    expect(velden, 'De kassa toont geen bestelformulier.').toBeGreaterThan(0);
    const plaats = page.locator('button, input[type=submit]').filter({ hasText: /bestelling plaatsen|plaats bestelling|place order|betalen|bestellen/i }).or(page.locator('#place_order, input[value*="bestel" i], input[value*="betal" i]'));
    expect(await plaats.count(), 'De kassa toont geen knop om de bestelling te plaatsen.').toBeGreaterThan(0);
    if (c.data.afhaling) {
      const t = (await page.locator('body').innerText()).toLowerCase();
      expect.soft(/afhal|pickup|pick-up|collect/.test(t), 'De site vermeldt afhaling, maar de kassa biedt geen afhaaloptie aan.').toBe(true);
    }
  });
}

// Veilige versie: niets in het mandje. Alleen kijken of de knop er staat en of mandje en kassa openen.
async function webshopVeilig(page, c) {
  await test.step('Productpagina openen', async () => { await open(page, c.data.productUrl, 'de productpagina'); });
  await test.step('Bestelknop staat klaar (niet aangeklikt)', async () => {
    const form = page.locator('form.cart, form.variations_form, form[action*="cart"], form:has([name="add-to-cart"]), form:has([name=quantity])').filter({ visible: true }).first();
    expect(await form.count(), 'Op de productpagina staat geen knop om te bestellen.').toBeGreaterThan(0);
    const knop = form.locator('.single_add_to_cart_button, button[name="add-to-cart"], button[type=submit], input[type=submit], button:not([type])').filter({ visible: true }).first();
    expect(await knop.count(), 'Op de productpagina staat geen knop om te bestellen.').toBeGreaterThan(0);
    const variaties = await form.locator('select').count();
    if (!variaties) expect(await knop.isEnabled(), 'De bestelknop is uitgeschakeld (bv. uitverkocht).').toBe(true);
  });
  for (const [wat, url, re] of [['het winkelmandje', c.data.cartUrl, /winkelmand|winkelwagen|mandje|cart/i], ['de kassa', c.data.checkoutUrl, null]]) {
    if (!url && !re) continue;
    await test.step(`${wat[0].toUpperCase()}${wat.slice(1)} opent`, async () => {
      const doel = url || await volgLink(page, { tekst: re });
      if (!doel) { note(`Geen link naar ${wat} gevonden; niet getest.`); return; }
      await open(page, doel, wat);
    });
  }
}

async function formulierReis(page, c, soort) {
  const wat = soort === 'reservatie' ? 'Het reservatieformulier' : 'Het offerteformulier';
  await test.step('Startpagina openen', async () => { await open(page, c.data.start || c.pagina, 'de startpagina'); });
  await test.step(soort === 'reservatie' ? 'Reservatieknoppen op de startpagina werken' : 'Offerteknoppen op de startpagina werken', async () => {
    const re = soort === 'reservatie' ? /reserv|boek|booking|afspraak|tickets?/i : /offerte|prijsaanvraag|prijsopgave|bestek/i;
    const gezien = new Set();
    for (const a of await page.locator('a[href]').filter({ visible: true }).all()) {
      const tekst = ((await a.innerText().catch(() => '')) || '').trim(); const h = await a.getAttribute('href');
      if (!h || /^(#|javascript|tel:|mailto:)/.test(h) || !re.test(`${tekst} ${h}`)) continue;
      const url = new URL(h, page.url()).toString(); if (gezien.has(url) || gezien.size >= 5) continue; gezien.add(url);
      const res = await page.request.get(url, { maxRedirects: 5 }).catch(() => null);
      expect.soft(res?.status() ?? 0, `De knop "${tekst || h}" op de startpagina leidt naar een foutpagina (HTTP ${res?.status() ?? 'geen antwoord'}).`).toBeLessThan(400);
    }
  });
  await test.step(c.data.viaKnop ? `Klikken op "${c.data.viaKnop}"` : 'Naar het formulier', async () => {
    const doel = (c.data.viaKnop && await volgLink(page, { tekst: c.data.viaKnop })) || c.data.doel;
    await open(page, doel, soort === 'reservatie' ? 'de reservatiepagina' : 'de offertepagina');
  });
  let form = null;
  await test.step(`${wat} is zichtbaar`, async () => {
    form = await formMetVelden(page, c.data.selector);
    if (!form && soort === 'reservatie') {
      const frame = page.locator('iframe').filter({ visible: true });
      for (const f of await frame.all()) {
        const src = (await f.getAttribute('src')) || '';
        if (/zenchef|resengo|formitable|thefork|calendly|simplybook|salonized|timify|planyo|eventbrite|ticket|book|reserv/i.test(src)) {
          note(`De reservatie loopt via een externe dienst (${new URL(src, page.url()).hostname}). De module laadt; verder invullen gebeurt bij die dienst en is niet getest.`);
          return;
        }
      }
    }
    expect(form, `${wat} is niet te vinden.`).not.toBeNull();
  });
  if (!form) return;
  await test.step('Invullen met testgegevens (niet versturen)', async () => {
    const r = await vulIn(form);
    expect(r.ingevuld.length, `${wat} heeft geen velden om in te vullen.`).toBeGreaterThan(0);
    if (r.ongeldig.length) note(`Na het invullen met testgegevens weigert het formulier nog: ${r.ongeldig.join(', ')}. Dat kan aan de testgegevens liggen; kijk dit even met de hand na.`);
  });
  await test.step('Klaar om te versturen: knop aanwezig, niet aangeklikt', async () => { await klaarOmTeVersturen(form, wat); });
}

async function contact(page, c) {
  await open(page, c.data.start, 'de startpagina');
  await test.step(`In het menu klikken op "${c.data.linkTekst || 'Contact'}"`, async () => {
    const a = page.locator('nav a[href], header a[href], [role=navigation] a[href]').filter({ hasText: /contact/i }).filter({ visible: true }).first();
    if (await a.count()) { const nav = page.waitForNavigation({ timeout: 15000 }).catch(() => null); await a.click(); const res = await nav; if (res) expect(res.status(), `De contactpagina geeft HTTP ${res.status()}`).toBeLessThan(400); }
    else await open(page, c.data.doel, 'de contactpagina');
  });
  await test.step('Telefoon, e-mail of formulier staat op de pagina', async () => {
    const ok = await page.evaluate(() => !!document.querySelector('a[href^="tel:"], a[href^="mailto:"], form textarea, form input[type=email]') ||
      /[\w.-]+@[\w-]+\.[\w.]+/.test(document.body.innerText) || /(\+32|0\d{1,2})[\s./]?\d{2,3}[\s./]?\d{2}[\s./]?\d{2}/.test(document.body.innerText));
    expect(ok, 'Op de contactpagina staat geen telefoonnummer, e-mailadres of formulier.').toBe(true);
  });
}

async function gsmMenu(browser, c, ua) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: `${ua} Mobile`, ignoreHTTPSErrors: true, locale: 'nl-BE' });
  await bewaak(ctx);
  const page = await ctx.newPage();
  try {
    await open(page, c.data.start, 'de startpagina op gsm-formaat');
    // Na het tikken ook links in een uitschuifmenu (offcanvas) of een ander menublok, niet alleen in <nav> of <header>.
    const MENU_NA = ', [class*="offcanvas"] a[href], [class*="mobile-menu"] a[href], [class*="menu"] a[href], [id*="menu"] a[href]';
    const zichtbaar = async (naTikken = false) => {
      for (const a of await page.locator('nav a[href], header a[href], [role=navigation] a[href]' + (naTikken ? MENU_NA : '')).all()) {
        const b = await a.boundingBox().catch(() => null);
        if (b && b.width > 4 && b.height > 4 && b.x >= 0 && b.x < 390 && b.y < 844 && await a.isVisible()) {
          const href = await a.getAttribute('href'); if (href && !/^(#|javascript|tel:|mailto:)/.test(href) && new URL(href, page.url()).pathname !== new URL(page.url()).pathname) return a;
        }
      }
      return null;
    };
    let link = await zichtbaar();
    await test.step(link ? 'Menu staat meteen in beeld' : 'Op de menuknop tikken', async () => {
      if (link) return;
      // Alleen een knop die echt in beeld staat: een menu dat buiten het scherm klaarstaat (offcanvas) heeft zelf ook
      // knopjes (bv. submenu-pijltjes), en die tellen niet. Aanleiding: trosbeiaard.be (Joomla/Helix), 21 Dec.
      const kandidaten = await page.locator('button[aria-controls], button[aria-expanded], [aria-label*="menu" i], [aria-label*="navigatie" i], .menu-toggle, .navbar-toggler, .hamburger, [class*="burger"], [class*="menu-toggle"], [class*="nav-toggle"], [class*="offcanvas-toggler"], [class*="mobile-menu"] button, label[for*="menu" i]').filter({ visible: true }).all();
      let knop = null;
      for (const k of kandidaten) {
        const b = await k.boundingBox().catch(() => null);
        if (b && b.width >= 8 && b.height >= 8 && b.x >= 0 && b.x + b.width / 2 < 390 && b.y + b.height / 2 >= 0 && b.y + b.height / 2 < 844) { knop = k; break; }
      }
      expect(knop, 'Op een gsm is geen menu en geen menuknop te zien.').not.toBeNull();
      await knop.tap().catch(() => knop.click());
      await page.waitForTimeout(800);
      link = await zichtbaar(true);
      expect(link, 'Na tikken op de menuknop verschijnt geen menu.').not.toBeNull();
    });
    await test.step('Een menu-item kiezen', async () => {
      const t = ((await link.innerText().catch(() => '')) || '').trim();
      const nav = page.waitForNavigation({ timeout: 15000 }).catch(() => null);
      await link.tap().catch(() => link.click()); const res = await nav;
      if (res) expect(res.status(), `Menu-item "${t}" geeft op gsm HTTP ${res.status()}`).toBeLessThan(400);
    });
  } finally { await ctx.close(); }
}

async function eigen(page, c) {
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await open(page, c.pagina, c.pagina);
  if (c.type === 'eigen-tekst') {
    const t = (await page.locator('body').innerText()).toLowerCase();
    expect(t.includes(String(c.data.tekst).toLowerCase()), `De pagina toont "${c.data.tekst}" niet.`).toBe(true);
  } else expect.soft(errors, `Scriptfout op de pagina: ${errors[0]}`).toEqual([]);
}

// ---------- Content website (blog of nieuws) ----------
async function inhoudArtikel(page, c) {
  let doel = c.data.artikel;
  if (c.data.lijst) await test.step('De lijst met artikels openen en een artikel kiezen', async () => {
    await open(page, c.data.lijst, 'de lijst met artikels');
    const pad = new URL(doel).pathname;
    const hrefs = await page.locator('a[href]').filter({ visible: true }).evaluateAll((l) => l.map((a) => a.href));
    const gevonden = hrefs.find((h) => { try { return new URL(h).pathname === pad; } catch { return false; } });
    expect(gevonden, `In de lijst staat geen zichtbare link naar ${pad}.`).toBeTruthy(); doel = gevonden;
  });
  await test.step('Het artikel opent en is leesbaar', async () => {
    await open(page, doel, 'het artikel');
    const info = await page.evaluate(() => { const zichtbaar = (e) => !!e && e.getClientRects().length > 0; const t = (document.querySelector('article, main, [role=main]') || document.body).innerText;
      return { titel: [...document.querySelectorAll('h1, h2')].some((h) => zichtbaar(h) && h.innerText.trim()), woorden: t.split(/\s+/).filter(Boolean).length }; });
    expect(info.titel, 'Het artikel heeft geen zichtbare titel.').toBe(true);
    expect(info.woorden, `Het artikel toont bijna geen tekst (${info.woorden} woorden).`).toBeGreaterThan(20);
  });
}

async function inhoudDatum(page, c) {
  await open(page, c.data.artikel, 'het artikel');
  const r = await page.evaluate(() => {
    const zichtbaar = (e) => e.getClientRects().length > 0; const doc = (document.querySelector('article, main, [role=main]') || document.body).innerText;
    const MAAND = 'jan|feb|maa|mrt|mar|apr|mei|may|jun|jul|aug|sep|okt|oct|nov|dec';
    const datum = [...document.querySelectorAll('time')].some((t) => zichtbaar(t) && t.innerText.trim()) || new RegExp(`\\b\\d{1,2}(st|nd|rd|th)?[ .-]+(${MAAND})[a-z]*\\.?,? +\\d{4}|\\b(${MAAND})[a-z]*\\.? +\\d{1,2},? +\\d{4}|\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b`, 'i').test(doc);
    const auteur = [...document.querySelectorAll('[rel=author], [itemprop=author], .author, .byline, [class*="author"]')].some((e) => zichtbaar(e) && e.innerText.trim()) || /(^|\n)\s*(door|by|auteur|geschreven door)[: ]+[A-ZÀ-Ý]/.test(doc);
    return { datum, auteur };
  });
  await test.step(`Auteur: ${r.auteur ? 'staat erbij' : 'niet gevonden (geen fout, wel nuttig voor de lezer)'}`, async () => {});
  await test.step('Datum staat bij het artikel', async () => { expect(r.datum, 'Bij het artikel staat geen datum.').toBe(true); });
}

async function inhoudRss(page, c) {
  await test.step('De RSS-feed opvragen', async () => {
    const res = await page.request.get(c.data.rss, { maxRedirects: 5 });
    expect(res.status(), `De RSS-feed ${new URL(c.data.rss).pathname} geeft HTTP ${res.status()}.`).toBeLessThan(400);
    const t = await res.text();
    if (ROBOT.test(t.slice(0, 2000)) || /wsidchk|challenge-platform/i.test(t.slice(0, 20000))) { note('De server toonde een robotcontrole in plaats van de RSS-feed. Niet getest.'); test.skip(true, 'robotcontrole'); }
    expect(/<(rss|feed|rdf:RDF)[\s>]/i.test(t.slice(0, 5000)), 'Het adres van de RSS-feed geeft geen RSS terug.').toBe(true);
    expect(/<(item|entry)[\s>]/i.test(t), 'De RSS-feed is leeg: er staat geen enkel artikel in.').toBe(true);
  });
}

// ---------- Landing page ----------
async function landingKnop(browser, c, ua) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: `${ua} Mobile`, ignoreHTTPSErrors: true, locale: 'nl-BE' });
  const log = await bewaak(ctx); const page = await ctx.newPage();
  try {
    await open(page, c.data.start, 'de pagina op gsm-formaat');
    await test.step('Knop of formulier staat in beeld zonder scrollen', async () => {
      const r = await page.evaluate(() => {
        const cookie = (e) => { for (let x = e; x && x !== document.body; x = x.parentElement) if (/cookie|consent/i.test(`${x.id} ${typeof x.className === 'string' ? x.className : ''}`)) return true; return false; };
        const actie = [...document.querySelectorAll('main button, main input[type=submit], form button, form input[type=submit], form input[type=email], a[class*="btn"], a[class*="button"], a[class*="cta"], a[role=button], button')]
          .filter((e) => e.getClientRects().length && !cookie(e) && !e.closest('[role=search]') && !e.closest('nav') && !/menu|navigatie|cookie|accepte|weiger|sluit|close/i.test(`${e.innerText || ''} ${e.getAttribute('aria-label') || ''} ${typeof e.className === 'string' ? e.className : ''}`))
          .map((e) => { const b = e.getBoundingClientRect(); return { tekst: (e.innerText || e.value || e.placeholder || e.name || '').trim().slice(0, 40), boven: Math.round(b.top + scrollY), hoog: b.height, breed: b.width }; })
          .filter((e) => e.hoog >= 16 && e.breed >= 40).sort((a, b) => a.boven - b.boven);
        return actie[0] || null;
      });
      expect(r, 'Op de pagina staat geen knop of formulier.').not.toBeNull();
      expect(r.boven + Math.min(r.hoog, 24), `De eerste knop of het eerste veld ("${r.tekst}") staat pas op ${r.boven} pixels; een gsm toont er ongeveer 844.`).toBeLessThanOrEqual(844);
    });
  } finally { await ctx.close(); }
  return log;
}

async function landingFormulier(page, c) {
  await open(page, c.data.start, 'de pagina');
  let form = null;
  await test.step('Het formulier is zichtbaar', async () => { form = await formMetVelden(page, c.data.selector); expect(form, 'Het formulier is niet zichtbaar.').not.toBeNull(); });
  await test.step('Invullen met testgegevens (niet versturen)', async () => {
    const r = await vulIn(form); expect(r.ingevuld.length, 'Het formulier heeft geen velden om in te vullen.').toBeGreaterThan(0);
    if (r.ongeldig.length) note(`Na het invullen met testgegevens weigert het formulier nog: ${r.ongeldig.join(', ')}. Dat kan aan de testgegevens liggen; kijk dit even met de hand na.`);
  });
  await test.step('Klaar om te versturen: knop aanwezig, niet aangeklikt', async () => { await klaarOmTeVersturen(form, 'Het formulier'); });
}

async function landingCampagne(page, c) {
  await open(page, c.data.start, 'de pagina'); const titel = await page.title();
  await test.step('De pagina openen met UTM-codes', async () => {
    const u = new URL(c.data.start); u.searchParams.set('utm_source', 'websitekeuring'); u.searchParams.set('utm_medium', 'test'); u.searchParams.set('utm_campaign', 'keuring');
    const res = await open(page, u.toString(), 'de pagina met UTM-codes');
    // Het adres dat de server het laatst beantwoordde. Dat een script de codes daarna uit de adresbalk haalt, is gewoon.
    expect(new URL(res.url()).searchParams.get('utm_source'), 'Een doorverwijzing laat de UTM-codes vallen: de campagne is dan niet te meten.').toBe('websitekeuring');
    expect(await page.title(), 'Met UTM-codes toont het adres een andere pagina.').toBe(titel);
  });
}

// ---------- Portfolio ----------
async function portfolioProject(page, c) {
  const pad = new URL(c.data.project).pathname;
  await test.step('Het overzicht openen', async () => {
    await open(page, c.data.overzicht, 'het overzicht');
    const n = await page.locator('a[href]').evaluateAll((l, p) => l.filter((a) => a.getClientRects().length && a.pathname === p).length, pad);
    expect(n, `In het overzicht staat geen zichtbare link naar ${pad}.`).toBeGreaterThan(0);
  });
  await test.step('Het project openen', async () => { await open(page, c.data.project, 'het project'); });
  await test.step('De beelden van het project laden', async () => {
    // Naar beneden scrollen, zodat ook beelden laden die daarop wachten.
    await page.evaluate(async () => { for (let y = 0; y < Math.min(document.body.scrollHeight, 15000); y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    const r = await page.evaluate(() => { const inKop = (e) => !!e.closest('nav, header, footer');
      const img = [...document.querySelectorAll('img')].filter((i) => !inKop(i) && (i.currentSrc || i.src));
      const achtergrond = [...document.querySelectorAll('main *, section *, [class*="project"] *, [class*="gallery"] *')].slice(0, 2000).some((e) => /url\(/.test(getComputedStyle(e).backgroundImage));
      return { kapot: img.filter((i) => i.complete && !i.naturalWidth).map((i) => new URL(i.currentSrc || i.src).pathname), goed: img.filter((i) => i.naturalWidth > 1).length, anders: achtergrond || !!document.querySelector('video, iframe, canvas, main svg') }; });
    expect(r.kapot, `Beelden van het project laden niet: ${r.kapot.slice(0, 3).join(', ')}`).toEqual([]);
    expect(r.goed > 0 || r.anders, 'Op de projectpagina staat geen enkel beeld.').toBe(true);
  });
}

module.exports = { inhoudArtikel, inhoudDatum, inhoudRss, landingKnop, landingFormulier, landingCampagne, portfolioProject, bewaak, webshopZoeken, webshopBestellen, webshopVeilig, formulierReis, contact, gsmMenu, eigen };
