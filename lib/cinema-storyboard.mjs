const textInRange = (value, min, max) => typeof value === "string" && value.trim().length >= min && value.trim().length <= max && !/[\u0000-\u001f\u007f{}\\]/u.test(value);

export function normalizeCinemaStoryboard(value) {
  if (!Array.isArray(value) || value.length === 0 || value.length > 7) return null;
  const scenes = [];
  let durationSeconds = 0;
  for (const scene of value) {
    if (!Number.isInteger(scene?.seconds) || scene.seconds < 8 || scene.seconds > 12 || !textInRange(scene.prompt, 12, 650)) return null;
    const { cast, dialogue } = scene;
    if (!Array.isArray(cast) || !cast.length || cast.length > 2 || new Set(cast).size !== cast.length || !cast.every(character => character === 0 || character === 1)) return null;
    if (!Array.isArray(dialogue) || dialogue.length > 8 || !dialogue.every(line => [0, 1].includes(line?.speaker) && textInRange(line?.text, 2, 100))) return null;
    scenes.push({ seconds: scene.seconds, prompt: scene.prompt.trim(), cast, dialogue: dialogue.map(({ speaker, text }) => ({ speaker, text: text.trim() })) });
    durationSeconds += scene.seconds;
  }
  if (durationSeconds > 60) return null;
  return { durationSeconds, scenes };
}
