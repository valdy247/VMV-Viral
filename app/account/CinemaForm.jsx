"use client";

import { useState } from "react";
import { normalizeCinemaStoryboard } from "../../lib/cinema-storyboard.mjs";

const sceneLength = 9;
function readScene(fields, index) {
  const lines = String(fields.get(`dialogue-${index}`)).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const dialogue = lines.map(line => {
    const match = /^([12]):\s*(.+)$/.exec(line);
    return match && { speaker: Number(match[1]) - 1, text: match[2] };
  });
  const cast = String(fields.get(`cast-${index}`)).split(",").map(Number);
  return { seconds: Number(fields.get(`seconds-${index}`)), prompt: fields.get(`prompt-${index}`), cast, dialogue };
}

export default function CinemaForm({ cost, balance, request, onQueued, storyboard = false }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [lengths, setLengths] = useState([sceneLength]);
  const total = lengths.reduce((sum, length) => sum + length, 0);
  const quote = storyboard ? cost * lengths.length : cost;

  async function submit(event) {
    event.preventDefault();
    if (busy || balance < quote) return;
    const fields = new FormData(event.currentTarget);
    const lines = String(fields.get("dialogue") ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    const scenes = storyboard ? normalizeCinemaStoryboard(lengths.map((_, index) => readScene(fields, index))) : null;
    if (storyboard && !scenes) {
      setError("Revisa la duración y el guion. Para cada frase indica 1: o 2: al principio de la línea.");
      return;
    }
    if (!storyboard && (lines.length < 2 || lines.length > 8 || lines.some(line => line.length < 2 || line.length > 100))) {
      setError("Escribe entre 2 y 8 intervenciones, de hasta 100 caracteres por línea.");
      return;
    }
    const payload = {
      title: fields.get("title"),
      characters: [0, 1].map(index => ({
        name: fields.get(`name-${index}`),
        description: fields.get(`description-${index}`),
        voice: index === 0 ? "adult_female" : "adult_male",
      })),
      ...(storyboard ? { scenes: scenes.scenes } : { scenePrompt: fields.get("scene"), dialogue: lines.map((text, index) => ({ speaker: index % 2, text })) }),
      expectedCost: quote,
    };
    const fingerprint = JSON.stringify(payload);
    if (request.current?.inFlight) return;
    const requestId = request.current?.fingerprint === fingerprint ? request.current.id : crypto.randomUUID();
    request.current = { fingerprint, id: requestId, inFlight: true };
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/commercial-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId }),
      });
      const result = await response.json();
      if (!response.ok || !result.id) throw Error(result.error || "No se pudo confirmar la solicitud.");
      request.current = null;
      onQueued();
    } catch (err) {
      if (request.current?.id === requestId) request.current.inFlight = false;
      setError(err.message || "No se pudo confirmar la solicitud.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="help-form" onSubmit={submit}>
    <h3>Generar con Cinema</h3>
    <p>{storyboard ? "Combina escenas de 8 a 12 segundos para un video de hasta 60 segundos. Los personajes conservan sus voces en todas las escenas." : "Dos personajes adultos ficticios en un clip de 8 a 12 segundos con voces en español."}</p>
    <label>Título<input name="title" required minLength={3} maxLength={160} /></label>
    {[0, 1].map(index => <div key={index} className="help-form">
      <label>Nombre del personaje {index + 1} ({index === 0 ? "voz femenina" : "voz masculina"})<input name={`name-${index}`} required minLength={2} maxLength={40} /></label>
      <label>Descripción del personaje {index + 1}<input name={`description-${index}`} required minLength={30} maxLength={350} /></label>
    </div>)}
    {storyboard ? <>
      {lengths.map((seconds, index) => <fieldset key={index} className="help-form">
        <legend>Escena {index + 1}</legend>
        <label>Duración<select name={`seconds-${index}`} value={seconds} onChange={event=>setLengths(lengths.map((length,i)=>i===index?Number(event.target.value):length))}>{[8,9,10,11,12].map(value=><option key={value} value={value}>{value} segundos</option>)}</select></label>
        <label>En cámara<select name={`cast-${index}`}><option value="0,1">Ambos personajes</option><option value="0">Solo personaje 1</option><option value="1">Solo personaje 2</option></select></label>
        <label>Acción y ángulos de cámara<textarea required minLength={12} maxLength={650} name={`prompt-${index}`} rows={3} /></label>
        <label>Diálogo<textarea name={`dialogue-${index}`} rows={3} maxLength={840} placeholder={"1: ¿Estás listo?\n2: Claro."} /></label>
        <small>Una intervención por línea. Déjalo vacío para una escena sin voces.</small>
      </fieldset>)}
      <p role="status">{total} de 60 segundos · {lengths.length} {lengths.length===1?"escena":"escenas"}</p>
      {lengths.length<7&&total+8<=60&&<button type="button" disabled={busy} onClick={()=>setLengths([...lengths,Math.min(sceneLength,60-total)])}>Añadir escena</button>}
      {lengths.length>1&&<button type="button" disabled={busy} onClick={()=>setLengths(lengths.slice(0,-1))}>Quitar última escena</button>}
    </> : <>
      <label>Escena<input name="scene" required minLength={30} maxLength={650} /></label>
      <label>Diálogo<textarea name="dialogue" required rows={5} maxLength={807} aria-describedby="cinema-dialogue-help" /></label>
      <small id="cinema-dialogue-help">Escribe una frase breve por línea. Empieza el personaje 1 y las voces se alternan.</small>
    </>}
    {balance < quote && <p>Necesitas {quote} créditos. Tu saldo disponible es {balance}.</p>}
    <button type="submit" className="cta" disabled={busy || balance < quote || (storyboard && total>60)}>{busy ? "Enviando…" : `Generar por ${quote} créditos`}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
