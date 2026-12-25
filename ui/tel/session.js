// La session : les parties vues par ce téléphone depuis que tu joues. Gardées sur le téléphone, rien d'autre.
import { MODES, resultat } from '../r6/tableau-calculs.js';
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

export function bilan(l) {
  const somme = (c) => l.reduce((n, x) => n + (x[c] || 0), 0), k = somme('k'), d = somme('d');
  return { parties: l.length, gagnees: l.filter((x) => x.gagne === true).length, perdues: l.filter((x) => x.gagne === false).length, k, d, a: somme('a'), kd: k / Math.max(1, d) };
}

/** Une ligne sur l'accueil, à toucher pour tout voir */
export function sessionLigne(l) {
  if (!l.length) return '';
  const b = bilan(l);
  return `<button class="s-ligne" data-session><b class="vert">${b.gagnees} V</b><b class="rouge">${b.perdues} D</b><span>KD ${b.kd.toFixed(2)}</span></button>`;
}

export function sessionHtml(l) {
  const b = bilan(l), tuile = (nom, v, c = '') => `<div><small>${nom}</small><b class="${c}">${v}</b></div>`;
  return `<h2>Ta session</h2><div class="f-tuiles">${tuile('Victoires', b.gagnees, 'vert')}${tuile('Défaites', b.perdues, 'rouge')}${tuile('KD', b.kd.toFixed(2))}${tuile('K / D / A', `${b.k}/${b.d}/${b.a}`)}</div>
    <div class="s-parties">${[...l].reverse().map((x) => `<div class="${x.gagne == null ? '' : x.gagne ? 'gagnee' : 'perdue'}"><b class="s-score">${x.nous} – ${x.eux}</b><span><b>${esc(x.map || 'Partie')}</b><small>${esc(MODES[x.mode] || '')}</small></span><span class="s-kda">${x.k}/${x.d}/${x.a}</span></div>`).join('')}</div>
    <p class="discret">Les parties vues par ce téléphone.</p>`;
}
