// Horloge sombre quand personne ne touche le téléphone : l'écran reste allumé des heures, une image fixe et claire
// marquerait un écran OLED et viderait la batterie.
import { esc } from './tracker.js';

export const DELAI = 5 * 60e3;

/** Faut-il l'horloge ? Jamais pendant une partie, ni feuille ouverte : on regarde peut-être */
export const doitDormir = ({ maintenant, touche, actif, enPartie, feuille }) => actif && !enPartie && !feuille && maintenant - touche >= DELAI;

/** Place de l'horloge (en % du bord libre) : change chaque minute, sans jamais revenir vite au même endroit */
export const place = (minute) => ({ x: (minute * 37) % 101, y: (minute * 53) % 101 });

export function veilleHtml(e, d = new Date()) {
  const m = e.musique?.lecture ? e.musique : null;
  return `<div><b>${d.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })}</b>${m?.titre ? `<span>${esc(m.titre)}</span>` : ''}</div>`;
}
