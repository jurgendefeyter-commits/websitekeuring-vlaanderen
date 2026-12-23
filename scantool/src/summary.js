// Rapport van 1 pagina voor de zaakvoerder: totaalscore, scores per categorie,
// en per probleem een advies en wie het moet oplossen.

const { L: T, W, G, huidig } = require('./taal');
const fs = require('fs'); const path = require('path');
const wettelijk = require('./wettelijk');
const { typeNaam } = require('./sitetype');
const LOGO = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, '..', 'assets', 'logo.png')).toString('base64');
const CATS = [
  // Gewichten sinds het blok Privacy en wettelijk (december 2026): de 10 punten komen van Veiligheid (-5), Snelheid (-2) en Vindbaarheid (-3).
  { id: 'veiligheid', naam: 'Veiligheid en security', gewicht: 30, uitleg: 'Is de site beveiligd volgens de gangbare afspraken?' },
  { id: 'klant', naam: 'Klantcontact en aanvragen', gewicht: 25, uitleg: 'Kunnen klanten u bereiken en werken uw formulieren?' },
  { id: 'werking', naam: 'Werking en betrouwbaarheid', gewicht: 20, uitleg: 'Werken pagina\'s, links en onderdelen zonder fouten?' },
  { id: 'privacy', naam: 'Privacy en wettelijke info', gewicht: 10, uitleg: 'Vraagt de site toestemming en staat de verplichte info erop?' },
  { id: 'snelheid', naam: 'Snelheid', gewicht: 8, uitleg: 'Laden de pagina\'s vlot genoeg?' },
  { id: 'vindbaarheid', naam: 'Vindbaarheid', gewicht: 7, uitleg: 'Vinden zoekmachines al uw pagina\'s?' },
];
// Een portal achter een login: geen vindbaarheid of wettelijke vermeldingen, wel aanmelden en toegang.
const CATS_PORTAAL = [
  { id: 'veiligheid', naam: 'Veiligheid en security', gewicht: 30, uitleg: 'Is de portal beveiligd volgens de gangbare afspraken?' },
  { id: 'klant', naam: 'Aanmelden en toegang', gewicht: 25, uitleg: 'Werkt het aanmelden en is de rest afgeschermd?' },
  { id: 'werking', naam: 'Werking en betrouwbaarheid', gewicht: 35, uitleg: 'Openen de schermen zonder fouten en met hun gegevens?' },
  { id: 'snelheid', naam: 'Snelheid', gewicht: 10, uitleg: 'Laden de schermen vlot genoeg?' },
];
const catsVan = (modus) => (modus === 'portaal' ? CATS_PORTAAL : CATS);
// Plafond: een ernstig veiligheidsprobleem begrenst de totaalscore, zodat het rapport nooit groen kan zijn.
const PLAFOND_VEILIGHEID_HOOG = 60;   // minstens één veiligheidsprobleem met hoge prioriteit
const PLAFOND_VEILIGHEID_LAAG = 74;   // veiligheidsscore onder 70: hoogstens "Voldoende"
const AFTREK = { hoog: 35, middel: 15, laag: 7, 'te beoordelen': 5 };
const AANWIJZING = 0.5; // een aanwijzing (bv. een versie met een gekend lek, niet uitgeprobeerd) telt voor de helft

// Veiligheid in vijf onderdelen. De score Veiligheid is die van het zwakste onderdeel.
const SUB = [
  { id: 'software', naam: 'Software en plugins' },
  { id: 'lekken', naam: 'Gegevenslekken' },
  { id: 'email', naam: 'E-mail en domein' },
  { id: 'inloggen', naam: 'Inloggen en wachtwoorden' },
  { id: 'browser', naam: 'Browserbescherming' },
];
// Bij een portal: geen plugins, en e-mailrecords horen niet bij het (sub)domein van een webapp.
const subNaam = (x, modus) => W(modus === 'portaal' ? ({ software: 'Software', email: T`Domein en certificaat` }[x.id] || x.naam) : x.naam);
function subOf(k) {
  if (/^sec\|(php-eol|versie-headers|api-versie-headers|server-eol|lek-versie|geoserver-versie|jquery-oud|bootstrap-oud|cms-versie|cms-lek|plugin-versies|plugin-lek|wp-readme|php-root|php-functies)/.test(k)) return 'software';
  if (/^sec\|(spf|dmarc|www-dubbel|security-txt)/.test(k) || k.startsWith('cert|') || k === 'https-redirect') return 'email';
  if (/^sec\|(login-publiek|xmlrpc|ww-in-url|ww-ander-domein)/.test(k) || /portaal\|(token-opslag|zonder-aanmelden|api-zonder-sessie|api-open|afmelden|sessie-lang|geen-tweede-stap)$/.test(k)) return 'inloggen';
  if (k.startsWith('header|') || k.startsWith('mixed|') || /^sec\|(cookies|formulier-http|api-cors)/.test(k)) return 'browser';
  return 'lekken'; // gevoelige bestanden, mapinhoud, gebruikersnamen, taak- en beheerpagina's, sleutels in code, API
}
const GRIJS = '#6b7386';
// dekking: 'volledig', 'beperkt' (in de veilige versie maar deels gecontroleerd) of 'niet' (niet gemeten).
// Zonder meldingen zegt een onderdeel alleen "geen aanwijzingen" als het echt gecontroleerd werd.
function licht(sub, score, items, platform, dekking = 'volledig') {
  const n = Array.isArray(items) ? items.length : items;
  const ernstig = Array.isArray(items) && items.some((f) => f.dringend || f.prioriteit === 'hoog' || f.prioriteit === 'middel');
  if (sub === 'software' && !n && platform?.gehost) return { t: T`beheerd door platform`, c: GRIJS };
  if (!n && dekking === 'niet') return { t: T`niet gemeten`, c: GRIJS };
  if (!n && dekking === 'beperkt') return { t: T`beperkt gecontroleerd`, c: GRIJS };
  if (!n) return { t: T`geen aanwijzingen`, c: '#1c6b3a' };
  if (!ernstig && score >= 85) return { t: T`in orde`, c: '#1c6b3a' }; // alleen lage, niet-dringende punten
  if (score >= 60) return { t: T`aandacht`, c: '#b45d00' };
  return { t: T`probleem`, c: '#9b1c1c' };
}
// gewicht: bevindingen die samen één onderwerp zijn (bv. de regels van een toegankelijkheidstoets) wegen samen niet zwaarder dan twee gewone.
const aftrek = (f) => (AFTREK[f.prioriteit] || 5) * (f.zekerheid === 'aanwijzing' ? AANWIJZING : 1) * (f.gewicht ?? 1);

// Een portal heeft geen webdeveloper en hostingpartij, wel een ontwikkelteam en een platformteam.
const wiePortaal = (w) => String(w || '').replace(/de hostingpartij/g, 'het platformteam').replace(/Webdeveloper/g, 'Ontwikkelteam').replace(/webdeveloper/g, 'ontwikkelteam').replace(/Hostingpartij/g, 'Platformteam').replace(/hostingpartij/g, 'platformteam');
// Per soort bevinding: categorie, groep (om gelijkaardige meldingen samen te nemen), advies en wie.
// De rol in het Engels: eerst letterlijk opzoeken, anders woord per woord.
const wieEngels = (w) => { const v = W(w); return v !== w || huidig() !== 'en' ? v : String(w).replace(/het platformteam/g, 'the platform team').replace(/het ontwikkelteam/g, 'the development team').replace(/Ontwikkelteam/g, 'Development team').replace(/ontwikkelteam/g, 'development team').replace(/Platformteam/g, 'Platform team').replace(/platformteam/g, 'platform team').replace(/ of /g, ' or ').replace(/, samen met /g, ', together with ').replace(/, eventueel met /g, ', possibly with ').replace(/wie de inhoud beheert/g, 'whoever manages the content'); };
function rule(f, platform) {
  const r = regel(f, platform);
  return f.portaal ? { ...r, wie: wiePortaal(r.wie), advies: r.advies.replace('bij de hostingpartij bevestigen dat ze beveiligingsfixes (backports) toepast', 'laten bevestigen dat beveiligingsfixes teruggezet worden (backports)').replace(/de koppeling/g, 'de dienst') } : r;
}
function regel(f, platform) {
  const k = f.key;
  const hosted = !!platform?.gehost;
  if (k.startsWith('wet|')) return wettelijk.regel(f);
  if (k.startsWith('portaal|') || k.startsWith('test|portaal|')) {
    const P = { 'api-server': ['werking', 'De oorzaak in de serverlogboeken opzoeken en herstellen.'], 'api-geweigerd': ['werking', 'Nagaan of de gebruiker iets mist; zo niet, het verzoek niet meer versturen.'],
      'token-opslag': ['veiligheid', 'De aanmelding in een HttpOnly-cookie bewaren, of de geldigheid kort houden.'], namen: ['werking', 'Elke knop en elk veld een tekst of label geven.'], taal: ['werking', 'De taal instellen op de pagina en mee wijzigen met de taalkeuze.'],
      schermen: ['werking', 'De genoemde schermen openen en herstellen.'], 'aangemeld-blijven': ['klant', 'De sessie bewaren na het herladen van een pagina.'],
      'zonder-aanmelden': ['veiligheid', 'Vandaag nog nagaan welke gegevens open staan en ze afschermen op de server.'], 'smal-scherm': ['werking', 'De opmaak aanpassen voor smalle schermen, als die gebruikt worden.'],
      'api-zonder-sessie': ['veiligheid', 'Vandaag nog op de server een geldige sessie eisen voor deze adressen.'], 'api-open': ['veiligheid', 'Bevestigen dat deze adressen openbaar bedoeld zijn; anders een aanmelding eisen.'],
      afmelden: ['veiligheid', 'Bij het afmelden de sessie of het token ook op de server ongeldig maken.'], 'sessie-lang': ['veiligheid', 'De geldigheid van het toegangstoken inkorten en werken met een vernieuwtoken dat de server kan intrekken.'],
      'geen-tweede-stap': ['veiligheid', 'Een tweede aanmeldstap verplichten, minstens voor beheerders.'], 'geheim-in-antwoord': ['veiligheid', 'De waarde uit het antwoord weglaten of afschermen, en alleen tonen op het moment van aanmaken.'],
      'storing-melding': ['werking', 'Bij een mislukte gegevensvraag en zonder netwerk een duidelijke waarschuwing tonen.'], 'live-herstel': ['werking', 'De live verbinding automatisch opnieuw opzetten, en tonen wanneer ze weg is.'] }[k.split('|').pop()] || ['werking', 'Laten nakijken.'];
    return { cat: P[0], groep: k, probleem: f.titel || f.klant, advies: P[1], wie: 'Webdeveloper' };
  }
  if (k.startsWith('a11y|')) return { cat: 'werking', groep: 'a11y', probleem: 'De portal voldoet op enkele punten niet aan WCAG 2.2 niveau AA (toegankelijkheid).', advies: k === 'a11y|focus-zichtbaar' ? 'Elk bedienbaar element een duidelijk zichtbare focusstijl geven.' : 'Het element aanpassen volgens de uitleg bij de regel, en de herkeuring afwachten.', wie: 'Webdeveloper' };
  if (k.startsWith('sec|')) {
    const ADV = { 'php-eol': 'Overstappen naar een ondersteunde PHP-versie (8.3 of nieuwer), na een test door de webdeveloper.', 'php-eol-binnenkort': 'De overstap naar een nieuwere PHP-versie inplannen.',
      'versie-headers': 'Versie-informatie in de serverantwoorden verbergen.', 'jquery-oud': 'jQuery en het thema of de plugin die het meebrengt bijwerken.', 'bootstrap-oud': 'Bootstrap bijwerken.',
      'cms-versie': 'CMS, thema en plugins up-to-date houden en de versie verbergen.', 'plugin-versies': 'Alle plugins nakijken op updates en bekende lekken; ongebruikte verwijderen.',
      cookies: 'Cookies de vlaggen Secure, HttpOnly en SameSite geven.', 'formulier-http': 'Alle formulieren via https laten verzenden.', bestand: 'Het bestand onmiddellijk verwijderen of afschermen en eventuele wachtwoorden wijzigen.',
      'directory-listing': 'Het tonen van mapinhoud uitzetten.', 'login-publiek': 'Tweestapsverificatie, sterke wachtwoorden en een limiet op inlogpogingen instellen.',
      'wp-gebruikers': 'De gebruikerslijst afschermen voor bezoekers.', xmlrpc: 'XML-RPC uitzetten als het niet gebruikt wordt.', 'wp-readme': 'Het bestand verwijderen.',
      spf: 'Een SPF-record toevoegen dat alleen uw eigen mailservers toelaat.', dmarc: 'Een DMARC-record toevoegen, eerst observeren en daarna strenger zetten.',
      'plugin-lek': 'De plugin bijwerken naar de versie waarin het probleem opgelost is, of verwijderen als er geen oplossing is.', 'cms-lek': 'WordPress bijwerken naar de laatste versie.',
      'ww-in-url': 'Inlogformulieren laten versturen met POST, nooit via de adresbalk.', 'ww-ander-domein': 'Nagaan of dat domein vertrouwd is; anders het formulier naar de eigen site laten versturen.',
      'geheim-in-code': 'De sleutel intrekken, een nieuwe aanmaken en die niet meer in publieke bestanden zetten.', 'wachtwoord-in-code': 'Nagaan of het een echt wachtwoord is; zo ja, wijzigen en uit de code halen.',
      'api-velden': 'Nagaan of deze gegevens openbaar bedoeld zijn; zo niet, afschermen voor bezoekers.', 'php-root': 'De webserver onder een eigen gebruiker zonder extra rechten laten draaien.',
      'php-functies': 'Functies die servercommando\'s uitvoeren uitschakelen als de site ze niet nodig heeft.',
      'api-actie': 'Nagaan of elke actieroute van de koppeling alleen werkt voor wie dat mag.', 'api-docs': 'De API-beschrijving afschermen als ze niet voor het publiek bedoeld is, en een testconsole van de live site halen.',
      'api-fout': 'Technische fouten op de server loggen en de bezoeker een algemene melding tonen.', 'api-cors': 'De koppeling alleen openzetten voor de eigen domeinen.',
      'api-versie-headers': 'Versie-informatie in de antwoorden van de koppeling verbergen.', 'server-eol': 'Upgraden naar een ondersteunde versie, of bij de hostingpartij bevestigen dat ze beveiligingsfixes (backports) toepast.', 'api-sleutel-extern': 'De sleutel in het beheerpaneel van de dienst beperken tot het eigen domein.',
      'lek-versie': 'Bijwerken naar een versie waarin de gemelde lekken hersteld zijn, of per lek nagaan of de portal het kwetsbare onderdeel gebruikt.', 'geoserver-versie': 'De versie van GeoServer laten bevestigen en zo nodig bijwerken.',
      'api-cors-weerkaatst': 'Bevestigen dat de cookie alleen niet volstaat als aanmelding. Volstaat ze wel, dan vreemde herkomsten niet meer toelaten samen met cookies.', 'api-cors-open': 'Bevestigen dat de API bewust open is voor andere domeinen, en het ticket met die reden op de aanvaard-lijst zetten.' };
    const sub = k.split('|')[1];
    return { cat: 'veiligheid', groep: k.startsWith('sec|bestand') ? 'sec|bestand' : k, probleem: f.titel || f.klant, advies: ADV[sub] || 'Laten nakijken.', wie: f.wie || 'Webdeveloper' };
  }
  if (k === 'tel-link') return { cat: 'klant', groep: k, probleem: 'De telefoonlink werkt niet: klikken geeft een foutpagina in plaats van te bellen.', advies: 'De link aanpassen naar een echte bel-link (tel:).', wie: 'Webdeveloper' };
  if (k === 'beheerpaginas') return { cat: 'veiligheid', groep: k, probleem: 'Beheer- of installatiepagina\'s zijn publiek bereikbaar.', advies: 'Afschermen met een wachtwoord of IP-beperking en verwijderen wat niet nodig is.', wie: 'Webdeveloper, samen met de hostingpartij' };
  if (k === 'taakpaginas') return { cat: 'veiligheid', groep: k, probleem: 'Interne taakpagina\'s (bv. product-synchronisatie) zijn publiek bereikbaar.', advies: 'Afschermen met een geheime sleutel of via de server laten draaien, en uit de sitemap halen.', wie: 'Webdeveloper' };
  if (k === 'home-contact') return { cat: 'klant', groep: k, probleem: 'Op de startpagina staan geen contactgegevens.', advies: 'Telefoon en e-mailadres in de voettekst of op de startpagina zetten, of een duidelijke knop naar Contact.', wie: 'Wie de inhoud van de site beheert' };
  if (k === 'home-tekst') return { cat: 'vindbaarheid', groep: k, probleem: 'De startpagina bevat bijna geen tekst.', advies: 'Een korte zin toevoegen over wie u bent, wat u doet en waar, met een knop naar uw werk.', wie: 'Webdeveloper of wie de inhoud beheert' };
  if (k === 'kopiepaginas') return { cat: 'vindbaarheid', groep: k, probleem: 'Er staan kopie- of testpagina\'s publiek online.', advies: 'Kopie- en testpagina\'s verwijderen, of verbergen voor bezoekers en zoekmachines.', wie: 'Wie de inhoud van de site beheert' };
  if (k.startsWith('test|formulier-validatie')) return { cat: 'klant', groep: k, probleem: 'Het formulier controleert niet of verplichte velden ingevuld zijn.', advies: 'Verplichte velden laten controleren voor het versturen, met een duidelijke foutmelding.', wie: 'Webdeveloper' };
  if (k.startsWith('test|menu')) return { cat: 'werking', groep: k, probleem: 'Niet alle menu-items werken.', advies: 'Kapotte menu-items herstellen of uit het menu halen.', wie: 'Webdeveloper' };
  if (k.startsWith('test|zoeken')) return { cat: 'werking', groep: k, probleem: 'De zoekfunctie geeft geen resultaat.', advies: 'Zoekfunctie nakijken en testen met enkele gangbare zoekwoorden.', wie: 'Webdeveloper' };
  if (k.startsWith('test|klantreis|webshop')) return { cat: 'klant', groep: k, probleem: k.includes('zoeken') ? 'Wie in de webshop een product zoekt, vindt het niet.' : 'Klanten raken in de webshop niet tot aan de kassa.', advies: k.includes('zoeken') ? 'De zoekfunctie van de webshop laten nakijken, ook op productnamen.' : 'De weg van productpagina over mandje naar kassa zelf doorlopen en laten herstellen waar hij vastloopt.', wie: 'Webdeveloper' };
  if (k.startsWith('test|klantreis|reservatie')) return { cat: 'klant', groep: k, probleem: 'Klanten raken niet vlot tot aan het bevestigen van een reservatie.', advies: 'Een duidelijke knop "Reserveren" op de startpagina en het reservatieformulier laten nakijken.', wie: 'Webdeveloper of de reservatiedienst' };
  if (k.startsWith('test|klantreis|offerte')) return { cat: 'klant', groep: k, probleem: 'Het offerteformulier is niet volledig in te vullen.', advies: 'Het offerteformulier zelf eens invullen en laten herstellen wat vastloopt.', wie: 'Webdeveloper' };
  if (k.startsWith('test|klantreis|contact')) return { cat: 'klant', groep: k, probleem: 'Via het menu vinden bezoekers niet hoe ze u bereiken.', advies: 'Een menu-item Contact met telefoon, e-mail of formulier.', wie: 'Webdeveloper of wie de inhoud beheert' };
  { const NIEUW = {
    'inhoud-artikel': ['klant', 'Lezers kunnen een artikel niet openen of lezen.', 'Een artikel openen vanuit de lijst en laten herstellen wat vastloopt.', 'Webdeveloper'],
    'inhoud-datum': ['werking', 'Bij artikels staat geen datum.', 'De publicatiedatum tonen bij elk artikel.', 'Webdeveloper'],
    'inhoud-zoeken': ['werking', 'Wie een artikel zoekt, vindt het niet.', 'De zoekfunctie laten nakijken, ook op woorden uit de titel.', 'Webdeveloper'],
    'inhoud-rss': ['werking', 'De RSS-feed werkt niet.', 'De RSS-feed herstellen, of de verwijzing ernaar weghalen.', 'Webdeveloper'],
    'landing-knop': ['klant', 'Op een gsm staat de knop of het formulier niet meteen in beeld.', 'De knop hoger zetten, zodat ze zonder scrollen zichtbaar is.', 'Webdeveloper of wie de inhoud beheert'],
    'landing-formulier': ['klant', 'Het formulier van de landingspagina is niet volledig in te vullen.', 'Het formulier zelf eens invullen en laten herstellen wat vastloopt.', 'Webdeveloper'],
    'landing-campagne': ['werking', 'Campagnelinks met UTM-codes komen niet goed aan.', 'De doorverwijzing aanpassen zodat de codes behouden blijven.', 'Webdeveloper'],
    'portfolio-project': ['klant', 'Een project openen of de beelden ervan bekijken lukt niet.', 'De projectpagina openen en ontbrekende beelden terugplaatsen.', 'Wie de inhoud beheert, met de webdeveloper'],
  }[k.split('|')[2]]; if (k.startsWith('test|klantreis|') && NIEUW) return { cat: NIEUW[0], groep: k, probleem: NIEUW[1], advies: NIEUW[2], wie: NIEUW[3] }; }
  if (k.startsWith('test|klantreis|gsm-menu')) return { cat: 'werking', groep: k, probleem: 'Het menu werkt niet goed op een gsm.', advies: 'Het menu op een smartphone laten testen en herstellen.', wie: 'Webdeveloper' };
  if (k.startsWith('test|eigen-')) return { cat: 'werking', groep: k, probleem: f.klant, advies: 'De pagina laten nakijken.', wie: 'Webdeveloper of wie de inhoud beheert' };
  if (k.startsWith('test|contactgegevens')) return { cat: 'klant', groep: k, probleem: 'Op de startpagina staan geen telefoon of e-mailadres.', advies: 'Telefoonnummer en e-mailadres zichtbaar maken in de kop of voettekst.', wie: 'Wie de teksten van de site beheert' };
  if (k.startsWith('pagina-fout')) return { cat: 'werking', groep: 'pagina-fout', probleem: 'Sommige pagina\'s tonen een serverfout.', advies: 'De oorzaak in de serverlogboeken opzoeken en herstellen.', wie: 'Webdeveloper, samen met de hostingpartij' };
  if (k.startsWith('extern|ongepast')) return { cat: 'klant', groep: 'extern-ongepast', probleem: f.titel || 'Een link leidt naar een ongepaste website.', advies: 'De link vandaag nog verwijderen en bij de eigenaar van de gelinkte site het juiste adres vragen.', wie: 'Wie de inhoud van de site beheert' };
  if (k.startsWith('extern|geparkeerd')) return { cat: 'klant', groep: 'extern-geparkeerd', probleem: 'Een link leidt naar een domeinnaam die te koop staat.', advies: 'De link verwijderen of vervangen door het nieuwe adres van die organisatie.', wie: 'Wie de inhoud van de site beheert' };
  if (k.startsWith('extern|ander-domein')) return { cat: 'werking', groep: 'extern-ander', probleem: 'Een link stuurt door naar een andere website dan vermeld.', advies: 'Nakijken of dat nog de bedoelde site is en de link bijwerken.', wie: 'Wie de inhoud van de site beheert' };
  if (k.startsWith('link|')) return { cat: 'werking', groep: 'link', probleem: 'Er zijn links die naar een foutpagina leiden.', advies: 'Links aanpassen, de pagina of het document terugplaatsen, of een doorverwijzing instellen.', wie: 'Webdeveloper of wie de inhoud beheert' };
  if (k.startsWith('ontbreekt|afbeelding')) return { cat: 'werking', groep: 'ontbreekt-afb', probleem: 'Er ontbreken afbeeldingen.', advies: 'Afbeeldingen opnieuw uploaden of de verwijzing verwijderen.', wie: 'Wie de inhoud beheert' };
  if (f.nietOpgevangen) return { cat: 'werking', groep: k, probleem: `${f.titel}.`, advies: 'Het antwoord opvangen in de code, of de gegevensvraag niet sturen.', wie: 'Webdeveloper' };
  if (k.startsWith('ontbreekt|') || k.startsWith('script|')) return { cat: 'werking', groep: 'technisch', probleem: f.portaal ? 'Op sommige schermen lopen scripts vast of ontbreken bestanden.' : 'Op de pagina\'s ontbreken bestanden of lopen scripts vast.', advies: f.portaal ? 'De scriptfouten uit het technische rapport nabootsen en herstellen.' : 'Opruimen na de laatste update van de site of paginabouwer, ontbrekende onderdelen herstellen.', wie: 'Webdeveloper' };
  if (k === 'traag') return { cat: 'snelheid', groep: k, probleem: f.portaal ? f.klant : 'De pagina\'s laden traag.', advies: f.portaal ? (f.aantal === 1 ? 'Het trage scherm nakijken: trage API-oproepen, grote bestanden of ontbrekende caching.' : 'De trage schermen nakijken: trage API-oproepen, grote bestanden of ontbrekende caching.') : 'Afbeeldingen verkleinen, caching en compressie aanzetten, overbodige plugins en bestanden verwijderen.', wie: 'Webdeveloper, eventueel met de hostingpartij' };
  if (k === 'header|csp-report-only') return { cat: 'veiligheid', groep: k, probleem: 'De Content-Security-Policy is ingesteld, maar staat op report-only en wordt dus niet afgedwongen.', advies: f.meldadres === false ? 'Een meldadres toevoegen of de policy in een testomgeving nakijken, en ze daarna afdwingend instellen (Content-Security-Policy in plaats van alleen Report-Only).' : 'De gemelde overtredingen nakijken en daarna de policy afdwingend instellen (Content-Security-Policy in plaats van alleen Report-Only).', wie: hosted ? `Platform (${platform.naam}), via webdeveloper` : 'Webdeveloper' };
  if (k.startsWith('header|')) return { cat: 'veiligheid', groep: 'header', probleem: 'Enkele aanbevolen beveiligingsinstellingen ontbreken.', advies: hosted ? 'Deze instellingen worden door het platform beheerd. Navragen of ze ingesteld kunnen worden; zo niet, is dit een aanvaardbaar risico.' : 'De ontbrekende beveiligingsheaders instellen op de server. Dit is meestal een kleine ingreep.', wie: hosted ? `Platform (${platform.naam}), via webdeveloper` : 'Hostingpartij of webdeveloper' };
  if (k.startsWith('cert|')) return { cat: 'veiligheid', groep: 'cert', probleem: 'Het websitecertificaat vervalt binnenkort.', advies: 'Automatische verlenging van het certificaat laten instellen of nakijken.', wie: 'Hostingpartij' };
  if (k === 'https-redirect') return { cat: 'veiligheid', groep: k, probleem: 'Bezoekers worden niet altijd naar de beveiligde versie (https) gestuurd.', advies: 'Een permanente doorverwijzing van http naar https instellen.', wie: 'Hostingpartij of webdeveloper' };
  if (k.startsWith('mixed|')) return { cat: 'veiligheid', groep: 'mixed', probleem: 'Sommige onderdelen worden onbeveiligd geladen.', advies: 'Alle verwijzingen naar https omzetten.', wie: 'Webdeveloper' };
  if (k === 'sitemap') return { cat: 'vindbaarheid', groep: k, probleem: 'Zoekmachines vinden geen sitemap.', advies: 'Een sitemap laten aanmaken en aanmelden bij Google Search Console.', wie: 'Webdeveloper' };
  return { cat: 'werking', groep: k, probleem: f.klant, advies: 'Laten nakijken.', wie: 'Webdeveloper' };
}

function label(s) {
  if (s >= 85) return { t: T`Goed`, c: '#1c6b3a' };
  if (s >= 65) return { t: T`Voldoende`, c: '#5f7d1f' };
  if (s >= 40) return { t: T`Aandacht nodig`, c: '#b45d00' };
  return { t: T`Dringend`, c: '#9b1c1c' };
}

// Een onderdeel telt mee in de score als er iets gevonden werd, of als het volledig gecontroleerd werd.
// Een onderdeel dat niet of maar beperkt gecontroleerd werd en niets opleverde, krijgt geen score (null):
// 100 zou dan een meetplafond zijn, geen bewijs dat alles in orde is.
function scoreSite(findings, tests, cases, platform, dekking = {}, modus = null) {
  const CATS = catsVan(modus);
  const per = Object.fromEntries(CATS.map((c) => [c.id, { score: 100, items: [] }]));
  const subs = Object.fromEntries(SUB.map((x) => [x.id, { score: 100, items: [] }]));
  for (const f of findings) {
    const r = rule(f, platform); per[r.cat].items.push({ f, r });
    if (r.cat === 'veiligheid') { const sb = subs[subOf(f.key)]; sb.score -= aftrek(f); sb.items.push(f); } else per[r.cat].score -= aftrek(f);
  }
  for (const x of SUB) {
    const sb = subs[x.id]; sb.dekking = dekking[x.id] || 'volledig';
    sb.score = Math.max(0, Math.round(sb.score)); sb.licht = licht(x.id, sb.score, sb.items, platform, sb.dekking);
    sb.telt = sb.items.length > 0 || sb.dekking === 'volledig'; if (!sb.telt) sb.score = null;
  }
  const gemeten = SUB.filter((x) => subs[x.id].telt);
  per.veiligheid.score = gemeten.length ? Math.min(...gemeten.map((x) => subs[x.id].score)) : null; // het zwakste gecontroleerde onderdeel telt volledig
  per.veiligheid.subs = subs;
  // Klantcontact is maar deels beoordeeld als formuliertests niet konden lopen.
  const skipped = tests.filter((t) => t.status === 'skipped');
  const partial = new Set(); if (skipped.some((t) => /formulier/i.test(t.title))) partial.add('klant');
  for (const c of CATS) if (per[c.id].score !== null) per[c.id].score = Math.max(0, Math.round(per[c.id].score));
  // Een categorie zonder meting (score null) telt niet mee; de andere gewichten worden herschaald.
  const metScore = CATS.filter((c) => per[c.id].score !== null);
  let total = Math.round(metScore.reduce((a, c) => a + per[c.id].score * c.gewicht, 0) / metScore.reduce((a, c) => a + c.gewicht, 0));
  let cap = null;
  if (per.veiligheid.items.some((x) => x.f.prioriteit === 'hoog')) cap = PLAFOND_VEILIGHEID_HOOG;
  else if (per.veiligheid.score !== null && per.veiligheid.score < 70) cap = PLAFOND_VEILIGHEID_LAAG;
  const uncapped = total; if (cap !== null && total > cap) total = cap; else cap = null;
  return { total, uncapped, cap, per, partial };
}

function actions(findings, platform) {
  const order = { hoog: 0, middel: 1, laag: 2, 'te beoordelen': 3 };
  const g = new Map();
  for (const f of findings) {
    const r = rule(f, platform);
    if (!g.has(r.groep)) g.set(r.groep, { ...r, prioriteit: f.prioriteit, n: 0, fs: [] });
    const a = g.get(r.groep); a.fs.push(f); a.n += f.aantal || 1; if (order[f.prioriteit] < order[a.prioriteit]) a.prioriteit = f.prioriteit; if (f.dringend) a.dringend = true;
  }
  // Bij een portal zegt de samenvatting precies om hoeveel schermen het gaat: "sommige schermen" is te zwaar voor één scherm.
  const t = g.get('technisch');
  if (t && t.fs[0].portaal) {
    const s = t.fs.filter((f) => f.key.startsWith('script|')); const m = t.fs.length - s.length; const namen = s.map((f) => f.scherm || f.pagina);
    if (s.length) {
      t.probleem = (s.length === 1 ? T`Op het scherm ${namen[0]} loopt een script vast` : T`Op ${s.length} schermen loopt een script vast: ${namen.slice(0, 3).join(', ')}${s.length > 3 ? T` en andere` : ''}`) + (m ? T`, en er ontbreken bestanden` : '') + '.';
      if (s.length === 1) t.advies = 'De scriptfout nabootsen met de stappen uit het technische rapport en herstellen.';
    } else { t.probleem = m === 1 ? T`Een bestand dat de portal nodig heeft, ontbreekt.` : T`${m} bestanden die de portal nodig heeft, ontbreken.`; t.advies = 'De ontbrekende bestanden terugplaatsen of de verwijzing verwijderen.'; }
  }
  // Wat dezelfde dag gemeld moet worden, staat altijd bovenaan.
  return [...g.values()].sort((a, b) => (b.dringend ? 1 : 0) - (a.dringend ? 1 : 0) || order[a.prioriteit] - order[b.prioriteit]);
}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const { prio } = require('./prio');

function renderSummary({ scan, findings, tests, cases, previousScores, maxActies = 5 }) {
  const host = new URL(scan.origin).hostname;
  const sc = scoreSite(findings, tests, cases, scan.platform, scan.security?.dekking, scan.modus); const CATS = catsVan(scan.modus); const L = label(sc.total);
  const allActs = actions(findings, scan.platform);
  const acts = allActs.slice(0, maxActies);
  const rest = allActs.slice(maxActies);
  if (rest.length) acts.push({ prioriteit: rest[0].prioriteit, probleem: T`Nog ${rest.length} ${['hoog', 'middel'].includes(rest[0].prioriteit) || rest[0].dringend ? (rest.length === 1 ? T`ander punt` : T`andere punten`) : rest.length === 1 ? T`kleiner punt` : T`kleinere punten`}: ${rest.slice(0, 3).map((a) => W(a.probleem).split(/(?<=[.!?])\s+(?=[A-Z])/)[0].replace(/\.$/, '')).join('; ')}${rest.length > 3 ? T`; en meer` : ''}.`, advies: T`Zie het technische rapport voor de details per punt.`, wie: [...new Set(rest.flatMap((a) => [/webdeveloper/i.test(a.wie) && T`Webdeveloper`, /hosting/i.test(a.wie) && !/e-mail/i.test(a.wie) && T`Hostingpartij`, /e-mail/i.test(a.wie) && 'E-mailbeheerder', /inhoud|teksten/i.test(a.wie) && T`Inhoudsbeheerder`, /ontwikkelteam/i.test(a.wie) && T`Ontwikkelteam`, /platformteam/i.test(a.wie) && T`Platformteam`, /platform\b(?!team)/i.test(a.wie) && 'Platform'].filter(Boolean)))].join(', '), n: 1 });
  const secHoog = sc.per.veiligheid.items.some((x) => x.f.prioriteit === 'hoog');
  const date = new Date(scan.scannedAt).toLocaleDateString(huidig() === 'en' ? 'en-GB' : 'nl-BE', { timeZone: 'Europe/Brussels', dateStyle: 'long' });
  const delta = previousScores ? sc.total - previousScores.total : null;
  const okTests = tests.filter((t) => t.status === 'passed').length; const judged = tests.filter((t) => t.status !== 'skipped').length;
  const good = [];
  // Geslaagde klantreizen eerst: die zeggen de zaakvoerder het meest.
  const passedCases = tests.filter((t) => t.status === 'passed').map((t) => cases.find((c) => c.id === t.id)).filter(Boolean);
  for (const c of [...passedCases.filter((c) => c.klantreis), ...passedCases.filter((c) => !c.klantreis)]) good.push(c.goed || c.titel);
  if (!findings.some((f) => f.key.startsWith('pagina-fout') || f.key === 'portaal|api-server')) good.push(scan.modus === 'portaal' ? T`Geen scherm geeft een serverfout` : 'Alle pagina\'s zijn bereikbaar');
  const pt = scan.modus === 'portaal';
  if (scan.httpsRedirect?.ok) good.push(T`${pt ? T`Gebruikers` : 'Bezoekers'} worden naar de beveiligde versie (https) gestuurd`);
  if (!findings.some((f) => f.key.startsWith('mixed|'))) good.push(T`Geen onbeveiligde onderdelen op de ${pt ? 'schermen' : 'pagina\'s'}`);
  if (!pt && !findings.some((f) => f.key.startsWith('script|'))) good.push(T`Geen scriptfouten gevonden`); // bij een portal zegt de testcase dit al
  const w = scan.wettelijk;
  if (w && w.diensten.some((d) => ['statistiek', 'advertentie', 'gedrag'].includes(d.soort)) && !findings.some((f) => f.key === 'wet|volgen-zonder-toestemming')) good.splice(1, 0, 'Statistieken starten pas na toestemming van de bezoeker');
  if (w?.ondernemingsnummer && w?.privacy && !findings.some((f) => /^wet\|(privacyverklaring|ondernemingsnummer)$/.test(f.key))) good.push('Privacyverklaring en ondernemingsnummer staan op de site');
  const wo = w ? wettelijk.overzicht(scan, findings) : null;
  const KLEUR = { 'in orde': '#1c6b3a', 'kan beter': '#b45d00', 'actie nodig': '#9b1c1c', 'n.v.t.': '#6b7386' };
  const R = 42, C = 2 * Math.PI * R;
  // Alleen aanwijzingen met prio High: het probleem is mogelijk, nog niet bevestigd. Zo staat het er dan ook.
  const mogelijk = pt && secHoog && sc.per.veiligheid.items.filter((x) => x.f.prioriteit === 'hoog').every((x) => x.f.zekerheid === 'aanwijzing' && !x.f.dringend);
  const intro = mogelijk ? (sc.cap !== null ? '' : T`Er is mogelijk een ernstig veiligheidsprobleem. `) + T`Bevestig eerst de tickets met prio High.` : sc.cap !== null || secHoog ? T`Er is een ernstig veiligheidsprobleem dat u best snel laat oplossen.` : sc.total >= 85 ? T`${scan.modus === 'portaal' ? T`De portal` : 'Uw website'} is in goede staat. Er zijn enkele kleine verbeterpunten.`
    : sc.total >= 65 ? scan.modus === 'portaal' ? T`De portal werkt, maar er zijn punten die gebruikers hinderen.` : 'Uw website werkt, maar er zijn punten die bezoekers hinderen of het vertrouwen kunnen schaden.'
    : T`Er zijn problemen die ${scan.modus === 'portaal' ? T`het dagelijks gebruik verstoren` : 'klanten kunnen kosten'}. Laat ze best op korte termijn oplossen.`;

  return { scores: { total: sc.total, zonderPlafond: sc.uncapped, plafond: sc.cap, per: Object.fromEntries(CATS.map((c) => [c.id, sc.per[c.id].score])),
    veiligheidOnderdelen: Object.fromEntries(SUB.map((x) => [x.id, sc.per.veiligheid.subs[x.id].score])) }, html: `<!doctype html><html lang="${huidig()}"><head><meta charset="utf-8">
<title>Websitekeuring ${esc(host)} · ${T`samenvatting`}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}
body{margin:0;font:12.5px/1.45 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1d2433;background:#e9ecf1}
.page{width:210mm;height:297mm;margin:0 auto;background:#fff;padding:10mm 15mm 8mm;display:flex;flex-direction:column;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #1f5f8b;padding-bottom:8px}
.eyebrow{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:#5b6475}h1{margin:2px 0 0;font-size:22px;white-space:nowrap}.meta{color:#5b6475;font-size:11.5px;text-align:right}
.hero{display:flex;gap:22px;align-items:center;margin:8px 0 4px}.ring{flex:none;width:104px;height:104px;position:relative}
.ring .num{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.ring b{font-size:31px;line-height:1}.ring span{font-size:11px;color:#5b6475}
.verdict b{font-size:19px}.verdict p{margin:4px 0 0;font-size:13px;color:#33394a;max-width:120mm}
.cats{display:grid;grid-template-columns:1fr;gap:5px;margin:4px 0 2px}
.cat{display:grid;grid-template-columns:80mm 1fr 14mm;align-items:center;gap:10px}.cat .n{font-weight:600;line-height:1.25}.cat .ex{display:block;font-weight:400;color:#5b6475;font-size:10.5px}
.bar{height:10px;background:#eef1f5;border-radius:5px;overflow:hidden}.bar i{display:block;height:100%;border-radius:5px}.cat .s{text-align:right;font-weight:650}
h2{font-size:14px;margin:8px 0 4px}
table{width:100%;border-collapse:collapse;font-size:10.5px;line-height:1.3}th{text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:#5b6475;padding:5px 6px;border-bottom:1.5px solid #d5dae2}
td{padding:3px 6px;border-bottom:1px solid #e8ebf0;vertical-align:top}.u{display:inline-block;padding:1px 7px;border-radius:9px;font-size:10.5px;font-weight:650;white-space:nowrap}
.who{font-weight:600;color:#1f5f8b}.good{display:flex;flex-wrap:wrap;gap:6px 14px;margin:0;padding:0;list-style:none;font-size:12px}.good li:before{content:'✓ ';color:#1c6b3a;font-weight:700}
.dos{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px}.do{background:#f2f6fa;border-left:4px solid #1f5f8b;padding:8px 11px;font-size:11.5px}.do ol,.do ul{margin:4px 0 0;padding-left:17px}
.subs{display:flex;flex-wrap:wrap;gap:2px 14px;margin:-1px 0 3px 4mm;font-size:10.5px;color:#33394a}.subs span{white-space:nowrap}.subs i{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:4px;vertical-align:0}
img.logo{height:30px;width:auto;display:block;margin-bottom:8px}.foot{margin-top:auto;padding-top:8px;border-top:1px solid #e3e6ec;color:#6b7386;font-size:9.5px}
@media print{body{background:#fff}.page{margin:0}}
</style></head><body><div class="page">
<div class="top"><div><img class="logo" src="${LOGO}" alt="websitekeuring.vlaanderen"><div class="eyebrow">${T`Samenvatting`}</div><h1>${esc(host)}</h1></div>
<div class="meta">${T`Keuring van`} ${esc(date)}<br>${scan.modus === 'veilig' ? 'Veilige keuring · ' : scan.modus === 'portaal' ? T`Portalkeuring, na aanmelding · ` : ''}${scan.sitetype ? `${esc(typeNaam(scan.sitetype))}${scan.sitetype.bevestigd ? '' : ' (niet bevestigd)'} · ` : ''}${scan.platform ? `Gebouwd met ${esc(scan.platform.naam)} · ` : ''}${scan.pages.length} ${scan.modus === 'portaal' ? T`schermen` : "pagina's"} · ${judged} ${scan.modus === 'portaal' ? T`testcases` : 'klantprocessen getest'}</div></div>

<div class="hero"><div class="ring"><svg width="104" height="104" viewBox="0 0 104 104"><circle cx="52" cy="52" r="${R}" fill="none" stroke="#eef1f5" stroke-width="11"/>
<circle cx="52" cy="52" r="${R}" fill="none" stroke="${L.c}" stroke-width="11" stroke-linecap="round" stroke-dasharray="${(C * sc.total / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 52 52)"/></svg>
<div class="num"><b>${sc.total}</b><span>${T`op 100`}</span></div></div>
<div class="verdict"><b style="color:${L.c}">${L.t}</b>${delta !== null ? T` <span style="color:${delta >= 0 ? '#1c6b3a' : '#9b1c1c'};font-weight:600">(${delta >= 0 ? '+' : ''}${delta} sinds vorige keuring)</span>` : ''}
<p>${sc.cap !== null && mogelijk ? T`<span style="font-weight:650;color:#9b1c1c">Door een mogelijk ernstig veiligheidsprobleem, nog te bevestigen, is de score begrensd op ${sc.cap}</span> (zonder die begrenzing: ${sc.uncapped}). ` : sc.cap !== null ? T`<span style="font-weight:650;color:#9b1c1c">Door een ernstig veiligheidsprobleem is de score begrensd op ${sc.cap}</span> (zonder die begrenzing: ${sc.uncapped}). ` : ''}${intro} ${pt ? T`Hieronder staat per punt welk team het kan oplossen; de tickets staan in het technische rapport.` : 'U hoeft zelf niets technisch te doen: hieronder staat per punt wie het kan oplossen.'}</p></div></div>

<div class="cats">${CATS.map((c) => { const s = sc.per[c.id].score; const l = s === null ? { c: GRIJS } : label(s);
    return `<div class="cat"><div class="n">${W(c.naam)}<span class="ex">${W(c.uitleg)}</span></div><div class="bar"><i style="width:${s ?? 0}%;background:${l.c}"></i></div>
<div class="s" style="color:${l.c}">${s === null ? T`niet gemeten` : s}${sc.partial.has(c.id) ? '*' : ''}</div></div>${c.id === 'veiligheid' ? `<div class="subs">${SUB.map((x) => { const v = sc.per.veiligheid.subs[x.id].licht;
      return `<span><i style="background:${v.c}"></i>${subNaam(x, scan.modus)}: <b style="color:${v.c}">${v.t}</b></span>`; }).join('')}</div>` : ''}${c.id === 'privacy' && wo ? `<div class="subs">${(() => { const aandacht = wo.onderdelen.filter((x) => !x.nvt && x.toestand !== 'in orde'); const goed = wo.onderdelen.filter((x) => !x.nvt && x.toestand === 'in orde');
      return aandacht.map((x) => `<span><i style="background:${KLEUR[x.toestand]}"></i>${x.naam}: <b style="color:${KLEUR[x.toestand]}">${x.toestand}</b></span>`).join('') + (goed.length ? `<span><i style="background:${KLEUR['in orde']}"></i>${aandacht.length ? 'Overige' : 'Alle'} onderdelen: <b style="color:${KLEUR['in orde']}">in orde</b></span>` : ''); })()}</div>` : ''}`; }).join('')}</div>

${good.length ? T`<h2>Wat goed is</h2><ul class="good">${good.slice(0, 4).map((g) => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}

<h2>${T`Wat er moet gebeuren`}</h2>
${acts.length ? T`<table><tr><th style="width:17mm">Prio</th><th>Probleem</th><th>Oplossing</th><th style="width:36mm">Wie lost het op</th></tr>
${acts.map((a) => { const { naam: t, fg, bg } = prio(a.prioriteit, a.dringend); return `<tr><td><span class="u" style="color:${fg};background:${bg}">${t}</span></td><td>${esc(W(a.probleem))}${a.n > 1 ? ` <span style="color:#6b7386">(${a.n}×)</span>` : ''}</td><td>${esc(W(a.advies))}</td><td class="who">${esc(wieEngels(a.wie))}</td></tr>`; }).join('')}</table>`
    : T`<p>Er zijn geen problemen gevonden binnen de afgesproken controles.</p>`}

${pt ? T`<div class="dos"><div class="do"><b>Volgende stappen</b><ol>
<li>Bezorg het technische rapport en de ticketlijst (bevindingen.csv) aan het ontwikkelteam.</li>
<li>Plan de tickets met prio Very High, High en Medium in. Wat verwacht gedrag is, komt met een reden op de aanvaard-lijst.</li>
<li>Vraag na de herstelling een herkeuring: die toont per ticket of het opgelost is.</li></ol></div>
<div class="do"><b>Wat deze keuring niet bekeek</b><ul>
<li>Rollen en rechten: dat vraagt een tweede testaccount.</li>
<li>Alles wat iets wijzigt: aanmaken, opslaan, verwijderen, meldingen versturen.</li>
<li>De snelheid van een echt alarm. De volledige dekking staat in het technische rapport.</li></ul></div></div>` : `<div class="dos"><div class="do"><b>Volgende stappen</b><ol>
<li>Stuur beide rapporten naar uw webdeveloper${acts.some((a) => /Hosting/i.test(a.wie)) ? ' en uw hostingpartij' : ''}.</li>
<li>Vraag een prijs en planning voor de punten met prio Very High, High en Medium.</li>
<li>Vraag na de herstelling een herkeuring.</li></ol></div>
<div class="do"><b>Wat u zelf kunt doen</b><ul>
<li>Tweestapsverificatie op het beheer van uw site en op uw mailbox.</li>
<li>Een wachtwoordmanager, met een apart lang wachtwoord per account.</li>
<li>Een eigen login per medewerker, geen gedeelde.</li></ul></div></div>`}

<div class="foot">${scan.portaal?.schermlezers === 'niet ondersteund' ? T`Punten die alleen voor schermlezers gelden, tellen niet mee: de portal ondersteunt ze bewust niet. ` : ''}${sc.partial.size ? T`* Deels beoordeeld: niet alle tests in deze categorie konden uitgevoerd worden. ` : ''}${okTests}/${judged} ${scan.modus === 'portaal' ? T`testcases slaagden` : 'geteste klantprocessen werkten'}.
${T`De score is een richtwaarde op basis van de gevonden meldingen en hun ernst; voor Veiligheid telt het zwakste gecontroleerde onderdeel, en een aanwijzing telt voor de helft. "Beperkt gecontroleerd" betekent: niets gevonden, maar niet alles kon bekeken worden; dat onderdeel krijgt geen score. Een waarschuwing is geen bewijs van een beveiligingslek; de keuring meldt alleen wat binnen de afgesproken controles zichtbaar was. Ze is informatief, gebeurde met uw toestemming en geeft geen garantie dat de ${pt ? 'portal' : 'site'} veilig of foutloos is. Beslissingen op basis van dit rapport neemt u zelf; Websitekeuring is daarvoor niet aansprakelijk. Details staan in het technische rapport.`}</div>
</div></body></html>` };
}

module.exports = { renderSummary, scoreSite, CATS, SUB, subOf, subNaam, rule };
