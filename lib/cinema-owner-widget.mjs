import { PROJECT_URL } from "./commercial-auth.mjs";
import { uuid } from "./paddle-sandbox.mjs";

export async function cinemaOwnerWidget(action, config, rpc, fetcher = fetch) {
  if (!uuid(config.ownerWidgetJob) || action.job_id !== config.ownerWidgetJob) return null;
  const job = await rpc("vmv_cinema_owner_widget_row", { p_job: action.job_id });
  if (job?.id !== action.job_id || !["reserved", "ready", "failed"].includes(job.state) || !Number.isInteger(job.duration) || job.duration < 8 || job.duration > 60) return null;
  if (action.action === "cinema_owner_widget") {
    const state = job.state === "reserved" ? job.attempts ? "working" : "queued" : job.state;
    const step = state === "working" ? job.videos_done >= job.scenes ? "Montando MP4" : `Escena ${job.videos_done + 1}/${job.scenes}: animación y sincronización` : state === "ready" ? "Video terminado" : state === "failed" ? "Producción detenida" : "Preparación";
    return { id: job.id, title: job.title, state, step, duration: job.duration };
  }
  const prefix = `${job.user_id}/${job.id}/`;
  if (job.state !== "ready" || !uuid(job.user_id) || typeof job.media_path !== "string" || !job.media_path.startsWith(prefix) || !job.media_path.endsWith(".mp4") || !uuid(job.media_path.slice(prefix.length, -4))) return null;
  const expected = `/object/sign/vmv-customer-videos/${job.media_path}`;
  const signed = await fetcher(`${PROJECT_URL}/storage/v1${expected}`, { method: "POST", headers: { apikey: config.db, "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 60 }), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) });
  if (!signed.ok) throw Error("pilot_storage_unavailable");
  const { signedURL } = await signed.json();
  if (typeof signedURL !== "string" || !signedURL.startsWith(`${expected}?`)) throw Error("invalid_pilot_media_signature");
  const url = new URL(`${PROJECT_URL}/storage/v1${signedURL}`);
  if (url.hash || url.pathname !== `/storage/v1${expected}` || !url.searchParams.get("token") || [...url.searchParams.keys()].join() !== "token") throw Error("invalid_pilot_media_signature");
  return { url: url.href };
}
