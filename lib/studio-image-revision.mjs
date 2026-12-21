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
  sources.push({path:plate.path,label:"Clean empty courthouse: use the architecture and podium design, NOT a fixed pixel layout. Reframe or reposition the podium within this camera's side if needed to achieve correct physical placement."});
  const slots=[["judge","left","right"],["left"],["right"],["left","right"]][index];
  const cast=(d.p.cast??[]).filter(c=>slots.includes(c.slot));
  if(cast.length!==slots.length)throw Error("Faltan los personajes asignados a esta vista del juzgado.");
  let missing=false;
  for(const c of cast){
   const r=(d.references??[]).find(r=>r.id===c.referenceId||r.name===c.name);
   if(r)sources.push({path:r.path,label:"Character master for "+c.name+" ("+c.slot+"): exact face, outfit and drawing style; ignore reference pose and background."});
   else missing=true;
  }
  if(missing){
   const anchor=d.files.find(f=>f.name===(index===3?"Imagen_01.png":"Imagen_04.png"));
   if(!anchor)throw Error("Falta una referencia de identidad para esta corrección.");
   sources.push({path:anchor.path,label:"Identity fallback for characters without individual masters. Use only the faces and clothing, never pose, framing or podium positions."});
  }
  // Never send the failed image or conflicting original prompt for court reconstruction.
  const single=index===1||index===2;
  prompt="DRAW A NEW illustration from scratch, not an edit or recreation of the rejected composition. "+COURT_VIEWS[index].prompt+" Only these characters may appear: "+cast.map(c=>c.name+" ("+c.slot+"): "+(c.description||"match the character reference")).join("; ")+". ";
  if(single)prompt+="Use a waist-up medium shot from the judge's side, looking at the assigned litigant, who looks toward the judge. Center the person and the podium on the SAME vertical axis of the frame. Depth order from camera: wooden podium FRONT PANEL in the foreground, then the standing person directly behind its CENTER, then the courtroom wall. The person's chest is above the center of the podium, both elbows and hands naturally reach its top, and the podium hides the lower torso. Do not put the person to the left or right of the podium. Do not show the podium's side opening, nearby furniture or unused floor. The podium fills the lower frame. ";
  prompt+="All visible litigants are standing on the floor behind their assigned podium, never in front, beside, inside, or on top. No clipping, floating, intersecting wood, extra people or extra furniture. Maintain the 2D stickman identity and clothing. Rebuild the camera composition if necessary to eliminate the reported mistake. ";
 }else{
  const rebuild=/realist|realism|foto|photogra|2d|reconstru|sin sentido|desde cero|estilo/i.test(request);
  for(const r of d.references??[])sources.push({path:r.path,label:"Approved character master: "+r.name+". Use exact identity, outfit and 2D illustration style. Include only the cast visible in the requested framing."});
  if(!rebuild)sources.push({path:current.path,label:"Previous image for geometry only. Preserve unchanged details, not the reported mistake."});
  if(!sources.length)sources.push({path:current.path,label:"Reference for existing characters only."});
  if(rebuild)prompt+="Rebuild a new clear static 2D composition from the approved character masters. Do not copy the rejected visual style or composition. If the scene actually contains a vehicle, show clearly the driver on the correct side behind the wheel, passenger seated beside driver, officer outside the open driver window if present. Do not put occupants through glass or doors. Maintain the cast and camera specified in the shot; object-only shots show no people.";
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
