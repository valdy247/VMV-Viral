import {notFound} from "next/navigation";
import LegacyStudio from "./LegacyStudio";
export const dynamic="force-dynamic";
export const metadata={title:"VMV Viral | Operaciones privadas",robots:{index:false,follow:false}};
export default function Admin(){if(process.env.VMV_LEGACY_STUDIO_ENABLED!=="true")notFound();return <LegacyStudio/>;}
