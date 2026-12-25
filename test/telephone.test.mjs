import test from 'node:test';
import assert from 'node:assert/strict';

// Ce que la page trouve dans un navigateur, au plus court
const bidon = () => new Proxy(function () {}, { get: (_, c) => (c === Symbol.toPrimitive ? () => '' : c === 'then' ? undefined : bidon()), apply: () => bidon(), set: () => true });
globalThis.document = bidon(); globalThis.addEventListener = () => {};
const { readFile } = await import('node:fs/promises');
for (const f of ['rangs', 'operateurs']) (0, eval)(`${await readFile(new URL(`../ui/r6/${f}.js`, import.meta.url), 'utf8')};Object.assign(globalThis, ${f === 'rangs' ? '{ logoRang, logoPlace, texteLegende }' : '{ icone }'})`);
const { attente, lignes, lireAncre } = await import('../ui/tel/connexion.js');
const { clipNeuf, ping, visibles, volumeDe } = await import('../ui/tel/visibles.js');
const { cumul, ficheHtml, joueurs, kdMoyen, partie, trackerHtml } = await import('../ui/tel/tracker.js');
const { bilan, finPartie, gainPoints, noterPartie, noterPoints, sessionHtml, sessionLigne, soiree } = await import('../ui/tel/session.js');
const { annonceManche, bilanManche, mancheHtml, reperer } = await import('../ui/tel/manche.js');
const { DELAI, doitDormir, place, veilleHtml } = await import('../ui/tel/veille.js');
const { accueilHtml, chauffe, courbeHtml, ligne, noter, tempsJeu } = await import('../ui/tel/accueil.js');

const j = (pseudo, equipe, plus = {}) => ({ pseudo, profil: `P-${pseudo}`, equipe, operateur: 'Ash', arme: 'G36C', kills: 1, mort: false, assists: 0, inflige: 50, partie: null, ...plus });
const stat = (kills, morts) => ({ saison: 44, rang: 20, pic_saison: 22, kills, morts, victoires: 10, defaites: 10, abandons: 0, points: 2000, niveau: 200 });
const tableau = (plus = {}) => ({
  manches: [1, 2].map((manche) => ({ partie: 'p', manche, nous: 1, eux: manche - 1, attaque: true, mode: 'flex', map: 'Banque', moi: 'Moi', coups: [{ tireur: 'Lui', victime: 'Moi', degats: 90, final: true }], joueurs: [j('Moi', 1), j('Lui', 0, { mort: true }), j('<b>x', 0)] })),
  rencontres: {}, ubisoft: { Moi: stat(100, 100), Lui: stat(300, 200), '<b>x': null }, ubisoft_connecte: true, saisons: { 'p-lui': [stat(300, 200), { ...stat(100, 200), saison: 43 }] }, agents: {}, lobby: null, ...plus,
});

test('ancre de l’adresse : invitation ou jeton, rien d’autre', () => {
  const x = 'ab'.repeat(16);
  assert.deepEqual(lireAncre(`#a=${x}`), { invitation: x });
  assert.deepEqual(lireAncre(`#k=${x}${x}`), { jeton: x + x });
  for (const h of ['', '#', '#k=', '#k=zz', `#z=${x}`, `#k=${x}<script>`]) assert.deepEqual(lireAncre(h), {}, h);
});

test('le direct arrive en morceaux coupés n’importe où', () => {
  let [m, r] = lignes('', '   \n{"a":1}\n{"b"');
  assert.deepEqual([m, r], [[{ a: 1 }], '{"b"']);
  [m, r] = lignes(r, ':2}\n\n');
  assert.deepEqual([m, r], [[{ b: 2 }], '']);
  assert.ok(attente(0) < 500 && attente(50) === 5000);
});

test('tracker : équipes, chiffres et textes sûrs', () => {
  const p = joueurs(tableau());
  assert.equal(p.liste.find((x) => x.pseudo === 'Lui').kd, 1.5);
  assert.deepEqual(p.liste.map((x) => x.ami), [true, false, false]);
  assert.deepEqual(cumul(partie(tableau())).Lui, { k: 2, d: 2, a: 0, degats: 100 });
  const h = trackerHtml(tableau());
  assert.ok(h.includes('&lt;b&gt;x') && !h.includes('<b>x'), 'un pseudo ne devient jamais du HTML');
  assert.ok(h.includes('Manche 3') && h.includes('attaque'));
  const f = ficheHtml(tableau(), 'Lui');
  assert.ok(f.includes('il t\'a tué <b>2×</b>') && f.includes('Vital Signal') && f.includes('Split Fire'));
  assert.equal(ficheHtml(tableau(), 'Parti'), '');
});

test('tracker : début de partie, rien, tracker éteint', () => {
  assert.equal(joueurs(null), null);
  assert.equal(joueurs({ manches: [], lobby: null }), null);
  const lobby = { partie: 'p', mode: 'flex', map: 'Banque', moi: 'Moi', joueurs: [{ pseudo: 'Moi', profil: 'a', equipe: 0, operateur: null }, { pseudo: 'Lui', profil: 'b', equipe: 1, operateur: null }] };
  assert.equal((trackerHtml(tableau({ manches: [], lobby })).match(/data-joueur/g) || []).length, 2);
  assert.ok(ficheHtml(tableau({ ubisoft: {}, ubisoft_connecte: false, saisons: undefined, agents: undefined }), 'Lui').includes('réglages de R6 Cagoule'));
  assert.equal(kdMoyen([{ kd: 1 }, { kd: 2 }, { kd: null }]), null);
  assert.equal(kdMoyen([{ kd: 1 }, { kd: 2 }, { kd: 3 }]), 2);
});

test('accueil : heure, jeu en cours, état du PC', () => {
  assert.equal(tempsJeu(20), 'à l\'instant');
  assert.equal(tempsJeu(3700), '1 h 01');
  const h = accueilHtml({ jeu: { nom: 'Jeu <x>', r6: true, depuis: 0 }, materiel: { cpu: 20, gpu: null, ram: 50 } }, new Date(2026, 0, 5, 9, 4));
  assert.ok(h.includes('09:04') && h.includes('Jeu &lt;x&gt;') && h.includes('Ouvre R6 Cagoule') && !h.includes('Carte'));
});

test('boutons montrés selon le moment', () => {
  const b = (id, quand) => ({ id, quand, nom: id, genre: 'son', icone: 'son' }), boutons = [b('a', ''), b('b', 'jeu'), b('c', 'hors'), b('d')];
  assert.deepEqual(visibles({ boutons }).map((x) => x.id), ['a', 'c', 'd']);
  assert.deepEqual(visibles({ boutons, jeu: { nom: 'x' } }).map((x) => x.id), ['a', 'b', 'd']);
  assert.deepEqual(visibles({ boutons, r6: { jeu: { nom: 'x' } } }).map((x) => x.id), ['a', 'b', 'd']);
  assert.equal(visibles({}), undefined);
});

test('courbe : 10 minutes, coupée quand rien n’est arrivé', () => {
  const l = [{ t: 400000, m: { cpu: 50 } }, { t: 402000, m: { cpu: 100 } }, { t: 600000, m: { cpu: 0 } }, { t: 600000, m: {} }];
  assert.equal(ligne(l, 'cpu', 600000), 'M200.0 60.0L201.0 0.0M300.0 120.0');
  assert.equal(courbeHtml('cpu'), '');
  noter({ cpu: 10, cpu_temp: 60, ram: 5 }, 1000);
  noter({ cpu: 40, cpu_temp: 71, ram: 5 }, 3000);
  const h = courbeHtml('cpu', 3000);
  assert.ok(h.includes('max 71') && h.includes('40 %') && !courbeHtml('ram', 3000).includes('°C') && courbeHtml('x') === '');
});

test('ping : chiffre, alerte, silence', () => {
  assert.deepEqual(ping({ ms: 14, pertes: 0 }), { texte: '14 ms', mauvais: false });
  assert.equal(ping({ ms: 95, pertes: 2 }).mauvais, true);
  assert.equal(ping({ ms: 14, pertes: 12 }).texte, '12 % perdus');
  assert.equal(ping({ ms: null, pertes: 0 }) ?? ping(undefined), null);
});

test('clip gardé tout seul : annoncé une fois, jamais au premier état', () => {
  const r6 = (id, titre) => ({ clips: { dernier: id && { id, titre } } });
  assert.equal(clipNeuf(undefined, r6('a', '3K · Ash · Bank · Moi')), null);
  assert.equal(clipNeuf('a', r6('a', '3K · Ash · Bank · Moi')), null);
  assert.equal(clipNeuf('a', r6('b', '3K · Ash · Bank · Moi')), 'Clip gardé : 3K · Ash · Bank');
  assert.equal(clipNeuf(null, r6('b')), 'Clip gardé');
  assert.equal(clipNeuf(1, r6(2, 'Clip de 30 s')), 'Clip gardé');
  assert.equal(clipNeuf(null, { clips: {} }) ?? clipNeuf(null, null), null);
});

test('session : une ligne par partie, mise à jour, remise à zéro après une longue pause', () => {
  const partie = (id, manche, nous, eux) => { const t = tableau(); t.manches = t.manches.map((m) => ({ ...m, partie: id })); Object.assign(t.manches.at(-1), { manche, nous, eux, mode: 'solo_duo' }); return t; };
  const H = 3600e3;
  assert.deepEqual(noterPartie([], tableau({ manches: [] }), 0), []);
  let l = noterPartie([], partie('a', 5, 3, 2), 10 * H);
  assert.equal(l[0].gagne, null);
  assert.equal(noterPartie(l, partie('a', 5, 3, 2), 11 * H), l, 'rien de neuf : même liste');
  const avant = l;
  l = noterPartie(l, partie('a', 6, 4, 2), 10.2 * H);
  assert.match(finPartie(avant, l), /^Victoire 4 – 2 · \d+\/\d+\/\d+ · KD \d+\.\d\d$/);
  assert.equal(finPartie(l, l), null, 'dit une seule fois');
  assert.equal(finPartie([], l), null, 'partie déjà finie en ouvrant la page : rien');
  l = noterPartie(l, partie('b', 5, 1, 4), 11 * H);
  assert.deepEqual([l.length, bilan(l).gagnees, bilan(l).perdues, bilan(l).kd], [2, 1, 1, 4]);
  assert.ok(sessionLigne(l).includes('1 V') && sessionHtml(l).indexOf('1 – 4') < sessionHtml(l).indexOf('4 – 2'), 'la plus récente en haut');
  assert.equal(sessionLigne([]), '');
  assert.equal(noterPartie(l, partie('c', 1, 1, 0), 16 * H).length, 1);
});

test('horloge sombre : après 5 min, jamais en partie, et elle bouge', () => {
  const x = { maintenant: DELAI + 5, touche: 0, actif: true, enPartie: false, feuille: '' };
  assert.equal(doitDormir(x), true);
  for (const c of [{ touche: 100 }, { actif: false }, { enPartie: true }, { feuille: 'reglages' }]) assert.equal(doitDormir({ ...x, ...c }), false);
  const vus = new Set(Array.from({ length: 60 }, (_, m) => JSON.stringify(place(m))));
  assert.equal(vus.size, 60);
  assert.ok(veilleHtml({ musique: { lecture: true, titre: '<i>' } }).includes('&lt;i&gt;') && !veilleHtml({}).includes('span'));
});

test('tuiles de volume : seulement le son du PC et une application ouverte', () => {
  const e = { son: { volume: 62, muet: false, applis: [{ id: 'discord.exe', volume: 65, muet: true }] } };
  assert.deepEqual(volumeDe({ genre: 'son' }, e), { cible: 'general', volume: 62, muet: false });
  assert.deepEqual(volumeDe({ genre: 'appli_muette', cible: 'discord.exe' }, e), { cible: 'discord.exe', volume: 65, muet: true });
  for (const b of [{ genre: 'appli_muette', cible: 'absente.exe' }, { genre: 'micro' }, undefined]) assert.equal(volumeDe(b, e), null);
  assert.equal(volumeDe({ genre: 'son' }, {}), null);
  const l = { lumieres: { a: { allumee: true, intensite: 40 }, b: { allumee: true, intensite: null } } };
  assert.deepEqual(volumeDe({ id: 'a', genre: 'lumiere' }, l), { lumiere: 'a', volume: 40, muet: false });
  assert.equal(volumeDe({ id: 'b', genre: 'lumiere' }, l), null, 'une prise ne se règle pas');
});

test('dernière manche : qui m’a tué, et les dégâts échangés', () => {
  const t = tableau();
  t.manches.at(-1).joueurs[0].mort = true;
  t.manches.at(-1).coups.push({ tireur: 'Moi', victime: 'Lui', degats: 62, final: false }, { tireur: null, victime: 'Moi', degats: 10, final: false });
  const x = bilanManche(t), lui = x.eux.find((j) => j.pseudo === 'Lui');
  assert.deepEqual([x.tueur.pseudo, x.tueur.mis, lui.mis, lui.recu, x.eux.length], ['Lui', 62, 62, 90, 2]);
  assert.ok(!mancheHtml(t).includes('<b>x<') && mancheHtml(t).includes('&lt;b&gt;x'));
  assert.equal(bilanManche({ manches: [], lobby: null }), null);
  assert.match(mancheHtml(null), /Pas encore de manche/);
  t.manches.at(-1).coups = [];
  assert.match(mancheHtml(t), /pas été lus/);
});

test('soirée de R6 Cagoule : la partie en cours ne compte pas encore', () => {
  const x = (date_ms, nous, eux, plus) => ({ date_ms, compte: 'Moi', map: 'Banque', mode: 'flex', nous, eux, score: [5, 2, 1], mvp: false, ...plus });
  const t = tableau(), v = { parties: [x(3, 1, 1), x(2, 4, 2, { mvp: true }), x(1, 3, 4, { score: null })] };
  const l = soiree(v, t), b = bilan(l);
  assert.deepEqual([b.parties, b.gagnees, b.perdues, b.k, b.d], [3, 1, 1, 10, 4]);
  t.manches.at(-1).nous = 3; v.parties[0].nous = 3;
  assert.equal(soiree(v, t).at(-1).gagne, null, 'partie en cours');
  assert.equal(soiree(v, null).at(-1).gagne, true);
  assert.ok(sessionHtml(l, true).includes('MVP') && !sessionHtml(l, true).includes('ce téléphone'));
  for (const vide of [null, undefined, {}, { parties: [] }]) assert.equal(soiree(vide, t), null);
});

test('alerte de chauffe : une minute entière, puis silence un quart d’heure', () => {
  const T = 1e9, l = (temp, duree = 62) => Array.from({ length: duree / 2 }, (_, i) => ({ t: T - (duree - 2) * 1000 + i * 2000, m: { cpu_temp: 80, gpu_temp: temp(i) } }));
  assert.equal(chauffe(l(() => 80), T), null);
  assert.equal(chauffe(l((i) => (i === 9 ? 70 : 92)), T), null, 'une baisse remet à zéro');
  assert.equal(chauffe(l(() => 92, 20), T), null, 'trop court');
  assert.equal(chauffe(l(() => 91.6), T), 'La carte graphique chauffe : 92 °C');
  assert.equal(chauffe(l(() => 95), T), null, 'déjà dit');
  assert.equal(chauffe([{ t: T, m: {} }], T + 1e6), null);
});

test('accueil en jeu : dit quand le tracker de R6 Cagoule est éteint', () => {
  const e = (tableau) => ({ jeu: { nom: 'Rainbow Six Siege', r6: true, depuis_s: 5 }, r6: { version: '1' }, tableau });
  assert.match(accueilHtml(e({ ubisoft_connecte: false })), /Active le tracker/);
  assert.match(accueilHtml(e({ ubisoft_connecte: true })), /arrive au début/);
  assert.match(accueilHtml(e(null)), /arrive au début/);
});

test('tes bans : maps perdues, agents par camp ; rien sans historique ou avec un vieux R6 Cagoule', async () => {
  const { bans, bansHtml } = await import('../ui/tel/bans.js');
  for (const v of [null, undefined, {}, { maps: [], agents: [] }, { maps: [{ nom: 'Bank', gagnees: 9, jouees: 10, note: 80 }], agents: [] }]) assert.equal(bans(v), null);
  const h = bansHtml({ compte: '<b>', maps: [{ nom: 'Oregon', gagnees: 1, jouees: 5, note: 28 }, { nom: 'Bank', gagnees: 9, jouees: 10, note: 80 }], agents: [{ nom: 'Mute', attaquant: false, kills: 6, morts: 11 }] });
  assert.ok(h.includes('1 V sur 5') && !h.includes('Bank') && h.includes('Quand tu attaques') && !h.includes('Quand tu défends') && h.includes('&lt;b&gt;'));
});

test('fin de manche : une ligne, jamais pour une manche déjà là', () => {
  const t = tableau(), m = t.manches.at(-1), moi = m.joueurs.find((x) => x.pseudo === 'Moi');
  Object.assign(m, { gagnee: false }); moi.mort = true; moi.kills = 2;
  assert.equal(reperer(t), 'p/2');
  assert.equal(annonceManche(undefined, t), null, 'premier tableau reçu');
  assert.equal(annonceManche('p/2', t), null, 'même manche');
  assert.equal(annonceManche(null, { manches: [], lobby: null }), null);
  assert.equal(annonceManche('p/1', t), 'Manche 2 perdue · tué par Lui (G36C) · 2 kills');
  moi.mort = false; moi.kills = 0; m.gagnee = true;
  assert.equal(annonceManche(null, t), 'Manche 2 gagnée · resté en vie');
});

test('points de rang de la soirée : par mode, remis à zéro après une longue pause', () => {
  const H = 3600e3, t = (points, mode = 'flex', solo = null) => { const x = tableau(); for (const m of x.manches) m.mode = mode; Object.assign(x.ubisoft.Moi, { points }, solo ? { solo_duo: { rang: 20, points: solo } } : {}); return x; };
  let o = noterPoints({}, t(2000), H);
  assert.equal(gainPoints(o, H), null, 'rien n’a bougé');
  assert.equal(noterPoints(o, t(2000), H + 1000), o, 'rien de neuf : même objet');
  assert.equal(noterPoints(o, t(2000, 'rapide'), H + 1000), o, 'partie rapide : pas de points');
  assert.equal(noterPoints(o, { ...t(2000), ubisoft: {} }, H + 1000), o);
  o = noterPoints(o, t(1970), 2 * H);
  assert.equal(gainPoints(o, 2 * H), -30);
  o = noterPoints(noterPoints(o, t(1970, 'solo_duo', 3000), 2.1 * H), t(1970, 'solo_duo', 3080), 2.5 * H);
  assert.equal(gainPoints(o, 2.5 * H), 50, 'flex et solo/duo comptés à part, puis additionnés');
  assert.equal(gainPoints(o, 9 * H), null);
  assert.equal(gainPoints(noterPoints(o, t(2500), 9 * H), 9 * H), null, 'nouvelle soirée');
  const l = [{ id: 'a', nous: 4, eux: 2, gagne: true, k: 5, d: 4, a: 1, t: 1 }];
  assert.ok(sessionLigne(l, 50).includes('+50 pts') && sessionHtml(l, true, -30).includes('−30') && !sessionLigne(l).includes('pts'));
});

test('sites de la manche à venir : selon le camp, jamais un conseil périmé', async () => {
  const { sitesHtml: f } = await import('../ui/tel/tracker.js');
  const v = { map: 'Border', manche: 6, attaque: true, probable: 'A <b>', exclus: ['C · D'], a_prendre: [{ site: 'E · F', gagnees: 1, jouees: 3, bloque: false }, { site: 'G', gagnees: 3, jouees: 3, bloque: true }] };
  const s = { manche: 6 };
  assert.ok(f(v, s, 'Border').includes('A &lt;b&gt;') && f(v, s, 'Border').includes('Ils n’y seront pas') && !f(v, s, 'Border').includes('E · F'));
  const d = f({ ...v, attaque: false }, s, 'Border');
  assert.ok(d.includes('1 gagnée sur 3') && !d.includes('G<') && !d.includes('probable'));
  for (const [x, y, z] of [[null, s, 'Border'], [v, null, 'Border'], [v, { manche: 7 }, 'Border'], [v, s, 'Bank'], [{ ...v, attaque: null }, s, 'Border'], [{ ...v, probable: null, exclus: [] }, s, 'Border']]) assert.equal(f(x, y, z), '');
});
