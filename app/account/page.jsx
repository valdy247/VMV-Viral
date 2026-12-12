import SiteShell from "../SiteShell";
import AccountAuth from "./AccountAuth";
import {config} from "../../lib/commercial-auth.mjs";
export const dynamic="force-dynamic";
export const metadata={title:"Mi cuenta | VMV Viral",robots:{index:false,follow:false},referrer:"no-referrer"};
export default function Account(){
 const {enabled}=config();
 return <SiteShell><article className="doc"><div className="eyebrow">Cuenta personal</div><h1>Tu espacio creativo.</h1>{enabled?<AccountAuth/>:<div className="notice">El acceso de clientes todavía no está habilitado. No se aceptan pagos ni se solicitan credenciales en esta versión de preparación.</div>}</article></SiteShell>;
}
