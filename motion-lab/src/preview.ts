import {Player,Stage,Vector2,Renderer,RendererResult} from '@motion-canvas/core';
import project from './project?project';
const settings={...project.meta.getFullRenderingSettings(),size:new Vector2(1080,1920),fps:30,range:[0,10] as [number,number],resolutionScale:1,background:'#071327',colorSpace:'srgb' as const};
const bridge=window as any;
if(typeof bridge.__vmvWriteFrame==='function'){
 const id='vmv/frame-writer';
 project.meta.rendering.exporter.exporters.push({id,displayName:'VMV frame writer',create:async()=>({handleFrame:async(canvas:HTMLCanvasElement,frame:number)=>{if(frame<300){await bridge.__vmvWriteFrame(frame,canvas.toDataURL('image/png'));}}})} as any);
 bridge.renderPilot=async()=>{const renderer=new Renderer(project);let result:RendererResult|undefined;renderer.onFinished.subscribe(r=>{result=r});project.logger.onLogged.subscribe(e=>console.log('Motion Canvas:',e.message));renderer.onFrameChanged.subscribe(f=>{if(f%60===0)console.log('Rendered frame',f);});await renderer.render({...settings,name:'vmv-motion-pilot',exporter:{name:id,options:{}}});if(result!==RendererResult.Success)throw new Error('Motion Canvas render failed: '+result);return true;};
}else{
 const stage=new Stage();stage.configure(settings);const player=new Player(project,settings,{loop:false,muted:true},0);
 document.getElementById('screen')?.append(stage.finalBuffer);
 player.onRender.subscribe(async()=>{await stage.render(player.playback.currentScene,player.playback.previousScene);});
 player.onFrameChanged.subscribe(frame=>{const t=document.getElementById('time');if(t)t.textContent=(frame/30).toFixed(1)+' / 10 s';});
 document.getElementById('play')?.addEventListener('click',()=>{player.requestSeek(0);player.togglePlayback(true);});
 document.getElementById('pause')?.addEventListener('click',()=>player.togglePlayback(false));
 player.requestRender();
}