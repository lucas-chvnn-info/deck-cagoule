// Essai du son sur un vrai Windows (CI, avec une carte son virtuelle) : Edge joue un vrai morceau, puis les tests Rust
// marqués « ignored » coupent le micro, règlent les volumes et commandent la musique.
import { createServer } from 'node:http';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** 60 s d'un son grave, en WAV */
function wav() {
  const f = 22050, n = f * 60, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(f, 24); b.writeUInt32LE(f * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin((i * 2 * Math.PI * 220) / f)), 44 + i * 2);
  return b;
}
const son = wav();
let joue;
const enTrain = new Promise((ok) => (joue = ok));
const page = `<!doctype html><title>Essai</title><audio src="/son.wav" loop></audio><script>
const a = document.querySelector('audio'), m = navigator.mediaSession;
m.metadata = new MediaMetadata({ title: 'Morceau d\\'essai', artist: 'Artiste inventé' });
m.setActionHandler('play', () => a.play()); m.setActionHandler('pause', () => a.pause()); m.setActionHandler('nexttrack', () => { m.metadata = new MediaMetadata({ title: 'Morceau suivant', artist: 'Artiste inventé' }); });
m.setActionHandler('seekto', (x) => { a.currentTime = x.seekTime; });
a.play().then(() => fetch('/joue'), (e) => fetch('/rate?' + e));</script>`;
const s = createServer((q, r) => {
  if (q.url === '/son.wav') {
    // Par morceaux : sans ça, le navigateur ne peut pas avancer dans le fichier
    const [, d = 0, f] = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '') || [], fin = Math.min(Number(f) || son.length - 1, son.length - 1), m = son.subarray(Number(d), fin + 1);
    r.writeHead(q.headers.range ? 206 : 200, { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Content-Length': m.length, ...(q.headers.range && { 'Content-Range': `bytes ${d}-${fin}/${son.length}` }) });
    return r.end(m);
  }
  if (q.url === '/joue') joue(true);
  if (q.url.startsWith('/rate')) { console.error(q.url); joue(false); }
  r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  r.end(q.url === '/' ? page : '');
}).listen(0, '127.0.0.1');
await new Promise((ok) => s.on('listening', ok));
const edge = spawn('C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', [`--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-'))}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', `http://127.0.0.1:${s.address().port}/`]);
const ok = await Promise.race([enTrain, new Promise((f) => setTimeout(() => f(false), 45000))]);
console.log(ok ? 'Edge joue le morceau' : 'Edge ne joue rien');
await new Promise((f) => setTimeout(f, 3000));
// spawnSync gèlerait le petit serveur ci-dessus : Edge relit le morceau pendant les tests
const tests = spawn('cargo', ['test', '--manifest-path', 'src-tauri/Cargo.toml', '-p', 'deck-cagoule', '--', '--ignored', '--nocapture', '--skip', 'parefeu', '--test-threads=1'], { stdio: 'inherit' });
const code = await new Promise((f) => tests.on('exit', f));
spawnSync('taskkill', ['/pid', String(edge.pid), '/t', '/f']);
process.exit(ok ? code : 1);
