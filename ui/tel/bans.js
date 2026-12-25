// Tes bans conseillés, d'après ton historique dans R6 Cagoule (1.103 et après) : maps que tu perds, agents qui te battent.
import { esc } from './tracker.js';

const { icone } = globalThis;

/** Maps sous 50 % de victoires et agents, prêts à montrer ; null si R6 Cagoule ne les donne pas ou n'a rien à conseiller */
export function bans(v) {
  const maps = (Array.isArray(v?.maps) ? v.maps : []).filter((m) => m.jouees > 0 && m.note < 50).slice(0, 4);
  const agents = Array.isArray(v?.agents) ? v.agents : [];
  return maps.length || agents.length ? { compte: v.compte || '', maps, agents } : null;
}

export function bansHtml(v) {
  const b = bans(v);
  if (!b) return '';
  // Un agent attaquant se bannit quand toi tu défends
  const camp = (attaquant, titre) => {
    const l = b.agents.filter((a) => a.attaquant === attaquant).slice(0, 4);
    return l.length ? `<h3>${titre}</h3><div class="b-agents">${l.map((a) => `<div>${icone(a.nom)}<b>${esc(a.nom)}</b><small>${a.kills} – ${a.morts}</small></div>`).join('')}</div>` : '';
  };
  return `<h2>Tes bans</h2>${b.maps.length ? `<h3>Maps</h3><div class="b-maps">${b.maps.map((m) => `<div><b>${esc(m.nom)}</b><span>${m.gagnees} V sur ${m.jouees}</span></div>`).join('')}</div>` : ''}
    ${camp(false, 'Quand tu attaques')}${camp(true, 'Quand tu défends')}
    <p class="discret">${b.agents.length ? 'Agents : tes kills – tes morts contre eux. ' : ''}${b.compte ? `Compte ${esc(b.compte)}.` : ''}</p>`;
}
