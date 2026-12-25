// Page des boutons. Leur liste vient du PC ; le téléphone ne connaît que leur numéro, leur nom et leur genre.
import { icone } from './icones.js';
import { esc } from './tracker.js';
import { visibles, volumeDe } from './visibles.js';
import { agir, etat, toast, vibrer } from './app.js';
import { envoyer, glisser } from './son.js';

/** État montré par un bouton : { actif, rouge, icone, sous } */
export function apparence(b, e, maintenant = Date.now()) {
  const son = e.son || {}, m = e.musique;
  switch (b.genre) {
    case 'micro': return { rouge: !!son.micro?.muet, icone: son.micro?.muet ? 'micro_coupe' : 'micro', sous: !son.micro ? 'Aucun micro' : son.micro.muet ? 'Coupé' : 'Ouvert' };
    case 'son': return { rouge: !!son.muet, icone: son.muet ? 'muet' : 'son', sous: son.muet ? 'Coupé' : son.volume != null ? `${son.volume} %` : '' };
    case 'appli_muette': { const a = son.applis?.find((x) => x.id === b.cible); return { rouge: !!a?.muet, eteint: !a, icone: b.icone, sous: !a ? 'Fermé' : a.muet ? 'Muet' : `${a.volume} %` }; }
    case 'niveau': return { icone: b.icone, sous: `${b.valeur} %` };
    case 'sortie': return { icone: b.icone, sous: son.sorties?.find((s) => s.id === son.sortie)?.nom || '' };
    case 'pause': return { actif: !!m?.lecture, eteint: !m, icone: m?.lecture ? 'pause' : 'lecture', sous: m?.titre || '' };
    case 'suivant': case 'precedent': return { eteint: !m, icone: b.icone, sous: '' };
    case 'clip': { const c = e.r6?.clips; return { accent: true, eteint: !e.r6, icone: 'clip', sous: !e.r6 ? 'R6 Cagoule fermé' : c?.probleme ? 'Problème' : c?.enregistrement ? 'Prêt' : c?.actif ? 'Hors partie' : 'Clips éteints' }; }
    case 'lumiere': { const l = e.lumieres?.[b.id]; return { actif: !!l?.allumee, eteint: !l, icone: b.icone, sous: !l ? 'Injoignable' : !l.allumee ? 'Éteinte' : l.intensite != null ? `${l.intensite} %` : 'Allumée' }; }
    case 'chrono': { const fin = chronos[b.id], r = fin ? Math.ceil((fin - maintenant) / 1000) : null; return { actif: !!fin, rouge: r != null && r <= 10, icone: b.icone, sous: r == null ? `${b.secondes || 45} s` : `${Math.max(0, r)} s` }; }
    default: return { icone: b.icone, sous: '' };
  }
}

const chronos = {};

// Tuile en train d'être glissée, ou à peine lâchée : ce que dit le PC attend
let main = { id: '', v: 0, tenu: false, fin: 0, garde: 0 };

const tuile = (b) => `<button class="tuile${['son', 'appli_muette', 'lumiere'].includes(b.genre) ? ' volume' : ''}"${b.couleur ? ` data-c="${esc(b.couleur)}"` : ''} data-bouton="${esc(b.id)}"><span class="t-icone"></span><b>${esc(b.nom)}</b><small></small></button>`;

export function deckHtml(e) {
  const l = visibles(e);
  if (!l) return '<div class="vide"><i class="points">···</i></div>';
  if (!l.length) return `<div class="vide"><b>Aucun bouton</b><p>${e.boutons.length ? 'Les tiens attendent un autre moment.' : 'Choisis-les sur le PC, dans Deck Cagoule.'}</p></div>`;
  return `<div class="deck">${l.map(tuile).join('')}</div>`;
}

/** Sous le tracker : les 4 premiers boutons, pour ne pas changer de page en pleine partie */
export const rapidesHtml = (e) => (visibles(e)?.length ? `<div class="rapides">${visibles(e).slice(0, 4).map(tuile).join('')}</div>` : '');

/** Met à jour les tuiles sans les refaire : un appui en cours n'est jamais perdu */
export function majDeck(zone, e) {
  for (const b of e.boutons || []) {
    const t = zone.querySelector(`[data-bouton="${CSS.escape(b.id)}"]`);
    if (!t) continue;
    if (chronos[b.id] && Date.now() > chronos[b.id] + 1500) delete chronos[b.id];
    const vol = volumeDe(b, e), tenue = main.id === b.id && (main.tenu || Date.now() < main.fin + main.garde);
    const a = apparence(b, e), attente = t.classList.contains('attend') ? ' attend' : '';
    const classe = `tuile${vol ? ' volume' : ''}${main.tenu && main.id === b.id ? ' regle' : ''}${a.accent ? ' accent' : ''}${a.actif ? ' actif' : ''}${a.rouge ? ' rouge' : ''}${a.eteint ? ' eteint' : ''}${attente}`;
    if (t.className !== classe) t.className = classe;
    if (vol) { const v = `${tenue ? main.v : vol.volume}`; if (t.dataset.v !== v) { t.dataset.v = v; t.style.setProperty('--v', `${v}%`); } }
    const i = t.firstElementChild, nom = a.icone || 'appli';
    if (i.dataset.nom !== nom) { i.dataset.nom = nom; i.innerHTML = icone(nom); }
    if (t.lastElementChild.textContent !== a.sous) t.lastElementChild.textContent = a.sous;
  }
}

export function gereDeck(t, e) {
  const b = e.boutons?.find((x) => x.id === t.dataset.bouton);
  if (!b) return false;
  if (main.id === b.id && Date.now() < main.fin + 300) return true; // fin d'un glissement, pas un appui
  vibrer();
  if (b.genre === 'chrono') {
    if (chronos[b.id]) delete chronos[b.id]; else chronos[b.id] = Date.now() + (b.secondes || 45) * 1000;
    majDeck(t.closest('#page'), e);
    return true;
  }
  if (b.genre === 'veille' && !t.dataset.sur) {
    t.dataset.sur = '1';
    toast('Touche encore pour mettre le PC en veille');
    setTimeout(() => delete t.dataset.sur, 3000);
    return true;
  }
  t.classList.add('attend');
  agir({ action: 'bouton', id: b.id }, { muet: !['clip', 'lancer', 'site', 'suite'].includes(b.genre) }).then((ok) => {
    t.classList.remove('attend');
    if (!ok) return;
    t.classList.add('fait');
    setTimeout(() => t.classList.remove('fait'), 500);
  });
  return true;
}

document.addEventListener('pointerdown', (ev) => {
  const t = ev.target.closest?.('.tuile.volume');
  if (!t) return;
  const id = t.dataset.bouton, vol = volumeDe(etat.boutons?.find((x) => x.id === id), etat), x = ev.clientX, zone = t.closest('#page');
  if (!vol) return;
  const bouge = (m) => {
    if (m.pointerId !== ev.pointerId) return;
    const dx = m.clientX - x, tenu = main.tenu && main.id === id;
    if (!tenu) {
      if (Math.abs(dx) < 12) return;
      main = { id, v: vol.volume, tenu: true, fin: 0, garde: vol.lumiere ? 2500 : 700 };
      vibrer();
      // Régler le volume d'une application muette, c'est vouloir l'entendre
      if (vol.muet) agir({ action: 'muet', cible: vol.cible, muet: false }, { muet: true });
    }
    const n = glisser(vol.volume, dx - Math.sign(dx) * 12, 220);
    if (n !== main.v) { main.v = n; if (!vol.lumiere) envoyer(vol.cible, n); }
    majDeck(zone, etat);
  };
  const fin = (m) => {
    if (m.pointerId !== ev.pointerId) return;
    for (const [n, f] of [['pointermove', bouge], ['pointerup', fin], ['pointercancel', fin]]) document.removeEventListener(n, f);
    if (!main.tenu || main.id !== id) return;
    main.tenu = false;
    main.fin = Date.now();
    // Une lampe ne reçoit que la valeur finale : une rafale d'ordres la ferait traîner
    if (main.v !== vol.volume) { if (vol.lumiere) agir({ action: 'lumiere', id: vol.lumiere, intensite: main.v }, { muet: true }); else envoyer(vol.cible, main.v, true); }
    majDeck(zone, etat);
  };
  // Sur le document : le tracker peut refaire ses tuiles pendant que le doigt glisse
  for (const [n, f] of [['pointermove', bouge], ['pointerup', fin], ['pointercancel', fin]]) document.addEventListener(n, f);
});
