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
  await p.tap('#onglets [data-page="musique"]');
  await pause(1500);
  await photo('03-musique-apres');
  const vu = await p.evaluate(() => { const m = document.querySelector('.musique'), b = document.querySelector('.m-pochette').getBoundingClientRect(); return { opacite: getComputedStyle(m).opacity, image: document.querySelector('.m-pochette img').naturalWidth, boite: [b.x, b.y, b.width, b.height], animations: m.getAnimations().map((a) => a.playState) }; });
  console.log(JSON.stringify(vu));
  // La pochette d'essai est vive : son centre ne peut pas avoir la couleur du fond
  const image = await p.screenshot({ clip: { x: vu.boite[0] + vu.boite[2] * 0.1, y: vu.boite[1] + vu.boite[3] * 0.1, width: 12, height: 12 } });
  const couleur = await p.evaluate(async (d) => { const i = new Image(); i.src = d; await i.decode(); const c = document.createElement('canvas').getContext('2d'); c.drawImage(i, 0, 0); return [...c.getImageData(5, 5, 1, 1).data]; }, `data:image/png;base64,${image.toString('base64')}`);
  verifier(`musique : pochette vraiment peinte (${couleur})`, couleur[0] + couleur[1] + couleur[2] > 200);
  banc.stdin.write('jeu\n');
  pont.partie(5);
  await attendre('tracker : 10 joueurs', () => document.querySelectorAll('.joueur').length === 10);
  await pause(1500);
  await photo('04-tracker');
  verifier('10 joueurs sans défiler', await p.evaluate(() => { const z = document.querySelector('#page').getBoundingClientRect(); return [...document.querySelectorAll('.joueur')].every((j) => j.getBoundingClientRect().bottom <= z.bottom + 1); }));
  verifier('boutons rapides visibles sans défiler', await p.evaluate(() => document.querySelector('.rapides').getBoundingClientRect().bottom <= document.querySelector('#page').getBoundingClientRect().bottom + 1));
  const r = await p.locator('.rapides [data-bouton="3"]').boundingBox(), y = r.y + r.height / 2, niveau = () => p.evaluate(() => Number(document.querySelector('.rapides [data-bouton="3"]').dataset.v));
  const avant = await niveau();
  await p.mouse.move(r.x + r.width - 5, y); await p.mouse.down(); await p.mouse.move(r.x + r.width - 65, y, { steps: 8 });
  await photo('05-glisse');
  await p.mouse.up(); await pause(1200);
  verifier(`volume réglé en glissant sur la tuile (${avant} → ${await niveau()})`, await niveau() < avant - 10 && await p.evaluate(() => !document.querySelector('.rapides [data-bouton="3"]').matches('.rouge, .regle')));
  await p.tap('[data-joueur="Adv_B"]');
  await attendre('fiche ouverte', () => !document.querySelector('#feuille').hidden);
  await p.tap('#feuille .fermer');
  // Nouveautés d'une partie : points de rang, fin de manche, bilan, puis les bans au début de la suivante
  const texte = (q) => p.evaluate((x) => document.querySelector(x)?.textContent || '', q);
  pont.points(42);
  await pause(700);
  await p.tap('[data-session]');
  await pause(500);
  await photo('05b-session');
  verifier('session : points de rang de la soirée', /\+42/.test(await texte('.s-points')));
  await p.tap('.fermer');
  pont.partie(6);
  await pause(700);
  verifier(`fin de manche dite : ${await texte('#toast.visible')}`, /^Manche 6 /.test(await texte('#toast.visible')));
  pont.partie(9);
  await pause(700);
  verifier(`fin de partie dite : ${await texte('#toast.visible')}`, /^Victoire 5 – 4/.test(await texte('#toast.visible')));
  pont.partie(0);
  await pause(1500);
  await p.tap('[data-bans]');
  await pause(500);
  await photo('05c-bans');
  verifier('bans : 2 maps, 4 agents', await p.evaluate(() => document.querySelectorAll('.b-maps > div').length === 2 && document.querySelectorAll('.b-agents > div').length === 4));
  await p.tap('.fermer');
  verifier('début de partie : boutons entiers', await p.evaluate(() => { const z = document.querySelector('#page'); return z.scrollHeight <= z.clientHeight + 1; }));
  pont.partie(5);
  await pause(700);
  // Couché, avec les barres de Safari
  await p.setViewportSize({ width: 734, height: 343 });
  for (const v of ['score', 'manche', 'tracker']) {
    await p.tap(`[data-vue-r6="${v}"]`);
    await pause(400);
    await photo(`06-couche-${v}`);
    verifier(`couché : ${v} entier`, await p.evaluate(() => { const z = document.querySelector('#page'); return z.scrollHeight <= z.clientHeight + 1 && z.scrollWidth <= z.clientWidth + 1; }));
  }
  await p.reload();
  await attendre('relié après rechargement', () => !document.body.classList.contains('coupe') && !document.querySelector('#app').hidden && document.querySelector('#page').children.length > 0);
} catch (e) { verifier(e.message, false); await photo('98-echec').catch(() => {}); }
await nav.close();
banc.kill();
process.exit(rates.length ? 1 : 0);
