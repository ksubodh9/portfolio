#!/usr/bin/env node
/**
 * Static site builder — zero dependencies.
 *
 * Assembles src/layout.html + src/partials/*.html into index.html at the repo root,
 * and each src/stories/*.html into stories/*.html with the same head, nav and footer.
 *
 * Usage:
 *   node scripts/build.mjs        # build once
 *   node scripts/build.mjs --watch  # rebuild on change
 *
 * Include syntax inside layout/partials:  <!-- include: name -->
 *   -> inlines src/partials/name.html (recursively).
 * A story file starts with  <!-- story: {"title": "…", "description": "…"} -->
 *   Write its links as if it sat at the repo root; the build adds "../".
 */
import { readFileSync, writeFileSync, watch, existsSync, mkdirSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src");
const PARTIALS = join(SRC, "partials");

const read = (p) => readFileSync(p, "utf8");

/* ---------- includes ---------- */
function resolveIncludes(html, seen = new Set()) {
  return html.replace(/<!--\s*include:\s*([\w-]+)\s*-->/g, (_, name) => {
    if (seen.has(name)) throw new Error(`Circular include: ${name}`);
    const file = join(PARTIALS, `${name}.html`);
    if (!existsSync(file)) throw new Error(`Missing partial: ${name}.html`);
    const next = new Set(seen).add(name);
    return resolveIncludes(read(file), next).replace(/\n$/, "");
  });
}

/* ---------- story pages ---------- */
function buildStories(home, banner) {
  const dir = join(SRC, "stories");
  mkdirSync(join(ROOT, "stories"), { recursive: true });
  const esc = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
  const mainStart = home.indexOf('<main id="main">') + '<main id="main">'.length;
  const mainEnd = home.indexOf("</main>");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".html"))) {
    const raw = read(join(dir, file));
    const m = raw.match(/^<!-- story: (\{.*?\}) -->\n/);
    if (!m) throw new Error(`Missing story header: ${file}`);
    const meta = JSON.parse(m[1]);
    const url = `https://ksubodh9.github.io/portfolio/stories/${file}`;
    let page = home.slice(0, mainStart) + "\n" + raw.slice(m[0].length) + home.slice(mainEnd);
    page = page
      .replace(/<title>.*?<\/title>/, () => `<title>${esc(meta.title)}</title>`)
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?title" content=")[^"]*/g, (_, a) => a + esc(meta.title))
      .replace(/(<meta (?:name|property)="(?:og:|twitter:)?description" content=")[^"]*/g, (_, a) => a + esc(meta.description))
      .replace(/(<link rel="canonical" href=")[^"]*/, (_, a) => a + url)
      .replace(/(<meta property="og:url" content=")[^"]*/, (_, a) => a + url)
      .replace(/\s*<!-- JSON-LD -->[\s\S]*?<\/script>/, "")
      .replace(/(href|src)="(assets|resources|stories|privacy|terms)/g, '$1="../$2')
      .replace(/href="#(?!main")/g, 'href="../index.html#');
    writeFileSync(join(ROOT, "stories", file), banner + page);
  }
}

/* ---------- build ---------- */
function build() {
  let html = resolveIncludes(read(join(SRC, "layout.html")));
  const banner =
    "<!--\n  THIS FILE IS GENERATED — do not edit directly.\n" +
    "  Edit the sources in src/ (partials + data), then run: npm run build\n-->\n";
  writeFileSync(join(ROOT, "index.html"), banner + html);
  buildStories(html, banner);
  console.log(`[build] index.html written (${html.length} bytes) ${new Date().toLocaleTimeString()}`);
}

build();

if (process.argv.includes("--watch")) {
  console.log("[build] watching src/ for changes…");
  watch(SRC, { recursive: true }, () => {
    try {
      build();
    } catch (e) {
      console.error("[build] error:", e.message);
    }
  });
}
