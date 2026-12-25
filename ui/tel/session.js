// La session : les parties vues par ce téléphone depuis que tu joues. Gardées sur le téléphone, rien d'autre.
import { MODES, rangPour, resultat } from '../r6/tableau-calculs.js';
import { cumul, esc, partie } from './tracker.js';

/** Quatre heures sans partie : la suivante ouvre une nouvelle session */
const PAUSE = 4 * 3600e3;

/** Ajoute ou met à jour la partie en cours. Rend la même liste si rien n'a changé. */
export function noterPartie(l, t, maintenant = Date.now()) {
  const p = partie(t);
  if (!p?.manches.length || !p.b.partie) return l;
  const { b } = p, moi = cumul(p)[b.moi], avant = l.find((x) => x.id === b.partie);
  if (!moi) return l;
  const x = { id: b.partie, map: b.map || '', mode: b.mode || '', nous: b.nous, eux: b.eux, gagne: resultat(b), k: moi.k, d: moi.d, a: moi.a };
  if (avant && Object.entries(x).every(([c, v]) => avant[c] === v)) return l;
  const reste = l.filter((y) => y !== avant), derniere = Math.max(0, ...reste.map((y) => y.t));
  // Une vieille partie relue au lancement garde sa place ; après une longue pause, on repart de zéro
  if (!avant && derniere && maintenant - derniere > PAUSE) reste.length = 0;
  return [...reste, { ...x, t: avant?.t ?? maintenant }].sort((c, d) => c.t - d.t).slice(-30);
}

/** La partie qui vient de se terminer sous les yeux du téléphone, à dire une fois ; sinon rien */
export function finPartie(avant, l) {
  const x = l.at(-1), y = x && avant.find((z) => z.id === x.id);
  if (!y || y.gagne != null || x.gagne == null) return null;
  return `${x.gagne ? 'Victoire' : 'Défaite'} ${x.nous} – ${x.eux} · ${x.k}/${x.d}/${x.a} · KD ${(x.k / Math.max(1, x.d)).toFixed(2)}`;
}

/** Points de rang de la soirée, par compte, saison et mode classé : { [cle]: { depart, points, t } }.
 *  Rend le même objet si rien n'a changé. Après une longue pause, on repart des points du moment. */
export function noterPoints(o, t, maintenant = Date.now()) {
  const b = partie(t)?.b, s = b && t.ubisoft?.[b.moi];
  if (!s || !['solo_duo', 'flex', 'classee'].includes(b.mode)) return o;
  const { points, rang } = rangPour(s, b.mode);
  if (!points || !rang) return o;
  const cle = `${b.moi}|${s.saison}|${b.mode === 'solo_duo' ? 'solo_duo' : 'flex'}`, avant = o[cle];
  if (avant?.points === points && maintenant - avant.t < 600e3) return o;
  const neuf = Object.fromEntries(Object.entries(o).filter(([, x]) => maintenant - x.t <= PAUSE));
  neuf[cle] = { depart: neuf[cle]?.depart ?? points, points, t: maintenant };
  return neuf;
}
/** Total gagné ou perdu, ou null si aucun point n'a encore bougé */
export function gainPoints(o, maintenant = Date.now()) {
  const l = Object.values(o || {}).filter((x) => maintenant - x.t <= PAUSE && x.points !== x.depart);
  return l.length ? l.reduce((n, x) => n + x.points - x.depart, 0) : null;
}
const signe = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n)}`;

export function bilan(l) {
  const somme = (c) => l.reduce((n, x) => n + (x[c] || 0), 0), k = somme('k'), d = somme('d');
  return { parties: l.length, gagnees: l.filter((x) => x.gagne === true).length, perdues: l.filter((x) => x.gagne === false).length, k, d, a: somme('a'), kd: k / Math.max(1, d) };
}

/** La soirée d'après R6 Cagoule (1.95 et après), au même format ; null si le PC ne la donne pas ou qu'elle est vide.
 *  `t` : le tableau, pour ne pas compter comme gagnée une partie encore en cours */
export function soiree(v, t) {
  if (!Array.isArray(v?.parties) || !v.parties.length) return null;
  const p = partie(t), b = p?.manches.length ? p.b : null;
  const enCours = (x, i) => i === 0 && b && resultat(b) == null && x.map === (b.map ?? null) && x.nous === b.nous && x.eux === b.eux;
  return v.parties.map((x, i) => ({ id: String(x.date_ms), t: x.date_ms, map: x.map || '', mode: x.mode || '', nous: x.nous, eux: x.eux, mvp: !!x.mvp, gagne: enCours(x, i) || x.nous === x.eux ? null : x.nous > x.eux, k: x.score?.[0] ?? null, d: x.score?.[1] ?? null, a: x.score?.[2] ?? null })).reverse();
}

/** Une ligne sur l'accueil, à toucher pour tout voir */
export function sessionLigne(l, gain = null) {
  if (!l.length) return '';
  const b = bilan(l);
  return `<button class="s-ligne" data-session><b class="vert">${b.gagnees} V</b><b class="rouge">${b.perdues} D</b><span>KD ${b.kd.toFixed(2)}</span>${gain == null ? '' : `<b class="${gain < 0 ? 'rouge' : 'vert'}">${signe(gain)} pts</b>`}</button>`;
}

export function sessionHtml(l, duPc = false, gain = null) {
  const b = bilan(l), tuile = (nom, v, c = '') => `<div><small>${nom}</small><b class="${c}">${v}</b></div>`;
  return `<h2>Ta session</h2><div class="f-tuiles s-tuiles">${tuile('Victoires', b.gagnees, 'vert')}${tuile('Défaites', b.perdues, 'rouge')}${tuile('KD', b.kd.toFixed(2))}${tuile('K / D / A', `${b.k}/${b.d}/${b.a}`)}</div>${gain == null ? '' : `<p class="s-points">Points de rang <b class="${gain < 0 ? 'rouge' : 'vert'}">${signe(gain)}</b></p>`}
    <div class="s-parties">${[...l].reverse().map((x) => `<div class="${x.gagne == null ? '' : x.gagne ? 'gagnee' : 'perdue'}"><b class="s-score">${x.nous} – ${x.eux}</b><span><b>${esc(x.map || 'Partie')}</b><small>${esc(MODES[x.mode] || '')}${x.mvp ? ' <em class="jaune">MVP</em>' : ''}</small></span><span class="s-kda">${x.k == null ? '–' : `${x.k}/${x.d}/${x.a}`}</span></div>`).join('')}</div>
    ${duPc ? '' : '<p class="discret">Les parties vues par ce téléphone.</p>'}`;
}
