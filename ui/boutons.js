// Genres de boutons et petits calculs de la fenêtre du PC. Rien d'affiché ici.

/** `cible` : ce qu'il faut choisir ; `fixe` : l'icône change toute seule sur le téléphone */
export const GENRES = {
  clip: { nom: 'Clip', icone: 'clip', fixe: true, aide: 'Garde le dernier moment, avec R6 Cagoule.' },
  micro: { nom: 'Micro', icone: 'micro', fixe: true, aide: 'Coupe le micro pour tout le PC : Discord et le jeu.' },
  appli_muette: { nom: 'Couper une application', court: 'Muet', icone: 'discord', cible: 'Application', aide: 'Discord ou un jeu en silence. Glisse le doigt dessus pour régler son volume.' },
  son: { nom: 'Son du PC', court: 'Son', icone: 'son', fixe: true, aide: 'Coupe et remet tout le son. Glisse le doigt dessus pour régler le volume.' },
  niveau: { nom: 'Régler un volume', court: 'Volume', icone: 'son', cible: 'Volume de', aide: 'Met une application, ou tout le PC, au volume choisi.' },
  sortie: { nom: 'Casque ou enceintes', court: 'Sortie', icone: 'casque', cible: 'Passer à', libre: true, aide: 'Passe à la sortie choisie, ou à la suivante.' },
  pause: { nom: 'Lecture et pause', court: 'Musique', icone: 'musique', fixe: true, aide: 'Spotify, YouTube, et tout ce que Windows sait commander.' },
  suivant: { nom: 'Morceau suivant', court: 'Suivant', icone: 'suivant', aide: 'Passe au morceau suivant.' },
  precedent: { nom: 'Morceau précédent', court: 'Précédent', icone: 'precedent', aide: 'Revient au morceau d’avant.' },
  lumiere: { nom: 'Lumière', icone: 'lumiere', cible: 'Lumière, prise ou scène', aide: 'Allume et éteint avec Home Assistant. Glisse le doigt dessus pour régler son intensité.' },
  lancer: { nom: 'Ouvrir un programme', court: 'Programme', icone: 'appli', cible: 'Programme', aide: 'Un programme du menu Démarrer ou du bureau.' },
  site: { nom: 'Ouvrir un site', court: 'Site', icone: 'site', cible: 'Adresse', aide: 'S’ouvre dans le navigateur du PC.' },
  chrono: { nom: 'Compte à rebours', court: 'Chrono', icone: 'chrono', aide: 'Part sur le téléphone au toucher.' },
  suite: { nom: 'Enchaîner des boutons', court: 'Suite', icone: 'deck', cible: 'Boutons, dans l’ordre des clics', aide: 'Plusieurs boutons d’un seul toucher.' },
  verrouiller: { nom: 'Verrouiller le PC', court: 'Verrouiller', icone: 'verrou', aide: 'Comme Windows + L.' },
  veille: { nom: 'Mettre en veille', court: 'Veille', icone: 'veille', aide: 'Demande un deuxième toucher.' },
};

/** Remet les boutons dans l'ordre des numéros donnés ; un numéro oublié reste à la fin */
export const deplacer = (l, ids) => [...l].sort((a, b) => ((ids.indexOf(a.id) + 1) || 999) - ((ids.indexOf(b.id) + 1) || 999));

export function nouveauNumero(l) {
  const pris = new Set(l.map((b) => b.id));
  for (let n = 1; ; n++) if (!pris.has(`b${n}`)) return `b${n}`;
}

/** Ce qu'une suite peut faire de chaque genre : [signe, texte]. Les autres genres n'y ont pas leur place. */
const SIMPLE = [['', 'Oui']], LUMIERE = [['+', 'Allumer'], ['-', 'Éteindre']], SON = [['-', 'Couper'], ['+', 'Rouvrir']];
export const ETAPES = { clip: SIMPLE, sortie: SIMPLE, pause: SIMPLE, suivant: SIMPLE, precedent: SIMPLE, lancer: SIMPLE, site: SIMPLE, verrouiller: SIMPLE, niveau: SIMPLE, lumiere: LUMIERE, micro: SON, son: SON, appli_muette: SON };

export const lireSuite = (cible) => cible.split(',').filter(Boolean).map((e) => ({ id: e.replace(/[+-]$/, ''), signe: /[+-]$/.exec(e)?.[0] || '' }));

/** Un clic sur un bouton de la suite : absent → premier choix → choix suivant → absent */
export function cliquerEtape(cible, b) {
  const l = lireSuite(cible), i = l.findIndex((e) => e.id === b.id), choix = ETAPES[b.genre];
  if (i < 0) l.push({ id: b.id, signe: choix[0][0] });
  else {
    const n = choix.findIndex((c) => c[0] === l[i].signe) + 1;
    if (n < choix.length) l[i].signe = choix[n][0]; else l.splice(i, 1);
  }
  return l.map((e) => e.id + e.signe).join(',');
}

/** Quand montrer un bouton sur le téléphone */
export const QUAND = { '': 'Toujours', jeu: 'En jeu', hors: 'Hors jeu' };

export const COULEURS = { '': 'Bleu', vert: 'Vert', jaune: 'Jaune', orange: 'Orange', rose: 'Rose', violet: 'Violet' };

/** Boutons qui peuvent partir tout seuls. Jamais une bascule : son résultat dépendrait d'avant */
export const SEUL = { '': 'Non', jeu: 'Jeu ouvert', fin: 'Jeu fermé' };
export const peutSeul = (b) => ['suite', 'niveau', 'lancer', 'site'].includes(b.genre) || (b.genre === 'sortie' && !!b.cible);

export const minutes = (s) => (s == null ? '' : `Valable encore ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);

export function vuIlYA(t, maintenant = Date.now() / 1000) {
  const s = Math.max(0, maintenant - t);
  if (s < 90) return 'Vu à l’instant';
  if (s < 3600) return `Vu il y a ${Math.round(s / 60)} min`;
  if (s < 86400) return `Vu il y a ${Math.round(s / 3600)} h`;
  return `Vu le ${new Date(t * 1000).toLocaleDateString('fr-CH', { day: 'numeric', month: 'long' })}`;
}
