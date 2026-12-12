"use client";
import Script from "next/script";
import {useState} from "react";
export default function PaddleCheckout({token}){
 const [status,S]=useState("Cargando pago de prueba…");
 return <div className="panel">
 <h2>Pago de prueba</h2><p>Modo Sandbox. No se realizará ningún cobro real ni se acreditará saldo real.</p>
 <p role="status">{status}</p>
 <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" strategy="afterInteractive" onError={()=>S("No se pudo cargar Paddle.")} onReady={()=>{try{
 if(!window.Paddle)throw Error("missing_paddle");
 window.Paddle.Environment.set("sandbox");
 window.Paddle.Initialize({token,eventCallback:e=>{if(e.name==="checkout.completed")S("Pago de prueba enviado. La confirmación llegará desde Paddle.");if(e.name==="checkout.closed")S("Checkout cerrado. Puedes regresar a tu cuenta.");if(e.name==="checkout.error")S("Paddle no pudo completar el checkout.");}});
 S("Paddle Sandbox listo.");
 }catch{S("No se pudo iniciar Paddle.");}}}/>
 <a className="cta" href="/account">Volver a mi cuenta</a>
 </div>;
}
