// La page du téléphone dans le vrai Safari d'iOS (simulateur d'iPhone, sur un Mac de GitHub), avec le vrai serveur,
// un faux PC et un faux R6 Cagoule. node scripts/essai-iphone.mjs <banc> <dossier des captures>
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [exe, sortie] = process.argv.slice(2), rates = [], mesures = {};
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const verifier = (quoi, vrai) => { console.log(vrai ? 'ok  ' : 'RATÉ', quoi); if (!vrai) rates.push(quoi); };
const simctl = (...a) => execFileSync('xcrun', ['simctl', ...a]).toString();
mkdirSync(sortie, { recursive: true });

const appareils = Object.entries(JSON.parse(simctl('list', 'devices', 'available', '-j')).devices).filter(([k]) => k.includes('iOS')).sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
const tel = appareils[1].find((d) => /^iPhone \d+ Pro$/.test(d.name)) || appareils[1].find((d) => /iPhone/.test(d.name));
mesures.appareil = `${tel.name}, ${appareils[0].split('.').at(-1)}`;
console.log(mesures.appareil);
try { simctl('boot', tel.udid); } catch { /* déjà allumé */ }
simctl('bootstatus', tel.udid, '-b');
const photo = (n) => simctl('io', tel.udid, 'screenshot', `${sortie}/${n}.png`);

const fichier = join(tmpdir(), 'pont.json'), pont = await createRequire(import.meta.url)('./faux-pont.cjs').lancer(fichier);
const banc = spawn(resolve(exe), [resolve('ui'), fichier, '47800']);
let dit = '', actions = '';
banc.stdout.on('data', (d) => (dit += d));
banc.stderr.on('data', (d) => (actions += d));
while (!/PRET.*\n/.test(dit)) await pause(100);
const invitation = () => { const [, port, , secret] = dit.trim().split('\n').at(-1).split(' '); return `http://127.0.0.1:${port}/#a=${secret}`; };

// Safari piloté par WebDriver : le protocole que Safari fournit lui-même
const pilote = spawn('safaridriver', ['-p', '4723', '--diagnose'], { stdio: 'inherit' });
let session = '', base = '';
// Selon la version, il n'écoute qu'en IPv4 ou qu'en IPv6
for (let i = 0; i < 60 && !base; i++) {
  for (const h of ['127.0.0.1', '[::1]']) if (!base && await fetch(`http://${h}:4723/status`).then((r) => r.ok, () => false)) base = `http://${h}:4723`;
  await pause(500);
}
console.log('pilote', base || 'muet');
async function wd(methode, chemin, corps) {
  const r = await fetch(`${base}${session && `/session/${session}`}${chemin}`, { method: methode, body: methode === 'POST' ? JSON.stringify(corps ?? {}) : undefined, signal: AbortSignal.timeout(120000) });
  const v = (await r.json()).value;
  if (v?.error) throw new Error(`${v.error} : ${v.message}`);
  return v;
}
const js = (script) => wd('POST', '/execute/sync', { script, args: [] });
async function jusqua(quoi, script, ms = 25000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pause(400)) { const r = await js(script).catch(() => null); if (r) return r; }
  verifier(quoi, false);
  return null;
}
const trouver = async (q) => Object.values(await wd('POST', '/element', { using: 'css selector', value: q }))[0];
/** Clic donné par la page elle-même : dans le simulateur, le pilote de Safari pose le doigt mais ne le relève jamais.
 *  Le vrai toucher est essayé dans WebKit (essai-webkit.mjs). */
const toucher = async (q) => { await trouver(q); await js(`document.querySelector('${q}').click()`); };

try {
  // Le premier lancement de Safari est lent sur ces Mac : ouvert d'abord à la main, puis plusieurs essais
  simctl('openurl', tel.udid, 'http://127.0.0.1:47800/bonjour');
  await pause(12000);
  for (let essai = 1; !session; essai++) {
    try {
      session = (await wd('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', 'safari:useSimulator': true, 'safari:deviceUDID': tel.udid } } })).sessionId;
    } catch (e) {
      console.log(`session, essai ${essai} : ${e.message}`);
      if (essai === 4) throw e;
      await pause(5000);
    }
  }
  await wd('POST', '/url', { url: invitation() });
  await jusqua('associé par le QR code', "return location.hash.startsWith('#k=')");
  await pause(1500);
  photo('01-installer');
  mesures.agent = await js('return navigator.userAgent');
  await toucher('#in-passer');
  await jusqua('deck affiché', "return document.querySelectorAll('.tuile').length === 12");
  verifier('le direct arrive dans Safari', await js("return !document.body.classList.contains('coupe') && document.querySelector('#ping').textContent === '14 ms'"));
  photo('02-deck');
  await toucher('[data-bouton="2"]');
  await jusqua('micro coupé au clic', "return document.querySelector('[data-bouton=\"2\"]').classList.contains('rouge')");
  for (const [i, n] of [[3, 'son'], [4, 'musique'], [5, 'jeu']]) {
    await toucher(`[data-page="${n}"]`);
    await pause(900);
    photo(`0${i}-${n}`);
    verifier(`${n} : sans déborder`, await js("const z = document.querySelector('#page'); return document.documentElement.scrollWidth <= innerWidth && z.scrollWidth <= z.clientWidth + 1"));
  }
  banc.stdin.write('jeu\n');
  pont.partie(5);
  await toucher('[data-page="deck"]');
  pont.partie(0);
  await jusqua('tracker', "return document.querySelectorAll('.joueur').length === 10 || (document.querySelector('[data-page=jeu]').click(), false)");
  // Début de partie : la ligne « À bannir » s'ajoute, tout doit tenir quand même
  await jusqua('tes bans proposés', "return !!document.querySelector('[data-bans]')");
  await pause(1500);
  photo('07-debut');
  verifier('début de partie : boutons rapides entiers', await js("return document.querySelector('.rapides').getBoundingClientRect().bottom <= document.querySelector('#page').getBoundingClientRect().bottom + 1"));
  await toucher('[data-bans]');
  await pause(800);
  photo('08-bans');
  verifier('tes bans : maps et agents', await js("return document.querySelectorAll('.b-maps > div').length === 2 && document.querySelectorAll('.b-agents > div').length === 4"));
  await toucher('.fermer');
  pont.partie(5);
  await pause(3000);
  photo('06-tracker');
  verifier('10 joueurs sans défiler', await js("const z = document.querySelector('#page').getBoundingClientRect(); return [...document.querySelectorAll('.joueur')].every((j) => j.getBoundingClientRect().bottom <= z.bottom + 1)"));
  verifier('boutons rapides entiers sous le tracker', await js("return document.querySelector('.rapides').getBoundingClientRect().bottom <= document.querySelector('#page').getBoundingClientRect().bottom + 1"));
  mesures.hauteur = await js('return [innerWidth, innerHeight, document.querySelector("#page").clientHeight]');
  mesures.eveil = await js("const v = document.querySelector('video.eveil'); return v ? { pause: v.paused, temps: v.currentTime, erreur: v.error && v.error.code } : null");
  await pause(3000);
  mesures.eveil_apres = await js("return document.querySelector('video.eveil')?.currentTime ?? null");
  verifier("la vidéo qui garde l'écran allumé joue", mesures.eveil && !mesures.eveil.pause && mesures.eveil_apres !== mesures.eveil.temps);
  await wd('POST', '/refresh');
  await jusqua('relié après rechargement', "return !document.body.classList.contains('coupe') && !document.querySelector('#app').hidden && document.querySelector('#page').children.length > 0");
  mesures.actions = actions.trim().split('\n');
} catch (e) {
  rates.push(`${e.message} ${e.cause?.message || e.cause?.code || ''}`);
  console.log(e);
  try { photo('98-echec'); } catch { /* pas d'image */ }
}
try { if (session) await wd('DELETE', ''); } catch { /* fini de toute façon */ }
// Sans pilote : la page ouverte comme par l'appareil photo, puis la barre d'accueil
try { const avant = dit.length; banc.stdin.write('code\n'); while (dit.length === avant) await pause(100); await pause(200); simctl('openurl', tel.udid, invitation()); await pause(9000); photo('07-safari-normal'); } catch (e) { console.log(e.message); }
mesures.rates = rates;
writeFileSync(`${sortie}/essai.json`, JSON.stringify(mesures, null, 1));
console.log(JSON.stringify(mesures, null, 1));
pilote.kill();
banc.kill();
process.exit(rates.length ? 1 : 0);
