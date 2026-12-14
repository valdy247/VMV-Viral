// Display-only tags: publication receipts come from the private Muse MCP.
export default function PublicationLabels({publications}){
 const data=publications;
 if(!data?.available)return <span style={{fontSize:12,color:"#888"}}>Publicación: estado no disponible</span>;
 return <div aria-label="Estado de publicación" style={{display:"flex",flexWrap:"wrap",gap:6,margin:"7px 0"}}>
 {["facebook","instagram"].map(network=>{const p=data[network],published=p?.status==="reported_published",name=network==="facebook"?"Facebook":"Instagram";return <span key={network} title={published?"Registrado por Muse"+(p.reported_at?" · "+new Date(p.reported_at).toLocaleString("es"):""):"Sin confirmación de publicación; puede haberse publicado fuera de Muse"} style={{display:"inline-flex",alignItems:"center",gap:4,padding:"5px 9px",borderRadius:20,fontSize:11,fontWeight:700,background:published?"#e0f3e9":"#eeeeef",color:published?"#16633c":"#56545b",textShadow:"none",letterSpacing:0}}>{published?"✓ ":""}{name}: {published?"Publicado":"Sin registro"}</span>})}
 </div>;
}
