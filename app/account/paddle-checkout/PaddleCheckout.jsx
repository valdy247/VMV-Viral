"use client";
import Script from "next/script";
import {useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
const accountUrl="/account?tab=account";
const money=(value,currency="USD")=>typeof value==="number"&&Number.isFinite(value)?new Intl.NumberFormat("es-US",{style:"currency",currency:currency==="USD"?"USD":currency}).format(value)+" "+currency:"Por calcular";
const productName=order=>order.sku==="membership"?"Membresía mensual":order.sku.charAt(0).toUpperCase()+order.sku.slice(1);
export function PaymentReceipt({order}){
 const router=useRouter();
 const confirmed=order.state==="completed",canceled=order.state==="canceled";
 useEffect(()=>{
  if(confirmed||canceled){const timeout=setTimeout(()=>window.location.replace(accountUrl),3500);return()=>clearTimeout(timeout);}
  const interval=setInterval(()=>router.refresh(),2500);
  const timeout=setTimeout(()=>window.location.replace(accountUrl),25000);
  return()=>{clearInterval(interval);clearTimeout(timeout);};
 },[confirmed,canceled,router]);
 return <section className="panel vmv-payment-receipt">
 <div className="vmv-receipt-icon" aria-hidden="true">{confirmed?"✓":canceled?"×":"…"}</div>
 <h2>{confirmed?"¡Compra de prueba confirmada!":canceled?"Compra cancelada":"Estamos verificando tu compra"}</h2>
 <p role="status">{confirmed?(order.sku==="membership"?"El pago mensual de prueba quedó registrado. La membresía real no se ha activado.":order.test_credits+" créditos simulados registrados. Tu saldo real no ha cambiado."):canceled?"La orden está cancelada.":"Esperamos la confirmación segura de Paddle. Si tarda, podrás consultar el estado en Mi cuenta."}</p>
 <p className="mini">{confirmed||canceled?"Regresando a tu cuenta…":"Regresarás automáticamente a tu cuenta."}</p>
 <a href={accountUrl} className="cta">Volver a mi cuenta</a>
 </section>;
}
export default function PaddleCheckout({token,transaction,order}){
 const [status,S]=useState("Cargando pago seguro…"),[quote,Q]=useState(null);
 const initialized=useRef(false);
 const recurring=order.sku==="membership";
 function onReady(){
  if(initialized.current)return;
  try{
   if(!window.Paddle)throw Error("missing_paddle");
   initialized.current=true;
   window.Paddle.Environment.set("sandbox");
   const receiptUrl=window.location.origin+"/account/paddle-checkout?receipt="+encodeURIComponent(transaction);
   window.Paddle.Initialize({token,checkout:{settings:{
    displayMode:"inline",variant:"one-page",theme:"light",locale:"es",
    frameTarget:"vmv-paddle-frame",frameInitialHeight:"450",
    frameStyle:"width: 100%; min-width: 312px; background-color: transparent; border: none;",
    showAddDiscounts:false,allowLogout:false,successUrl:receiptUrl
   }},eventCallback:e=>{
    if(e.name==="checkout.error"){S("No se pudo cargar o completar el formulario. Revisa los datos o vuelve a intentarlo.");return;}
    if(e.data?.transaction_id!==transaction)return;
    if(e.data?.totals&&e.data.currency_code==="USD")Q({totals:e.data.totals,renewal:e.data.recurring_totals,currency:e.data.currency_code});
    if(e.name==="checkout.loaded")S("");
    if(e.name==="checkout.completed"){S("Pago enviado. Verificando confirmación…");window.location.replace(receiptUrl);}
    if(e.name==="checkout.closed")S("Formulario cerrado. Puedes volver a tu cuenta.");
   }});
  }catch{S("No se pudo iniciar el pago. Recarga esta página para reintentar.");}
 }
 const currency=quote?.currency||"USD",totals=quote?.totals;
 return <>
 <p className="mini">Modo Sandbox · Sin cobros reales</p>
 <div className="vmv-checkout-grid">
 <aside className="panel vmv-checkout-summary">
 <span className="eyebrow">Tu pedido</span>
 <h2>{productName(order)}</h2>
 <div className="vmv-checkout-price">{money(order.price_cents/100)}{recurring?<small> / mes</small>:null}</div>
 <p>{recurring?"Suscripción de prueba con renovación mensual.":order.test_credits+" créditos de producción simulados · Pago único."}</p>
 <dl className="vmv-checkout-totals" aria-live="polite">
 <div><dt>Subtotal</dt><dd>{money(totals?.subtotal??order.price_cents/100,currency)}</dd></div>
 <div><dt>Impuestos</dt><dd>{money(totals?.tax,currency)}</dd></div>
 {totals?.discount>0&&<div><dt>Descuento</dt><dd>{money(totals.discount,currency)}</dd></div>}
 {totals?.credit>0&&<div><dt>Crédito aplicado</dt><dd>{money(totals.credit,currency)}</dd></div>}
 <div className="vmv-checkout-total"><dt>Total hoy</dt><dd>{money(totals?.balance??totals?.total,currency)}</dd></div>
 {recurring&&<div><dt>Renovación mensual</dt><dd>{money(quote?.renewal?.total,currency)}</dd></div>}
 </dl>
 <p className="mini">Paddle calcula impuestos y el importe final según tu ubicación. No se activarán créditos ni membresías reales.</p>
 </aside>
 <section className="panel vmv-checkout-payment" aria-label="Formulario de pago">
 <h2>Pago seguro</h2>
 {status&&<p role="status" className="mini">{status}</p>}
 <div className="vmv-paddle-frame"></div>
 </section>
 </div>
 <a href={accountUrl} className="vmv-checkout-back">← Volver a mi cuenta</a>
 <Script src="https://cdn.paddle.com/paddle/v2/paddle.js" strategy="afterInteractive" onError={()=>S("No se pudo cargar Paddle. Recarga para reintentar.")} onReady={onReady}/>
 </>;
}
