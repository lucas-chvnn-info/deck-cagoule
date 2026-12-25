// Tracker de la partie sur le téléphone : les 10 joueurs d'un coup d'œil, un toucher ouvre la fiche. Reçoit des données, rend du HTML.
import { MODES, aBannir, duel, forme, groupesDe, petitCompte, prochaine, sesArmes } from '../r6/tableau-calculs.js';
import { historique, tendance } from '../r6/suivi-jeu.js';
import { nomSaison, saisonEnCours } from '../r6/profil.js';

const { logoRang, logoPlace, texteLegende, icone } = globalThis;
export const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const parties = (c) => c.victoires + c.defaites + c.abandons;
const pct = (a, b) => (b ? `${Math.round((100 * a) / b)} %` : '–');
const s = (n) => (n > 1 ? 's' : '');

/** Partie montrée : la dernière manche, ou les joueurs du début de partie ; null s'il n'y a rien */
export function partie(t) {
  const manches = t?.manches || [];
  if (manches.length) return { b: manches.at(-1), manches };
  const l = t?.lobby;
  if (!l?.joueurs?.length) return null;
  return { manches: [], b: { ...l, manche: 0, nous: 0, eux: 0, debut: true, joueurs: l.joueurs.map((j) => ({ kills: 0, mort: false, assists: 0, inflige: 0, partie: null, ...j })) } };
}

/** Kills, morts, assists et dégâts de la partie, par pseudo */
export function cumul({ b, manches }) {
  const o = Object.fromEntries(b.joueurs.map((j) => [j.pseudo, { k: 0, d: 0, a: 0, degats: 0 }]));
  for (const m of manches) for (const j of m.joueurs) {
    const c = (o[j.pseudo] ||= { k: 0, d: 0, a: 0, degats: 0 });
    c.k += j.kills || 0; c.d += j.mort ? 1 : 0; c.a += j.assists || 0; c.degats += j.inflige || 0;
  }
  // Compteurs du jeu, plus sûrs que la somme quand ils existent
  for (const j of b.joueurs) if (j.partie) Object.assign(o[j.pseudo], { k: j.partie.kills, a: j.partie.assists });
  return o;
}

const parProfil = (o, j) => o?.[j.profil?.toLowerCase()] ?? o?.[j.profil];

/** Tout ce qu'il faut pour une ligne et pour la fiche */
export function joueurs(t) {
  const p = partie(t);
  if (!p) return null;
  const { b, manches } = p, stats = t.ubisoft || {}, moi = b.joueurs.find((j) => j.pseudo === b.moi), camp = moi?.equipe ?? 0;
  const groupes = groupesDe(b, t.rencontres || {}, stats), scores = cumul(p);
  const liste = b.joueurs.map((j) => {
    const st = stats[j.pseudo], h = historique(st, parProfil(t.saisons, j), b.mode), x = h[0];
    return { ...j, stats: st, h, x, kd: x?.kd ?? null, moi: j === moi, ami: j.equipe === camp, groupe: groupes[j.pseudo], score: scores[j.pseudo], agents: parProfil(t.agents, j), vu: t.rencontres?.[j.pseudo], arme: sesArmes(manches, j.pseudo)[0]?.arme || j.arme };
  });
  return { b, manches, liste, connecte: t.ubisoft_connecte !== false };
}

/** KD moyen d'une équipe, dès 3 joueurs connus */
export function kdMoyen(l) {
  const v = l.map((j) => j.kd).filter((x) => x != null);
  return v.length >= 3 ? v.reduce((a, x) => a + x, 0) / v.length : null;
}

const attente = (j, connecte) => (!connecte ? '–' : j.stats === undefined ? '<i class="points">···</i>' : j.stats === null ? '?' : '–');
const rang = (j, connecte, taille) => (j.x?.c.rang ? logoPlace(j.x.c, j.x.saison, taille) : attente(j, connecte));
const classeKd = (v) => (v == null ? '' : v >= 1.3 ? 'fort' : v < 0.85 ? 'faible' : '');

function marque(j) {
  if (!j.ami && petitCompte(j.stats)) return '<em class="jaune">Smurf ?</em>';
  const f = forme(j.stats);
  return f ? `<em class="${f.bien ? 'orange' : 'grise'}">${esc(f.texte)}</em>` : '';
}

function ligne(j, vue, connecte) {
  const c = j.x?.c, sous = marque(j) || (j.arme ? `<small>${esc(j.arme)}</small>` : '');
  const chiffres = vue === 'score'
    ? `<span class="kda"><b>${j.score.k}</b>/${j.score.d}/${j.score.a}</span><span class="v">${j.score.degats || '–'}</span>`
    : `<span class="kd ${classeKd(j.kd)}">${j.kd == null ? attente(j, connecte) : j.kd.toFixed(2)}</span><span class="v">${c && parties(c) ? pct(c.victoires, parties(c)) : '–'}</span>`;
  return `<button class="joueur${j.moi ? ' toi' : ''}" data-joueur="${esc(j.pseudo)}"><i class="groupe"${j.groupe ? ` style="background:${j.groupe.couleur}"` : ''}></i>${icone(j.operateur)}<span class="nom"><b>${esc(j.pseudo)}</b>${sous}</span><span class="rg">${rang(j, connecte, 32)}</span>${chiffres}</button>`;
}

/** Avant la première manche : les agents qui font le plus mal dans l'équipe d'en face */
function bannir(b, liste, mesBans) {
  const l = b.debut ? aBannir(liste.filter((j) => !j.ami).map((j) => j.agents)) : [];
  if (!l.length && !(b.debut && mesBans)) return '';
  const [debut, fin] = mesBans ? ['<button class="bannir" data-bans>', '<small>Tes bans</small></button>'] : ['<div class="bannir">', '</div>'];
  return `${debut}${l.length ? '<b>À bannir</b>' : '<b>Bans conseillés</b>'}${l.map((x) => `<span>${icone(x.nom)}<span>${esc(x.nom)}<small>${x.camp === 'def' ? 'Défense' : 'Attaque'}</small></span></span>`).join('')}${fin}`;
}

/** Entre deux manches : où ils défendront sans doute, ou tes meilleurs sites à défendre. `suite` : la manche à venir.
 *  Un conseil d'une autre manche ou d'une autre map est périmé : rien. */
export function sitesHtml(v, suite, map) {
  if (!v || !suite || v.manche !== suite.manche || v.map !== map || typeof v.attaque !== 'boolean') return '';
  const exclus = Array.isArray(v.exclus) ? v.exclus : [], prendre = (Array.isArray(v.a_prendre) ? v.a_prendre : []).filter((x) => !x.bloque).slice(0, 2);
  const bloc = (titre, texte) => `<span><span><b>${titre}</b><small>${texte}</small></span></span>`;
  const l = v.attaque ? [v.probable && bloc(esc(v.probable), 'Site probable'), exclus.length && bloc(exclus.map(esc).join(', '), 'Ils n’y seront pas')] : prendre.map((x) => bloc(esc(x.site), `${x.gagnees} gagnée${x.gagnees > 1 ? 's' : ''} sur ${x.jouees}`));
  const plein = l.filter(Boolean);
  return plein.length ? `<div class="bannir sites">${v.attaque ? '' : '<b>Prends</b>'}${plein.join('')}</div>` : '';
}

/** `corps` : ce qui remplace les deux équipes, sous le score */
export function trackerHtml(t, vue = 'tracker', corps = null, mesBans = false, sites = null) {
  const p = joueurs(t);
  if (!p) return '';
  const { b, liste, connecte } = p, suite = prochaine(p.manches);
  const tri = vue === 'score' ? (x, y) => y.score.k - x.score.k || x.score.d - y.score.d : (x, y) => (x.groupe?.id ?? 99) - (y.groupe?.id ?? 99) || (y.kd ?? -1) - (x.kd ?? -1);
  const equipe = (ami) => {
    const l = liste.filter((j) => j.ami === ami).sort(tri), moyen = kdMoyen(l);
    return `<section class="equipe ${ami ? 'nous' : 'eux'}"><h2><span>${ami ? 'Ton équipe' : 'Adversaires'}</span>${vue === 'score' ? '<i class="c-kda">K/D/A</i><i class="c-v">Dégâts</i>' : `<i class="c-kd">${moyen == null ? 'KD' : `KD ${moyen.toFixed(2)}`}</i><i class="c-v">Vict.</i>`}</h2>${l.map((j) => ligne(j, vue, connecte)).join('')}</section>`;
  };
  const camp = suite?.attaque == null ? esc(MODES[b.mode] || '') : `<span class="n-manche">Manche ${suite.manche} : </span><b class="suite">${suite.attaque ? 'attaque' : 'défense'}</b>`;
  return `<div class="partie"><button class="p-session" data-session aria-label="Ta session"><b class="points-partie"><span>${b.nous}</span> – <span>${b.eux}</span></b><span class="lieu"><b>${esc(b.map || 'Partie en cours')}</b><small>${camp}</small></span></button>
    <span class="choix"><button data-vue-r6="tracker" class="${vue === 'tracker' ? 'actif' : ''}">Tracker</button><button data-vue-r6="score" class="${vue === 'score' ? 'actif' : ''}">Score</button><button data-vue-r6="manche" class="${vue === 'manche' ? 'actif' : ''}">Manche</button></span></div>
    ${corps ?? `${bannir(b, liste, mesBans) || sitesHtml(sites, suite, b.map)}<div class="equipes">${equipe(true)}${equipe(false)}</div>`}`;
}

const tuile = (nom, v) => `<div><small>${nom}</small><b>${v}</b></div>`;

/** Fiche d'un joueur ; chaîne vide s'il n'est plus là */
export function ficheHtml(t, pseudo) {
  const p = joueurs(t), j = p?.liste.find((x) => x.pseudo === pseudo);
  if (!j) return '';
  const c = j.x?.c, d = c?.details, n = c ? parties(c) : 0, te = tendance(j.h), enCours = Math.max(saisonEnCours(), j.x?.saison || 0);
  const lui = j.moi ? null : duel(p.manches, pseudo);
  const vu = j.moi ? 'Toi' : j.vu && (j.vu.contre || j.vu.avec) ? `Croisé ${j.vu.contre || 0}× contre, ${j.vu.avec || 0}× avec` : 'Jamais croisé';
  const camp = (cle, nom) => { const l = (j.agents?.[cle] || []).slice(0, 2); return l.length ? `<div class="ag"><small>${nom}</small>${l.map((a) => `<span>${icone(a.nom)}<b>${a.manches}</b><small>KD ${Number(a.kd).toFixed(2)}</small></span>`).join('')}</div>` : ''; };
  const saisons = j.h.filter((y) => y.kd != null || y.c.rang).slice(0, 12);
  return `<div class="f-tete">${c?.rang ? logoPlace(c, j.x.saison, 64) : icone(j.operateur)}<div><h2>${esc(j.pseudo)}</h2><small>${[j.x?.legende ? texteLegende(j.x.legende) : '', j.stats?.niveau ? `Niveau ${j.stats.niveau}` : '', vu].filter(Boolean).join(' · ')}</small></div></div>
    ${j.groupe ? `<p class="f-groupe"><i style="background:${j.groupe.couleur}"></i>Joue avec ${j.groupe.avec.map((x) => esc(x.pseudo)).join(', ')}</p>` : ''}
    ${lui && (lui.kills || lui.morts) ? `<p class="f-duel">Dans cette partie : tu l'as tué <b>${lui.kills}×</b>, il t'a tué <b>${lui.morts}×</b></p>` : ''}
    ${c ? `<div class="f-tuiles">${tuile('KD', `${j.kd?.toFixed(2) ?? '–'}${te != null && Math.abs(te) >= 0.08 ? `<em class="${te > 0 ? 'vert' : 'rouge'}">${te > 0 ? '▲' : '▼'}</em>` : ''}`)}${tuile('Victoires', pct(c.victoires, n))}${tuile('Parties', n)}${tuile('Points', c.rang && c.points ? c.points : '–')}${d ? tuile('Têtes', pct(d.headshots, c.kills)) + tuile('Clutchs', d.clutchs) : ''}</div>`
      : `<p class="discret">${!p.connecte ? 'Active le tracker dans les réglages de R6 Cagoule.' : j.stats === undefined ? 'Stats en chemin…' : 'Pseudo caché ou compte introuvable.'}</p>`}
    ${j.agents ? `<div class="f-agents">${camp('def', 'Défense')}${camp('att', 'Attaque')}</div>` : ''}
    ${saisons.length ? `<div class="f-saisons"><div class="entete"><span>Saison</span><span>Rang</span><span>Pic</span><span>KD</span><span>Vict.</span></div>${saisons.map((y) => `<div><span>${esc(nomSaison(y.saison, y.nom))}${y.saison === enCours ? '<small>en cours</small>' : ''}</span><span>${y.c.rang ? logoPlace(y.c, y.saison, 28) : '–'}</span><span>${y.c.pic_saison ? logoRang(y.c.pic_saison, y.saison, 28) : '–'}</span><b>${y.kd?.toFixed(2) ?? '–'}</b><span>${pct(y.c.victoires, parties(y.c))}</span></div>`).join('')}</div>` : ''}`;
}
