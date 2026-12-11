// Canon sheet builder: picks web pages with the sources picker and has the
// model boil them down into a short sheet of checked facts and rules. The
// sheet lands in the character page's box for the person to read and edit;
// nothing is saved until they save the character.

import { getSettings } from "./store.js";
import { writeCanonSheet } from "./ai.js";
import { openSourcePicker } from "./sources.js";

export { hostOf, canonQuery } from "./sources.js";

export async function openCanonBuilder({ bot, onDone }) {
  const settings = await getSettings();
  return openSourcePicker({
    title: "Build a canon sheet",
    intro: "Writes a short sheet of checked facts from the pages you pick. You read it before it is saved.",
    startWords: [bot.name, bot.series].filter((s) => s?.trim()).join(" "),
    placeholder: "Character name and series",
    writeLabel: "Write canon sheet", workLabel: "the canon sheet",
    onWrite: async (sources, { focus, signal }) => {
      const sheet = await writeCanonSheet({
        bot, sources, focus, model: String(settings.memory?.utilityModel ?? "").trim(), signal,
      });
      onDone?.(sheet, sources.map((s) => ({ title: s.title, url: s.url })));
    },
  });
}
