// Dessine les icônes : build/icone.png (1024 px, dont `tauri icon` tire toutes les tailles), ui/logo.png et ui/tel/icone.png.
import { Resvg } from '@resvg/resvg-js';
import { readFile, writeFile } from 'node:fs/promises';

for (const [svg, png, taille] of [['build/icone.svg', 'build/icone.png', 1024], ['build/icone.svg', 'ui/logo.png', 192], ['build/icone-tel.svg', 'ui/tel/icone.png', 180]]) {
  const lu = await readFile(new URL(`../${svg}`, import.meta.url));
  await writeFile(new URL(`../${png}`, import.meta.url), new Resvg(lu, { fitTo: { mode: 'width', value: taille } }).render().asPng());
  console.log(`${png} généré`);
}
