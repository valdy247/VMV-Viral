import assert from "node:assert/strict";
import test from "node:test";
import { cinemaAvailableFor, cinemaDraft, customerVideoDownload } from "../lib/commercial-video.mjs";

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const session = { userId: id(1), key: "publishable-key", token: "user-session" };
const draft = {
  requestId: id(2),
  expectedCost: 10,
  title: " Una prueba de amor ",
  scenePrompt: "Una pareja discute en el sofá de su casa.",
  characters: [
    { name: "Sara", description: "Mujer adulta ficticia con cabello corto.", voice: "adult_female" },
    { name: "Rafa", description: "Hombre adulto ficticio de camisa azul.", voice: "adult_male" },
  ],
  dialogue: [{ speaker: 0, text: "¿Qué harías por mí?" }, { speaker: 1, text: "Hasta lavar los platos." }],
};

test("Cinema admission needs both flags and the exact pilot account", () => {
  const enabled = { enabled: true, cinemaEnabled: true };
  assert.equal(cinemaAvailableFor(enabled, id(1), id(1)), true);
  assert.equal(cinemaAvailableFor(enabled, id(1), id(2)), false);
  assert.equal(cinemaAvailableFor(enabled, id(1), ""), false);
  assert.equal(cinemaAvailableFor({ ...enabled, cinemaEnabled: false }, id(1), id(1)), false);
});

test("customer draft matches the worker contract and drops caller-supplied tenant and paid settings", () => {
  const result = cinemaDraft({ ...draft, userId: id(7), visualMode: "other", provider: "other", budget: 900, characters: draft.characters.map(c => ({ ...c, voiceId: "other" })) });
  assert.deepEqual(result, { expectedCost: 10, draft: {
    requestId: draft.requestId, title: draft.title.trim(), visualMode: "cinema", scenePrompt: draft.scenePrompt,
    characters: draft.characters, dialogue: draft.dialogue,
  } });
  assert.equal(cinemaDraft({ ...draft, expectedCost: 0 }), null);
  assert.equal(cinemaDraft({ ...draft, dialogue: draft.dialogue.map(line => ({ ...line, speaker: 0 })) }), null);
  assert.equal(cinemaDraft({ ...draft, characters: draft.characters.map(c => ({ ...c, voice: "adult_female" })) }), null);
});

test("only a ready job under the session owner's path is eligible for a download signature", async () => {
  let calls = 0;
  const jobId = id(2);
  const path = `${session.userId}/${jobId}/${id(3)}.mp4`;
  const url = await customerVideoDownload(session, jobId, async (url, options) => {
    const requested = new URL(url);
    assert.equal(options.headers.Authorization, "Bearer user-session");
    assert.equal(options.redirect, "error");
    if (++calls === 1) {
      assert.equal(requested.searchParams.get("user_id"), `eq.${session.userId}`);
      assert.equal(requested.searchParams.get("id"), `eq.${jobId}`);
      assert.equal(requested.searchParams.get("state"), "eq.ready");
      return Response.json([{ media_path: path }]);
    }
    assert.equal(requested.pathname, `/storage/v1/object/sign/vmv-customer-videos/${path}`);
    assert.equal(JSON.parse(options.body).expiresIn, 90);
    return Response.json({ signedURL: `/object/sign/vmv-customer-videos/${path}?token=signature` });
  });
  assert.equal(calls, 2);
  assert.equal(new URL(url).searchParams.get("download"), `vmv-${jobId}.mp4`);
  assert.equal(await customerVideoDownload(session, jobId, async () => Response.json([])), null);
  await assert.rejects(customerVideoDownload(session, jobId, async () => Response.json([{ media_path: `${id(9)}/${jobId}/${id(3)}.mp4` }])), /invalid_media_path/);
});
