import {COURT_VIEWS} from "./studio-court.mjs";

export function revisionSources(d,index,plate,request){
 const name="Imagen_"+String(index+1).padStart(2,"0")+".png";
 const current=d.files.find(f=>f.name===name);
 if(!current)throw Error("Imagen no encontrada.");
 const court=d.p.format==="court";
 const sources=[];
 let prompt=d.p.images[index]+"\n";
 if(court){
  if(!plate)throw Error("Falta la vista base del juzgado para corregir esta imagen.");
  sources.push({path:plate.path,label:"Exact clean camera plate: primary reference for camera, podium position and physical architecture."});
  const slots=[["judge","left","right"],["left"],["right"],["left","right"]][index];
  for(const c of (d.p.cast??[]).filter(c=>slots.includes(c.slot))){
   const r=(d.references??[]).find(r=>r.id===c.referenceId||r.name===c.name);
   if(r)sources.push({path:r.path,label:"Exact authorized character design: "+c.name+" ("+c.slot+"). Identity and wardrobe only."});
  }
  const anchor=d.files.find(f=>f.name===(index===3?"Imagen_01.png":"Imagen_04.png"));
  if(anchor)sources.push({path:anchor.path,label:"Continuity reference ONLY: exact faces, outfits and assigned stations. Do not copy its camera or incorrect body placement."});
  sources.push({path:current.path,label:"Previous image with an acknowledged mistake. Use only for unchanged details; DO NOT copy the wrong pose or placement."});
  prompt+="Rebuild this shot from the clean plate, keeping the original camera. "+COURT_VIEWS[index].prompt+" All visible litigants stand on the floor BEHIND their assigned wooden podium, never inside it, atop it, or in front of it. The podium's front panel naturally occludes the lower torso; no clipping, floating or intersecting wood. Keep the exact authorized people only. ";
 }else{
  sources.push({path:current.path,label:"Previous image to correct. Preserve unchanged appearance and framing, not the reported mistake."});
  const anchor=d.files.find(f=>f.name==="Imagen_01.png"&&f.name!==name);
  if(anchor)sources.push({path:anchor.path,label:"Continuity reference: identity and geography only."});
 }
 prompt+="\nOWNER CORRECTION (highest priority over previous image and any conflicting original description): "+request.trim()+"\nReturn the corrected composition, not a copy of the faulty image.";
 return {sources,prompt};
}
export function revisionStatus(d,now=Date.now()){
 if(d.phase!=="images-review")return null;
 const revision=d.imageRevision;
 if(revision?.status==="generating"&&d.busyUntil<=now)return {...revision,status:"uncertain"};
 if(revision)return revision;
 if(d.submitting)return {status:d.busyUntil>now?"generating":"uncertain"};
 return null;
}
