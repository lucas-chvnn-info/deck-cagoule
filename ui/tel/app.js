// Page du téléphone : association, onglets (jeu, deck, son, musique), réglages. Tout vient du direct du PC.
import { Liaison, lireAncre, versLeNom } from './connexion.js';
import { icone, poserIcones } from './icones.js';
import { eveil } from './eveil.js';
import { esc, ficheHtml, joueurs, trackerHtml } from './tracker.js';
import { deckHtml, gereDeck, majDeck, rapidesHtml } from './deck.js';
import { sonHtml, gereSon, majSon } from './son.js';
import { gereMusique, majTemps, musiqueHtml } from './musique.js';
import { doitDormir, place as placeVeille, veilleHtml } from './veille.js';
import { bans, bansHtml } from './bans.js';
import { finPartie, gainPoints, noterPartie, noterPoints, sessionHtml, sessionLigne, soiree } from './session.js';
import { annonceManche, mancheHtml, reperer } from './manche.js';
import { clipNeuf, ping, volumeDe } from './visibles.js';
import { accueilHtml, chauffe, courbeHtml, noter } from './accueil.js';

const $ = (q, d = document) => d.querySelector(q);
export const etat = {};
poserIcones($('#icones'));

// --- Réglages de ce téléphone ---
const reglages = { page: 'deck', auto: true, eveil: true, sombre: true, vueR6: 'tracker' };
try { Object.assign(reglages, JSON.parse(localStorage.getItem('deck-reglages') || '{}')); } catch { /* valeurs de départ */ }
const garder = () => { try { localStorage.setItem('deck-reglages', JSON.stringify(reglages)); } catch { /* tant pis */ } };

// --- Petits messages, et le tic du doigt ---
let finToast;
export function toast(texte, rate = false, duree = 2600) {
  if (!texte) return;
  const t = $('#toast');
  t.textContent = texte;
  t.className = `visible${rate ? ' rate' : ''}`;
  clearTimeout(finToast);
  finToast = setTimeout(() => (t.className = ''), duree);
}
// iPhone : pas de vibration pour les pages web, sauf le léger « tic » d'un interrupteur (iOS 17.4 et après)
const tic = Object.assign(document.createElement('label'), { hidden: true, innerHTML: '<input type="checkbox" switch>' });
document.body.append(tic);
export function vibrer() {
  if (navigator.vibrate) navigator.vibrate(12); else tic.click();
}

const liaison = new Liaison({
  surEtat: (e, cles) => { Object.assign(etat, e); recu(cles); },
  surLien: (relie) => { document.body.classList.toggle('coupe', !relie); if (!relie && !Object.keys(etat).length) dessiner(); titre(); },
  surOubli: () => { for (const k of Object.keys(etat)) delete etat[k]; fermerFeuille(); ecranAssocier("Ce téléphone n'est plus associé. Tape un nouveau code."); },
});

export async function agir(action, { muet = false } = {}) {
  const r = await liaison.agir(action);
  if (!r.ok || !muet) toast(r.message, !r.ok);
  return r.ok;
}

// --- Pages ---
const PAGES = {
  jeu: { nom: 'Jeu', icone: 'jeu', sections: ['jeu', 'r6', 'tableau', 'soiree', 'bans', 'sites', 'materiel', 'pc', 'boutons'], html: () => (joueurs(etat.tableau) ? trackerHtml(etat.tableau, reglages.vueR6, reglages.vueR6 === 'manche' ? mancheHtml(etat.tableau) : null, !!bans(etat.bans), etat.sites) + rapidesHtml(etat) : accueilHtml(etat, new Date(), `<div class="a-lignes">${sessionLigne(maSession(), gainPoints(points))}${(etat.jeu?.r6 || etat.r6?.jeu?.r6) && bans(etat.bans) ? '<button class="s-ligne" data-bans>Tes bans</button>' : ''}</div>`)), maj: () => majRapides() },
  deck: { nom: 'Deck', icone: 'deck', sections: ['boutons', 'jeu', 'r6'], html: () => deckHtml(etat), maj: () => majDeck($('#page'), etat) },
  son: { nom: 'Son', icone: 'son', sections: [], html: () => sonHtml(etat), maj: () => majSon($('#page'), etat) },
  musique: { nom: 'Musique', icone: 'musique', sections: ['musique', 'pochette'], html: () => musiqueHtml(etat), maj: () => majTemps($('#page'), etat, Date.now() - liaison.decalage) },
};
const majRapides = () => majDeck($('#page'), etat);
let page = PAGES[reglages.page] ? reglages.page : 'deck';

function dessiner() {
  const p = PAGES[page], zone = $('#page'), haut = zone.scrollTop;
  const html = document.body.classList.contains('coupe') && !Object.keys(etat).length ? '<div class="vide"><b>PC introuvable</b><p>Allume le PC, ouvre Deck Cagoule, et vérifie que le téléphone est sur le même Wi-Fi.</p></div>' : p.html();
  if (zone.dataset.page !== page || dernier !== html) {
    zone.innerHTML = dernier = html;
    zone.classList.toggle('arrive', zone.dataset.page !== page);
    zone.dataset.page = page;
    zone.scrollTop = haut;
  }
  p.maj?.();
}
let dernier = '';

// Redessiner sous le doigt remplacerait le bouton touché, et le toucher serait perdu : le dessin attend qu'il soit levé.
// Au plus 800 ms : un doigt qui reste posé ne fige pas la page.
let doigt = 0, reporte = false;
const libre = () => { clearTimeout(doigt); doigt = 0; if (reporte) { reporte = false; dessiner(); } };
function dessinerPlusTard() { if (doigt) reporte = true; else dessiner(); }
document.addEventListener('pointerdown', () => { clearTimeout(doigt); doigt = setTimeout(libre, 800); }, true);
// Le clic arrive juste après le relâchement : lui d'abord, le dessin ensuite
for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { if (doigt) { clearTimeout(doigt); doigt = setTimeout(libre, 60); } }, true);

function changer(nom, garde = true) {
  if (nom === page) return;
  page = nom;
  if (garde) { reglages.page = nom; garder(); }
  $('#page').scrollTop = 0;
  onglets();
  dessiner();
  titre();
}

function onglets() {
  $('#onglets').innerHTML = Object.entries(PAGES).map(([k, p]) => `<button data-page="${k}" class="${k === page ? 'actif' : ''}"${k === page ? ' aria-current="page"' : ''}>${icone(p.icone)}<span>${p.nom}</span></button>`).join('');
}

function titre() {
  const relie = !document.body.classList.contains('coupe'), jeu = etat.jeu?.nom || etat.r6?.jeu?.nom;
  $('#titre').innerHTML = `<i class="voyant"></i><b>${!relie ? 'Liaison perdue…' : esc(jeu || etat.pc?.nom || 'Deck Cagoule')}</b>`;
  $('#micro-coupe').hidden = !relie || !etat.son?.micro?.muet;
  const p = relie && ping(etat.reseau);
  $('#ping').textContent = p ? p.texte : '';
  $('#ping').classList.toggle('mauvais', !!p?.mauvais);
}

let session = [];
try { session = JSON.parse(localStorage.getItem('deck-session') || '[]'); } catch { /* repart de zéro */ }
if (!Array.isArray(session)) session = [];
let points = {};
try { points = JSON.parse(localStorage.getItem('deck-points') || '{}') || {}; } catch { /* repart de zéro */ }

// Le glissement sur une tuile ne se devine pas : dit une seule fois, quand le deck est là
function astuce() {
  if (page !== 'deck' || $('#app').hidden || !$('.tuile.volume') || localStorage.getItem('deck-astuce')) return;
  const b = etat.boutons?.find((x) => volumeDe(x, etat)?.cible);
  if (!b) return;
  localStorage.setItem('deck-astuce', '1');
  toast(`Glisse le doigt sur ${b.nom} pour régler son volume`);
}

let enJeu = null, nouvellePartie = '', dernierClip, dernierSeul, derniereManche;
let versionPage = null;
function recu(cles) {
  // Le PC s'est mis à jour pendant que cette page était ouverte : elle prend la sienne
  if (cles.includes('pc') && etat.pc?.version) {
    if (versionPage && versionPage !== etat.pc.version) return location.reload();
    versionPage = etat.pc.version;
  }
  document.body.classList.remove('attente');
  if (cles.includes('materiel')) { noter(etat.materiel); toast(chauffe(), true); }
  if (cles.includes('tableau')) {
    const l = noterPartie(session, etat.tableau);
    let finie = false;
    const pts = noterPoints(points, etat.tableau);
    if (pts !== points) { points = pts; try { localStorage.setItem('deck-points', JSON.stringify(pts)); } catch { /* tant pis */ } if (feuille === 'session') montrerSession(); }
    if (l !== session) { const fin = finPartie(session, l); if (fin) { toast(fin, false, 8000); vibrer(); finie = true; } session = l; try { localStorage.setItem('deck-session', JSON.stringify(l)); } catch { /* tant pis */ } if (feuille === 'session') montrerSession(); }
    // Le bilan de la partie passe avant celui de sa dernière manche ; inutile aussi quand la vue « Manche » est ouverte
    const annonce = annonceManche(derniereManche, etat.tableau);
    if (annonce && !finie && !(page === 'jeu' && reglages.vueR6 === 'manche')) toast(annonce, false, 6000);
    derniereManche = etat.tableau ? reperer(etat.tableau) : undefined;
  }
  if (cles.includes('r6') && etat.r6) {
    const c = clipNeuf(dernierClip, etat.r6);
    if (c) { toast(c); vibrer(); }
    dernierClip = etat.r6.clips?.dernier?.id ?? null;
  }
  if (dernierSeul !== undefined && etat.automatique && etat.automatique.fois !== dernierSeul) toast(etat.automatique.texte);
  dernierSeul = etat.automatique?.fois ?? null;
  const jeu = etat.jeu?.nom || etat.r6?.jeu?.nom || null, r6 = !!(etat.jeu?.r6 || etat.r6?.jeu?.r6), lui = etat.tableau?.manches?.at?.(-1)?.partie || etat.tableau?.lobby?.partie || '';
  // La page suit le jeu : le tracker dès que R6 a une partie, le deck quand le jeu se ferme. Jamais deux fois pour la même partie.
  if (reglages.auto) {
    if (r6 && lui && lui !== nouvellePartie) changer('jeu', false);
    else if (enJeu && !jeu && page === 'jeu') changer('deck', false);
  }
  nouvellePartie = lui;
  enJeu = jeu;
  titre();
  const p = PAGES[page];
  if (cles.some((c) => p.sections.includes(c))) dessinerPlusTard(); else p.maj?.();
  try { astuce(); } catch { /* sans mémoire, pas d'astuce */ }
  if (feuille === 'joueur' && cles.includes('tableau')) montrerJoueur(choisi);
  if (feuille === 'session' && cles.includes('soiree')) montrerSession();
  if (feuille === 'courbe' && cles.includes('materiel')) montrerCourbe(choisi);
}

// --- Feuille du bas : fiche d'un joueur, réglages ---
let feuille = '', choisi = '';
function ouvrirFeuille(nom, html) {
  const f = $('#feuille'), s = $('section', f), haut = feuille === nom ? s.scrollTop : 0;
  feuille = nom;
  s.innerHTML = `<button class="fermer" aria-label="Fermer">${icone('fermer')}</button>${html}`;
  f.hidden = false;
  s.scrollTop = haut;
}
function fermerFeuille() { feuille = ''; $('#feuille').hidden = true; }

function montrerJoueur(pseudo) {
  choisi = pseudo;
  const h = ficheHtml(etat.tableau, pseudo);
  if (h) ouvrirFeuille('joueur', h); else fermerFeuille();
}

function montrerCourbe(quoi) {
  choisi = quoi;
  ouvrirFeuille('courbe', courbeHtml(quoi));
}

function maSession() { return soiree(etat.soiree, etat.tableau) || session; }
function montrerSession() { const l = maSession(); ouvrirFeuille('session', l.length ? sessionHtml(l, l !== session, gainPoints(points)) : '<h2>Ta session</h2><p class="discret">Tes parties arrivent ici après la première manche.</p>'); }

function montrerReglages() {
  const oui = (cle, nom, aide) => `<label class="reglage"><span><b>${nom}</b><small>${aide}</small></span><input type="checkbox" data-reglage="${cle}"${reglages[cle] ? ' checked' : ''}></label>`;
  ouvrirFeuille('reglages', `<h2>Réglages</h2>${oui('eveil', "Garder l'écran allumé", 'Branche le téléphone : la batterie descend plus vite.')}${oui('sombre', 'Horloge sombre', 'Après 5 min sans toucher, hors partie. Ménage l’écran.')}${oui('auto', 'Suivre le jeu', 'Le tracker s’ouvre tout seul en partie.')}
    <p class="discret">${esc(etat.pc?.nom || 'PC')} · version ${esc(etat.pc?.version || '?')}</p><button class="danger" data-partir>Oublier ce PC</button>`);
}

// --- Touchers ---
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button, [data-fermer], .voile');
  if (!b) return;
  if (b.matches('.voile, .fermer')) return fermerFeuille();
  if (b.id === 'roue') return montrerReglages();
  if (b.id === 'in-passer') return demarrer();
  if (b.dataset.page) { vibrer(); return changer(b.dataset.page); }
  if (b.dataset.vueR6) { reglages.vueR6 = b.dataset.vueR6; garder(); return dessiner(); }
  if ('session' in b.dataset) return montrerSession();
  if ('bans' in b.dataset) return ouvrirFeuille('bans', bansHtml(etat.bans));
  if (b.dataset.courbe) return montrerCourbe(b.dataset.courbe);
  if (b.dataset.joueur) return montrerJoueur(b.dataset.joueur);
  if ('partir' in b.dataset) {
    if (b.dataset.sur) return liaison.partir();
    b.dataset.sur = '1';
    b.textContent = 'Toucher encore pour confirmer';
    return;
  }
  gereDeck(b, etat) || gereSon(b, etat) || gereMusique(b, etat);
});
document.addEventListener('change', (e) => {
  const cle = e.target.dataset?.reglage;
  if (!cle) return;
  reglages[cle] = e.target.checked;
  garder();
  if (cle === 'eveil') eveil(reglages.eveil);
});
document.addEventListener('avancer', (e) => { if (etat.musique?.duree) agir({ action: 'avancer', a: Math.floor(e.detail * etat.musique.duree) }, { muet: true }); });
// Pas de zoom au double toucher ni en pinçant : c'est une télécommande
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('dblclick', (e) => e.preventDefault());

// --- Horloge sombre ---
let touche = Date.now();
function veiller() {
  const dort = !$('#app').hidden && doitDormir({ maintenant: Date.now(), touche, actif: reglages.sombre, enPartie: !!(etat.jeu?.r6 || etat.r6?.jeu?.r6) && !!joueurs(etat.tableau), feuille });
  const v = $('#veille');
  if (!dort) { v.hidden = true; return; }
  const h = veilleHtml(etat), p = placeVeille(Math.floor(Date.now() / 60000));
  if (v.dataset.html !== h) { v.dataset.html = h; v.innerHTML = h; }
  v.style.setProperty('--x', p.x);
  v.style.setProperty('--y', p.y);
  v.hidden = false;
}
// Le toucher qui réveille ne doit appuyer sur aucun bouton : l'horloge le garde, et ne part qu'après
document.addEventListener('pointerdown', () => { if ($('#veille').hidden) touche = Date.now(); }, true);
$('#veille').addEventListener('click', (e) => { e.stopPropagation(); touche = Date.now(); veiller(); });

// --- Association ---
const seul = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const nomTel = () => (/iPad/.test(navigator.userAgent) ? 'iPad' : /iPhone/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Navigateur');

function ecranAssocier(texte) {
  document.body.classList.remove('attente');
  $('#app').hidden = $('#installer').hidden = true;
  $('#associer').hidden = false;
  if (texte) $('#as-texte').textContent = texte;
  $('#as-code').value = '';
}

async function associer(code) {
  $('#as-erreur').textContent = '';
  $('#as-code').disabled = true;
  try {
    const v = await liaison.associer(code, nomTel());
    if (await versLeNom(v.nom_pc, v.jeton)) return;
    apresAssociation();
  } catch (e) {
    ecranAssocier();
    $('#as-erreur').textContent = e instanceof TypeError ? 'Le PC ne répond pas.' : e.message;
  } finally {
    $('#as-code').disabled = false;
  }
}

function apresAssociation() {
  try { localStorage.setItem('deck-installer', '1'); } catch { /* rien */ }
  if (seul() || !/iPhone|iPad/.test(navigator.userAgent)) return demarrer();
  document.body.classList.remove('attente');
  $('#associer').hidden = true;
  $('#installer').hidden = false;
}

$('#as-code').addEventListener('input', (e) => {
  e.target.value = e.target.value.replace(/\D/g, '');
  if (e.target.value.length === 6) associer(e.target.value);
});
$('#as-form').addEventListener('submit', (e) => e.preventDefault());

function demarrer() {
  $('#associer').hidden = $('#installer').hidden = true;
  $('#app').hidden = false;
  onglets();
  titre();
  if (Object.keys(etat).length) dessiner();
  eveil(reglages.eveil);
  liaison.suivre();
}

document.addEventListener('visibilitychange', () => { touche = Date.now(); });
setInterval(() => { if (document.hidden) return; veiller(); if (page === 'jeu') { if (!joueurs(etat.tableau)) dessiner(); else majRapides(); } else PAGES[page].maj?.(); }, 1000);

const { invitation, jeton } = lireAncre(location.hash);
if (invitation) associer(invitation);
else if (liaison.charger()) {
  // Première ouverture dans Safari après le passage au nom du PC : montrer comment ajouter l'icône
  let vu = '1';
  try { vu = localStorage.getItem('deck-installer'); } catch { /* rien */ }
  if (jeton && !vu) apresAssociation(); else demarrer();
} else ecranAssocier();
