import { NextResponse } from "next/server";
import { trustedOrigin } from "../../../lib/commercial-auth.mjs";
import { cinemaAvailableFor, cinemaDraft, commercialVideoSession, customerVideoDownload } from "../../../lib/commercial-video.mjs";
import { workerConfig } from "../../../lib/commercial-worker.mjs";
import { adminDb, readRaw, uuid } from "../../../lib/paddle-sandbox.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const reply = (data, status) => NextResponse.json(data, { status, headers });

export async function POST(req) {
  if (!trustedOrigin(req) || !req.headers.get("content-type")?.startsWith("application/json")) return reply({ error: "Solicitud no permitida." }, 403);
  try {
    const session = await commercialVideoSession(req);
    if (!session) return reply({ error: "Inicia sesión para continuar." }, 401);
    const worker = workerConfig();
    if (!cinemaAvailableFor(worker, session.userId)) return reply({ error: "Cinema aún no está disponible para esta cuenta." }, 403);
    let spec;
    try { spec = cinemaDraft(JSON.parse((await readRaw(req, 24576)).toString("utf8"))); }
    catch { return reply({ error: "Solicitud de video inválida." }, 400); }
    if (!spec) return reply({ error: "Comprueba la escena, los personajes y el diálogo." }, 400);

    const { draft, expectedCost } = spec;
    if (draft.scenes && process.env.VMV_COMMERCIAL_CINEMA_STORY_ENABLED !== "true") return reply({ error: "Los videos por escenas aún no están habilitados." }, 403);
    const rpc = draft.scenes ? "rpc/vmv_enqueue_cinema_storyboard" : "rpc/vmv_enqueue_cinema";
    const id = await adminDb(worker, rpc, {
      method: "POST",
      body: { p_user: session.userId, p_request: draft.requestId, p_title: draft.title, p_expected_cost: expectedCost, p_draft: draft },
    });
    if (!uuid(id)) throw Error("invalid_video_job");
    return reply({ id }, 202);
  } catch {
    return reply({ error: "No pudimos confirmar la solicitud. Revisa Mis videos o reintenta sin cambiar el guion." }, 503);
  }
}

export async function GET(req) {
  const id = req.nextUrl.searchParams.get("id");
  if (!uuid(id)) return reply({ error: "Video no encontrado." }, 404);
  try {
    const session = await commercialVideoSession(req);
    if (!session) return reply({ error: "Inicia sesión para descargar." }, 401);
    const url = await customerVideoDownload(session, id);
    if (!url) return reply({ error: "Video no encontrado o todavía en preparación." }, 404);
    return NextResponse.redirect(url, { status: 303, headers });
  } catch {
    return reply({ error: "No pudimos preparar la descarga. Inténtalo nuevamente." }, 503);
  }
}
