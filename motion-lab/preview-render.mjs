import {execFileSync} from 'node:child_process';
if(process.env.VERCEL_ENV==='preview'&&process.env.VERCEL_GIT_COMMIT_REF==='feat/motion-canvas-lab'){execFileSync('npm',['run','motion:preview-render'],{stdio:'inherit'});}
