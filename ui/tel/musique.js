// Page musique : pochette, titre, place dans le morceau, commandes. Marche avec tout ce que Windows sait commander.
import { icone } from './icones.js';
import { esc } from './tracker.js';
import { agir, vibrer } from './app.js';

export const duree = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Place actuelle : celle notée par le PC, plus le temps passé depuis si le morceau joue. `heurePc` : heure du PC en ms */
export const place = (m, heurePc) => Math.max(0, Math.min(m.duree || Infinity, m.position + (m.lecture && m.depuis ? Math.max(0, heurePc - m.depuis) / 1000 : 0)));

export function musiqueHtml(e) {
  const m = e.musique;
  if (!m) return `<div class="vide">${icone('musique', 'grande')}<b>Rien ne joue</b><p>Lance une musique ou une vidéo sur le PC.</p></div>`;
  const p = e.pochette;
  return `${p ? '<canvas class="m-fond" width="16" height="16"></canvas>' : ''}<div class="musique"><div class="m-pochette">${p ? `<img src="${p}" alt="">` : icone('musique', 'grande')}</div>
    <div class="m-bas"><div class="m-titre"><b>${esc(m.titre || 'Sans titre')}</b><span>${esc(m.artiste || m.appli || '')}</span></div>
    ${m.duree ? `<div class="m-temps"${m.deplacer ? ' data-deplacer' : ''}><i><i></i></i><span></span><span>${duree(m.duree)}</span></div>` : ''}
    <div class="m-commandes"><button data-musique="precedent" aria-label="Précédent">${icone('precedent')}</button><button data-musique="pause" class="grand" aria-label="Lecture ou pause">${icone(m.lecture ? 'pause' : 'lecture')}</button><button data-musique="suivant" aria-label="Suivant">${icone('suivant')}</button></div></div></div>`;
}

/** Fond : la pochette en 16 × 16, étirée par le navigateur. Un vrai flou plein écran coûte cher à Safari, à chaque image. */
function peindreFond(zone) {
  const f = zone.querySelector('.m-fond'), i = zone.querySelector('.m-pochette img');
  if (!f || f.dataset.fait || !i?.complete || !i.naturalWidth) { if (f && i && !i.complete) i.onload = () => peindreFond(zone); return; }
  f.dataset.fait = '1';
  f.getContext('2d').drawImage(i, 0, 0, 16, 16);
}

export function majTemps(zone, e, heurePc) {
  peindreFond(zone);
  const t = zone.querySelector('.m-temps'), m = e.musique;
  if (!t || !m?.duree) return;
  const p = place(m, heurePc);
  t.firstElementChild.firstElementChild.style.width = `${(100 * p) / m.duree}%`;
  t.children[1].textContent = duree(p);
}
document.addEventListener('pointerup', (ev) => {
  const t = ev.target.closest?.('[data-deplacer]');
  if (!t) return;
  const r = t.getBoundingClientRect();
  t.dispatchEvent(new CustomEvent('avancer', { bubbles: true, detail: Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)) }));
});

export function gereMusique(b, e) {
  const c = b.dataset.musique;
  if (!c) return false;
  vibrer();
  // Le bouton répond tout de suite ; le PC confirme ensuite
  if (c === 'pause' && e.musique) b.innerHTML = icone(e.musique.lecture ? 'lecture' : 'pause');
  agir({ action: 'musique', commande: c }, { muet: true });
  return true;
}
