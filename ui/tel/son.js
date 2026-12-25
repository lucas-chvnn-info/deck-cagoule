// Mélangeur : volume général, une barre par application, sortie du son, micro.
import { icone } from './icones.js';
import { esc } from './tracker.js';
import { agir, vibrer } from './app.js';

const ICONES = { discord: 'discord', jeu: 'jeu', musique: 'musique', navigateur: 'site' };

const barre = (id, nom, ic) => `<div class="barre" data-cible="${esc(id)}"><button class="b-muet" data-muet="${esc(id)}" aria-label="Couper ${esc(nom)}"><span data-icone="${ic}">${icone(ic)}</span></button><div class="glisse" role="slider" aria-label="${esc(nom)}" aria-valuemin="0" aria-valuemax="100"><i></i><b>${esc(nom)}</b><span></span></div></div>`;

export function sonHtml(e) {
  const s = e.son;
  if (!s) return '<div class="vide"><i class="points">···</i></div>';
  const applis = s.applis || [], sorties = s.sorties || [];
  return `<div class="son"><div class="s-haut">${s.volume == null ? '<p class="discret">Aucune sortie de son sur le PC.</p>' : barre('general', 'Général', 'son')}<button class="b-micro" data-micro${s.micro ? '' : ' disabled'}></button></div>
    <h2>Applications</h2>${applis.map((a) => barre(a.id, a.nom, ICONES[a.genre] || 'appli')).join('') || '<p class="discret">Aucune application ne joue de son.</p>'}
    ${sorties.length > 1 ? `<h2>Sortie</h2><div class="sorties">${sorties.map((o) => `<button data-sortie="${esc(o.id)}" class="${o.id === s.sortie ? 'actif' : ''}">${esc(o.nom)}</button>`).join('')}</div>` : ''}</div>`;
}

// Barre en train d'être glissée (ou à peine lâchée) : ce que dit le PC attend, sinon elle sauterait sous le doigt
let main = { cible: '', jusqua: 0 }, structure = '';

export function majSon(zone, e) {
  const s = e.son;
  if (!s) return;
  const forme = JSON.stringify([s.volume == null, !!s.micro, s.sortie, (s.sorties || []).map((o) => [o.id, o.nom]), (s.applis || []).map((a) => [a.id, a.nom])]);
  if (!zone.querySelector('.son') || forme !== structure) {
    if (main.jusqua > Date.now() && zone.querySelector('.son')) return;
    structure = forme;
    zone.innerHTML = sonHtml(e);
  }
  for (const [id, v] of [['general', s], ...(s.applis || []).map((a) => [a.id, a])]) {
    const b = zone.querySelector(`[data-cible="${CSS.escape(id)}"]`);
    if (!b) continue;
    b.classList.toggle('muet', !!v.muet);
    if (!(main.cible === id && main.jusqua > Date.now())) poser(b, v.volume);
  }
  const m = zone.querySelector('[data-micro]');
  if (m) { m.className = `b-micro${s.micro?.muet ? ' rouge' : ''}`; m.innerHTML = `${icone(s.micro?.muet ? 'micro_coupe' : 'micro')}<b>${!s.micro ? 'Aucun micro' : s.micro.muet ? 'Micro coupé' : 'Micro ouvert'}</b>`; }
}

function poser(b, v) {
  const g = b.querySelector('.glisse');
  g.style.setProperty('--v', `${v}%`);
  g.setAttribute('aria-valuenow', v);
  g.lastElementChild.textContent = v;
}

export function gereSon(b, e) {
  const d = b.dataset;
  if ('micro' in d) { vibrer(); agir({ action: 'micro', muet: !e.son?.micro?.muet }, { muet: true }); return true; }
  if (d.muet) { vibrer(); const a = d.muet === 'general' ? e.son : e.son?.applis?.find((x) => x.id === d.muet); agir({ action: 'muet', cible: d.muet, muet: !a?.muet }, { muet: true }); return true; }
  if (d.sortie) { vibrer(); agir({ action: 'sortie', id: d.sortie }, { muet: true }); return true; }
  return false;
}

/** Nouveau volume d'après le déplacement du doigt : relatif, un simple toucher ne change rien */
export const glisser = (depart, dx, largeur) => Math.max(0, Math.min(100, Math.round(depart + (100 * dx) / largeur)));

let envoi = null, dernierEnvoi = 0;
export function envoyer(cible, valeur, tout_de_suite) {
  clearTimeout(envoi);
  const partir = () => { dernierEnvoi = Date.now(); agir({ action: 'volume', cible, valeur }, { muet: true }); };
  const reste = 70 - (Date.now() - dernierEnvoi);
  if (tout_de_suite || reste <= 0) partir(); else envoi = setTimeout(partir, reste);
}

document.addEventListener('pointerdown', (ev) => {
  const g = ev.target.closest?.('.glisse');
  if (!g) return;
  const b = g.closest('.barre'), cible = b.dataset.cible, depart = Number(g.getAttribute('aria-valuenow')) || 0, x = ev.clientX, largeur = g.clientWidth;
  let v = depart;
  g.setPointerCapture(ev.pointerId);
  g.classList.add('tenu');
  main = { cible, jusqua: Infinity };
  const bouge = (m) => { const n = glisser(depart, m.clientX - x, largeur); if (n !== v) { v = n; poser(b, v); envoyer(cible, v); } };
  const fin = () => {
    g.removeEventListener('pointermove', bouge);
    g.classList.remove('tenu');
    main = { cible, jusqua: Date.now() + 700 };
    if (v !== depart) envoyer(cible, v, true);
  };
  g.addEventListener('pointermove', bouge);
  g.addEventListener('pointerup', fin, { once: true });
  g.addEventListener('pointercancel', fin, { once: true });
});
