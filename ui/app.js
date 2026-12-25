// Fenêtre du PC : associer un téléphone, choisir ses boutons, réglages.
import { icone, NOMS, poserIcones } from './tel/icones.js';
import { ETAPES, GENRES, QUAND, COULEURS, SEUL, peutSeul, cliquerEtape, lireSuite, deplacer, minutes, nouveauNumero, vuIlYA } from './boutons.js';

const { invoke } = window.__TAURI__.core;
const $ = (q, d = document) => d.querySelector(q);
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
poserIcones($('#icones'));

let finToast;
function toast(texte, rate = false, duree = 3200) {
  $('#toast').textContent = texte;
  $('#toast').className = `visible${rate ? ' rate' : ''}`;
  clearTimeout(finToast);
  finToast = setTimeout(() => ($('#toast').className = ''), duree);
}

// --- Téléphones ---
let parefeu = 'ok', tour = 0;
let etat = {}, invitation = null, boutons = [], avant = null, dernier = '';

async function associer() {
  try {
    invitation = await invoke('associer');
    invitation.fin = Date.now() + invitation.reste_s * 1000;
    avant = new Set((etat.telephones || []).map((t) => t.id));
  } catch (e) { toast(e, true); }
  dessinerTelephones();
}

function fermerAssociation() {
  invitation = null;
  invoke('associer_fermer');
  dessinerTelephones();
}

function dessinerTelephones() {
  const l = etat.telephones || [], reste = etat.invitation?.reste_s ?? invitation?.reste_s;
  const qr = invitation && `<div class="qr"><h2>Associer un téléphone</h2><div class="image">${invitation.qr}</div>
    <ol class="etapes"><li><span>Même Wi-Fi que ce PC</span></li><li><span>Vise ce QR code avec l'appareil photo</span></li><li><span>Partager (dans « ··· » sur iOS 26), puis « Sur l'écran d'accueil »</span></li></ol>
    <small>Ou ouvre <b>http://${esc(invitation.adresse)}</b> et tape</small><div class="code">${esc(invitation.code)}</div><small data-reste>${minutes(reste)}</small><button data-fermer-association>Fermer</button></div>`;
  const html = `${etat.panne ? `<p class="alerte">${esc(etat.panne)}</p>` : etat.version && !etat.adresse ? '<p class="alerte">Ce PC n’est relié à aucun réseau.</p>' : ''}
    ${{ bloque: `<div class="alerte">Windows bloque les téléphones.<button data-parefeu>Autoriser à la maison</button></div>`, public: `<div class="alerte">Windows croit que ce réseau est public : passe-le en « Réseau privé ».<button data-reseau>Ouvrir le réglage</button></div>` }[parefeu] || ''}
    ${qr || `<div class="tete" style="margin:0"><h2>Tes téléphones</h2></div>${l.map((t) => `<div class="tel">${icone('telephone')}<div><b>${esc(t.nom)}</b><small>${vuIlYA(t.vu)}</small></div><button data-oublier="${esc(t.id)}" title="Oublier ce téléphone" aria-label="Oublier ${esc(t.nom)}">${icone('poubelle')}</button></div>`).join('') || '<p class="discret">Aucun téléphone pour le moment.</p>'}
    <button class="principal" data-associer>Associer un téléphone</button>`}
    <details class="aide"${dernier.includes('<details class="aide" open') ? ' open' : ''}><summary>Le téléphone ne trouve pas le PC ?</summary><p>Le Wi-Fi ou le câble du PC doit être en « Réseau privé ».</p><button data-reseau>Réglages réseau de Windows</button></details>`;
  const compare = html.replace(/data-reste>[^<]*/, '');
  if (compare !== dernier.replace(/data-reste>[^<]*/, '')) {
    const ouvert = $('#telephones details')?.open;
    $('#telephones').innerHTML = dernier = html;
    if (ouvert) $('#telephones details').open = true;
  } else if ($('[data-reste]')) $('[data-reste]').textContent = minutes(reste);
}

async function relire() {
  // Lire le pare-feu coûte plus : toutes les 4 s, et jamais quand un téléphone est relié (la preuve que ça passe)
  if (etat.regardent) parefeu = 'ok'; else if (tour++ % 4 === 0) parefeu = await invoke('parefeu_lire').catch(() => 'ok');
  etat = await invoke('etat_pc').catch(() => etat);
  const n = etat.regardent;
  $('#etat').innerHTML = n ? `<span class="vert">${n > 1 ? `${n} téléphones reliés` : 'Téléphone relié'}</span>` : 'Prêt, dans l’attente d’un téléphone';
  if (invitation) {
    const neuf = (etat.telephones || []).find((t) => !avant.has(t.id));
    if (neuf) { invitation = null; toast(`${neuf.nom} est associé`); }
    // Fermée avant l'heure : trop de mauvais codes. Un nouveau code ne vient alors que d'un clic, sinon la limite ne servirait à rien
    else if (!etat.invitation && Date.now() < invitation.fin - 3000) { invitation = null; toast('Trop de mauvais codes : association fermée', true); }
    // Temps écoulé : un nouveau code, sans rien demander
    else if (!etat.invitation) await associer();
  }
  dessinerTelephones();
}

// --- Boutons ---
function dessinerBoutons() {
  $('#boutons').innerHTML = boutons.map((b) => `<button class="tuile ${b.genre === 'clip' ? 'clip' : ''}"${b.couleur ? ` data-c="${esc(b.couleur)}"` : ''} data-id="${esc(b.id)}" title="${esc(GENRES[b.genre]?.nom || '')}">${icone(b.icone)}<b>${esc(b.nom)}</b>${b.quand ? `<i class="quand">${QUAND[b.quand]}</i>` : ''}</button>`).join('') + `<button class="tuile plus" data-ajouter>${icone('plus')}<b>Ajouter</b></button>`;
}

async function garder(l) {
  try {
    await invoke('boutons_garder', { boutons: l });
    boutons = l;
    dessinerBoutons();
    return true;
  } catch (e) { toast(e, true); return false; }
}

// Ranger en glissant : souris ou doigt, sans glisser-déposer du navigateur (il ne marche pas dans cette fenêtre)
$('#boutons').addEventListener('pointerdown', (e) => {
  const t = e.target.closest('[data-id]');
  if (!t || e.button) return;
  const r = t.getBoundingClientRect(), dx = e.clientX - r.left, dy = e.clientY - r.top;
  let fantome = null, vers = null;
  const bouge = (m) => {
    if (!fantome) {
      if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 7) return;
      fantome = Object.assign(t.cloneNode(true), { className: `${t.className} fantome` });
      fantome.style.cssText = `width:${r.width}px;height:${r.height}px`;
      document.body.append(fantome);
      t.classList.add('tenue');
    }
    fantome.style.left = `${m.clientX - dx}px`;
    fantome.style.top = `${m.clientY - dy}px`;
    const sous = document.elementFromPoint(m.clientX, m.clientY)?.closest?.('#boutons [data-id]');
    if (sous && sous !== t) {
      const l = [...$('#boutons').querySelectorAll('[data-id]')];
      if (l.indexOf(sous) > l.indexOf(t)) sous.after(t); else sous.before(t);
      vers = true;
    }
  };
  const fin = () => {
    removeEventListener('pointermove', bouge);
    fantome?.remove();
    t.classList.remove('tenue');
    if (fantome) {
      // Le clic qui suit le glissé n'ouvre pas le bouton ; s'il ne vient pas, le prochain vrai clic doit passer
      const avaler = (c) => c.stopPropagation();
      addEventListener('click', avaler, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', avaler, { capture: true }));
    }
    setTimeout(() => { if (vers) garder(deplacer(boutons, [...$('#boutons').querySelectorAll('[data-id]')].map((x) => x.dataset.id))); });
  };
  addEventListener('pointermove', bouge);
  addEventListener('pointerup', fin, { once: true });
});

// --- Feuille : ajouter, modifier, réglages ---
let edite = null, choixCible = [];
function feuille(html) {
  $('#feuille section').innerHTML = `<button class="rond fermer" aria-label="Fermer">${icone('fermer')}</button>${html}`;
  $('#feuille').hidden = false;
}
const fermer = () => { $('#feuille').hidden = true; edite = null; };

function choisirGenre() {
  feuille(`<h2>Ajouter un bouton</h2><div class="genres">${Object.entries(GENRES).map(([k, g]) => `<button data-genre="${k}" title="${esc(g.aide)}">${icone(g.icone)}<span>${g.nom}</span></button>`).join('')}</div>`);
}

function editer(b, neuf = false) {
  edite = { ...b, neuf };
  const g = GENRES[b.genre];
  feuille(`<h2>${neuf ? g.nom : esc(b.nom)}</h2><p class="discret">${g.aide}</p>
    ${g.cible ? `<div class="champ"><span>${g.cible}</span>${b.genre === 'site' ? `<input id="cible" placeholder="https://" value="${esc(b.cible)}">` : b.genre === 'suite' ? '<div class="etapes-suite" id="suite"></div>' : `<input id="filtre" placeholder="Chercher"><div class="liste" id="liste"><p class="discret">Recherche…</p></div>`}</div>` : ''}
    ${b.genre === 'chrono' ? `<label class="champ"><span>Secondes</span><input id="secondes" type="number" min="1" max="3600" value="${b.secondes || 45}"></label>` : ''}
    ${b.genre === 'niveau' ? `<label class="champ"><span>Volume : <b id="val">${b.valeur ?? 30}</b> %</span><input id="valeur" type="range" min="0" max="100" value="${b.valeur ?? 30}"></label>` : ''}
    <label class="champ"><span>Nom</span><input id="nom" maxlength="24" value="${esc(b.nom)}"></label>
    ${g.fixe ? '' : `<div class="champ"><span>Icône</span><div class="choix-icones">${NOMS.filter((n) => !['roue', 'plus', 'fermer', 'haut', 'bas', 'partager', 'poubelle', 'micro_coupe', 'muet'].includes(n)).map((n) => `<button data-icone="${n}" class="${n === b.icone ? 'actif' : ''}" aria-label="${n}">${icone(n)}</button>`).join('')}</div></div>`}
    ${b.genre === 'clip' ? '' : `<div class="champ"><span>Couleur</span><div class="couleurs">${Object.entries(COULEURS).map(([k, n]) => `<button data-couleur="${k}" class="${k === (b.couleur || '') ? 'actif' : ''}" aria-label="${n}" title="${n}"><i class="c-${k}"></i></button>`).join('')}</div></div>`}
    <div class="champ"><span>Montrer</span><div class="choix">${Object.entries(QUAND).map(([k, n]) => `<button data-quand="${k}" class="${k === (b.quand || '') ? 'actif' : ''}">${n}</button>`).join('')}</div></div>
    <div class="champ" id="seul"${peutSeul(b) ? '' : ' hidden'}><span>Tout seul</span><div class="choix">${Object.entries(SEUL).map(([k, n]) => `<button data-seul="${k}" class="${k === (b.seul || '') ? 'actif' : ''}">${n}</button>`).join('')}</div></div>
    <div class="pied">${neuf ? '' : '<button class="danger" data-supprimer>Supprimer</button>'}<button class="principal" data-garder>${neuf ? 'Ajouter' : 'Garder'}</button></div>`);
  if (b.genre === 'suite') dessinerSuite();
  else if (g.cible && b.genre !== 'site') chargerCibles(b.genre);
}

function dessinerSuite() {
  const l = lireSuite(edite.cible);
  $('#suite').innerHTML = boutons.filter((b) => ETAPES[b.genre]).map((b) => {
    const i = l.findIndex((e) => e.id === b.id);
    return `<button data-etape="${esc(b.id)}" class="${i < 0 ? '' : 'actif'}">${icone(b.icone)}<span><b>${esc(b.nom)}</b><small>${i < 0 ? '' : `${i + 1}. ${ETAPES[b.genre].find((c) => c[0] === l[i].signe)?.[1] || ''}`}</small></span></button>`;
  }).join('') || '<p class="discret">Ajoute d’abord d’autres boutons.</p>';
}

async function chargerCibles(genre) {
  choixCible = [];
  try {
    if (genre === 'lancer') choixCible = (await invoke('programmes')).map((p) => ({ id: p.chemin, nom: p.nom }));
    else if (genre === 'sortie') choixCible = [{ id: '', nom: 'La suivante' }, ...await invoke('sorties_du_son')];
    else if (genre === 'lumiere') choixCible = await invoke('maison_entites');
    else {
      choixCible = (await invoke('applis_du_son')).map((a) => ({ id: a.id, nom: a.nom }));
      if (!choixCible.some((a) => a.id === 'discord.exe')) choixCible.push({ id: 'discord.exe', nom: 'Discord' });
      if (genre === 'niveau') choixCible.unshift({ id: 'general', nom: 'Tout le PC' });
    }
    if (edite?.cible && !choixCible.some((c) => c.id === edite.cible)) choixCible.unshift({ id: edite.cible, nom: edite.nom });
    dessinerCibles();
  } catch (e) { if ($('#liste')) $('#liste').innerHTML = `<p class="discret">${esc(e)}</p>`; }
}

function dessinerCibles() {
  const f = $('#filtre')?.value.trim().toLowerCase() || '', l = choixCible.map((c, i) => ({ ...c, i })).filter((c) => c.nom.toLowerCase().includes(f)).slice(0, 200);
  if ($('#liste')) $('#liste').innerHTML = l.map((c) => `<button data-cible="${c.i}" class="${c.id === (edite?.cible || '') ? 'actif' : ''}">${esc(c.nom)}</button>`).join('') || '<p class="discret">Rien trouvé.</p>';
}

async function validerBouton() {
  const { neuf, ...b } = edite;
  b.nom = $('#nom').value.trim() || GENRES[b.genre].nom.slice(0, 24);
  if ($('#cible')) { b.cible = $('#cible').value.trim(); if (b.cible && !/^https?:\/\//.test(b.cible)) b.cible = `https://${b.cible}`; }
  if ($('#valeur')) b.valeur = Number($('#valeur').value);
  if ($('#secondes')) b.secondes = Math.max(1, Math.min(3600, Math.round(Number($('#secondes').value)) || 45));
  if (!peutSeul(b)) b.seul = '';
  if (GENRES[b.genre].cible && !b.cible && !GENRES[b.genre].libre) return toast('Choisis d’abord ce qu’il doit faire.', true);
  if (await garder(neuf ? [...boutons, b] : boutons.map((x) => (x.id === b.id ? b : x)))) fermer();
}

async function reglages() {
  const [r, m] = await Promise.all([invoke('reglages_lire'), invoke('maison_lire')]);
  const oui = (cle, nom, aide) => `<label class="reglage" title="${aide}"><b>${nom}</b><input type="checkbox" data-reglage="${cle}"${r[cle] ? ' checked' : ''}></label>`;
  feuille(`<h2>Réglages</h2>${oui('demarrage', 'Démarrer avec Windows', 'Reste près de l’horloge, sans fenêtre')}${oui('maj_auto', 'Mises à jour automatiques', 'Jamais pendant un jeu')}
    <div class="bloc"><h2>Lumières (Home Assistant)</h2><small>Le jeton se crée dans Home Assistant : ton profil, Sécurité, « Jetons d'accès longue durée ». Il reste dans le coffre de Windows.</small>
      <input id="ma-adresse" placeholder="Adresse, par exemple homeassistant.local:8123" value="${esc(m.adresse)}"><input id="ma-jeton" type="password" placeholder="${m.adresse ? 'Jeton déjà gardé' : 'Jeton'}" autocomplete="off"><div class="pied"><button data-maison>Essayer et garder</button></div></div>
    <div class="bloc reglage"><small>Version ${esc(etat.version)}</small><button data-maj>Chercher une mise à jour</button></div>`);
}

document.addEventListener('click', async (e) => {
  if (e.target.matches('.voile')) return fermer();
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (b.matches('.fermer')) fermer();
  else if (b.id === 'roue') reglages();
  else if ('associer' in d) associer();
  else if ('fermerAssociation' in d) fermerAssociation();
  else if ('parefeu' in d) invoke('parefeu_autoriser').then(() => { tour = 0; }, (x) => toast(x, true));
  else if ('reseau' in d) invoke('ouvrir_reseau');
  else if (d.oublier) {
    if (!d.sur) { d.sur = '1'; b.style.color = 'var(--rouge)'; toast('Clique encore pour oublier ce téléphone'); setTimeout(() => { delete d.sur; b.style.color = ''; }, 3000); return; }
    await invoke('telephone_oublier', { id: d.oublier });
    relire();
  } else if ('ajouter' in d) choisirGenre();
  else if (d.genre) { const g = GENRES[d.genre]; editer({ id: nouveauNumero(boutons), genre: d.genre, nom: g.court || g.nom, icone: g.icone, cible: '', secondes: 45, valeur: 30 }, true); }
  else if (d.id) editer(boutons.find((x) => x.id === d.id));
  else if (d.etape && edite) { edite.cible = cliquerEtape(edite.cible, boutons.find((x) => x.id === d.etape)); dessinerSuite(); }
  else if ('quand' in d && edite) { edite.quand = d.quand; for (const x of b.parentElement.children) x.classList.toggle('actif', x === b); }
  else if ('seul' in d && edite) { edite.seul = d.seul; for (const x of b.parentElement.children) x.classList.toggle('actif', x === b); }
  else if ('couleur' in d && edite) { edite.couleur = d.couleur; for (const x of b.parentElement.children) x.classList.toggle('actif', x === b); }
  else if (d.icone && edite) { edite.icone = d.icone; for (const x of b.parentElement.children) x.classList.toggle('actif', x === b); }
  else if (d.cible) {
    const c = choixCible[d.cible], g = GENRES[edite.genre], nomDe = (x) => (x?.id ? x.nom : g.court || g.nom), ancien = nomDe(choixCible.find((x) => x.id === edite.cible));
    // Le nom suit le choix, sauf s'il a été écrit à la main
    if ($('#nom').value === ancien.slice(0, 24) || !$('#nom').value) $('#nom').value = nomDe(c).slice(0, 24);
    edite.cible = c.id;
    $('#seul').hidden = !peutSeul(edite);
    dessinerCibles();
  } else if ('garder' in d) validerBouton();
  else if ('supprimer' in d) {
    const avant = boutons, nom = edite.nom;
    if (await garder(boutons.filter((x) => x.id !== edite.id))) {
      fermer();
      toast(`${nom} supprimé`, false, 7000);
      const a = Object.assign(document.createElement('button'), { textContent: 'Annuler' });
      // Seulement si rien d'autre n'a changé depuis : sinon l'annulation écraserait le reste
      const apres = boutons;
      a.onclick = () => { if (boutons === apres) garder(avant); $('#toast').className = ''; };
      $('#toast').append(a);
      $('#toast').classList.add('agir');
    }
  }
  else if ('maison' in d) {
    b.disabled = true;
    try {
      const n = await invoke('maison_regler', { adresse: $('#ma-adresse').value, jeton: $('#ma-jeton').value });
      toast($('#ma-adresse').value.trim() ? `Relié : ${n} lumières et prises` : 'Home Assistant oublié');
      $('#ma-jeton').value = '';
    } catch (x) { toast(x, true); }
    b.disabled = false;
  } else if ('maj' in d) {
    b.disabled = true;
    b.textContent = 'Recherche…';
    try {
      const m = await invoke('maj_verifier');
      if (m.disponible) { b.textContent = `Installation de la ${m.disponible}…`; await invoke('maj_installer'); } else b.textContent = 'Tu as la dernière version';
    } catch (x) { toast(x, true); b.textContent = 'Chercher une mise à jour'; b.disabled = false; }
  }
});
document.addEventListener('change', async (e) => {
  const cle = e.target.dataset?.reglage;
  if (cle) await invoke('reglage_garder', { cle, actif: e.target.checked }).catch((x) => { e.target.checked = !e.target.checked; toast(x, true); });
});
document.addEventListener('input', (e) => { if (e.target.id === 'filtre') dessinerCibles(); if (e.target.id === 'valeur') $('#val').textContent = e.target.value; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fermer(); if (e.key === 'Enter' && edite && e.target.matches('input:not(#filtre)')) validerBouton(); });
document.addEventListener('contextmenu', (e) => { if (!e.target.matches('input')) e.preventDefault(); });

boutons = await invoke('boutons_lire');
dessinerBoutons();
await relire();
if (!etat.telephones?.length && etat.adresse) associer();
setInterval(() => { if (!document.hidden) relire(); }, 1000);
