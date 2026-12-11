import {makeScene2D,Node,Rect,Circle,Txt,Line,Gradient} from '@motion-canvas/2d';
import {all,createRef,createSignal,easeInOutCubic,easeOutCubic,linear,waitFor} from '@motion-canvas/core';
export default makeScene2D(function* (view){
 const camera=createRef<Node>(), orbit=createRef<Node>(), astronaut=createRef<Node>(), earth=createRef<Node>(), visor=createRef<Rect>();
 const caption=createRef<Txt>(),sub=createRef<Txt>(),badge=createRef<Rect>(),sweep=createSignal(0),progress=createSignal(0),arm=createRef<Line>(),leg=createRef<Line>(),trail=createRef<Circle>();
 const bg=new Gradient({type:'linear',from:[-540,-960],to:[540,960],stops:[{offset:0,color:'#071327'},{offset:0.54,color:'#102744'},{offset:1,color:'#050a19'}]});
 const globe=new Gradient({type:'radial',from:[-110,-130],to:[0,0],fromRadius:5,toRadius:340,stops:[{offset:0,color:'#56d5f7'},{offset:.52,color:'#236ca8'},{offset:1,color:'#102d59'}]});
 view.add(<Rect size={[1080,1920]} fill={bg}/>);
 view.add(<Node ref={camera}>
 {Array.from({length:78},(_,i)=><Circle key={i} x={((i*197+83)%1040)-520} y={((i*313+137)%1770)-885} size={i%9===0?6:2.8} fill={i%4===0?'#80dcff':'#d4ecff'} opacity={.18+(i%5)*.12}/>)}
 <Node y={100}>
 <Circle size={760} fill="#4ad8ff" opacity={.045}/><Circle size={700} stroke="#52cfff" lineWidth={2} opacity={.25}/>
 <Circle size={650} stroke="#5be5ff" lineWidth={3} opacity={.4}/>
 <Node ref={earth}><Circle size={606} fill={globe} shadowColor="#39b7ec" shadowBlur={36}/>
 <Node clip><Circle size={606} fill={'#00000000'}/><Line points={[[-280,-160],[-182,-222],[-86,-188],[-46,-116],[-130,-50],[-104,29],[-184,60],[-245,-7],[-292,-78]]} closed fill="#49cdb0"/><Line points={[[42,-269],[167,-238],[247,-164],[228,-68],[146,-32],[132,53],[197,98],[166,210],[64,253],[32,137],[-33,67],[-26,-17],[50,-86],[2,-162]]} closed fill="#37bfa7"/><Line points={[[-112,112],[-51,132],[-19,224],[-55,278],[-122,254],[-159,180]]} closed fill="#60d2b2"/></Node>
 <Circle size={606} stroke="#b2f5ff" lineWidth={5} opacity={.65}/></Node>
 <Circle size={850} scaleY={.46} rotation={-25} stroke="#75d9fa" lineWidth={3} lineDash={[13,16]} opacity={.7}/>
 <Node ref={orbit} rotation={-35}><Circle ref={trail} x={-405} y={0} size={30} fill="#6ef8df" opacity={.4} shadowColor="#6ef8df" shadowBlur={35}/><Circle x={-405} size={15} fill="#bafdf2"/></Node>
 </Node>
 <Node ref={astronaut} x={-360} y={-330} rotation={-14} scale={.7}>
 <Rect x={-20} y={25} size={[112,175]} radius={38} fill="#6d8bab" stroke="#c8e9fa" lineWidth={6}/>
 <Line ref={arm} points={[[-66,25],[-117,-10],[-143,-72]]} lineWidth={34} stroke="#f0f6ff" lineCap="round"/>
 <Line points={[[65,25],[111,48],[137,13]]} lineWidth={34} stroke="#e8f4ff" lineCap="round"/>
 <Line ref={leg} points={[[-31,104],[-55,168],[-98,188]]} lineWidth={39} stroke="#d5e8f7" lineCap="round"/>
 <Line points={[[31,104],[65,161],[114,156]]} lineWidth={39} stroke="#edf6ff" lineCap="round"/>
 <Rect y={39} size={[137,151]} radius={38} fill="#eaf5ff" stroke="#aac7de" lineWidth={6}/>
 <Rect y={49} size={[75,64]} radius={11} fill="#344c68"/><Circle x={-18} y={42} size={12} fill="#5af1ce"/><Circle x={16} y={42} size={12} fill="#ffb86b"/><Rect y={63} size={[43,7]} radius={3} fill="#8cc8ef"/>
 <Circle y={-77} size={170} fill="#edf6ff" stroke="#b9d6e7" lineWidth={7}/><Rect ref={visor} y={-78} size={[126,100]} radius={38} fill="#173653" stroke="#4ca4cf" lineWidth={7}/><Line points={[[-37,-105],[-13,-120],[22,-120]]} stroke="#a3efff" lineWidth={8} opacity={.9} lineCap="round"/>
 </Node>
 </Node>);
 view.add(<Rect x={0} y={-800} width={940} height={2} fill="#6de4e0" opacity={.55}/>);
 view.add(<Txt x={-460} y={-858} text="VMV  /  CIENCIA" fill="#9cebf2" fontFamily="Arial" fontSize={30} fontWeight={700} offsetX={-1}/>);
 view.add(<Txt x={460} y={-858} text="01 — ESPACIO" fill="#9cebf2" fontFamily="Arial" fontSize={24} offsetX={1}/>);
 view.add(<Txt ref={caption} y={-649} text="¿POR QUÉ FLOTAN?" fontFamily="Arial" fontSize={76} fontWeight={900} fill="#f5fbff" opacity={0}/>);
 view.add(<Txt ref={sub} y={-548} text="LA GRAVEDAD NO DESAPARECE." fontFamily="Arial" fontSize={30} fontWeight={700} fill="#93e8f6" opacity={0}/>);
 view.add(<Rect ref={badge} y={595} width={894} height={204} radius={36} fill="#0e2541" stroke="#3c7893" lineWidth={3} opacity={0}><Txt y={-40} text="CAÍDA LIBRE" fontFamily="Arial" fontSize={54} fontWeight={900} fill="#86f5d7"/><Txt y={47} text="La nave y tú caen juntos." fontFamily="Arial" fontSize={37} fill="#e3f4ff"/></Rect>);
 view.add(<Txt y={802} text="MOTION CANVAS  •  PRUEBA 01" fontFamily="Arial" fontSize={23} fontWeight={700} fill="#7498b2"/>);
 view.add(<><Rect y={853} width={920} height={9} radius={5} fill="#2b4158"/><Rect x={-460} y={853} width={()=>920*progress()} height={9} radius={5} offsetX={-1} fill="#63f1d3"/></>);
 yield* all(progress(1,10,linear), (function*(){
 yield* all(caption().opacity(1,.65),sub().opacity(1,.65),astronaut().position([-250,-300],1.25,easeOutCubic),astronaut().rotation(9,1.25),orbit().rotation(45,1.25,linear));
 yield* all(astronaut().position([270,-225],2.3,easeInOutCubic),astronaut().rotation(25,2.3),orbit().rotation(170,2.3,linear),camera().scale(1.08,2.3),arm().points([[-66,25],[-126,22],[-153,-21]],2.3),leg().points([[-31,104],[-75,150],[-112,130]],2.3));
 yield* all(caption().opacity(0,.3),sub().opacity(0,.3));
 caption().text('NO ES GRAVEDAD CERO');caption().fontSize(65);sub().text('ES UNA ÓRBITA.');
 yield* all(caption().opacity(1,.5),sub().opacity(1,.5),badge().opacity(1,.5));
 yield* all(astronaut().position([-120,240],2.2,easeInOutCubic),astronaut().rotation(-22,2.2),orbit().rotation(295,2.2,linear),camera().scale(.94,2.2),trail().opacity(.8,2.2),visor().fill('#235d76',2.2));
 yield* all(astronaut().position([-270,170],1.9,easeInOutCubic),astronaut().rotation(-5,1.9),orbit().rotation(395,1.9,linear),camera().scale(1,1.9));
 yield* waitFor(1.55);
 })());
});