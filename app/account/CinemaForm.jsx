"use client";

import { useState } from "react";

export default function CinemaForm({ cost, balance, request, onQueued }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy || balance < cost) return;
    const fields = new FormData(event.currentTarget);
    const lines = String(fields.get("dialogue")).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    if (lines.length < 2 || lines.length > 8 || lines.some(line => line.length < 2 || line.length > 100)) {
      setError("Escribe entre 2 y 8 intervenciones, de hasta 100 caracteres por línea.");
      return;
    }
    const payload = {
      title: fields.get("title"),
      scenePrompt: fields.get("scene"),
      characters: [0, 1].map(index => ({
        name: fields.get(`name-${index}`),
        description: fields.get(`description-${index}`),
        voice: index === 0 ? "adult_female" : "adult_male",
      })),
      dialogue: lines.map((text, index) => ({ speaker: index % 2, text })),
      expectedCost: cost,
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
      request.current.inFlight = false;
      setError(err.message || "No se pudo confirmar la solicitud.");
    } finally {
      setBusy(false);
    }
  }

  return <form className="help-form" onSubmit={submit}>
    <h3>Generar con Cinema</h3>
    <p>Dos personajes adultos ficticios en un clip de 8 a 12 segundos con voces en español.</p>
    <label>Título<input name="title" required minLength={3} maxLength={160} /></label>
    <label>Escena<input name="scene" required minLength={30} maxLength={650} /></label>
    {[0, 1].map(index => <div key={index} className="help-form">
      <label>Nombre del personaje {index + 1} ({index === 0 ? "voz femenina" : "voz masculina"})<input name={`name-${index}`} required minLength={2} maxLength={40} /></label>
      <label>Descripción del personaje {index + 1}<input name={`description-${index}`} required minLength={30} maxLength={350} /></label>
    </div>)}
    <label>Diálogo<textarea name="dialogue" required rows={5} maxLength={807} aria-describedby="cinema-dialogue-help" /></label>
    <small id="cinema-dialogue-help">Escribe una frase breve por línea. Empieza el personaje 1 y las voces se alternan.</small>
    {balance < cost && <p>Necesitas {cost} créditos. Tu saldo disponible es {balance}.</p>}
    <button type="submit" className="cta" disabled={busy || balance < cost}>{busy ? "Enviando…" : `Generar por ${cost} créditos`}</button>
    {error && <p role="alert">{error}</p>}
  </form>;
}
