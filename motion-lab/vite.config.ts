import {defineConfig} from 'vite';
import motionCanvas from '@motion-canvas/vite-plugin';
export default defineConfig(({command})=>({
 base:command==='serve'?'/':'/motion-lab-assets/',
 plugins:[motionCanvas({project:'./src/project.ts',output:'./output'})],
 build:{outDir:'../public/motion-lab-assets',emptyOutDir:true,rollupOptions:{input:{preview:'./src/preview.ts'},output:{entryFileNames:'[name].js'}}},
 server:{host:'127.0.0.1',port:9000,strictPort:true}
}));
