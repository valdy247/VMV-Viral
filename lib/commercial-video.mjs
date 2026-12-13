import { authRequest, config, COOKIE, PROJECT_URL, RECOVERY, verifiedUser } from "./commercial-auth.mjs";
import { uuid } from "./paddle-sandbox.mjs";
import { normalizeCinemaStoryboard } from "./cinema-storyboard.mjs";

export async function commercialVideoSession(req) {
  const auth = config();
  const token = req.cookies.get(COOKIE)?.value;
  if (!auth.enabled || req.headers.get("host") !== "viral.valdyweb.com" || !token || token.length > 12000 || req.cookies.get(RECOVERY)?.value === "1") return null;
  const result = await authRequest(auth, "user", { token });
  if (!result.ok || !verifiedUser(auth, result.data) || !uuid(result.data.id)) return null;
  return { userId: result.data.id.toLowerCase(), key: auth.key, token };
}

export const cinemaAvailableFor = (worker, userId, pilotUser = process.env.VMV_COMMERCIAL_CINEMA_TEST_USER_ID) =>
  worker.enabled && worker.cinemaEnabled && uuid(pilotUser) && userId === pilotUser.toLowerCase();
export function isCommercialAdmin(userId, allowlist = process.env.VMV_COMMERCIAL_ADMIN_USER_IDS ?? "") {
  return uuid(userId) && allowlist.split(",").some(id => id.trim().toLowerCase() === userId.toLowerCase());
}

const textInRange = (value, min, max) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max && !/[\u0000-\u001f\u007f{}\\]/u.test(value);

export function cinemaDraft(input) {
  const { requestId, expectedCost, title, scenePrompt, characters, dialogue, scenes } = input ?? {};
  if (!uuid(requestId) || !Number.isSafeInteger(expectedCost) || expectedCost < 1 || expectedCost > 1000000 || !textInRange(title, 3, 160)) return null;
  if (!Array.isArray(characters) || characters.length !== 2 || !characters.every(c => textInRange(c?.name, 2, 40) && textInRange(c?.description, 30, 350) && ["adult_male", "adult_female"].includes(c.voice))) return null;
  if (characters[0].name.trim() === characters[1].name.trim() || characters.every(c => c.voice === "adult_female")) return null;
  const story = scenes === undefined ? null : normalizeCinemaStoryboard(scenes);
  if (scenes !== undefined && !story) return null;
  if (!story && (!textInRange(scenePrompt, 30, 650) || !Array.isArray(dialogue) || dialogue.length < 2 || dialogue.length > 8 || !dialogue.every(line => [0, 1].includes(line?.speaker) && textInRange(line?.text, 2, 100)) || new Set(dialogue.map(line => line.speaker)).size !== 2)) return null;
  return {
    expectedCost,
    draft: {
      requestId: requestId.toLowerCase(),
      title: title.trim(),
      visualMode: "cinema",
      characters: characters.map(({ name, description, voice }) => ({ name: name.trim(), description: description.trim(), voice })),
      ...(story ?? { scenePrompt: scenePrompt.trim(), dialogue: dialogue.map(({ speaker, text }) => ({ speaker, text: text.trim() })) }),
    },
  };
}

export async function customerVideoDownload(session, jobId, fetcher = fetch) {
  if (!uuid(session.userId) || !uuid(jobId)) return null;
  const id = jobId.toLowerCase();
  const user = session.userId.toLowerCase();
  const headers = { apikey: session.key, Authorization: `Bearer ${session.token}`, Accept: "application/json" };
  const options = { headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000) };
  const jobs = await fetcher(`${PROJECT_URL}/rest/v1/vmv_customer_video_jobs?select=media_path&id=eq.${id}&user_id=eq.${user}&state=eq.ready&limit=1`, options);
  if (!jobs.ok) throw Error("video_lookup_failed");
  const [job] = await jobs.json();
  if (!job) return null;
  const path = job.media_path;
  const prefix = `${user}/${id}/`;
  if (typeof path !== "string" || !path.startsWith(prefix) || !path.endsWith(".mp4") || !uuid(path.slice(prefix.length, -4))) throw Error("invalid_media_path");

  const expected = `/object/sign/vmv-customer-videos/${path}`;
  const signed = await fetcher(`${PROJECT_URL}/storage/v1${expected}`, {
    ...options,
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ expiresIn: 90 }),
  });
  if (!signed.ok) throw Error("video_sign_failed");
  const { signedURL } = await signed.json();
  if (typeof signedURL !== "string" || !signedURL.startsWith(`${expected}?`)) throw Error("invalid_download_url");
  const url = new URL(`${PROJECT_URL}/storage/v1${signedURL}`);
  if (url.pathname !== `/storage/v1${expected}` || url.hash || !url.searchParams.get("token") || [...url.searchParams.keys()].join() !== "token") throw Error("invalid_download_url");
  url.searchParams.set("download", `vmv-${id}.mp4`);
  return url.href;
}
