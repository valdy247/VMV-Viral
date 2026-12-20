"use client";
import {useEffect,useRef,useState} from "react";
import styles from "./studio.module.css";
const MAX=2_999_000;
const formats=["image/png","image/jpeg","image/webp"];
const slug=name=>name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,64).replace(/-+$/g,"");
export default function CharacterLibrary({characters,onSave}){
 const [open,setOpen]=useState(false),[name,setName]=useState(""),[file,setFile]=useState(null),[preview,setPreview]=useState(""),[drag,setDrag]=useState(false),[saving,setSaving]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState("");
 const input=useRef(null),nameInput=useRef(null);
 const id=slug(name),duplicate=characters.some(c=>c.id===id);
 useEffect(()=>{if(!file){setPreview("");return;}const url=URL.createObjectURL(file);setPreview(url);return()=>URL.revokeObjectURL(url)},[file]);
 useEffect(()=>{if(open)nameInput.current?.focus()},[open]);
 function choose(next){setError("");if(!next)return;if(!formats.includes(next.type)){setError("Selecciona una imagen PNG, JPG o WebP. Si viene del chat, descárgala primero.");return;}if(next.size>MAX){setError("La imagen debe pesar menos de 3 MB.");return;}setFile(next);}
 function reset(){setOpen(false);setName("");setFile(null);setDrag(false);setError("");}
 async function save(e){e.preventDefault();if(!id||!file||saving)return;if(duplicate){setError("Ya existe un personaje con ese nombre. Usa otro nombre para no sobrescribirlo.");return;}
 setSaving(true);setError("");setNotice("");try{const image=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error("No se pudo leer la imagen."));reader.readAsDataURL(file)});await onSave({id,name:name.trim(),image});setNotice(name.trim()+" guardado.");reset();}catch(e){setError(e.message||"No se pudo guardar el personaje.");}finally{setSaving(false)}}
 return <section className={styles.card}>
 <div className={styles.characterHeading}><h2>Personajes</h2><button type="button" onClick={()=>{setOpen(true);setNotice("")}} disabled={open}>+ Agregar personaje</button></div>
 {characters.length>0?<div className={styles.characterList}>{characters.map(c=><article className={styles.characterTile} key={c.id}>{c.imageUrl?<img src={c.imageUrl} alt={"Referencia de "+c.name} loading="lazy"/>:<div className={styles.noImage}>Sin vista previa</div>}<strong>{c.name}</strong></article>)}</div>:!open?<p className={styles.muted}>Todavía no tienes personajes. Agrega a Leo, Luna o cualquier otro personaje.</p>:null}
 {notice&&<p role="status" className={styles.success}>{notice}</p>}
 {open&&<form onSubmit={save} className={styles.characterForm}>
 <label>Nombre del personaje<input ref={nameInput} value={name} maxLength={80} placeholder="Ej. Leo" onChange={e=>setName(e.target.value)} disabled={saving} required/></label>
 <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className={styles.fileInput} onChange={e=>{choose(e.target.files?.[0]);e.target.value=""}} tabIndex={-1} disabled={saving}/>
 <button type="button" aria-label="Arrastrar o elegir imagen del personaje" className={styles.dropzone+" "+(drag?styles.dragging:"")+" "+(preview?styles.hasPreview:"")} disabled={saving} onClick={()=>input.current?.click()} onDragOver={e=>{e.preventDefault();if(!saving){e.dataTransfer.dropEffect="copy";setDrag(true)}}} onDragLeave={e=>{if(!e.currentTarget.contains(e.relatedTarget))setDrag(false)}} onDrop={e=>{e.preventDefault();setDrag(false);if(saving)return;const next=e.dataTransfer.files?.[0];if(next)choose(next);else setError("Descarga la imagen del chat y arrastra el archivo descargado aquí.")}} onPaste={e=>{const next=Array.from(e.clipboardData.files??[])[0];if(next){e.preventDefault();choose(next)}}}>
 {preview?<><img src={preview} alt="Vista previa del personaje"/><span>{file?.name}</span><small>Haz clic o arrastra otra imagen para cambiarla</small></>:<><span className={styles.uploadIcon} aria-hidden="true">↑</span><strong>Arrastra la imagen aquí</strong><span>o haz clic para elegirla</span><small>PNG, JPG o WebP · hasta 3 MB</small></>}
 </button>
 {file&&<button type="button" className={styles.secondary} onClick={()=>setFile(null)} disabled={saving}>Quitar imagen</button>}
 {duplicate&&<p className={styles.error}>Ya existe un personaje con ese nombre.</p>}
 {error&&<p role="alert" className={styles.error}>{error}</p>}
 <div className={styles.formActions}><button type="submit" disabled={saving||!id||!file||duplicate}>{saving?"Guardando…":"Guardar personaje"}</button><button type="button" className={styles.secondary} disabled={saving} onClick={reset}>Cancelar</button></div>
 </form>}
 </section>
}
