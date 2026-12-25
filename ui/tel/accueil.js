// Page « Jeu » quand aucune partie de R6 n'est à montrer : l'heure en grand, le jeu en cours, l'état du PC.
import { esc } from './tracker.js';

const anneau = (cle, nom, v, sous, chaud) => {
  const n = Math.max(0, Math.min(100, v ?? 0));
  return `<button class="anneau${chaud ? ' chaud' : ''}" data-courbe="${cle}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><circle class="v" cx="40" cy="40" r="34" pathLength="100" stroke-dasharray="${n} 100"/></svg><b>${v == null ? '–' : Math.round(v)}</b><span>${nom}</span><small>${sous || ''}</small></button>`;
};

// Mesures des 10 dernières minutes, gardées par le téléphone tant que la page est ouverte
const DUREE = 600000;
let passe = [];
export function noter(m, t = Date.now()) {
  if (!m) return;
  passe.push({ t, m });
  passe = passe.filter((x) => x.t > t - DUREE);
}

// Au-delà, la puce ralentit pour se protéger. Les processeurs récents montent à 95 °C sans souci : seuil plus haut.
const TROP = { cpu_temp: [97, 'Le processeur'], gpu_temp: [88, 'La carte graphique'] };
let alerte = 0;

/** Trop chaud depuis une minute : le texte à montrer, une fois par quart d'heure ; sinon rien */
export function chauffe(l = passe, t = Date.now()) {
  if (t - alerte < 900000) return null;
  const m = l.filter((x) => x.t > t - 65000);
  if (m.length < 8 || t - m[0].t < 50000) return null;
  for (const [cle, [max, nom]] of Object.entries(TROP)) {
    if (m.every((x) => x.m[cle] >= max)) { alerte = t; return `${nom} chauffe : ${Math.round(m.at(-1).m[cle])} °C`; }
  }
  return null;
}

/** Une ligne « M x y L… » sur 300 × 120 ; coupée quand le téléphone n'a rien reçu pendant 15 s */
export function ligne(l, cle, maintenant) {
  let d = '', avant = null;
  for (const { t, m } of l) {
    if (m[cle] == null) { avant = null; continue; }
    d += `${avant == null || Math.abs(t - avant) > 15000 ? 'M' : 'L'}${((1 - (maintenant - t) / DUREE) * 300).toFixed(1)} ${(120 - Math.min(100, Math.max(0, m[cle])) * 1.2).toFixed(1)}`;
    avant = t;
  }
  return d;
}

/** Feuille ouverte en touchant un anneau : usage et température sur 10 minutes */
export function courbeHtml(cle, maintenant = Date.now()) {
  const nom = { cpu: 'Processeur', gpu: 'Carte graphique', ram: 'Mémoire' }[cle], m = passe.at(-1)?.m;
  if (!nom || !m) return '';
  const max = (c) => Math.round(Math.max(...passe.map((x) => x.m[c] ?? 0))), chaleur = m[`${cle}_temp`] != null;
  const chiffre = (classe, titre, c, unite) => `<div class="${classe}"><small>${titre}</small><b>${m[c] == null ? '–' : Math.round(m[c])} ${unite}</b><small>max ${max(c)}</small></div>`;
  return `<h2>${nom}</h2><div class="c-chiffres">${chiffre('usage', 'Utilisation', cle, '%')}${chaleur ? chiffre('chaleur', 'Température', `${cle}_temp`, '°C') : ''}</div>
    <svg class="courbe" viewBox="0 0 300 120" preserveAspectRatio="none" role="img" aria-label="${nom}, 10 dernières minutes"><path class="repere" d="M0 60H300M0 1H300M0 119H300"/><path class="usage" d="${ligne(passe, cle, maintenant)}"/>${chaleur ? `<path class="chaleur" d="${ligne(passe, `${cle}_temp`, maintenant)}"/>` : ''}</svg><div class="c-temps"><span>Il y a 10 min</span><span>Maintenant</span></div>`;
}

export function materielHtml(m) {
  if (!m) return '';
  const go = (o) => (o / 1073741824).toFixed(1).replace('.', ',');
  return `<div class="anneaux">${anneau('cpu', 'Processeur', m.cpu, m.cpu_temp ? `${Math.round(m.cpu_temp)} °C` : '', m.cpu_temp >= 90)}${m.gpu == null ? '' : anneau('gpu', 'Carte', m.gpu, m.gpu_temp ? `${Math.round(m.gpu_temp)} °C` : '', m.gpu_temp >= 85)}${anneau('ram', 'Mémoire', m.ram, m.ram_octets ? `${go(m.ram_octets)} Go` : '')}</div>`;
}

export function tempsJeu(s) {
  const m = Math.floor(s / 60);
  return m < 1 ? "à l'instant" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

export function accueilHtml(e, maintenant = new Date(), session = '') {
  const j = e.jeu || e.r6?.jeu, r6 = j?.r6;
  const attente = !r6 ? '' : !e.r6 ? 'Ouvre R6 Cagoule sur le PC pour voir le tracker ici.' : e.tableau?.ubisoft_connecte === false ? 'Active le tracker dans R6 Cagoule pour voir les rangs ici.' : 'Le tracker arrive au début de la partie.';
  return `<div class="accueil"><div class="heure">${maintenant.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })}</div><div class="date">${maintenant.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    ${j ? `<div class="encours"><b>${esc(j.nom)}</b>${j.depuis ? `<span>${tempsJeu(maintenant / 1000 - j.depuis)}</span>` : ''}</div>` : ''}${attente ? `<p class="discret">${attente}</p>` : ''}${session}${materielHtml(e.materiel)}</div>`;
}
