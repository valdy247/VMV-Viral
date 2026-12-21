"use client";
import {useState} from "react";
import styles from "./studio.module.css";
export default function DirectorCharacter({actor,characters,candidate,locked,paidEnabled,onGenerate,onAttach}){
 const defaults=["leo","luna","jueza-ana"].filter(id=>characters.some(c=>c.id===id)).slice(0,3);
 const [open,setOpen]=useState(false),[description,setDescription]=useState(candidate?.description??actor.description),[styleIds,setStyleIds]=useState(defaults.length?defaults:characters.slice(0,1).map(c=>c.id)),[existing,setExisting]=useState("");
 if(actor.referenceId){const ref=characters.find(c=>c.id===actor.referenceId);return <div style={{display:"flex",alignItems:"center",gap:8,margin:"8px 0"}}>{ref?.imageUrl&&<img src={ref.imageUrl} alt={"Referencia de "+actor.name} style={{width:48,height:70,objectFit:"contain",background:"white",borderRadius:8}}/>}<small>Referencia guardada: {ref?.name??actor.name}</small></div>;}
 if(actor.slot==="judge")return null;
 return <div style={{margin:"8px 0"}}>
 <p className={styles.muted}>Sin referencia visual propia</p>
 {!open&&!candidate&&<button type="button" className={styles.secondary} disabled={locked} onClick={()=>setOpen(true)}>+ Crear / elegir personaje</button>}
 {(open||candidate)&&<>
 {candidate&&<div><img src={candidate.url} alt={"Nueva referencia de "+actor.name} style={{width:"100%",maxHeight:300,objectFit:"contain",background:"white",borderRadius:10}}/><button type="button" disabled={locked} onClick={()=>onAttach({candidateId:candidate.id})}>Aprobar y guardar personaje</button></div>}
 <label>Descripción del diseño<textarea rows={4} maxLength={450} value={description} disabled={locked} onChange={e=>setDescription(e.target.value)}/></label>
 <p className={styles.muted}>Referencias de estilo (no copiar sus caras ni su ropa). Elige hasta 3.</p>
 <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(72px,1fr))",gap:6,maxHeight:240,overflow:"auto"}}>{characters.map(c=><label key={c.id} style={{display:"flex",alignItems:"center",flexDirection:"column",fontSize:12,textAlign:"center"}}>{c.imageUrl&&<img src={c.imageUrl} alt="" style={{width:58,height:76,objectFit:"contain",borderRadius:6}}/>}<span><input type="checkbox" checked={styleIds.includes(c.id)} disabled={locked||(!styleIds.includes(c.id)&&styleIds.length>=3)} onChange={e=>setStyleIds(ids=>e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/> {c.name}</span></label>)}</div>
 <button type="button" disabled={locked||!paidEnabled||!styleIds.length||!description.trim()} onClick={()=>{if(confirm("¿Generar una sola imagen de "+actor.name+" con Nano Banana 3? Consume créditos de imagen. No se genera voz ni video."))onGenerate({description,styleIds});}}>{candidate?"Generar otra versión":"Generar personaje"}</button>
 <label>O usar un personaje existente<select value={existing} onChange={e=>setExisting(e.target.value)} disabled={locked}><option value="">Selecciona referencia</option>{characters.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 <button type="button" className={styles.secondary} disabled={locked||!existing} onClick={()=>onAttach({referenceId:existing})}>Usar referencia existente</button>
 {!candidate&&<button type="button" className={styles.secondary} onClick={()=>setOpen(false)} disabled={locked}>Cerrar</button>}
 </>}
 </div>;
}
