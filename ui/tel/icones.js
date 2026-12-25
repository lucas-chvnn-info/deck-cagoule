// Icônes au trait, dessinées pour l'app : la même liste sert au téléphone et à la fenêtre du PC.
const T = {
  jeu: '<path d="M7 7h10a5 5 0 0 1 5 5.5c0 3-1 5.500-3 5.500-1.700 0-2.500-2.500-4-2.500H9C7.500 15.500 6.700 18 5 18c-2 0-3-2.500-3-5.500A5 5 0 0 1 7 7Z"/><path d="M8 10v3M6.500 11.500h3M15.500 10.500h.01M17.500 12.500h.01"/>',
  deck: '<rect x="3.500" y="3.500" width="7" height="7" rx="2"/><rect x="13.500" y="3.500" width="7" height="7" rx="2"/><rect x="3.500" y="13.500" width="7" height="7" rx="2"/><rect x="13.500" y="13.500" width="7" height="7" rx="2"/>',
  son: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>',
  muet: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path d="m16 9.500 5 5M21 9.500l-5 5"/>',
  musique: '<circle cx="7" cy="17.500" r="2.500"/><circle cx="17" cy="15.500" r="2.500"/><path d="M9.500 17.500V6.500l10-2v11"/>',
  micro: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11.500a6.500 6.500 0 0 0 13 0M12 18v3"/>',
  micro_coupe: '<path d="M9 9V6a3 3 0 0 1 6 0v5M9.500 13a3 3 0 0 0 4 .700M5.500 11.500a6.500 6.500 0 0 0 10.500 5.100M18.500 11.500a6 6 0 0 1-.500 2.400M12 18v3M4 4l16 16"/>',
  casque: '<path d="M4 15v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.500" height="6" rx="1.800"/><rect x="16.500" y="14" width="4.500" height="6" rx="1.800"/>',
  discord: '<path d="M8 6.500c2.600-.700 5.400-.700 8 0 2.500 0 4.500 6 4.500 10-1.300 1.300-3 2-4.500 2l-1.200-2c-1.900.400-3.700.400-5.600 0L8 18.500c-1.500 0-3.200-.700-4.500-2 0-4 2-10 4.500-10Z"/><path d="M9.300 12.500h.01M14.700 12.500h.01"/>',
  clip: '<path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"/><circle cx="12" cy="12" r="3.500" fill="currentColor"/>',
  lecture: '<path d="M8 5.500v13l10.500-6.500Z" fill="currentColor"/>',
  pause: '<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3.500"/>',
  suivant: '<path d="M6 6v12l9-6Z" fill="currentColor"/><path d="M18 6v12"/>',
  precedent: '<path d="M18 6v12L9 12Z" fill="currentColor"/><path d="M6 6v12"/>',
  pc: '<rect x="3" y="4.500" width="18" height="12" rx="2"/><path d="M9 20h6M12 16.500V20"/>',
  lumiere: '<path d="M9 17.500h6M10 20.500h4M8.500 14.500a6 6 0 1 1 7 0c-.600.500-.500 1.500-.500 3h-6c0-1.500.100-2.500-.500-3Z"/>',
  appli: '<rect x="4" y="4" width="16" height="16" rx="4"/><path d="m10 8.500 5 3.500-5 3.500Z" fill="currentColor"/>',
  site: '<circle cx="12" cy="12" r="8.500"/><path d="M3.500 12h17M12 3.500c5 5 5 12 0 17-5-5-5-12 0-17Z"/>',
  verrou: '<rect x="5" y="10.500" width="14" height="10" rx="2.500"/><path d="M8 10.500V8a4 4 0 0 1 8 0v2.500"/>',
  veille: '<path d="M19.500 14.500A8 8 0 0 1 9.500 4.500a8 8 0 1 0 10 10Z"/>',
  capture: '<path d="M4 8.500A1.500 1.500 0 0 1 5.500 7H8l1.500-2.500h5L16 7h2.500A1.500 1.500 0 0 1 20 8.500v9a1.500 1.500 0 0 1-1.500 1.500h-13A1.500 1.500 0 0 1 4 17.500Z"/><circle cx="12" cy="13" r="3.500"/>',
  chrono: '<circle cx="12" cy="13.500" r="7.500"/><path d="M12 9.500v4l2.500 1.500M10 3h4"/>',
  roue: '<circle cx="12" cy="12" r="3.200"/><path d="M12 2.800v2.700M12 18.500v2.700M2.800 12h2.700M18.500 12h2.700M5.500 5.500l1.900 1.900M16.600 16.600l1.900 1.900M18.500 5.500l-1.900 1.900M7.400 16.600l-1.900 1.900"/><circle cx="12" cy="12" r="6.500"/>',
  partager: '<path d="M12 15V3.500M8 7l4-3.500L16 7M8 10.500H6v10h12v-10h-2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  fermer: '<path d="m6 6 12 12M18 6 6 18"/>',
  telephone: '<rect x="6.500" y="2.500" width="11" height="19" rx="3"/><path d="M11 18.500h2"/>',
  haut: '<path d="m6 14.500 6-6 6 6"/>',
  bas: '<path d="m6 9.500 6 6 6-6"/>',
  poubelle: '<path d="M4.500 7h15M9 7V4.500h6V7M6.500 7l1 13h9l1-13M10 11v5.500M14 11v5.500"/>',
};
export const NOMS = Object.keys(T);
export const icone = (nom, classe = '') => `<svg class="i ${classe}" aria-hidden="true"><use href="#i-${T[nom] ? nom : 'appli'}"/></svg>`;
export function poserIcones(svg) {
  svg.innerHTML = NOMS.map((n) => `<symbol id="i-${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${T[n]}</symbol>`).join('');
}
