import {Player,Stage,Vector2,Renderer,RendererResult} from '@motion-canvas/core';
import project from './project?project';
const settings={...project.meta.getFullRenderingSettings(),size:new Vector2(1080,1920),fps:30,range:[0,10] as [number,number],resolutionScale:1,background:'#071327',colorSpace:'srgb' as const};
const stage=new Stage();stage.configure(settings);const player=new Player(project,settings,{loop:false,muted:true},0);
document.getElementById('screen')?.append(stage.finalBuffer);
player.onRender.subscribe(async()=>{await stage.render(player.playback.currentScene,player.playback.previousScene);});
player.onFrameChanged.subscribe(frame=>{const t=document.getElementById('time');if(t)t.textContent=(frame/30).toFixed(1)+' / 10 s';});
document.getElementById('play')?.addEventListener('click',()=>{player.requestSeek(0);player.togglePlayback(true);});
document.getElementById('pause')?.addEventListener('click',()=>player.togglePlayback(false));
if(import.meta.env.DEV){(window as any).renderPilot=async()=>{player.deactivate();const renderer=new Renderer(project);let result:RendererResult|undefined;renderer.onFinished.subscribe(r=>{result=r});await renderer.render({...settings,name:'vmv-motion-pilot',exporter:{name:'@motion-canvas/core/image-sequence',options:{fileType:'image/png',quality:100,groupByScene:false}}});if(result!==RendererResult.Success)throw new Error('Motion Canvas render failed: '+result);return true;};}
player.requestRender();