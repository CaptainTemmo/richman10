import {build} from 'esbuild'
import {copyFile} from 'node:fs/promises'
process.chdir(import.meta.dirname)
await build({absWorkingDir:import.meta.dirname, entryPoints:['entry.js'], bundle:true, minify:true, format:'esm', target:'es2020',
  outfile:'../../web/lib/three.js', banner:{js:'/*! Three.js r180 | MIT | see THREE-LICENSE.txt */'}})
await copyFile('node_modules/three/LICENSE','../../web/lib/THREE-LICENSE.txt')

