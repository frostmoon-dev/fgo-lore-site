// Small, safe Markdown renderer. Text is escaped first, so bot cards and
// model output can never inject HTML. Supports *actions* in italics, the
// usual roleplay convention.

export function escapeHTML(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function inline(s, { quotes }) {
  const codes = [];
  s = s.replace(/`([^`\n]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  s = s
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\w)/g, "$1<em>$2</em>")
    .replace(/(^|[^_\w])_(?!\s)(.+?)(?<!\s)_(?!\w)/g, "$1<em>$2</em>")
    .replace(/~~(.+?)~~/g, "<del>$1</del>")
    // An action whose closing * never came (a cut-off or still-streaming
    // reply) runs in italics to the end of the line instead of showing a *.
    .replace(/(^|[^*\w])\*(?=[^\s*])([^*]+)$/, "$1<em>$2</em>");
  // Spoken lines, with straight quotes turned into curly ones (many book
  // fonts draw " as a closing quote, so a line would open with ”).
  // Match quotes inside text segments (or containing matched inline tags) without crossing an unmatched tag boundary.
  if (quotes) {
    s = s.replace(/(&quot;|“)((?:[^<>]|<(strong|em|del)>[^<>]*<\/\3>)+?)(&quot;|”)/g, '<span class="q">“$2”</span>');
    // A chat message: asterisks hugging an action from outside (a doubled
    // "* *action* *" the model left behind) are not text, so they go.
    s = s.replace(/(^|\s)\*+\s*(?=<em>)/g, "$1").replace(/(<\/em>)\s*\*+(?=\s|<|$)/g, "$1");
  }
  return s.replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${codes[i]}</code>`);
}

// One line of a message for lists (recent chats, pinned moments): cut at a
// word near `max` characters, with *actions* and **bold** still formatted.
// quotes: mark spoken lines and curl their quotes, as in a chat message.
export function previewHTML(src, max = 120, { quotes = false } = {}) {
  let text = String(src ?? "").replace(/\s+/g, " ").trim();
  if (text.length > max) {
    text = text.slice(0, max).replace(/\s+\S*$/, "").replace(/[\s*_~]+$/, "");
    if ((text.match(/\*\*/g) || []).length % 2) text = text.replace(/\*\*(?!.*\*\*)/, ""); // a bold cut in half
    text += "…";
  }
  return inline(escapeHTML(text), { quotes });
}

export function renderMarkdown(src, { quotes = false } = {}) {
  const lines = escapeHTML(src).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let para = [];
  let list = null;
  let fence = null;

  // With quotes on (a chat message), a paragraph that is all *actions* is
  // narration: marked so text-message bubbles and "dialogue only" can tell.
  // Judged on the rendered line, so stray asterisks around an action don't
  // make it look like speech: what is left outside <em> has no letters.
  const isAct = (html) => /<em>/.test(html)
    && !/[\p{L}\p{N}]/u.test(html.replace(/<em>.*?<\/em>/g, "").replace(/<[^>]+>|&[#\w]+;/g, ""));
  const lineAct = (l) => isAct(inline(l, { quotes }));
  const flushPara = () => {
    if (para.length) {
      const html = para.map((l) => inline(l, { quotes })).join("<br>");
      out.push(`<p${quotes && isAct(html) ? ' class="act"' : ""}>${html}</p>`);
    }
    para = [];
  };
  const flushList = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i, { quotes })}</li>`).join("")}</${list.tag}>`);
    list = null;
  };

  for (const line of lines) {
    if (fence !== null) {
      if (/^```/.test(line)) { out.push(`<pre><code>${fence.join("\n")}</code></pre>`); fence = null; }
      else fence.push(line);
      continue;
    }
    if (/^```/.test(line)) { flushPara(); flushList(); fence = []; continue; }

    const hr = /^\s*(?:---+|\*\*\*+|___+)\s*$/.test(line);
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    // Do not treat "* She steps back.*" (a spaced action closing with *) as a
    // bullet list, nor, in a chat message, a doubled "* *She steps back.* *".
    const spacedAction = /^\s*\*\s+[^*]+\*\s*$/.test(line);
    const doubledAction = quotes && /^\s*\*\s+\*[^\s*]/.test(line);
    const bullet = spacedAction || doubledAction ? null : line.match(/^\s*[-*+]\s+(.*)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    const quote = line.match(/^&gt;\s?(.*)$/);

    if (!line.trim()) { flushPara(); flushList(); }
    else if (hr) {
      flushPara(); flushList();
      out.push("<hr>");
    } else if (heading) {
      flushPara(); flushList();
      const level = Math.min(heading[1].length + 1, 4);
      out.push(`<h${level}>${inline(heading[2], { quotes })}</h${level}>`);
    } else if (bullet || numbered) {
      flushPara();
      const tag = bullet ? "ul" : "ol";
      if (list?.tag !== tag) { flushList(); list = { tag, items: [] }; }
      list.items.push((bullet ?? numbered)[1]);
    } else if (quote) {
      flushPara(); flushList();
      out.push(`<blockquote>${inline(quote[1], { quotes })}</blockquote>`);
    } else {
      flushList();
      const norm = doubledAction ? line.replace(/^(\s*)\*\s+/, "$1")
        : spacedAction ? line.replace(/^(\s*)\*\s+/, "$1*") : line;
      if (quotes && para.length && lineAct(norm) !== lineAct(para[0])) flushPara();
      para.push(norm);
    }
  }
  if (fence !== null) out.push(`<pre><code>${fence.join("\n")}</code></pre>`);
  flushPara(); flushList();
  return out.join("");
}
