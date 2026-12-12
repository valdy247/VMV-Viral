import SiteShell from "../SiteShell";
import HelpCenter from "./HelpCenter";
export const metadata={title:"Centro de ayuda | VMV Viral",description:"Información sobre producción, créditos, conexiones sociales y resolución de problemas."};
export default function Support(){return <SiteShell><article className="doc" style={{maxWidth:900}}><div className="eyebrow">Centro de ayuda</div><h1>¿Cómo podemos ayudarte?</h1><p>Encuentra respuestas sobre tus producciones, tu cuenta y la publicación en redes.</p><HelpCenter/></article></SiteShell>}