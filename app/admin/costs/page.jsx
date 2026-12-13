import { cookies, headers } from "next/headers";
import { commercialVideoSession, isCommercialAdmin } from "../../../lib/commercial-video.mjs";
import { workerConfig } from "../../../lib/commercial-worker.mjs";
import { adminDb, uuid } from "../../../lib/paddle-sandbox.mjs";

export const dynamic = "force-dynamic";
export const metadata = { title: "Videos y costos | VMV Viral", robots: { index: false, follow: false } };
const usdFormat = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 6 });
const dateFormat = new Intl.DateTimeFormat("es-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" });
const money = amount => amount == null ? "Pendiente" : usdFormat.format(Number(amount) / 1_000_000);
const jobState = { ready: "Listo", reserved: "En preparación", failed: "Fallido" };
const outcome = { succeeded: "Recibido", failed: "Falló", unknown: "Respuesta incierta" };
const stageLabels = { dialogue: "Voz", reference: "Imagen de personaje", video: "Video", audit: "Transcripción" };
const unitLabel = { credits: "créditos de voz", audio_ms: "ms de audio", seconds: "s solicitados", images: "imágenes solicitadas" };

function StageDetails({ stages }) {
  if (!stages.length) return <p>Este trabajo todavía no tiene consumos registrados.</p>;
  return <div style={{ overflowX: "auto" }}><table style={{ width: "100%", textAlign: "left", borderSpacing: "10px" }}>
    <thead><tr><th>Operación</th><th>Proveedor y modelo</th><th>Consumo</th><th>Reserva</th><th>Costo</th><th>Estado y referencia</th></tr></thead>
    <tbody>{stages.map(stage => {
      const [kind, index] = stage.stage.split("-");
      return <tr key={stage.stage}>
        <td>{stageLabels[kind]}{index !== undefined && ` ${Number(index) + 1}`}</td>
        <td>{stage.provider}<br /><small>{stage.model}</small></td>
        <td>{stage.units == null ? "—" : `${stage.units} ${unitLabel[stage.unit]}`}</td>
        <td>{money(stage.reserved_microusd)}</td><td>{stage.actual_microusd != null ? money(stage.actual_microusd) : stage.estimated_microusd != null ? `${money(stage.estimated_microusd)} estimado` : "Pendiente"}</td>
        <td>{outcome[stage.outcome] ?? "Sin recibo"}{stage.request_id && <><br /><small>{stage.request_id}</small></>}</td>
      </tr>;
    })}</tbody>
  </table></div>;
}

export default async function CinemaAdmin({ searchParams }) {
  const [requestHeaders, requestCookies, params] = await Promise.all([headers(), cookies(), searchParams]);
  const session = await commercialVideoSession({ headers: requestHeaders, cookies: requestCookies }).catch(() => null);
  if (!session || !isCommercialAdmin(session.userId)) return <main className="help-shell"><h1>Acceso de administración</h1><p><a href="/account">Ir a Mi cuenta</a></p></main>;
  const cursor = uuid(params.id) && typeof params.before === "string" && Number.isFinite(Date.parse(params.before));
  let jobs;
  try {
    jobs = await adminDb(workerConfig(), "rpc/vmv_cinema_admin_jobs", { method: "POST", body: {
      p_before: cursor ? params.before : null, p_before_id: cursor ? params.id : null,
    } });
    if (!Array.isArray(jobs)) throw Error("invalid_cost_report");
  } catch {
    return <main className="help-shell"><h1>Videos y costos</h1><p role="alert">No se pudo cargar el desglose. Vuelve a intentarlo.</p></main>;
  }
  const last = jobs.at(-1);
  return <main className="help-shell" style={{ maxWidth: 1120, margin: "auto", padding: "24px 16px" }}>
    <a href="/account">Volver a Mi cuenta</a>
    <h1>Videos y costos de Cinema</h1>
    <p>La reserva limita el trabajo. El importe confirmado proviene del proveedor. El consumo sin importe sigue pendiente de conciliación.</p>
    {!jobs.length && <p>No hay producciones de Cinema en esta página.</p>}
    {jobs.map(job => {
      const priced = job.stages.filter(stage => stage.actual_microusd != null);
      const total = priced.reduce((sum, stage) => sum + Number(stage.actual_microusd), 0);
      const estimated = job.stages.filter(stage => stage.actual_microusd == null && stage.estimated_microusd != null);
      const estimate = estimated.reduce((sum, stage) => sum + Number(stage.estimated_microusd), 0);
      const pending = job.stages.length - priced.length;
      return <details key={job.id} className="panel" style={{ margin: "14px 0", padding: 18 }}>
        <summary><strong>{job.title}</strong> · {jobState[job.state] ?? job.state} · {job.scene_count} {job.scene_count === 1 ? "escena" : "escenas"}{job.seconds && ` · ${job.seconds} s`}</summary>
        <p>{dateFormat.format(new Date(job.created_at))} ET · {job.credit_cost} créditos VMV · Reserva {money(job.max_microusd)} · Confirmado {priced.length ? money(total) : "Pendiente"}{estimated.length > 0 && ` · Estimado adicional ${money(estimate)}`}{pending > 0 && ` · ${pending} por conciliar`}</p>
        <StageDetails stages={job.stages} />
      </details>;
    })}
    {jobs.length >= 25 && <a href={`/admin/costs?${new URLSearchParams({ before: last.created_at, id: last.id })}`}>Ver producciones anteriores</a>}
  </main>;
}
