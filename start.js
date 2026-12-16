/* Loads the pieces CHEMTECH needs, then starts it. */
const CDN = "https://cdn.jsdelivr.net/";
const PYTHON = CDN + "pyodide/v0.29.3/full/", CHEMISTRY = CDN + "npm/@rdkit/rdkit@2026.9.3/dist/";
const QT = window.QT, $ = (id) => document.getElementById(id);
let done = 0;

function step(words, part) { done = Math.max(done, part); $("step").textContent = words; $("part").style.width = done + "%"; }
// The bar creeps on during a long download, so it's clear that something is happening.
const creep = setInterval(() => { if (done < 92) { done += (94 - done) * .018; $("part").style.width = done + "%"; } }, 400);
const slow = setTimeout(() => { $("why").textContent = "The first visit downloads about 10 MB, which can take up to a minute. After that it opens in seconds."; }, 3500);

function script(src) {
  return new Promise((yes, no) => {
    const s = document.createElement("script");
    s.src = src; s.crossOrigin = "anonymous"; s.onload = yes; s.onerror = () => no(new Error("Couldn't load " + src));
    document.head.appendChild(s);
  });
}

// Only one tab at a time keeps things between visits, so two can't overwrite each other.
function alone() {
  if (!navigator.locks) return Promise.resolve(true);
  return new Promise((say) => {
    const give = setTimeout(() => { stop.abort(); }, 1500), stop = new AbortController();
    navigator.locks.request("chemtech", { signal: stop.signal }, () => { clearTimeout(give); say(true); return new Promise(() => {}); }).catch(() => say(false));
  });
}

async function chemistry() {
  await script(CHEMISTRY + "RDKit_minimal.js");
  window.RDKit = await window.initRDKitModule({ locateFile: () => CHEMISTRY + "RDKit_minimal.wasm" });
}

async function start() {
  step("Loading the chemistry engine…", 8);
  const first = alone(), bundle = fetch("chemtech.zip").then((r) => { if (!r.ok) throw new Error("Couldn't load the app"); return r.arrayBuffer(); });
  const ready = chemistry().then(() => step("Loading the chemistry engine…", 45));
  const { loadPyodide } = await import(PYTHON + "pyodide.mjs");
  step("Loading the chemistry engine…", 18);
  const python = QT.python = await loadPyodide({ indexURL: PYTHON, packages: ["sqlite3"] });
  step("Almost there…", 62);
  python.unpackArchive(await bundle, "zip", { extractDir: "/app" });
  await ready;
  const fs = python.FS;
  fs.mkdirTree("/keep");
  if (await first) {
    try {
      fs.mount(fs.filesystems.IDBFS, {}, "/keep");
      await new Promise((yes) => fs.syncfs(true, (e) => { if (e) console.warn(e); yes(); }));
      let busy = false, again = false;
      QT.keep = function save() {
        if (busy) { again = true; return; }
        busy = true;
        fs.syncfs(false, (e) => { busy = false; if (e) console.warn(e); if (again) { again = false; save(); } });
      };
    } catch (e) { console.warn("Nothing can be kept in this browser", e); }
  }
  QT.keep = QT.keep || function () {};
  step("Opening the workspace…", 84);
  await new Promise((r) => setTimeout(r, 30));      // let the words appear first
  python.runPython("import sys\nsys.path[:0] = ['/app', '/app/shim']\nimport boot\nboot.start()");
  clearInterval(creep); clearTimeout(slow);
  step("Ready", 100);
  console.info("Ready in " + (performance.now() / 1000).toFixed(1) + " s");
  $("loading").classList.add("gone");
  setTimeout(() => $("loading").remove(), 500);
  // Only the Particle Lab needs this one.
  python.loadPackage("numpy", { messageCallback() {} }).then(() => { python.runPython("import numpy"); QT.numbers = true; });
}

start().catch((e) => {
  console.error(e);
  clearInterval(creep); clearTimeout(slow); $("why").textContent = "";
  $("loading").classList.add("stuck");
  $("step").textContent = navigator.onLine ? "CHEMTECH couldn't start. Load the page again, or try an up-to-date Chrome, Edge, Firefox or Safari."
    : "You're offline. Connect to the internet and load the page again.";
});
