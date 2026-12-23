// Stap 3: de automatisch gekozen testcases uitvoeren met Playwright.
// Veiligheid (src/veiligheid.js): elk verzoek dat geen GET is, wordt geblokkeerd. Er wordt nooit iets echt
// besteld, betaald of verstuurd. Enige uitzondering: een webshop-klantreis mag één product in het mandje leggen.
const { test, expect, request } = require('@playwright/test');
const fs = require('fs');
const reis = require('./klantreizen');

const file = process.env.KEURING_CASES;
const cases = file ? JSON.parse(fs.readFileSync(file, 'utf8')).filter((c) => c.geautomatiseerd) : [];

for (const c of cases) {
  test(`${c.id} ${c.titel}`, async ({ page, browser, userAgent }) => {
    test.info().annotations.push({ type: 'case', description: c.id });
    const log = await reis.bewaak(page, { mandje: !!c.data?.mandje });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));

    if (c.type === 'klantreis') {
      if (c.reis === 'webshop-zoeken' || c.reis === 'inhoud-zoeken') await reis.webshopZoeken(page, c);
      if (c.reis === 'webshop-bestellen') await reis.webshopBestellen(page, c, log);
      if (c.reis === 'webshop-bestellen-veilig') await reis.webshopVeilig(page, c);
      if (c.reis === 'reservatie' || c.reis === 'offerte') await reis.formulierReis(page, c, c.reis);
      if (c.reis === 'contact') await reis.contact(page, c);
      if (c.reis === 'gsm-menu') await reis.gsmMenu(browser, c, userAgent);
      if (c.reis === 'inhoud-artikel') await reis.inhoudArtikel(page, c);
      if (c.reis === 'inhoud-datum') await reis.inhoudDatum(page, c);
      if (c.reis === 'inhoud-rss') await reis.inhoudRss(page, c);
      if (c.reis === 'landing-knop') await reis.landingKnop(browser, c, userAgent);
      if (c.reis === 'landing-formulier') await reis.landingFormulier(page, c);
      if (c.reis === 'landing-campagne') await reis.landingCampagne(page, c);
      if (c.reis === 'portfolio-project') await reis.portfolioProject(page, c);
      if (log.geblokkeerd.length) test.info().annotations.push({ type: 'geblokkeerd', description: log.geblokkeerd.slice(0, 5).join(' | ') });
      return;
    }
    if (c.type === 'eigen-tekst' || c.type === 'eigen-pagina') return reis.eigen(page, c);

    if (c.type === 'menu') {
      for (const l of c.data.links) {
        await test.step(`Menu-item "${l.text || l.href}"`, async () => {
          errors.length = 0;
          let res;
          try { res = await page.goto(l.href, { waitUntil: 'load' }); }
          catch (e) {
            if (!/Download is starting/.test(e.message)) throw e;
            const px = process.env.HTTPS_PROXY || process.env.https_proxy; // menu-item is een bestand (bv. PDF)
            const api = await request.newContext({ ignoreHTTPSErrors: true, ...(px ? { proxy: { server: px } } : {}) });
            res = await api.get(l.href);
          }
          expect.soft(res?.status(), `Menu-item "${l.text}" (${l.href}) geeft HTTP ${res?.status()}`).toBeLessThan(400);
          expect.soft(errors, `Menu-item "${l.text}" geeft een scriptfout: ${errors[0]}`).toEqual([]);
        });
      }
    }

    if (c.type === 'formulier-validatie') {
      const captchaBlocked = [];
      page.on('requestfailed', (r) => { if (/recaptcha|hcaptcha|turnstile|captcha/i.test(r.url())) captchaBlocked.push(r.url()); });
      page.on('response', (r) => { if (/recaptcha|hcaptcha|turnstile|captcha/i.test(r.url()) && r.status() >= 400) captchaBlocked.push(r.url()); });
      await page.goto(c.pagina, { waitUntil: 'load' });
      const form = page.locator(c.data.selector).first();
      // Een robotcontrole van de host of een trage pagina is geen fout van het formulier: dan niet te beoordelen.
      const found = await form.waitFor({ state: 'visible', timeout: 15000 }).then(() => true).catch(() => false);
      if (!found) {
        const txt = (await page.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120);
        const robot = /wacht terwijl|wordt gecontroleerd|checking your browser|just a moment|verify you are human|captcha/i.test(txt) || /wsidchk|challenge-platform/i.test(await page.content().catch(() => ''));
        test.info().annotations.push({ type: 'niet-te-beoordelen', description: robot
          ? `De server toonde de testbrowser een robotcontrole ("${txt.slice(0, 70)}") in plaats van het formulier. Het formulier zelf is daardoor niet getest.`
          : 'Het formulier was niet zichtbaar toen de test de pagina opende (bv. nog aan het laden of achter een knop). Het formulier zelf is daardoor niet getest.' });
        test.skip(true, 'formulier niet zichtbaar');
      }
      const sent = [];
      page.on('request', (r) => { if (r.method() !== 'GET' || (r.isNavigationRequest() && r.frame() === page.mainFrame() && !r.url().startsWith(c.pagina))) sent.push(`${r.method()} ${r.url()}`); });
      await test.step('Leeg formulier versturen', async () => {
        const submit = form.locator('button[type=submit], input[type=submit], button:not([type])').filter({ visible: true }).first();
        if (await submit.count()) await submit.click(); else await form.evaluate((f) => f.requestSubmit());
        await page.waitForTimeout(1500);
      });
      await test.step('Controleren dat het formulier geweigerd werd', async () => {
        if (!sent.length && captchaBlocked.length) {
          const invalidNow = await form.evaluate((f) => [...f.elements].filter((e) => e.willValidate && !e.checkValidity()).length).catch(() => 0);
          const visibleErr = await page.locator('[role=alert], .error, .errors, .invalid-feedback, .formError, .wpcf7-not-valid-tip, .help-block, [aria-invalid=true]').filter({ visible: true }).count();
          if (!invalidNow && !visibleErr) {
            test.info().annotations.push({ type: 'niet-te-beoordelen', description: `Het formulier gebruikt een captcha-dienst die vanaf de meetlocatie niet bereikbaar was (${new URL(captchaBlocked[0]).hostname}). Het formulier reageerde niet, maar dat kan daaraan liggen.` });
            test.skip(true, 'captcha niet bereikbaar');
          }
        }
        expect(sent, `Een leeg formulier werd verstuurd (${sent[0]}). Er is geen controle op verplichte velden.`).toEqual([]);
        const invalid = await form.evaluate((f) => [...f.elements].filter((e) => e.willValidate && !e.checkValidity()).length, null, { timeout: 5000 });
        const msgVisible = await page.locator('[role=alert], .error, .errors, .invalid-feedback, .wpcf7-not-valid-tip, .formError, .help-block, [aria-invalid=true]').filter({ visible: true }).count();
        expect(invalid + msgVisible, 'Het formulier gaf geen enkele foutmelding bij lege velden.').toBeGreaterThan(0);
      });
    }

    if (c.type === 'zoeken') {
      await page.goto(c.pagina, { waitUntil: 'load' });
      const form = page.locator(c.data.selector).first();
      const input = form.locator('input[type=search], input[type=text], input:not([type])').first();
      await test.step(`Zoeken naar "${c.data.term}"`, async () => {
        await input.fill(c.data.term);
        const nav = page.waitForNavigation({ timeout: 15000 }).catch(() => null);
        await input.press('Enter');
        const res = await nav;
        if (res) expect(res.status(), `Zoekpagina geeft HTTP ${res.status()}`).toBeLessThan(400);
        await page.waitForLoadState('load');
      });
      await test.step('Resultatenpagina controleren', async () => {
        expect(errors, `Scriptfout op de zoekpagina: ${errors[0]}`).toEqual([]);
        const text = (await page.locator('body').innerText()).toLowerCase();
        expect(text.includes(c.data.term.toLowerCase()) || /geen resultaten|niets gevonden|no results|0 resultaten/.test(text),
          'De zoekpagina toont geen resultaten en geen melding "geen resultaten".').toBe(true);
      });
    }

    if (c.type === 'contactgegevens') {
      await page.goto(c.pagina, { waitUntil: 'load' });
      const has = await page.evaluate(() => !!document.querySelector('a[href^="tel:"], a[href^="mailto:"]') ||
        /[\w.-]+@[\w-]+\.[\w.]+/.test(document.body.innerText) || /(\+32|0\d{1,2})[\s./]?\d{2,3}[\s./]?\d{2}[\s./]?\d{2}/.test(document.body.innerText));
      expect(has, 'Geen telefoonnummer of e-mailadres gevonden op de startpagina.').toBe(true);
    }
  });
}
