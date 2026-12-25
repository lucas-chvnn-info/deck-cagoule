// Garder l'écran allumé. L'app est servie en HTTP sur le réseau de la maison : iOS y refuse l'API prévue pour ça
// (Wake Lock). Il ne met pas l'écran en veille pendant une vidéo visible qui a une piste de son et qui ne boucle pas :
// une vidéo noire et muette est donc relancée à la main avant sa fin.
import { VIDEO } from './video-vide.js';

let video = null, voulu = false, verrou = null;

function relancer() {
  if (voulu && !document.hidden) video?.play().catch(() => {});
}

export async function eveil(actif) {
  voulu = actif;
  if (!actif) { video?.pause(); verrou?.release?.(); verrou = null; return; }
  // Contexte sécurisé (rare ici) : la vraie API
  if (navigator.wakeLock) { try { verrou = await navigator.wakeLock.request('screen'); return; } catch { /* la vidéo prend le relais */ } }
  if (!video) {
    video = Object.assign(document.createElement('video'), { src: VIDEO, muted: true, playsInline: true, disableRemotePlayback: true, className: 'eveil' });
    video.setAttribute('playsinline', '');
    video.setAttribute('muted', '');
    video.addEventListener('timeupdate', () => { if (video.currentTime > 15) video.currentTime = 0.5; });
    video.addEventListener('ended', () => { video.currentTime = 0; relancer(); });
    document.body.append(video);
  }
  relancer();
}

// iOS ne laisse partir une vidéo qu'après un toucher, et l'arrête quand l'app passe derrière
addEventListener('pointerup', () => { if (voulu && video?.paused) relancer(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && voulu) eveil(true); });
