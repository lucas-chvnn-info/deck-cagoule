// Essai de la vraie app sur un vrai Windows (CI) : la fenêtre s'ouvre, un « téléphone » (Edge en taille iPhone)
// s'associe par le QR code, puis commande le PC. node scripts/essai-windows.mjs <exe> <dossier des captures>
import { spawn, execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [exe, sortie] = process.argv.slice(2), PORT = 9333, erreurs = [], mesures = {};
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
mkdirSync(sortie, { recursive: true });
const debut = Date.now();
let fini = false, app;
const ouvrir = (...args) => {
  const a = app = spawn(exe, args, { env: { ...process.env, DECK_CAGOULE_ESSAI_PORT: String(PORT) }, stdio: 'inherit' });
  a.on('exit', (c) => { if (!fini && a === app) { console.error(`L'app s'est fermée toute seule (code ${c})`); process.exit(1); } });
};
ouvrir();

const ps = (script) => execFileSync('powershell', ['-NoProfile', '-Command', script]).toString().trim();
const ecran = (nom) => ps(`Add-Type -AssemblyName System.Windows.Forms, System.Drawing
$b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
[System.Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save('${sortie}\\${nom}.png')`);
/** Mémoire (Mo) et processeur (% de tout le PC, sur `s` secondes) de l'app et de ses fenêtres */
const poids = (s) => JSON.parse(ps(`function Lire { $tous = Get-CimInstance Win32_Process; $ids = @(${app.pid}); do { $n = $ids.Count; $ids = @($ids + ($tous | Where-Object { $ids -contains $_.ParentProcessId } | ForEach-Object ProcessId) | Select-Object -Unique) } while ($ids.Count -gt $n); Get-Process -Id $ids -ErrorAction SilentlyContinue }
$a = Lire; $t = [Diagnostics.Stopwatch]::StartNew(); $c = ($a | Measure-Object CPU -Sum).Sum; Start-Sleep ${s}; $b = Lire
@{ mo = [math]::Round(($b | Measure-Object PrivateMemorySize64 -Sum).Sum / 1MB, 1); processus = @($b).Count; cpu = [math]::Round(100 * (($b | Measure-Object CPU -Sum).Sum - $c) / $t.Elapsed.TotalSeconds / $env:NUMBER_OF_PROCESSORS, 2) } | ConvertTo-Json -Compress`));

async function jusqua(quoi, essai, ms = 60000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pause(300)) { const r = await Promise.resolve().then(essai).catch(() => null); if (r) return r; }
  throw new Error(`${quoi} : rien au bout de ${ms / 1000} s`);
}
const suivre = (p, nom) => {
  p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_NAME_NOT_RESOLVED/.test(m.text())) erreurs.push(`${nom} (console) : ${m.text()}`); });
};
const verifier = (quoi, vrai) => { console.log(vrai ? 'ok  ' : 'RATÉ', quoi); if (!vrai) erreurs.push(quoi); };

try {
  // Fenêtre du PC : le QR code s'affiche tout seul au premier lancement
  const nav = await jusqua('Interface', () => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }));
  let p = await jusqua('Fenêtre', async () => (await nav.pages()).find((x) => x.url().includes('tauri.localhost')));
  suivre(p, 'fenêtre');
  await jusqua('QR code', () => p.evaluate(() => !!document.querySelector('.qr svg')), 30000);
  mesures.ouverture_ms = Date.now() - debut;
  await pause(600);
  await p.screenshot({ path: `${sortie}/01-premiere-ouverture.png` });
  ecran('01-ecran');
  const code = await p.$eval('.code', (x) => x.textContent), adresse = /http:\/\/([\d.]+):(\d+)/.exec(await p.$eval('.qr', (x) => x.textContent));
  verifier('adresse du réseau de la maison affichée', !!adresse);
  const url = `http://127.0.0.1:${adresse[2]}`;
  verifier('page refusée sans jeton', (await fetch(`${url}/flux`)).status === 401);

  // Le téléphone
  const edge = await puppeteer.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: 'new' });
  const t = await edge.newPage();
  suivre(t, 'téléphone');
  await t.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await t.goto(url);
  await t.type('#as-code', code);
  await jusqua('Téléphone relié', () => t.evaluate(() => document.querySelectorAll('.tuile').length > 0), 20000);
  await pause(2500);
  await t.screenshot({ path: `${sortie}/02-telephone-deck.png` });
  await jusqua('Téléphone vu par le PC', () => p.evaluate(() => /relié/.test(document.querySelector('#etat').textContent) && !!document.querySelector('.tel')), 10000);
  await p.screenshot({ path: `${sortie}/03-fenetre-reliee.png` });
  await t.tap('[data-page="jeu"]');
  mesures.materiel = await jusqua('État du PC', () => t.evaluate(() => { const l = [...document.querySelectorAll('.anneau')].map((a) => a.textContent.trim()); return l.length && l; }), 15000);
  await pause(3000);
  await t.screenshot({ path: `${sortie}/04-telephone-accueil.png` });
  await t.tap('[data-page="son"]');
  await pause(1000);
  await t.screenshot({ path: `${sortie}/05-telephone-son.png` });
  mesures.son = await t.evaluate(() => document.querySelector('#page').textContent.trim().slice(0, 300));
  await t.tap('[data-page="musique"]');
  await pause(600);
  await t.screenshot({ path: `${sortie}/06-telephone-musique.png` });
  const jeton = await t.evaluate(() => location.hash.slice(3));
  const agir = async (a) => (await fetch(`${url}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Jeton': jeton }, body: JSON.stringify(a) })).json();
  mesures.clip = await agir({ action: 'clip' });
  verifier('clip sans R6 Cagoule : dit quoi faire', !mesures.clip.ok && /R6 Cagoule/.test(mesures.clip.message));
  mesures.micro = await agir({ action: 'micro' });
  mesures.musique = await agir({ action: 'musique', commande: 'pause' });
  mesures.bouton_inconnu = await agir({ action: 'bouton', id: 'nulle-part' });
  verifier('bouton inconnu refusé', !mesures.bouton_inconnu.ok);
  mesures.en_direct = poids(10);

  // R6 Cagoule (faux, joueurs inventés) s'ouvre : l'app le trouve par son fichier, le tracker arrive tout seul
  const dossier = join(process.env.APPDATA, 'ch.lucas-chvnn.r6-cagoule');
  mkdirSync(dossier, { recursive: true });
  const pont = await createRequire(import.meta.url)('./faux-pont.cjs').lancer(join(dossier, 'pont.json'));
  pont.partie(5);
  verifier('tracker : 10 joueurs', await jusqua('Tracker', () => t.evaluate(() => document.querySelectorAll('.joueur').length === 10), 20000));
  await pause(2500);
  await t.screenshot({ path: `${sortie}/10-telephone-tracker.png` });
  mesures.clip_r6 = await agir({ action: 'clip' });
  verifier('clip gardé par R6 Cagoule', mesures.clip_r6.ok && pont.e.clips === 1);
  pont.dernier({ id: 5, quand: 5, titre: '3K · Ash · Banque · Toi_Test' });
  verifier('clip automatique annoncé', await jusqua('Annonce', () => t.evaluate(() => /3K · Ash · Banque$/.test(document.querySelector('#toast').textContent)), 10000));
  pont.fermer();
  await jusqua('R6 Cagoule fermé', () => t.evaluate(() => document.querySelectorAll('.joueur').length === 0), 20000);

  // Un bouton ajouté dans la fenêtre arrive sur le téléphone
  const clic = (q) => p.evaluate((x) => document.querySelector(x).click(), q);
  await clic('[data-ajouter]');
  await pause(300);
  await p.screenshot({ path: `${sortie}/07-ajouter.png` });
  await clic('[data-genre="lancer"]');
  await jusqua('Programmes du menu Démarrer', () => p.evaluate(() => document.querySelectorAll('[data-cible]').length > 0), 15000);
  await clic('[data-cible]');
  await p.screenshot({ path: `${sortie}/08-programme.png` });
  await clic('[data-garder]');
  await t.tap('[data-page="deck"]');
  verifier('bouton ajouté visible sur le téléphone', await jusqua('Nouveau bouton', () => t.evaluate(() => document.querySelectorAll('.tuile').length === 10), 8000));
  verifier('le chemin du programme reste sur le PC', !(await t.content()).toLowerCase().includes('start menu'));
  // Une suite de deux boutons : la première étape rate ici (pas de carte son), la seconde se fait quand même
  await clic('[data-ajouter]');
  await clic('[data-genre="suite"]');
  await clic('[data-etape="b2"]');
  await clic('[data-etape="b1"]');
  await p.screenshot({ path: `${sortie}/11-suite.png` });
  await clic('[data-garder]');
  await pause(600);
  mesures.suite = await agir({ action: 'bouton', id: 'b11' });
  verifier('suite : dit ce qui a raté', !mesures.suite.ok && /Micro/.test(mesures.suite.message));
  // Un jeu (faux : un programme qui dort, nommé comme Counter-Strike 2) s'ouvre puis se ferme : les boutons partent tout seuls
  const la = (n) => join(process.env.TEMP, `deck-${n}.txt`), marque = (n) => { const f = join(process.env.TEMP, `deck-${n}.cmd`); writeFileSync(f, `@echo fait> "${la(n)}"\r\n@exit\r\n`); rmSync(la(n), { force: true }); return f; };
  await p.evaluate(async (jeu, fin) => {
    const { invoke } = window.__TAURI__.core, b = (id, cible, seul) => ({ id, genre: 'lancer', nom: `Essai ${seul}`, icone: 'appli', cible, secondes: 0, valeur: 0, quand: '', seul });
    await invoke('boutons_garder', { boutons: [...await invoke('boutons_lire'), b('b20', jeu, 'jeu'), b('b21', fin, 'fin')] });
  }, marque('jeu'), marque('fin'));
  await pause(6000);
  const faux = join(process.env.TEMP, 'cs2.exe');
  copyFileSync('C:\\Windows\\System32\\PING.EXE', faux);
  const jeu = spawn(faux, ['-n', '600', '127.0.0.1'], { stdio: 'ignore' });
  verifier('jeu ouvert : le bouton part tout seul', await jusqua('Bouton du jeu', () => existsSync(la('jeu')), 25000));
  verifier('annoncé sur le téléphone', await jusqua('Annonce', () => t.evaluate(() => /Essai jeu : fait tout seul/.test(document.querySelector('#toast').textContent)), 5000));
  verifier('pas encore celui de la fin', !existsSync(la('fin')));
  jeu.kill();
  verifier('jeu fermé : l’autre part tout seul', await jusqua('Bouton de fin', () => existsSync(la('fin')), 25000));
  await clic('#roue');
  await pause(700);
  await p.screenshot({ path: `${sortie}/09-reglages.png` });
  await clic('.fermer');

  // Le PC redémarre (ou l'app se met à jour) : le téléphone se relie tout seul, sans nouveau code
  const ancienne = app;
  app = null;
  ps(`taskkill /PID ${ancienne.pid} /T /F`);
  verifier('coupure montrée sur le téléphone', await jusqua('Coupure', () => t.evaluate(() => document.body.classList.contains('coupe') && /Liaison perdue/.test(document.querySelector('#titre').textContent)), 20000));
  const relance = Date.now();
  ouvrir();
  await jusqua('Relié après redémarrage', () => t.evaluate(() => !document.body.classList.contains('coupe') && document.querySelectorAll('.tuile').length > 9), 40000);
  mesures.relie_apres_ms = Date.now() - relance;
  const nav2 = await jusqua('Interface relancée', () => puppeteer.connect({ browserURL: `http://127.0.0.1:${PORT}`, defaultViewport: null }));
  p = await jusqua('Fenêtre relancée', async () => (await nav2.pages()).find((x) => x.url().includes('tauri.localhost')));
  suivre(p, 'fenêtre relancée');
  await jusqua('Téléphone retrouvé', () => p.evaluate(() => !!document.querySelector('[data-oublier]')), 15000);
  verifier('commande acceptée après redémarrage', (await agir({ action: 'bouton', id: 'nulle-part' })).message !== undefined);

  // Téléphone oublié sur le PC : il retombe sur l'écran du code
  await clic('[data-oublier]');
  await pause(200);
  await clic('[data-oublier]');
  await jusqua('Téléphone oublié', () => t.evaluate(() => !document.querySelector('#associer').hidden), 10000);
  await edge.close();

  // Fenêtre fermée : l'app reste près de l'horloge et ne doit presque rien prendre
  ps(`(Get-Process -Id ${app.pid}).CloseMainWindow()`);
  await pause(8000);
  mesures.fenetre_fermee = poids(12);
  verifier('légère une fois fermée', mesures.fenetre_fermee.mo < 60 && mesures.fenetre_fermee.cpu < 1);
} catch (e) {
  erreurs.push(e.message);
  try { ecran('98-echec'); } catch { /* pas d'écran */ }
}
mesures.erreurs = erreurs;
writeFileSync(`${sortie}/essai.json`, JSON.stringify(mesures, null, 1));
console.log(JSON.stringify(mesures, null, 1));
fini = true;
app?.kill();
process.exit(erreurs.length ? 1 : 0);
