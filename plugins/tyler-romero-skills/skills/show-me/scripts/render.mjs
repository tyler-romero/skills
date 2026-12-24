#!/usr/bin/env node

import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DECK_ROOT = "/tmp/rex-show-me";
const MERMAID_CACHE_PATH = path.join(os.homedir(), ".cache", "show-me", "mermaid-11.min.js");
const MERMAID_URLS = [
  "https://cdn.jsdelivr.net/npm/mermaid@11/dist/mermaid.min.js",
  "https://unpkg.com/mermaid@11/dist/mermaid.min.js",
];

const PALETTES = {
  dark: {
    bg: "#14181f",
    surface: "#1c222d",
    surfaceAlt: "#222a38",
    cluster: "#181e28",
    border: "#2e3746",
    text: "#e6edf3",
    muted: "#8b949e",
    accent: "#79c0ff",
    green: "#56d364",
    amber: "#e3b341",
    red: "#f85149",
    darkMode: true,
  },
  light: {
    bg: "#ffffff",
    surface: "#f6f8fa",
    surfaceAlt: "#eef2f6",
    cluster: "#f6f8fa",
    border: "#d0d7de",
    text: "#1f2328",
    muted: "#59636e",
    accent: "#0969da",
    green: "#1a7f37",
    amber: "#9a6700",
    red: "#cf222e",
    darkMode: false,
  },
};

const MERMAID_HEADERS = [
  "flowchart",
  "graph",
  "sequenceDiagram",
  "stateDiagram-v2",
  "stateDiagram",
  "classDiagram",
  "erDiagram",
  "gantt",
  "gitGraph",
  "pie",
  "mindmap",
  "timeline",
  "quadrantChart",
  "xychart-beta",
  "journey",
  "block-beta",
  "architecture-beta",
  "sankey-beta",
  "C4Context",
  "C4Container",
  "C4Component",
  "C4Dynamic",
  "C4Deployment",
  "requirementDiagram",
  "kanban",
  "packet-beta",
  "radar-beta",
];

const USAGE = `Usage: render.mjs [options] [input-file | -]

Render Mermaid, SVG, or HTML to a tightly cropped 2x PNG via headless Chrome CDP
and optionally display it in a shared Rex Quick-Look viewer pane.

Options:
  -f, --format <html|svg|mermaid>  Explicit input format (auto-detected if omitted)
  -o, --out <path.png>             Explicit output PNG path
      --id <slug>                  Stable slide ID in the window deck
      --title <text>               Header label above mermaid/svg visuals
      --theme <dark|light>         Color theme (default: dark)
      --width <px>                 Target content width in CSS px (default: 1000)
      --scale <n>                  Device scale factor (default: 2)
      --padding <px>               Outer padding in CSS px (default: 28)
      --single                     Show only this PNG in Rex instead of the window deck
      --no-show                    Render PNG only; do not open/update Rex viewer
      --list                       Print current window's deck slides as JSON and exit
      --clear                      Clear current window's deck PNGs/metadata and exit
  -h, --help                       Show this help text
`;

function parseArgs(argv) {
  const opts = {
    format: null,
    out: null,
    id: null,
    title: null,
    theme: "dark",
    width: 1000,
    scale: 2,
    padding: 28,
    single: false,
    noShow: false,
    list: false,
    clear: false,
    help: false,
    input: null,
  };

  const takeValue = (arg, i) => {
    const eq = arg.indexOf("=");
    if (eq !== -1) return { value: arg.slice(eq + 1), nextIndex: i };
    if (i + 1 >= argv.length) {
      throw new Error(`Missing value for option: ${arg}`);
    }
    return { value: argv[i + 1], nextIndex: i + 1 };
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "-") {
      opts.input = "-";
      continue;
    }
    if (arg === "--") {
      if (i + 1 < argv.length) opts.input = argv[i + 1];
      break;
    }
    if (arg === "-h" || arg === "--help") {
      opts.help = true;
      continue;
    }
    if (arg === "--single") {
      opts.single = true;
      continue;
    }
    if (arg === "--no-show") {
      opts.noShow = true;
      continue;
    }
    if (arg === "--list") {
      opts.list = true;
      continue;
    }
    if (arg === "--clear") {
      opts.clear = true;
      continue;
    }

    const flag = arg.includes("=") ? arg.slice(0, arg.indexOf("=")) : arg;
    if (flag === "-f" || flag === "--format") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      const fmt = value.toLowerCase();
      if (!["html", "svg", "mermaid"].includes(fmt)) {
        throw new Error(`Invalid --format "${value}". Expected html, svg, or mermaid.`);
      }
      opts.format = fmt;
      continue;
    }
    if (flag === "-o" || flag === "--out") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      opts.out = value;
      continue;
    }
    if (flag === "--id") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      opts.id = value;
      continue;
    }
    if (flag === "--title") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      opts.title = value;
      continue;
    }
    if (flag === "--theme") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      const theme = value.toLowerCase();
      if (!["dark", "light"].includes(theme)) {
        throw new Error(`Invalid --theme "${value}". Expected dark or light.`);
      }
      opts.theme = theme;
      continue;
    }
    if (flag === "--width") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 100) {
        throw new Error(`Invalid --width "${value}". Expected a number >= 100.`);
      }
      opts.width = Math.round(n);
      continue;
    }
    if (flag === "--scale") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      const n = Number(value);
      if (!Number.isFinite(n) || n <= 0 || n > 8) {
        throw new Error(`Invalid --scale "${value}". Expected a number in (0, 8].`);
      }
      opts.scale = n;
      continue;
    }
    if (flag === "--padding") {
      const { value, nextIndex } = takeValue(arg, i);
      i = nextIndex;
      const n = Number(value);
      if (!Number.isFinite(n) || n < 0) {
        throw new Error(`Invalid --padding "${value}". Expected a number >= 0.`);
      }
      opts.padding = Math.round(n);
      continue;
    }
    if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    }
    if (opts.input !== null) {
      throw new Error(`Unexpected extra positional argument: ${arg}`);
    }
    opts.input = arg;
  }

  return opts;
}

function sanitizeSlug(raw, fallback = "visual") {
  const cleaned = String(raw || "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return cleaned || fallback;
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function detectFormat(content, inputPath, explicitFormat) {
  if (explicitFormat) return explicitFormat;

  if (inputPath && inputPath !== "-") {
    const ext = path.extname(inputPath).toLowerCase();
    if (ext === ".mmd" || ext === ".mermaid") return "mermaid";
    if (ext === ".svg") return "svg";
    if (ext === ".html" || ext === ".htm") return "html";
  }

  const trimmed = content.replace(/^\uFEFF/, "").trim();
  const withoutXmlOrComments = trimmed
    .replace(/^(<\?xml[\s\S]*?\?>\s*)+/i, "")
    .replace(/^(<!--[\s\S]*?-->\s*)+/g, "")
    .trim();

  if (/^<svg[\s>]/i.test(withoutXmlOrComments)) return "svg";
  if (/^(<!doctype\b|<html[\s>]|<style[\s>]|<div[\s>]|<body[\s>])/i.test(withoutXmlOrComments)) {
    return "html";
  }

  // Strip optional YAML frontmatter and leading %% directives/comments for Mermaid detection
  let mermaidProbe = trimmed;
  if (/^---\r?\n[\s\S]*?\r?\n---\r?\n/.test(mermaidProbe)) {
    mermaidProbe = mermaidProbe.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  }
  const lines = mermaidProbe.split(/\r?\n/);
  let firstCodeLine = "";
  for (const line of lines) {
    const l = line.trim();
    if (!l || l.startsWith("%%")) continue;
    firstCodeLine = l;
    break;
  }
  for (const header of MERMAID_HEADERS) {
    const re = new RegExp(`^${header.replace(/-/g, "\\-")}(?:\\s|$|:)`, "i");
    if (re.test(firstCodeLine)) return "mermaid";
  }

  return "html";
}

function isFullHtmlDocument(content) {
  const cleaned = content
    .replace(/^\uFEFF/, "")
    .replace(/^(\s*<!--[\s\S]*?-->\s*)+/, "")
    .trim();
  return /^(<!doctype\s+html\b|<html[\s>])/i.test(cleaned);
}

async function readInput(inputArg) {
  if (inputArg && inputArg !== "-") {
    return fs.readFileSync(inputArg, "utf8");
  }
  if (inputArg === "-" || !process.stdin.isTTY) {
    const chunks = [];
    for await (const chunk of process.stdin) {
      chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString("utf8");
  }
  throw new Error("No input provided. Pass an input file path or pipe content on stdin.");
}

function inspectRexWindow() {
  if (!process.env.REX_BLOCK) return null;
  try {
    const out = execFileSync("rex", ["window", "inspect", "--json"], {
      encoding: "utf8",
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 10_000,
    });
    return JSON.parse(out);
  } catch {
    return null;
  }
}

function findViewerBlock(windowInfo) {
  if (!windowInfo) return null;
  const blocks = [];
  if (Array.isArray(windowInfo.layers)) {
    for (const layer of windowInfo.layers) {
      if (Array.isArray(layer?.blocks)) blocks.push(...layer.blocks);
    }
  }
  if (Array.isArray(windowInfo.blocks)) {
    blocks.push(...windowInfo.blocks);
  }
  const viewer = blocks.find((b) => b?.flavor === "com.superlogical.viewer.file");
  return viewer ? viewer.block_id || viewer.id || null : null;
}

function getDeckContext(windowInfo) {
  const rawWindowId = windowInfo?.window_id || null;
  const windowSlug = rawWindowId ? sanitizeSlug(rawWindowId, "default") : "default";
  const deckDir = path.join(DECK_ROOT, windowSlug);
  const metaPath = path.join(deckDir, "deck.json");
  return { windowId: rawWindowId, windowSlug, deckDir, metaPath };
}

function loadDeck(deckCtx) {
  try {
    const data = JSON.parse(fs.readFileSync(deckCtx.metaPath, "utf8"));
    const slides = Array.isArray(data.slides)
      ? data.slides.filter((s) => s && typeof s.path === "string" && fs.existsSync(s.path))
      : [];
    return { windowId: deckCtx.windowId || data.windowId || null, slides };
  } catch {
    return { windowId: deckCtx.windowId || null, slides: [] };
  }
}

function saveDeck(deckCtx, deck) {
  fs.mkdirSync(deckCtx.deckDir, { recursive: true });
  const tmpPath = `${deckCtx.metaPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(deck, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, deckCtx.metaPath);
}

function clearDeck(deckCtx) {
  let removed = 0;
  if (fs.existsSync(deckCtx.deckDir)) {
    for (const entry of fs.readdirSync(deckCtx.deckDir)) {
      const full = path.join(deckCtx.deckDir, entry);
      if (entry.endsWith(".png") || entry === "deck.json" || entry.endsWith(".tmp")) {
        try {
          fs.unlinkSync(full);
          removed++;
        } catch {
          // Ignore races
        }
      }
    }
  }
  return { cleared: true, deckDir: deckCtx.deckDir, windowId: deckCtx.windowId, removed };
}

function isExecutableFile(filePath) {
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile()) return false;
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function listDirsDescending(parentDir, prefix) {
  try {
    return fs
      .readdirSync(parentDir, { withFileTypes: true })
      .filter((d) => d.isDirectory() && (!prefix || d.name.startsWith(prefix)))
      .map((d) => d.name)
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));
  } catch {
    return [];
  }
}

function findChromeExecutable() {
  if (process.env.CHROME_PATH && isExecutableFile(process.env.CHROME_PATH)) {
    return process.env.CHROME_PATH;
  }

  const home = os.homedir();
  const playwrightRoots = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    path.join(home, ".cache", "ms-playwright"),
    path.join(home, "Library", "Caches", "ms-playwright"),
  ].filter(Boolean);

  // Prefer full chromium-* over chromium_headless_shell-*
  const fullChromiumRelPaths = [
    "chrome-linux64/chrome",
    "chrome-linux/chrome",
    "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac-x64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
    "chrome-mac/Chromium.app/Contents/MacOS/Chromium",
  ];
  for (const root of playwrightRoots) {
    for (const dir of listDirsDescending(root, "chromium-")) {
      for (const rel of fullChromiumRelPaths) {
        const candidate = path.join(root, dir, rel);
        if (isExecutableFile(candidate)) return candidate;
      }
    }
  }

  // Puppeteer cache
  const puppeteerRoot = path.join(home, ".cache", "puppeteer", "chrome");
  for (const dir of listDirsDescending(puppeteerRoot)) {
    for (const rel of fullChromiumRelPaths) {
      const candidate = path.join(puppeteerRoot, dir, rel);
      if (isExecutableFile(candidate)) return candidate;
    }
  }

  // System browsers (macOS & Linux)
  const systemCandidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/snap/bin/chromium",
  ];
  for (const candidate of systemCandidates) {
    if (isExecutableFile(candidate)) return candidate;
  }

  // Fallback to Playwright headless shell if no full browser is available
  const headlessShellRelPaths = [
    "chrome-headless-shell-linux64/chrome-headless-shell",
    "chrome-headless-shell-linux/chrome-headless-shell",
    "chrome-linux/headless_shell",
    "chrome-mac-arm64/chrome-headless-shell",
    "chrome-mac-x64/chrome-headless-shell",
  ];
  for (const root of playwrightRoots) {
    for (const dir of listDirsDescending(root, "chromium_headless_shell-")) {
      for (const rel of headlessShellRelPaths) {
        const candidate = path.join(root, dir, rel);
        if (isExecutableFile(candidate)) return candidate;
      }
    }
  }

  throw new Error(
    "Could not find a Chrome/Chromium executable. Set CHROME_PATH or install Chromium (e.g. `npx playwright install chromium`).",
  );
}

async function ensureMermaidJs() {
  try {
    const st = fs.statSync(MERMAID_CACHE_PATH);
    if (st.isFile() && st.size > 50_000) {
      return fs.readFileSync(MERMAID_CACHE_PATH, "utf8");
    }
  } catch {
    // Not cached yet
  }

  fs.mkdirSync(path.dirname(MERMAID_CACHE_PATH), { recursive: true });
  const errors = [];
  for (const url of MERMAID_URLS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30_000);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const text = await res.text();
      if (text.length < 50_000) {
        throw new Error(`Unexpectedly small Mermaid bundle (${text.length} bytes)`);
      }
      const tmpPath = `${MERMAID_CACHE_PATH}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmpPath, text, "utf8");
      fs.renameSync(tmpPath, MERMAID_CACHE_PATH);
      return text;
    } catch (err) {
      errors.push(`${url}: ${err.message}`);
    }
  }
  throw new Error(`Failed to download mermaid.min.js:\n  ${errors.join("\n  ")}`);
}

function buildBaseStyles(palette, { width, padding }) {
  return `
    :root {
      --bg: ${palette.bg};
      --surface: ${palette.surface};
      --surface-alt: ${palette.surfaceAlt};
      --border: ${palette.border};
      --text: ${palette.text};
      --muted: ${palette.muted};
      --accent: ${palette.accent};
      --green: ${palette.green};
      --amber: ${palette.amber};
      --red: ${palette.red};
      --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, Helvetica, Arial, sans-serif;
      --font-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--bg);
      color: var(--text);
      font-family: var(--font-sans);
      font-size: 14px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
    }
    #show-me-root {
      display: inline-block;
      min-width: 360px;
      max-width: ${width}px;
      padding: ${padding}px;
      background: var(--bg);
      color: var(--text);
    }
    .show-me-title {
      font-size: 15px;
      font-weight: 600;
      letter-spacing: -0.01em;
      color: var(--text);
      margin: 0 0 16px 0;
      padding-bottom: 10px;
      border-bottom: 1px solid var(--border);
    }
    code, pre {
      font-family: var(--font-mono);
    }
  `;
}

function buildMermaidThemeVariables(palette) {
  return {
    darkMode: palette.darkMode,
    background: palette.bg,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", Roboto, Helvetica, Arial, sans-serif',
    fontSize: "14px",
    primaryColor: palette.surface,
    primaryTextColor: palette.text,
    primaryBorderColor: palette.accent,
    secondaryColor: palette.surfaceAlt,
    secondaryTextColor: palette.text,
    secondaryBorderColor: palette.border,
    tertiaryColor: palette.cluster,
    tertiaryTextColor: palette.text,
    tertiaryBorderColor: palette.border,
    lineColor: palette.muted,
    textColor: palette.text,
    mainBkg: palette.surface,
    nodeBorder: palette.accent,
    clusterBkg: palette.cluster,
    clusterBorder: palette.border,
    titleColor: palette.text,
    edgeLabelBackground: palette.bg,
    actorBkg: palette.surface,
    actorBorder: palette.accent,
    actorTextColor: palette.text,
    actorLineColor: palette.border,
    signalColor: palette.text,
    signalTextColor: palette.text,
    labelBoxBkgColor: palette.surface,
    labelBoxBorderColor: palette.border,
    labelTextColor: palette.text,
    loopTextColor: palette.muted,
    noteBkgColor: palette.surfaceAlt,
    noteBorderColor: palette.amber,
    noteTextColor: palette.text,
    activationBkgColor: palette.surfaceAlt,
    activationBorderColor: palette.accent,
    sequenceNumberColor: palette.bg,
    pie1: palette.accent,
    pie2: palette.green,
    pie3: palette.amber,
    pie4: palette.red,
    pieStrokeColor: palette.bg,
    pieTitleTextColor: palette.text,
    pieLegendTextColor: palette.text,
    git0: palette.accent,
    git1: palette.green,
    git2: palette.amber,
    git3: palette.red,
    gitBranchLabel0: palette.text,
    gitBranchLabel1: palette.text,
    gitBranchLabel2: palette.text,
    gitBranchLabel3: palette.text,
  };
}

async function buildHtmlDocument(format, content, opts) {
  const palette = PALETTES[opts.theme];
  const innerMaxWidth = Math.max(200, opts.width - opts.padding * 2);

  if (format === "html") {
    if (isFullHtmlDocument(content)) {
      return { html: content, wrapped: false };
    }
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>${buildBaseStyles(palette, opts)}</style>
</head>
<body>
<div id="show-me-root">${content}</div>
</body>
</html>`;
    return { html, wrapped: true };
  }

  if (format === "svg") {
    const titleHtml = opts.title ? `<div class="show-me-title">${escapeHtml(opts.title)}</div>` : "";
    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
${buildBaseStyles(palette, opts)}
#svg-host {
  display: inline-block;
  line-height: 0;
}
#svg-host > svg {
  display: block;
  max-width: ${innerMaxWidth}px;
  height: auto;
}
</style>
</head>
<body>
<div id="show-me-root">
  ${titleHtml}
  <div id="svg-host">${content}</div>
</div>
<script>
window.__SHOW_ME_READY__ = (async () => {
  const svg = document.querySelector('#svg-host svg');
  if (!svg) return { ok: false, error: 'Input did not contain a valid <svg> element.' };
  const maxW = ${innerMaxWidth};
  const vbAttr = svg.getAttribute('viewBox');
  let vbW = 0;
  let vbH = 0;
  if (vbAttr) {
    const parts = vbAttr.trim().split(/[\\s,]+/).map(Number);
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      vbW = parts[2];
      vbH = parts[3];
    }
  }
  const wAttr = svg.getAttribute('width');
  const hAttr = svg.getAttribute('height');
  const hasExplicitPxWidth = wAttr && !wAttr.includes('%') && parseFloat(wAttr) > 0;
  if (!vbW && !hasExplicitPxWidth) {
    try {
      const box = svg.getBBox();
      if (box.width > 0 && box.height > 0) {
        const pad = 4;
        svg.setAttribute('viewBox', (box.x - pad) + ' ' + (box.y - pad) + ' ' + (box.width + pad * 2) + ' ' + (box.height + pad * 2));
        vbW = box.width + pad * 2;
        vbH = box.height + pad * 2;
      }
    } catch {}
  }
  if (!hasExplicitPxWidth && vbW > 0) {
    const targetW = Math.min(Math.ceil(vbW), maxW);
    svg.style.width = targetW + 'px';
    if (!hAttr || hAttr.includes('%')) {
      svg.style.height = (vbH > 0 ? Math.ceil((targetW * vbH) / vbW) + 'px' : 'auto');
    }
  } else if (hasExplicitPxWidth && parseFloat(wAttr) > maxW) {
    svg.style.width = maxW + 'px';
    svg.style.height = 'auto';
  }
  return { ok: true };
})();
</script>
</body>
</html>`;
    return { html, wrapped: true };
  }

  // format === "mermaid"
  const mermaidJs = (await ensureMermaidJs()).replace(/<\/(script)/gi, "<\\/$1");
  const titleHtml = opts.title ? `<div class="show-me-title">${escapeHtml(opts.title)}</div>` : "";
  const themeVarsJson = JSON.stringify(buildMermaidThemeVariables(palette));
  const sourceJson = JSON.stringify(content);

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<style>
${buildBaseStyles(palette, opts)}
#mermaid-host {
  display: inline-block;
  line-height: 0;
}
#mermaid-host svg {
  display: block;
  max-width: ${innerMaxWidth}px;
  height: auto;
}
</style>
</head>
<body>
<div id="show-me-root">
  ${titleHtml}
  <div id="mermaid-host"></div>
</div>
<script>${mermaidJs}</script>
<script>
window.__SHOW_ME_READY__ = (async () => {
  try {
    if (typeof mermaid === 'undefined') {
      return { ok: false, error: 'Mermaid library failed to load.' };
    }
    mermaid.initialize({
      startOnLoad: false,
      theme: 'base',
      securityLevel: 'loose',
      flowchart: { htmlLabels: true, curve: 'basis' },
      themeVariables: ${themeVarsJson}
    });
    const src = ${sourceJson};
    const { svg, bindFunctions } = await mermaid.render('diagram', src);
    const host = document.getElementById('mermaid-host');
    host.innerHTML = svg;
    if (typeof bindFunctions === 'function') bindFunctions(host);
    const svgEl = host.querySelector('svg');
    if (!svgEl) {
      return { ok: false, error: 'Mermaid rendered no <svg> output.' };
    }
    const maxW = ${innerMaxWidth};
    const vbAttr = svgEl.getAttribute('viewBox');
    let vbW = 0;
    let vbH = 0;
    if (vbAttr) {
      const parts = vbAttr.trim().split(/[\\s,]+/).map(Number);
      if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
        vbW = parts[2];
        vbH = parts[3];
      }
    }
    if (vbW > 0) {
      const targetW = Math.min(Math.ceil(vbW), maxW);
      svgEl.style.width = targetW + 'px';
      svgEl.style.maxWidth = maxW + 'px';
      svgEl.style.height = vbH > 0 ? Math.ceil((targetW * vbH) / vbW) + 'px' : 'auto';
    } else {
      svgEl.style.maxWidth = maxW + 'px';
      svgEl.style.height = 'auto';
    }
    return { ok: true };
  } catch (err) {
    const msg = (err && (err.str || err.message)) ? (err.str || err.message) : String(err);
    return { ok: false, error: msg };
  }
})();
</script>
</body>
</html>`;
  return { html, wrapped: true };
}

class CdpClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.ws = null;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect(timeoutMs = 10_000) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl);
      this.ws = ws;
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {}
        reject(new Error(`Timed out connecting to CDP WebSocket (${this.wsUrl})`));
      }, timeoutMs);

      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve();
      });
      ws.addEventListener("error", (ev) => {
        clearTimeout(timer);
        reject(new Error(`CDP WebSocket error: ${ev.message || "connection failed"}`));
      });
      ws.addEventListener("message", (ev) => {
        let msg;
        try {
          msg = JSON.parse(String(ev.data));
        } catch {
          return;
        }
        if (msg.id !== undefined) {
          const entry = this.pending.get(msg.id);
          if (entry) {
            this.pending.delete(msg.id);
            clearTimeout(entry.timer);
            if (msg.error) {
              entry.reject(new Error(`CDP ${entry.method}: ${msg.error.message || JSON.stringify(msg.error)}`));
            } else {
              entry.resolve(msg.result || {});
            }
          }
        } else if (msg.method) {
          const set = this.listeners.get(msg.method);
          if (set) {
            for (const fn of [...set]) fn(msg.params || {});
          }
        }
      });
      ws.addEventListener("close", () => {
        for (const [, entry] of this.pending) {
          clearTimeout(entry.timer);
          entry.reject(new Error("CDP WebSocket closed unexpectedly"));
        }
        this.pending.clear();
      });
    });
  }

  send(method, params = {}, timeoutMs = 30_000) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP timeout waiting for ${method}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  once(method, timeoutMs = 15_000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`CDP timeout waiting for event ${method}`));
      }, timeoutMs);
      const handler = (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      };
      const off = () => {
        const set = this.listeners.get(method);
        if (set) {
          set.delete(handler);
          if (set.size === 0) this.listeners.delete(method);
        }
      };
      if (!this.listeners.has(method)) this.listeners.set(method, new Set());
      this.listeners.get(method).add(handler);
    });
  }

  close() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {}
    }
  }
}

async function launchChrome(chromePath, userDataDir) {
  const args = [
    "--headless=new",
    "--remote-debugging-port=0",
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-gpu",
    "--hide-scrollbars",
    "--mute-audio",
    "--disable-dev-shm-usage",
  ];
  if (process.platform === "linux") {
    args.push("--no-sandbox");
  }
  args.push("about:blank");

  const proc = spawn(chromePath, args, {
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderrBuf = "";
  const wsBrowserUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint.\nStderr:\n${stderrBuf}`));
    }, 15_000);

    const onData = (chunk) => {
      stderrBuf += chunk.toString("utf8");
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (match) {
        clearTimeout(timer);
        proc.stderr.off("data", onData);
        resolve(match[1]);
      }
    };

    proc.stderr.on("data", onData);
    proc.once("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`Failed to launch Chrome (${chromePath}): ${err.message}`));
    });
    proc.once("exit", (code, signal) => {
      clearTimeout(timer);
      const hint = /error while loading shared libraries/i.test(stderrBuf)
        ? "\nHint: Missing system libraries for Chromium. On Linux, run `npx playwright install-deps chromium`."
        : "";
      reject(
        new Error(
          `Chrome exited before DevTools became ready (code=${code}, signal=${signal}).\nStderr:\n${stderrBuf}${hint}`,
        ),
      );
    });
  });

  const portMatch = wsBrowserUrl.match(/ws:\/\/[^:]+:(\d+)\//);
  if (!portMatch) {
    throw new Error(`Could not parse debugging port from ${wsBrowserUrl}`);
  }
  const port = portMatch[1];

  let pageWsUrl = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const targets = await res.json();
        const page = targets.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
        if (page) {
          pageWsUrl = page.webSocketDebuggerUrl;
          break;
        }
      }
    } catch {
      // Retry briefly while Chrome initializes its first page target
    }
    await new Promise((r) => setTimeout(r, 50));
  }

  if (!pageWsUrl) {
    const res = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
    if (res.ok) {
      const target = await res.json();
      pageWsUrl = target.webSocketDebuggerUrl;
    }
  }

  if (!pageWsUrl) {
    throw new Error("Could not find or create a Chrome page target.");
  }

  return { proc, pageWsUrl };
}

async function renderToPng(html, { wrapped, width, scale, padding }) {
  const chromePath = findChromeExecutable();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "show-me-chrome-"));
  const htmlPath = path.join(tmpDir, "index.html");
  fs.writeFileSync(htmlPath, html, "utf8");

  let proc = null;
  let cdp = null;

  try {
    const launched = await launchChrome(chromePath, tmpDir);
    proc = launched.proc;
    cdp = new CdpClient(launched.pageWsUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");

    let vpWidth = Math.max(width + padding * 2, 1200);
    let vpHeight = 2400;

    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: vpWidth,
      height: vpHeight,
      deviceScaleFactor: scale,
      mobile: false,
    });

    const loaded = cdp.once("Page.loadEventFired", 30_000);
    await cdp.send("Page.navigate", { url: pathToFileURL(htmlPath).href });
    await loaded;

    // Wait for optional Mermaid/SVG ready promise, fonts, images, and animation frames
    const readyEval = await cdp.send("Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: `(async () => {
        if (window.__SHOW_ME_READY__) {
          const res = await window.__SHOW_ME_READY__;
          if (res && res.ok === false) return res;
        }
        if (document.fonts && document.fonts.ready) {
          await document.fonts.ready;
        }
        const imgs = Array.from(document.images || []);
        await Promise.all(imgs.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((r) => {
            img.addEventListener('load', r, { once: true });
            img.addEventListener('error', r, { once: true });
          });
        }));
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        return { ok: true };
      })()`,
    });

    if (readyEval.exceptionDetails) {
      const desc =
        readyEval.exceptionDetails.exception?.description ||
        readyEval.exceptionDetails.text ||
        "Page evaluation failed";
      throw new Error(desc);
    }
    const readyValue = readyEval.result?.value;
    if (readyValue && readyValue.ok === false) {
      throw new Error(readyValue.error || "Visual rendering failed.");
    }

    const measure = async () => {
      const evalRes = await cdp.send("Runtime.evaluate", {
        returnByValue: true,
        expression: `(() => {
          const wrapped = ${JSON.stringify(wrapped)};
          const root = wrapped ? document.getElementById('show-me-root') : null;
          if (root) {
            const r = root.getBoundingClientRect();
            return {
              x: Math.max(0, Math.floor(r.left)),
              y: Math.max(0, Math.floor(r.top)),
              width: Math.max(1, Math.ceil(r.width)),
              height: Math.max(1, Math.ceil(r.height)),
            };
          }
          // Full HTML document: measure visible body content cleanly
          const body = document.body;
          const docEl = document.documentElement;
          const bodyStyle = getComputedStyle(body);
          const padRight = parseFloat(bodyStyle.paddingRight) || 0;
          const padBottom = parseFloat(bodyStyle.paddingBottom) || 0;
          let minX = Infinity, minY = Infinity, maxX = 0, maxY = 0;
          const children = Array.from(body.children);
          for (const el of children) {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) continue;
            minX = Math.min(minX, r.left);
            minY = Math.min(minY, r.top);
            maxX = Math.max(maxX, r.right);
            maxY = Math.max(maxY, r.bottom);
          }
          if (!Number.isFinite(minX) || maxX <= 0 || maxY <= 0) {
            return {
              x: 0,
              y: 0,
              width: Math.max(1, Math.ceil(docEl.scrollWidth)),
              height: Math.max(1, Math.ceil(docEl.scrollHeight)),
            };
          }
          const leftMargin = Math.max(0, Math.floor(minX));
          const topMargin = Math.max(0, Math.floor(minY));
          // Keep balanced right/bottom breathing room if content was centered or body-padded
          const extraRight = padRight > 0 ? padRight : (leftMargin > 0 && leftMargin <= 64 ? leftMargin : 0);
          const extraBottom = padBottom > 0 ? padBottom : (topMargin > 0 && topMargin <= 64 ? topMargin : 0);
          const clipW = Math.max(Math.ceil(maxX + extraRight), Math.ceil(body.scrollWidth > window.innerWidth ? body.scrollWidth : 0));
          const clipH = Math.max(Math.ceil(maxY + extraBottom), Math.ceil(body.scrollHeight));
          return {
            x: 0,
            y: 0,
            width: Math.max(1, clipW),
            height: Math.max(1, clipH),
          };
        })()`,
      });
      if (evalRes.exceptionDetails) {
        throw new Error(evalRes.exceptionDetails.text || "Failed to measure content bounds");
      }
      return evalRes.result.value;
    };

    let clip = await measure();
    const neededW = Math.ceil(clip.x + clip.width);
    const neededH = Math.ceil(clip.y + clip.height);
    if (neededW > vpWidth || neededH > vpHeight) {
      vpWidth = Math.max(vpWidth, neededW);
      vpHeight = Math.max(vpHeight, neededH);
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vpWidth,
        height: vpHeight,
        deviceScaleFactor: scale,
        mobile: false,
      });
      await cdp.send("Runtime.evaluate", {
        awaitPromise: true,
        expression: `new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))`,
      });
      clip = await measure();
    }

    const shot = await cdp.send("Page.captureScreenshot", {
      format: "png",
      clip: {
        x: clip.x,
        y: clip.y,
        width: clip.width,
        height: clip.height,
        scale: 1,
      },
      captureBeyondViewport: true,
    });

    const pngBuffer = Buffer.from(shot.data, "base64");
    const pixelWidth = pngBuffer.length >= 24 ? pngBuffer.readUInt32BE(16) : Math.round(clip.width * scale);
    const pixelHeight = pngBuffer.length >= 24 ? pngBuffer.readUInt32BE(20) : Math.round(clip.height * scale);
    return { pngBuffer, pixelWidth, pixelHeight };
  } finally {
    if (cdp) cdp.close();
    if (proc && proc.exitCode === null) {
      try {
        proc.kill("SIGTERM");
      } catch {}
      await new Promise((r) => {
        const t = setTimeout(() => {
          try {
            proc.kill("SIGKILL");
          } catch {}
          r();
        }, 1500);
        proc.once("exit", () => {
          clearTimeout(t);
          r();
        });
      });
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {}
  }
}

function buildViewerItems(slides) {
  return slides
    .filter((s) => fs.existsSync(s.path))
    .map((s) => ({
      kind: "file",
      name: path.basename(s.path),
      mime: "image/png",
      path: s.path,
      size: fs.statSync(s.path).size,
    }));
}

function parseBlockId(stdout) {
  const trimmed = stdout.trim();
  if (!trimmed) return null;
  try {
    const parsed = JSON.parse(trimmed);
    return parsed.block_id || parsed.id || parsed.block?.block_id || parsed.block?.id || null;
  } catch {
    return trimmed.split(/\s+/)[0] || null;
  }
}

function showInRexViewer(windowInfo, slidesToShow, activeIndex) {
  const items = buildViewerItems(slidesToShow);
  if (items.length === 0) return null;
  const safeIndex = Math.max(0, Math.min(activeIndex, items.length - 1));
  const openPayload = JSON.stringify({ items, index: safeIndex });

  const existingViewerId = findViewerBlock(windowInfo);
  if (existingViewerId) {
    try {
      const out = execFileSync("rex", ["block", "call", "-b", existingViewerId, "open", openPayload], {
        encoding: "utf8",
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        timeout: 10_000,
      });
      const res = out.trim() ? JSON.parse(out) : {};
      if (!res.declined) {
        return {
          action: "updated",
          block_id: existingViewerId,
          index: safeIndex,
          count: items.length,
        };
      }
    } catch {
      // Fall through to creating a fresh viewer pane if the old one vanished or failed
    }
  }

  const baseArgs = [
    "block",
    "new",
    "--split=right",
    "--ratio=50",
    "-b",
    process.env.REX_BLOCK,
    "--focus=false",
    "--label",
    "preview",
    "--json",
    "com.superlogical.viewer.file",
  ];

  if (items.length === 1) {
    const out = execFileSync("rex", [...baseArgs, JSON.stringify({ path: items[0].path })], {
      encoding: "utf8",
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      timeout: 10_000,
    });
    return {
      action: "created",
      block_id: parseBlockId(out),
      index: 0,
      count: 1,
    };
  }

  const createOut = execFileSync("rex", baseArgs, {
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 10_000,
  });
  const newBlockId = parseBlockId(createOut);
  if (!newBlockId) {
    throw new Error(`Failed to parse new Rex viewer block ID from: ${createOut.trim()}`);
  }
  execFileSync("rex", ["block", "call", "-b", newBlockId, "open", openPayload], {
    encoding: "utf8",
    env: process.env,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 10_000,
  });
  return {
    action: "created",
    block_id: newBlockId,
    index: safeIndex,
    count: items.length,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  if (opts.help) {
    process.stdout.write(USAGE);
    return;
  }

  const windowInfo = inspectRexWindow();
  const deckCtx = getDeckContext(windowInfo);

  if (opts.list) {
    const deck = loadDeck(deckCtx);
    process.stdout.write(
      `${JSON.stringify({ deckDir: deckCtx.deckDir, windowId: deckCtx.windowId, slides: deck.slides }, null, 2)}\n`,
    );
    return;
  }

  if (opts.clear) {
    const result = clearDeck(deckCtx);
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }

  const content = await readInput(opts.input);
  if (!content.trim()) {
    throw new Error("Input content is empty.");
  }

  const format = detectFormat(content, opts.input, opts.format);

  // Determine slide ID
  let defaultIdSource = opts.title;
  if (!defaultIdSource && opts.input && opts.input !== "-") {
    defaultIdSource = path.basename(opts.input, path.extname(opts.input));
  }
  if (!defaultIdSource) {
    defaultIdSource = `visual-${Date.now()}`;
  }
  const slideId = sanitizeSlug(opts.id || defaultIdSource, `visual-${Date.now()}`);

  const { html, wrapped } = await buildHtmlDocument(format, content, opts);
  const { pngBuffer, pixelWidth, pixelHeight } = await renderToPng(html, {
    wrapped,
    width: opts.width,
    scale: opts.scale,
    padding: opts.padding,
  });

  let outPath;
  let slideCount = 1;
  let deck = null;
  let activeSlideIndex = 0;

  const trackInDeck = !opts.out || (!opts.noShow && Boolean(process.env.REX_BLOCK));

  if (trackInDeck) {
    deck = loadDeck(deckCtx);
    const existingIdx = deck.slides.findIndex((s) => s.id === slideId);
    const existing = existingIdx >= 0 ? deck.slides[existingIdx] : null;
    const nextVersion = existing ? (existing.version || 1) + 1 : 1;

    if (opts.out) {
      outPath = path.resolve(opts.out);
    } else {
      fs.mkdirSync(deckCtx.deckDir, { recursive: true });
      outPath = path.join(deckCtx.deckDir, `${slideId}.v${nextVersion}.png`);
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pngBuffer);

    const newSlide = {
      id: slideId,
      version: nextVersion,
      path: outPath,
      title: opts.title || null,
      format,
      theme: opts.theme,
      width: pixelWidth,
      height: pixelHeight,
      updatedAt: new Date().toISOString(),
    };

    if (existingIdx >= 0) {
      const oldPath = existing.path;
      deck.slides[existingIdx] = newSlide;
      activeSlideIndex = existingIdx;
      // Clean up replaced version file if it lives inside our deck directory
      if (oldPath && oldPath !== outPath && path.dirname(path.resolve(oldPath)) === path.resolve(deckCtx.deckDir)) {
        try {
          fs.unlinkSync(oldPath);
        } catch {}
      }
    } else {
      deck.slides.push(newSlide);
      activeSlideIndex = deck.slides.length - 1;
    }

    saveDeck(deckCtx, deck);
    slideCount = deck.slides.length;
  } else {
    outPath = path.resolve(opts.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, pngBuffer);
  }

  let viewer = null;
  if (process.env.REX_BLOCK && !opts.noShow) {
    try {
      const slidesToShow = opts.single || !deck ? [{ path: outPath }] : deck.slides;
      const idx = opts.single || !deck ? 0 : activeSlideIndex;
      viewer = showInRexViewer(windowInfo, slidesToShow, idx);
    } catch (err) {
      process.stderr.write(`Warning: failed to update Rex viewer pane: ${err.message}\n`);
      viewer = { action: "error", error: err.message };
    }
  }

  process.stdout.write(
    `${JSON.stringify({
      path: outPath,
      width: pixelWidth,
      height: pixelHeight,
      id: slideId,
      format,
      theme: opts.theme,
      slides: slideCount,
      viewer,
    })}\n`,
  );
}

main().catch((err) => {
  process.stderr.write(`Error: ${err?.message || String(err)}\n`);
  process.exit(1);
});
