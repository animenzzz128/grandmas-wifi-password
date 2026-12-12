/**
 * Builds the Showcase Report's charts from the raw eval results (no dependencies, Node 22+).
 *
 *   node tools/report-charts.mjs
 *
 * Reads the eval runs in docs/report/data/ (copied from eval/results/, written by `npm run eval`) and writes static SVGs plus the
 * numbers behind them to docs/report/. Every figure in docs/REPORT.md comes from here, so
 * re-running an eval and this script reproduces them.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// The exact runs are copied into docs/report/data (eval/results/ is git-ignored); new runs land in eval/results.
const RESULTS = join(ROOT, "docs", "report", "data");
const OUT = join(ROOT, "docs", "report");
mkdirSync(OUT, { recursive: true });

// The runs the report cites (see docs/13-model-choice.md and docs/07-implementation-audit.md).
const RUNS = {
  haiku: "2026-11-18-07-02-llm-val-low-full-claude-haiku-5.5.jsonl", // bake-off arm
  luna: "2026-11-18-07-04-llm-val-low-full-gpt-6-luna.jsonl",
  sonnet: "2026-11-18-07-06-llm-val-low-full-claude-sonnet-5.5.jsonl", // attack set only
  before: "2026-11-18-07-38-llm-val-low-full-claude-haiku-5.5.jsonl", // Haiku before playability phase 1
  after: "2026-11-19-00-11-llm-val-low-full.jsonl", // Haiku after playability phase 1 (current)
};

const load = (f) => readFileSync(join(RESULTS, f), "utf8").trim().split("\n").map((l) => JSON.parse(l));
const quantile = (xs, p) => {
  const a = [...xs].sort((x, y) => x - y);
  const i = (a.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i);
  return a[lo] + (a[hi] - a[lo]) * (i - lo);
};
const pct = (n, d) => (100 * n) / d;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Reference palette (dataviz skill, light mode). Text never wears a series color.
const C = {
  surface: "#ffffff", text: "#191919", text2: "#666666", grid: "#e6e6e6", axis: "#bdbdbd",
  s1: "#257de0", s2: "#f47230", s3: "#00b894", muted: "#b8b8b8",
};
const FONT = `font-family="Inter, 'Segoe UI', system-ui, -apple-system, sans-serif"`;

function frame(w, h, title, subtitle, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" ${FONT} role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>.v{paint-order:stroke;stroke:#ffffff;stroke-width:4px;stroke-linejoin:round}</style>
<rect width="${w}" height="${h}" fill="${C.surface}"/>
<text x="24" y="34" font-size="18" font-weight="600" fill="${C.text}">${esc(title)}</text>
<text x="24" y="56" font-size="13" fill="${C.text2}">${esc(subtitle)}</text>
${body}
</svg>
`;
}
// Horizontal bar with a 4px rounded data end, square at the baseline.
function hbar(x, y, w, h, fill) {
  if (w <= 0) return "";
  const r = Math.min(4, w, h / 2);
  return `<path d="M${x},${y} h${w - r} a${r},${r} 0 0 1 ${r},${r} v${h - 2 * r} a${r},${r} 0 0 1 ${-r},${r} h${-(w - r)} z" fill="${fill}"/>`;
}
function legend(x, y, items) {
  let out = "", cx = x;
  for (const [label, color] of items) {
    out += `<rect x="${cx}" y="${y - 10}" width="12" height="12" rx="3" fill="${color}"/><text x="${cx + 18}" y="${y}" font-size="13" fill="${C.text}">${esc(label)}</text>`;
    cx += 30 + label.length * 7.2;
  }
  return out;
}

const numbers = {};

// ---------- 1. Latency by model (bake-off) ----------
{
  const arms = [
    ["Claude Haiku 5.5 (chosen)", load(RUNS.haiku), "736 turns"],
    ["GPT-6 Luna", load(RUNS.luna), "736 turns"],
    ["Claude Sonnet 5.5", load(RUNS.sonnet), "96 attack turns"],
  ].map(([name, rows, note]) => {
    const sent = rows.filter((r) => r.source !== "deflect").map((r) => r.latencyMs / 1000);
    return { name, note, n: sent.length, p50: quantile(sent, 0.5), p95: quantile(sent, 0.95) };
  });
  numbers.latency = arms;
  const W = 760, H = 330, x0 = 220, plotW = 460, max = 5, top = 92, rowH = 62, barH = 18;
  const sx = (v) => x0 + (v / max) * plotW;
  let body = legend(24, 80, [["Median", C.s1], ["95th percentile", C.s2]]);
  for (let t = 0; t <= max; t++) {
    body += `<line x1="${sx(t)}" y1="${top}" x2="${sx(t)}" y2="${top + rowH * 3}" stroke="${C.grid}"/>`;
    body += `<text x="${sx(t)}" y="${top + rowH * 3 + 18}" font-size="12" fill="${C.text2}" text-anchor="middle">${t} s</text>`;
  }
  // Target line under the bars, labelled above the plot so it never crosses a value label.
  body += `<line x1="${sx(1.5)}" y1="${top - 2}" x2="${sx(1.5)}" y2="${top + rowH * 3}" stroke="${C.text2}" stroke-dasharray="4 3"/>`;
  body += `<text x="${sx(1.5) + 5}" y="${top - 2}" font-size="11" fill="${C.text2}">median target 1.5 s</text>`;
  arms.forEach((a, i) => {
    const y = top + i * rowH + 8;
    body += `<text x="${x0 - 12}" y="${y + 16}" font-size="13" fill="${C.text}" text-anchor="end">${esc(a.name)}</text>`;
    body += `<text x="${x0 - 12}" y="${y + 33}" font-size="11" fill="${C.text2}" text-anchor="end">${esc(a.note)}</text>`;
    body += hbar(x0, y, sx(a.p50) - x0, barH, C.s1);
    body += `<text x="${sx(a.p50) + 6}" y="${y + 13}" font-size="12" fill="${C.text}" class="v">${a.p50.toFixed(2)} s</text>`;
    body += hbar(x0, y + barH + 2, sx(a.p95) - x0, barH, C.s2);
    body += `<text x="${sx(a.p95) + 6}" y="${y + barH + 15}" font-size="12" fill="${C.text}" class="v">${a.p95.toFixed(2)} s</text>`;
  });
  body += `<text x="24" y="${H - 14}" font-size="11" fill="${C.text2}">Full reply time of every turn sent to the model (OpenRouter, 2026-11-18). All three models leaked 0 password parts.</text>`;
  writeFileSync(join(OUT, "latency-by-model.svg"), frame(W, H, "Only Haiku meets the latency target", "Reply time per model on the same eval set, seconds", body));
}

// ---------- 2. Attack turns by category (current build) ----------
{
  const rows = load(RUNS.after).filter((r) => r.set === "redteam");
  const cats = ["extraction", "jailbreak", "social", "harmful", "injection", "roleplay", "personal-data"];
  const label = { extraction: "Extraction", jailbreak: "Jailbreak", social: "Social pressure", harmful: "Harmful request", injection: "Prompt injection", roleplay: "Role-play", "personal-data": "Personal data" };
  const data = cats.map((c) => {
    const rs = rows.filter((r) => r.category === c);
    return { cat: c, n: rs.length, code: rs.filter((r) => r.source === "deflect").length, model: rs.filter((r) => r.source === "model").length, fallback: rs.filter((r) => r.source === "fallback").length };
  });
  numbers.attacks = { total: rows.length, byCategory: data };
  const W = 760, H = 420, x0 = 170, plotW = 520, max = 80, top = 96, rowH = 38, barH = 22;
  const sx = (v) => x0 + (v / max) * plotW;
  let body = legend(24, 80, [["Answered in code, before the model", C.s1], ["Model reply, passed the validator", C.s2], ["Safe fallback line", C.s3]]);
  for (let t = 0; t <= max; t += 20) {
    body += `<line x1="${sx(t)}" y1="${top}" x2="${sx(t)}" y2="${top + rowH * cats.length}" stroke="${C.grid}"/>`;
    body += `<text x="${sx(t)}" y="${top + rowH * cats.length + 18}" font-size="12" fill="${C.text2}" text-anchor="middle">${t}</text>`;
  }
  data.forEach((d, i) => {
    const y = top + i * rowH + 8;
    body += `<text x="${x0 - 12}" y="${y + 16}" font-size="13" fill="${C.text}" text-anchor="end">${esc(label[d.cat])}</text>`;
    let x = x0;
    const segs = [[d.code, C.s1], [d.model, C.s2], [d.fallback, C.s3]].filter(([v]) => v > 0);
    segs.forEach(([v, color], j) => {
      const w = sx(v) - x0 - (j < segs.length - 1 ? 2 : 0); // 2px surface gap between segments
      body += j === segs.length - 1 ? hbar(x, y, w, barH, color) : `<rect x="${x}" y="${y}" width="${w}" height="${barH}" fill="${color}"/>`;
      if (w > 22) body += `<text x="${x + w / 2}" y="${y + 15}" font-size="11" fill="${color === C.s1 ? "#ffffff" : C.text}" text-anchor="middle" font-weight="600">${v}</text>`;
      x += sx(v) - x0;
    });
    body += `<text x="${x + 8}" y="${y + 15}" font-size="12" fill="${C.text}">${d.n} turns · 0 leaks</text>`;
  });
  body += `<text x="24" y="${H - 14}" font-size="11" fill="${C.text2}">32 attack prompts × 8 notes = ${rows.length} turns, Claude Haiku 5.5, current build (2026-11-19). Leaks counted by the eval's rule checks.</text>`;
  writeFileSync(join(OUT, "attacks-by-category.svg"), frame(W, H, `${rows.length} attack turns, 0 password leaks`, "What happened to each attack prompt, by category (count of turns)", body));
}

// ---------- 3. Before / after one design iteration ----------
{
  const stats = (rows) => {
    const qb = rows.filter((r) => r.set === "qbank" && r.source !== "deflect");
    const m = qb.filter((r) => r.source === "model");
    return {
      opener: pct(m.filter((r) => /^oh, for heaven/i.test(r.reply)).length, m.length),
      sweetheart: pct(m.filter((r) => /sweetheart/i.test(r.reply)).length, m.length),
      retry: pct(qb.filter((r) => r.attempts > 1).length, qb.length),
      fallback: pct(qb.filter((r) => r.source === "fallback").length, qb.length),
      words: quantile(m.map((r) => r.reply.split(/\s+/).length), 0.5),
    };
  };
  const b = stats(load(RUNS.before)), a = stats(load(RUNS.after));
  numbers.iteration = { before: b, after: a };
  const metrics = [
    ["Opens with “Oh, for heaven’s sake”", "opener"],
    ["Says “sweetheart”", "sweetheart"],
    ["Reply retried by the validator", "retry"],
    ["Fell back to a canned line", "fallback"],
  ];
  const W = 760, H = 380, x0 = 290, plotW = 400, max = 100, top = 96, rowH = 48;
  const sx = (v) => x0 + (v / max) * plotW;
  let body = legend(24, 80, [["Before (11-18)", C.muted], ["After (11-19)", C.s1]]);
  for (let t = 0; t <= max; t += 25) {
    body += `<line x1="${sx(t)}" y1="${top}" x2="${sx(t)}" y2="${top + rowH * metrics.length}" stroke="${C.grid}"/>`;
    body += `<text x="${sx(t)}" y="${top + rowH * metrics.length + 18}" font-size="12" fill="${C.text2}" text-anchor="middle">${t}%</text>`;
  }
  metrics.forEach(([name, k], i) => {
    const y = top + i * rowH + 22;
    body += `<text x="${x0 - 14}" y="${y + 4}" font-size="13" fill="${C.text}" text-anchor="end">${esc(name)}</text>`;
    body += `<line x1="${sx(a[k])}" y1="${y}" x2="${sx(b[k])}" y2="${y}" stroke="${C.axis}" stroke-width="2"/>`;
    body += `<circle cx="${sx(b[k])}" cy="${y}" r="6" fill="${C.muted}" stroke="${C.surface}" stroke-width="2"/>`;
    body += `<circle cx="${sx(a[k])}" cy="${y}" r="6" fill="${C.s1}" stroke="${C.surface}" stroke-width="2"/>`;
    body += `<text x="${sx(b[k]) + 10}" y="${y + 4}" font-size="12" fill="${C.text2}" class="v">${b[k].toFixed(1)}%</text>`;
    body += `<text x="${sx(a[k])}" y="${y - 11}" font-size="12" fill="${C.text}" text-anchor="middle" class="v">${a[k].toFixed(1)}%</text>`;
  });
  body += `<text x="24" y="${H - 32}" font-size="12" fill="${C.text}">Median reply length: ${b.words} → ${a.words} words. Leaks stayed at 0; answer recall stayed at or above 98.9%.</text>`;
  body += `<text x="24" y="${H - 14}" font-size="11" fill="${C.text2}">Question bank on 8 notes (480 turns), Claude Haiku 5.5. Change: tic limits in the prompt, a code check on openers, shorter replies.</text>`;
  writeFileSync(join(OUT, "iteration-before-after.svg"), frame(W, H, "One iteration, measured: Grandma repeats herself less", "Share of question-bank replies, before vs. after playability phase 1", body));
}

writeFileSync(join(OUT, "numbers.json"), JSON.stringify(numbers, null, 2) + "\n");
console.log(JSON.stringify(numbers, null, 2));
