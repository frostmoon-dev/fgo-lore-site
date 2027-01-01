// Choices the site can make for a person, so nothing has to be set up by hand. Anything they
// have chosen themselves is left alone.
import { getConnections, saveConnections, getActiveConnection, getSettings, taskModel } from "./store.js";
import { listModels, normalizeBaseUrl } from "./api.js";

// The cheaper model of the same family, for the work behind the chat. Only families where the
// cheaper one is known to do that work well; for any other model the person decides.
const FAMILIES = [
  [/deepseek/i, /deepseek[^/]*flash/i],
  [/claude.*(?:opus|sonnet)|claude-[\d.]+-(?:opus|sonnet)/i, /claude.*haiku/i],
  [/gemini.*pro/i, /gemini[\d.-]*flash$/i],
  [/^(?:openai\/)?gpt-/i, /^(?:openai\/)?gpt-[\d.]+-mini$/i],
];
const SMALL = /flash|haiku|mini|nano|lite/i;
export function smallerModel(list, chatModel) {
  const big = String(chatModel ?? "").trim();
  if (!big || SMALL.test(big)) return "";
  const fits = FAMILIES.find(([from]) => from.test(big))?.[1];
  if (!fits) return "";
  const maker = (m) => (m.includes("/") ? m.split("/")[0] : "");
  const found = list.filter((m) => fits.test(m) && maker(m) === maker(big) && !/free|preview|exp|image|audio|tts|live|vision/i.test(m));
  // The newest by its version numbers.
  return found.sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1) ?? "";
}

// Resolves to the model it picked, or "". Asks the provider for its list once per address and
// chat model. That request is free.
export async function pickTaskModel() {
  const [conn, settings] = await Promise.all([getActiveConnection(), getSettings()]);
  if (!conn?.model || conn.mode === "server" || conn.taskAuto === false || taskModel(conn, settings) || settings.memory?.utilityModel) return "";
  const asked = `${normalizeBaseUrl(conn.baseUrl)} ${conn.model}`;
  if (conn.taskAsked === asked || !FAMILIES.some(([from]) => from.test(conn.model)) || SMALL.test(conn.model)) return "";
  let list;
  try { list = await listModels(conn); } catch { return ""; } // tried again next time
  const pick = smallerModel(list, conn.model);
  // Read again: the Connection page may have saved something meanwhile.
  const all = await getConnections();
  const now = all.find((c) => c.id === conn.id);
  if (!now || now.model !== conn.model || now.taskAuto === false || now.taskModel || now.taskConnId) return "";
  now.taskAsked = asked;
  if (pick) { now.taskModel = pick; now.taskAuto = true; }
  await saveConnections(all);
  return pick;
}

// Story mistakes: null means the site decides. It then checks when a cheaper model can do it, and
// corrects a reply right after it has been written. true holds the reply back until it is checked.
export function storyFixMode(conn, settings) {
  const own = settings?.check?.fix;
  if (own === true) return "hold";
  if (own === false) return "off";
  const small = taskModel(conn, settings);
  return small && small !== String(conn?.model ?? "").trim() ? "after" : "off";
}
