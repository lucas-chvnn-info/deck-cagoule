// Dernière manche, à lire entre deux : qui t'a tué, et les dégâts échangés avec chacun. Reçoit des données, rend du HTML.
import { coupFatal } from '../r6/tableau-calculs.js';
import { esc, partie } from './tracker.js';

const { icone } = globalThis;

/** Ce que la manche dit de toi, ou null si elle n'est pas finie ou que ton pseudo n'y est pas */
export function bilanManche(t) {
  const m = partie(t)?.manches.at(-1), moi = m?.joueurs.find((j) => j.pseudo === m.moi);
  if (!moi) return null;
  const coups = m.coups || [], somme = (de, a) => coups.reduce((n, c) => n + (c.tireur === de && c.victime === a ? c.degats : 0), 0);
  const eux = m.joueurs.filter((j) => j.equipe !== moi.equipe).map((j) => ({ ...j, mis: somme(moi.pseudo, j.pseudo), recu: somme(j.pseudo, moi.pseudo), par: j.mort ? coupFatal(m, j.pseudo)?.tireur || null : null }));
  const fatal = moi.mort ? coupFatal(m, moi.pseudo) : null, tueur = fatal && m.joueurs.find((j) => j.pseudo === fatal.tireur);
  return { m, moi, lus: coups.length > 0, eux: eux.sort((a, b) => b.mis - a.mis || b.recu - a.recu), tueur: tueur ? { ...tueur, tete: fatal.tete > 0, mis: somme(moi.pseudo, tueur.pseudo), ami: tueur.equipe === moi.equipe } : null };
}

/** Repère de la dernière manche finie : « partie/manche », null avant la première */
export const reperer = (t) => { const m = partie(t)?.manches.at(-1); return m ? `${m.partie}/${m.manche}` : null; };

/** La manche qui vient de finir, en une ligne ; rien au premier tableau reçu (elle est peut-être vieille) */
export function annonceManche(avant, t) {
  const cle = reperer(t), x = avant === undefined || !cle || cle === avant ? null : bilanManche(t);
  if (!x) return null;
  const { m, moi, tueur } = x;
  return [`Manche ${m.manche}${m.gagnee == null ? '' : m.gagnee ? ' gagnée' : ' perdue'}`, tueur ? `tué par ${tueur.pseudo}${tueur.arme ? ` (${tueur.arme})` : ''}` : moi.mort ? null : 'resté en vie', moi.kills ? `${moi.kills} kill${moi.kills > 1 ? 's' : ''}` : null].filter(Boolean).join(' · ');
}

export function mancheHtml(t) {
  const x = bilanManche(t);
  if (!x) return '<div class="vide"><b>Pas encore de manche</b><p>Elle arrive ici dès qu’elle est finie.</p></div>';
  const { m, moi, tueur, eux } = x;
  const sort = (j) => (!j.mort ? '<small>Vivant</small>' : j.par === m.moi ? '<em class="vert">Tué par toi</em>' : `<small>${j.par ? `Tué par ${esc(j.par)}` : 'Mort'}</small>`);
  return `<div class="manche"><div><div class="ma-tete"><b class="${m.gagnee == null ? '' : m.gagnee ? 'vert' : 'rouge'}">Manche ${m.manche}${m.gagnee == null ? '' : m.gagnee ? ' gagnée' : ' perdue'}</b><span>${moi.kills} kill${moi.kills > 1 ? 's' : ''} · ${moi.inflige || 0} dégâts</span></div>
    ${tueur ? `<div class="ma-tueur">${icone(tueur.operateur)}<span><b>Tué par ${esc(tueur.pseudo)}</b><small>${[tueur.arme && esc(tueur.arme), tueur.tete && 'en pleine tête', tueur.ami && 'ton équipe'].filter(Boolean).join(' · ')}</small></span>${tueur.ami ? '' : `<span class="ma-mis"><b>${tueur.mis}</b><small>tu lui as mis</small></span>`}</div>` : `<div class="ma-tueur ma-vie"><b>${moi.mort ? 'Mort' : 'Resté en vie'}</b></div>`}</div>
    <div>${x.lus ? `<div class="ma-ligne ma-entete"><i></i><span>Adversaires</span><span>Mis</span><span>Reçu</span></div>${eux.map((j) => `<button class="ma-ligne" data-joueur="${esc(j.pseudo)}">${icone(j.operateur)}<span class="nom"><b>${esc(j.pseudo)}</b>${sort(j)}</span><b class="${j.mis ? '' : 'zero'}">${j.mis}</b><b class="${j.recu ? 'rouge' : 'zero'}">${j.recu}</b></button>`).join('')}` : '<p class="discret">Les dégâts de cette manche n’ont pas été lus.</p>'}</div></div>`;
}
