// La page du téléphone dans WebKit (moteur de Safari) réglé comme un iPhone, avec le vrai serveur, un faux PC et un faux
// R6 Cagoule. node scripts/essai-webkit.mjs <banc> <dossier des captures>
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { devices, webkit } from 'playwright';

const [exe, sortie] = process.argv.slice(2), rates = [];
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const verifier = (quoi, vrai) => { console.log(vrai ? 'ok  ' : 'RATÉ', quoi); if (!vrai) rates.push(quoi); };
mkdirSync(sortie, { recursive: true });
const fichier = join(tmpdir(), 'pont.json'), pont = await createRequire(import.meta.url)('./faux-pont.cjs').lancer(fichier);
const banc = spawn(resolve(exe), [resolve('ui'), fichier, '47800']);
let dit = '';
banc.stdout.on('data', (d) => (dit += d));
while (!/PRET.*\n/.test(dit)) await pause(100);
const [, port, , secret] = dit.trim().split(' ');
const nav = await webkit.launch();
const p = await (await nav.newContext({ ...devices['iPhone 15 Pro'] })).newPage();
p.on('pageerror', (e) => verifier(`erreur de page : ${e.message}`, false));
const attendre = (quoi, f, ms = 8000) => p.waitForFunction(f, null, { timeout: ms }).then(() => verifier(quoi, true), () => verifier(quoi, false));
const photo = (n) => p.screenshot({ path: `${sortie}/${n}.png` });
try {
  await p.goto(`http://127.0.0.1:${port}/#a=${secret}`);
  await attendre('associé par le lien du QR code', () => !document.querySelector('#installer').hidden && location.hash.startsWith('#k='));
  await photo('01-installer');
  await p.tap('#in-passer');
  await attendre('« Continuer dans Safari » ouvre le deck', () => document.querySelectorAll('.tuile').length === 12);
  await attendre('direct reçu', () => !document.body.classList.contains('coupe') && document.querySelector('#ping').textContent === '14 ms');
  await photo('02-deck');
  await p.tap('[data-bouton="2"]');
  await attendre('micro coupé au toucher', () => document.querySelector('[data-bouton="2"]').classList.contains('rouge') && !document.querySelector('#micro-coupe').hidden);
  for (const n of ['son', 'musique', 'jeu']) {
    await p.tap(`#onglets [data-page="${n}"]`);
    await pause(500);
    await photo(`03-${n}`);
    verifier(`${n} : sans déborder`, await p.evaluate(() => { const z = document.querySelector('#page'); return document.documentElement.scrollWidth <= innerWidth && z.scrollWidth <= z.clientWidth + 1; }));
  }
  banc.stdin.write('jeu\n');
  pont.partie(5);
  await attendre('tracker : 10 joueurs', () => document.querySelectorAll('.joueur').length === 10);
  await pause(1500);
  await photo('04-tracker');
  verifier('10 joueurs sans défiler', await p.evaluate(() => { const z = document.querySelector('#page').getBoundingClientRect(); return [...document.querySelectorAll('.joueur')].every((j) => j.getBoundingClientRect().bottom <= z.bottom + 1); }));
  await p.tap('[data-joueur="Adv_B"]');
  await attendre('fiche ouverte', () => !document.querySelector('#feuille').hidden);
  await p.tap('#feuille .fermer');
  await p.reload();
  await attendre('relié après rechargement', () => !document.body.classList.contains('coupe') && !document.querySelector('#app').hidden && document.querySelector('#page').children.length > 0);
} catch (e) { verifier(e.message, false); await photo('98-echec').catch(() => {}); }
await nav.close();
banc.kill();
process.exit(rates.length ? 1 : 0);
