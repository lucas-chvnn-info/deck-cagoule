// Les deux vraies apps publiées, installées ensemble sur un Windows neuf : Deck Cagoule trouve-t-il R6 Cagoule ?
// node scripts/essai-r6.mjs <deck-cagoule.exe> <r6-cagoule.exe> <version de R6 Cagoule> <dossier des captures>
import { spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';

const [deck, r6, version, sortie] = process.argv.slice(2), rates = [], mesures = {};
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));
const verifier = (quoi, vrai) => { console.log(vrai ? 'ok  ' : 'RATÉ', quoi); if (!vrai) rates.push(quoi); };
async function jusqua(quoi, essai, ms = 60000) {
  for (const fin = Date.now() + ms; Date.now() < fin; await pause(400)) { const r = await Promise.resolve().then(essai).catch(() => null); if (r) return r; }
  throw new Error(`${quoi} : rien au bout de ${ms / 1000} s`);
}
mkdirSync(sortie, { recursive: true });
// Une version publiée ne se laisse pas piloter : le téléphone est inscrit d'avance dans la configuration de cette machine jetable
const jeton = randomBytes(32).toString('hex'), dossier = join(process.env.APPDATA, 'ch.lucas-chvnn.deck-cagoule');
mkdirSync(dossier, { recursive: true });
writeFileSync(join(dossier, 'config.json'), JSON.stringify({ deja: true, maj_auto: false, telephones: [{ id: 'essai', nom: 'Essai', empreinte: createHash('sha256').update(jeton).digest('hex'), ajoute: 1, vu: 1 }] }));
const lances = [spawn(deck, ['--cache'], { stdio: 'ignore' })];
try {
  const url = 'http://127.0.0.1:47800', entetes = { 'Content-Type': 'application/json', 'X-Jeton': jeton };
  await jusqua('Serveur', async () => (await fetch(`${url}/bonjour`)).ok);
  const edge = await puppeteer.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: 'new' }), t = await edge.newPage();
  await t.setViewport({ width: 393, height: 852, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await t.goto(`${url}/#k=${jeton}`);
  await jusqua('Téléphone relié', () => t.evaluate(() => document.querySelectorAll('.tuile').length > 0));
  const agir = async (a) => (await fetch(`${url}/action`, { method: 'POST', headers: entetes, body: JSON.stringify(a) })).json();
  // Le même direct que le téléphone, gardé ici pour le lire
  const etat = {};
  (async () => {
    let reste = '';
    for await (const m of (await fetch(`${url}/flux`, { headers: entetes })).body.pipeThrough(new TextDecoderStream())) {
      const l = (reste + m).split('\n');
      reste = l.pop();
      for (const x of l) if (x.trim()) Object.assign(etat, JSON.parse(x));
    }
  })().catch(() => {});
  await pause(1500);
  verifier('sans R6 Cagoule : rien d’inventé', etat.boutons && !etat.r6);

  lances.push(spawn(r6, [], { stdio: 'ignore' }));
  const debut = Date.now();
  await jusqua('R6 Cagoule trouvé', () => etat.r6?.version, 90000);
  mesures.trouve_ms = Date.now() - debut;
  verifier(`vrai R6 Cagoule trouvé (${etat.r6.version})`, etat.r6.version === version);
  await jusqua('Tableau', () => etat.tableau, 20000);
  mesures.r6 = etat.r6;
  mesures.tableau = Object.keys(etat.tableau);
  mesures.soiree = etat.soiree;
  verifier('tableau lisible', Array.isArray(etat.tableau.manches) && 'ubisoft' in etat.tableau);
  verifier('session de la soirée lisible, vide', Array.isArray(etat.soiree?.parties) && etat.soiree.parties.length === 0);
  // Route des bans : à partir de R6 Cagoule 1.103 ; avant, le téléphone ne montre rien
  mesures.bans = etat.bans;
  const [grand, petit] = version.split('.').map(Number), avecBans = grand > 1 || petit >= 103;
  verifier(`bans : ${avecBans ? 'listes vides sans historique' : 'absents de cette version'}`, avecBans ? Array.isArray(etat.bans?.maps) && Array.isArray(etat.bans?.agents) : !etat.bans);
  mesures.sites = etat.sites;
  verifier('sites : rien hors partie', !etat.sites);
  mesures.clip = await agir({ action: 'clip' });
  verifier('clip hors partie : R6 Cagoule répond lui-même', !mesures.clip.ok && mesures.clip.message && !/Ouvre R6 Cagoule|ne répond pas/.test(mesures.clip.message));
  await t.tap('[data-page="jeu"]');
  await pause(1000);
  await t.screenshot({ path: `${sortie}/1-accueil.png` });

  // Un faux jeu (programme qui dort) au nom de Rainbow Six : les deux apps doivent le voir
  const faux = join(process.env.TEMP, 'RainbowSix.exe');
  copyFileSync('C:\\Windows\\System32\\PING.EXE', faux);
  lances.push(spawn(faux, ['-n', '600', '127.0.0.1'], { stdio: 'ignore' }));
  await jusqua('Jeu vu par Deck Cagoule', () => etat.jeu?.r6, 20000);
  mesures.jeu_r6_cagoule = await jusqua('Jeu vu par R6 Cagoule', () => etat.r6?.jeu, 40000).catch((e) => e.message);
  verifier('le jeu vu par R6 Cagoule arrive sur le téléphone', !!mesures.jeu_r6_cagoule?.nom);
  await pause(3000);
  mesures.clips_en_jeu = etat.r6?.clips;
  // R6 Cagoule tout neuf : son tracker est éteint, le téléphone doit le dire
  verifier('tracker éteint : dit sur le téléphone', etat.tableau?.ubisoft_connecte === false && await t.evaluate(() => /Active le tracker dans R6 Cagoule/.test(document.body.textContent)));
  await t.screenshot({ path: `${sortie}/2-en-jeu.png` });

  lances[1].kill();
  await jusqua('R6 Cagoule fermé', () => etat.r6 === null, 60000);
  verifier('R6 Cagoule fermé : le téléphone le sait', etat.tableau === null && etat.soiree === null);
  await edge.close();
} catch (e) { rates.push(e.message); console.log(e); }
mesures.rates = rates;
writeFileSync(`${sortie}/essai.json`, JSON.stringify(mesures, null, 1));
console.log(JSON.stringify(mesures, null, 1));
for (const l of lances) l.kill();
process.exit(rates.length ? 1 : 0);
