// Page « Jeu » quand aucune partie de R6 n'est à montrer : l'heure en grand, le jeu en cours, l'état du PC.
import { esc } from './tracker.js';

const anneau = (nom, v, sous, chaud) => {
  const n = Math.max(0, Math.min(100, v ?? 0));
  return `<div class="anneau${chaud ? ' chaud' : ''}"><svg viewBox="0 0 80 80"><circle cx="40" cy="40" r="34"/><circle class="v" cx="40" cy="40" r="34" pathLength="100" stroke-dasharray="${n} 100"/></svg><b>${v == null ? '–' : Math.round(v)}</b><span>${nom}</span><small>${sous || ''}</small></div>`;
};

export function materielHtml(m) {
  if (!m) return '';
  const go = (o) => (o / 1073741824).toFixed(1).replace('.', ',');
  return `<div class="anneaux">${anneau('Processeur', m.cpu, m.cpu_temp ? `${Math.round(m.cpu_temp)} °C` : '', m.cpu_temp >= 90)}${m.gpu == null ? '' : anneau('Carte', m.gpu, m.gpu_temp ? `${Math.round(m.gpu_temp)} °C` : '', m.gpu_temp >= 85)}${anneau('Mémoire', m.ram, m.ram_octets ? `${go(m.ram_octets)} Go` : '')}</div>`;
}

export function tempsJeu(s) {
  const m = Math.floor(s / 60);
  return m < 1 ? "à l'instant" : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`;
}

export function accueilHtml(e, maintenant = new Date()) {
  const j = e.jeu || e.r6?.jeu, r6 = j?.r6;
  const attente = !r6 ? '' : !e.r6 ? 'Ouvre R6 Cagoule sur le PC pour voir le tracker ici.' : 'Le tracker arrive au début de la partie.';
  return `<div class="accueil"><div class="heure">${maintenant.toLocaleTimeString('fr-CH', { hour: '2-digit', minute: '2-digit' })}</div><div class="date">${maintenant.toLocaleDateString('fr-CH', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    ${j ? `<div class="encours"><b>${esc(j.nom)}</b>${j.depuis ? `<span>${tempsJeu(maintenant / 1000 - j.depuis)}</span>` : ''}</div>` : ''}${attente ? `<p class="discret">${attente}</p>` : ''}${materielHtml(e.materiel)}</div>`;
}
