import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ETAPES, GENRES, peutSeul, cliquerEtape, deplacer, lireSuite, minutes, nouveauNumero, vuIlYA } from '../ui/boutons.js';
import { NOMS } from '../ui/tel/icones.js';

test('les genres sont les mêmes dans l’app et dans la fenêtre', async () => {
  const rust = await readFile(new URL('../src-tauri/src/config.rs', import.meta.url), 'utf8');
  const l = /GENRES: \[&str; \d+\] = \[([^\]]+)\]/.exec(rust)[1].match(/"(\w+)"/g).map((x) => x.slice(1, -1));
  assert.deepEqual(Object.keys(GENRES).sort(), l.sort());
  for (const g of Object.values(GENRES)) assert.ok(NOMS.includes(g.icone) && (g.court || g.nom).length <= 24, g.nom);
});

test('ordre et numéros', () => {
  const l = ['b1', 'b2', 'b4'].map((id) => ({ id }));
  assert.deepEqual(deplacer(l, ['b4', 'b1']).map((b) => b.id), ['b4', 'b1', 'b2']);
  assert.equal(nouveauNumero(l), 'b3');
});

test('textes', () => {
  assert.equal(minutes(65), 'Valable encore 1:05');
  assert.equal(vuIlYA(1000, 1010), 'Vu à l’instant');
  assert.equal(vuIlYA(1000, 1000 + 7200), 'Vu il y a 2 h');
});

test('chaque icône écrite dans les pages existe', async () => {
  for (const f of ['index.html', 'tel/index.html']) {
    for (const [, n] of (await readFile(new URL(`../ui/${f}`, import.meta.url), 'utf8')).matchAll(/#i-(\w+)/g)) assert.ok(NOMS.includes(n), n);
  }
});

test('même version partout, et rien qui vienne d’une autre app', async () => {
  const lire = (f) => readFile(new URL(`../${f}`, import.meta.url), 'utf8'), v = JSON.parse(await lire('package.json')).version;
  const conf = await lire('src-tauri/tauri.conf.json'), c = JSON.parse(conf);
  assert.equal(c.version, v);
  assert.equal(/^version = "(.+)"/m.exec(await lire('src-tauri/Cargo.toml'))[1], v);
  assert.equal(c.identifier, 'ch.lucas-chvnn.deck-cagoule');
  assert.ok(!/r6-cagoule|fps-cagoule|R6 Cagoule/.test(conf) && c.plugins.updater.endpoints.every((e) => e.includes('/deck-cagoule/')));
});

test('suite : étapes au clic, dans l’ordre', async () => {
  const lumiere = { id: 'b8', genre: 'lumiere' }, clip = { id: 'b1', genre: 'clip' };
  let c = cliquerEtape(cliquerEtape('', lumiere), clip);
  assert.equal(c, 'b8+,b1');
  assert.deepEqual(lireSuite(c), [{ id: 'b8', signe: '+' }, { id: 'b1', signe: '' }]);
  c = cliquerEtape(c, lumiere);
  assert.equal(c, 'b8-,b1');
  assert.equal(cliquerEtape(cliquerEtape(c, lumiere), clip), '');
  const rust = await readFile(new URL('../src-tauri/src/config.rs', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(ETAPES).sort(), /DANS_UNE_SUITE: \[&str; \d+\] = \[([^\]]+)\]/.exec(rust)[1].match(/"(\w+)"/g).map((x) => x.slice(1, -1)).sort());
});

test('jamais une bascule toute seule', () => {
  for (const genre of ['suite', 'niveau', 'lancer', 'site']) assert.ok(peutSeul({ genre, cible: 'x' }), genre);
  assert.ok(peutSeul({ genre: 'sortie', cible: 'casque' }) && !peutSeul({ genre: 'sortie', cible: '' }));
  for (const genre of ['micro', 'son', 'clip', 'pause', 'veille', 'lumiere']) assert.ok(!peutSeul({ genre, cible: 'x' }), genre);
});
