/* ---------- the producer's helpers: who suggests an arrangement (producer-ai.js) ----------
   Every helper takes the same question (Producer.prompt) and gives back text; Producer.readAnswer checks it, so no
   helper can file, rename or delete anything. The page shows which helper is used and what, if anything, leaves.
     local:  rules on this computer (Producer.local). No AI, no network, always there.
     chrome: the AI model built into Chrome, where this Chrome has it. Runs on this computer; nothing is sent.
     claude: Claude, by Anthropic, with the person's own key, kept only in this browser. Sends the question text.
     paste:  any AI they like, by copying the question and pasting the whole answer back.
   No key or secret is ever part of this page; a key someone enters stays in this browser's storage only. */
const Helpers = (() => {
  "use strict";
  const CLAUDE_URL = "https://api.anthropic.com/v1/messages";
  const CLAUDE_MODEL = "claude-opus-5-5";
  const CHROME_BUDGET = 5000, CLAUDE_BUDGET = 120000;
  const sleep = (ms, signal) => new Promise((ok, no) => { const t = setTimeout(ok, ms); if (signal) signal.addEventListener("abort", () => { clearTimeout(t); no(stopped()); }, { once: true }); });
  const stopped = () => Object.assign(new Error("Stopped. Nothing was changed."), { stopped: true });
  const plain = (e) => (e && e.stopped ? e : Object.assign(new Error(e && e.message ? e.message : String(e)), { plain: true }));

  const LIST = [
    { id: "local", name: "On this computer", line: "Sacristan arranges them from their names, dates, numbers and any words written down. No AI. Nothing leaves this computer.", leaves: false },
    { id: "chrome", name: "Chrome's built-in AI", line: "An AI model that comes with Chrome, running on this computer. Nothing leaves it. The first time, Chrome may download the model.", leaves: false },
    { id: "claude", name: "Claude, with your own key", line: "Claude, by Anthropic, reads the names, dates and first words of your recordings and suggests an arrangement. Never the recordings themselves.", leaves: true },
    { id: "paste", name: "Copy and paste with any AI", line: "Copy the question into the AI you use, then paste its whole answer back. You see every word that goes.", leaves: true },
  ];

  // Chrome's own model: "available", "downloadable", "downloading" or "" (not in this Chrome).
  async function chromeState() {
    try {
      const LM = typeof LanguageModel !== "undefined" ? LanguageModel : null;
      if (!LM || typeof LM.availability !== "function") return "";
      const a = await LM.availability();
      return a === "unavailable" ? "" : String(a || "");
    } catch (e) { return ""; }
  }
  async function askChrome(text, { schema, signal, progress } = {}) {
    const LM = typeof LanguageModel !== "undefined" ? LanguageModel : null;
    if (!LM) throw plain(new Error("This Chrome has no built-in AI. Choose On this computer instead."));
    if (signal && signal.aborted) throw stopped();
    let s;
    try {
      s = await LM.create({ signal, monitor(m) { if (progress) m.addEventListener("downloadprogress", (e) => progress(`Chrome is getting its AI model: ${Math.round((e.loaded || 0) * 100)}%`)); } });
    } catch (e) { if (signal && signal.aborted) throw stopped(); throw plain(new Error(`Chrome's built-in AI couldn't start (${e.message || e}). Choose On this computer instead.`)); }
    try {
      if (progress) progress("Chrome's built-in AI is reading the list…");
      return await s.prompt(text, { responseConstraint: schema, signal });
    } catch (e) {
      if (signal && signal.aborted) throw stopped();
      if (/quota|too large|exceed|input/i.test(String(e && (e.name + " " + e.message)))) throw plain(new Error("That's more than Chrome's built-in AI can read at once. Ask about one section at a time, or choose On this computer."));
      throw plain(new Error(`Chrome's built-in AI didn't finish (${e.message || e}).`));
    } finally { try { s.destroy(); } catch (e) {} }
  }

  // What is sent to Claude, as the request body: the question, a fixed answer shape, nothing else.
  function claudeBody(text, schema, model = CLAUDE_MODEL) {
    return {
      model, max_tokens: 16000,
      output_config: { format: { type: "json_schema", schema } },
      fallbacks: "default",
      messages: [{ role: "user", content: text }],
    };
  }
  // fetchFn: window.fetch (or a stand-in in tests). Retries twice when Claude is busy or the network drops.
  async function askClaude(text, { key, schema, signal, progress, model, fetchFn, waiting, refused, cutoff } = {}) {
    if (!key || !/^sk-ant-/.test(key)) throw plain(new Error("Enter your Anthropic key first. It starts with sk-ant-."));
    const go = fetchFn || (typeof fetch !== "undefined" ? fetch.bind(globalThis) : null);
    const body = JSON.stringify(claudeBody(text, schema, model));
    let last;
    for (let i = 0; i < 3; i++) {
      if (signal && signal.aborted) throw stopped();
      if (i) { if (progress) progress(`Claude is busy. Trying again (${i + 1} of 3)…`); await sleep(i * 4000, signal); }
      let r;
      try {
        if (progress && !i) progress(waiting || "Waiting for Claude's suggestion. This can take a minute or two for many recordings…");
        r = await go(CLAUDE_URL, { method: "POST", signal, headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "anthropic-beta": "server-side-fallback-2026-07-01", "content-type": "application/json", "anthropic-dangerous-direct-browser-access": "true" }, body });
      } catch (e) { if (signal && signal.aborted) throw stopped(); last = new Error("Couldn't reach Claude. Check the internet connection."); continue; }
      let j = null; try { j = await r.json(); } catch (e) {}
      if (r.status === 401 || r.status === 403) throw plain(new Error("Claude didn't accept that key. Check it in your Anthropic account, then enter it again."));
      if (r.status === 429 || r.status >= 500) { last = new Error(r.status === 429 ? "Claude is busy or this key has reached its limit." : "Claude had a problem on its side."); continue; }
      if (!r.ok) throw plain(new Error(`Claude couldn't answer: ${(j && j.error && j.error.message) || `error ${r.status}`}.`));
      if (j && j.stop_reason === "refusal") throw plain(new Error(refused || "Claude declined to suggest an arrangement for these. Arrange them on this computer instead."));
      if (j && j.stop_reason === "max_tokens") throw plain(new Error(cutoff || "Claude's answer was cut off: too many recordings at once. Ask about one section at a time."));
      const out = ((j && j.content) || []).filter((b) => b.type === "text").map((b) => b.text).join("");
      if (!out) throw plain(new Error("Claude sent an empty answer. Try again."));
      return out;
    }
    throw plain(last || new Error("Claude couldn't answer."));
  }

  // One question, one helper: returns { draft, problems, warnings, text } via Producer.readAnswer (local needs no text).
  async function suggest(id, sources, intent, { key, signal, progress, only, section, fetchFn, model } = {}) {
    if (id === "local") {
      const keep = only ? new Set(only) : null, d = Producer.local(keep ? sources.filter((s) => keep.has(s.key)) : sources, intent);
      if (keep) { d.basis = Producer.basisOf(Producer.sources(sources)); d.sections = [{ id: "d-1", title: section || "", note: "", pin: {}, items: d.sections.flatMap((s) => s.items) }]; }
      return { draft: d, problems: [], warnings: [], text: "" };
    }
    const budget = id === "chrome" ? CHROME_BUDGET : CLAUDE_BUDGET;
    const text = Producer.prompt(sources, intent, { only, section, budget });
    const raw = id === "chrome" ? await askChrome(text, { schema: Producer.SCHEMA, signal, progress }) : await askClaude(text, { key, schema: Producer.SCHEMA, signal, progress, fetchFn, model });
    const r = Producer.readAnswer(raw, sources, { only, by: id, intent });
    return Object.assign(r, { text });
  }

  return { LIST, CLAUDE_URL, CLAUDE_MODEL, CHROME_BUDGET, CLAUDE_BUDGET, chromeState, askChrome, askClaude, claudeBody, suggest };
})();
if (typeof module !== "undefined") module.exports = Helpers;
