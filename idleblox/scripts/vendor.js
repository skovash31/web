// Bundles the browser libraries into /vendor so the client is a plain static
// site (GitHub Pages needs no build step). Only needed after upgrading a library.
import { cpSync, mkdirSync } from 'node:fs';
import { build } from 'esbuild';

mkdirSync('vendor', { recursive: true });
const opts = { bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'inline' };
await build({ ...opts, entryPoints: ['node_modules/three/build/three.module.js'], outfile: 'vendor/three.min.js' });
await build({ ...opts, entryPoints: ['node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js'], external: ['three'], outfile: 'vendor/RoundedBoxGeometry.js' });
const copies = {
  'three/LICENSE': 'three.LICENSE.txt',
  'socket.io-client/dist/socket.io.esm.min.js': 'socket.io.esm.min.js',
  '@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2': 'fredoka.woff2',
  '@fontsource-variable/fredoka/LICENSE': 'fredoka.LICENSE.txt',
  '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2': 'nunito.woff2',
  '@fontsource-variable/nunito/LICENSE': 'nunito.LICENSE.txt',
};
for (const [from, to] of Object.entries(copies)) cpSync(`node_modules/${from}`, `vendor/${to}`);
console.log('vendor/ updated');
