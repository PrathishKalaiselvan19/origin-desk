/* Avonbrook pipeline web app - vanilla JS, no build step.
   Handles: file OR folder drops (recursive), chunked classification with
   progress, a batch rollup ("sorted into"), and full-folder rebuild. */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const esc2attr = (s) => esc(s).replace(/'/g, "%27");
const REVIEWER = "Demo User";   // fake profile for the demo; approvals are signed with this
let batch = [];        // current dropped-batch results
let activeGroup = null;
let statusFilter = "all";   // all | unreviewed | approved  (dropped files)
let collStatus = "all";     // same trio, for the collections section

const api = (p, o) => fetch(p, o).then(r => r.json());

/* ------------------------------------------------ folder-aware file collection */
function collectFromDataTransfer(dt) {
  const items = dt.items ? Array.from(dt.items) : [];
  const out = [];
  const seen = new Set();

  function walk(entry, prefix) {
    return new Promise(res => {
      if (!entry) return res();
      if (entry.isFile) {
        entry.file(f => {
          const rel = prefix + f.name;
          if (!seen.has(rel)) { seen.add(rel); f.relpath = rel; out.push(f); }
          res();
        }, () => res());
      } else if (entry.isDirectory) {
        const reader = entry.createReader();
        const all = [];
        const readNext = () => reader.readEntries(async ents => {
          if (!ents.length) {
            await Promise.all(all.map(e => walk(e, prefix + entry.name + "/")));
            res();
          } else { all.push(...ents); readNext(); }
        }, () => res());
        readNext();
      } else res();
    });
  }

  const entries = items.map(i => i.webkitGetAsEntry && i.webkitGetAsEntry()).filter(Boolean);
  return Promise.all(entries.map(e => walk(e, ""))).then(() => out);
}

const stripRoot = (p) => (p && p.includes("/")) ? p.split("/").slice(1).join("/") : (p || "");

async function expandZips(items, depth = 0) {
  /* Normalize to {payload, relpath}; unzip any .zip in the browser via vendored JSZip
     so the progress bar works per contained file. Nested zips up to depth 3.
     If a zip can't be read locally (corrupt/encrypted), we pass it through and let
     the server's zip branch report it. */
  const out = [];
  for (const it of items) {
    const payload = it.payload || it;
    const rel = (it.relpath || it.webkitRelativePath ? (it.relpath || stripRoot(it.webkitRelativePath)) : it.name);
    const name = String(rel || it.name || "file");
    if (name.toLowerCase().endsWith(".zip") && window.JSZip && depth < 3) {
      try {
        const zip = await JSZip.loadAsync(payload);
        const raw = [];
        zip.forEach((path, entry) => {
          if (entry.dir || path.includes("__MACOSX") || path.endsWith(".DS_Store")) return;
          raw.push(path);
        });
        const roots = new Set(raw.map(p => p.split("/")[0]));
        const doStrip = raw.length > 1 && roots.size === 1 && raw.every(p => p.includes("/"));
        const inner = [];
        for (const orig of raw) {
          const entry = zip.file(orig);
          if (!entry) continue;
          const p = doStrip ? orig.split("/").slice(1).join("/") : orig;
          inner.push({ payload: await entry.async("blob"), relpath: p });
        }
        out.push(...await expandZips(inner, depth + 1));
        continue;
      } catch (e) { /* fall through: let the server try and report */ }
    }
    out.push({ payload, relpath: name });
  }
  return out;
}

/* --------------------------------------------------- chunked classify + stage */
async function classifyBatch(items) {
  items = await expandZips(items);           // normalize + unzip any .zip in the browser
  const files = items.map(it => ({ payload: it.payload, relpath: it.relpath || it.name || "file" }));
  if (!files.length) {
    $("#results").innerHTML = `<div class="meta">nothing readable in that drop (folder drops work in Chrome, Edge and Safari; multi-select works everywhere)</div>`;
    return;
  }
  askDemoUser();
  const total = files.length;
  const CHUNK = 8;
  $("#progress").style.display = "block";
  for (let i = 0; i < files.length; i += CHUNK) {
    const group = files.slice(i, i + CHUNK);
    const fd = new FormData();
    for (const f of group) fd.append("files", f.payload, f.relpath);
    fd.append("stage", "1");
    let res;
    try {
      res = await api("/api/classify", { method: "POST", body: fd });
    } catch (e) {
      res = group.map(f => ({ name: f.relpath || f.name, error: String(e) }));
    }
    batch.push(...(Array.isArray(res) ? res : [{ name: "?", error: (res && res.error) || "bad response" }]));
    const done = Math.min(batch.length, total);
    $("#progress .fill").style.width = `${Math.min(100, Math.round(100 * done / total))}%`;
    $("#progress .lbl").textContent = `${done} / ${total} documents sorted…`;
    renderRollup(); renderResults();
  }
  $("#progress .lbl").textContent = `${batch.length} documents sorted — category summary below`;
  renderRollup();
  loadState();
}

function groupOf(r) {
  const c = r.category || "";
  const tags = r.tags || [];
  if (c.includes("PII")) return "PII — excluded (governance)";
  if (c.includes("noise")) return "Noise / personal — parked";
  if (c.includes("MTR")) return "Origin proof (mill certs)";
  if (c.includes("REFUSAL") || c.includes("certification of origin") ||
      c.includes("trade compliance") || c.includes("invoice") || c.includes("purchase order")) return "CUSMA evidence";
  if (c.includes("supplier certificate")) return "Supplier certificates — both tracks";
  if (c.includes("DPP")) return "EU Product Passport";
  if (c.includes("Track 3") || c.includes("quality")) return "ISO 9001 (Track 3)";
  if (c.includes("BOM")) return "Engineering BOM";
  if (c.includes("image") || c.includes("scan") || r.needs_ocr) return "Scans — OCR queue";
  if (r.duplicate_of || tags.includes("duplicate")) return "Duplicates";
  return "Context / other";
}
const GROUP_ORDER = ["CUSMA evidence", "Origin proof (mill certs)", "Supplier certificates — both tracks",
  "EU Product Passport", "ISO 9001 (Track 3)", "Engineering BOM", "Context / other",
  "Scans — OCR queue", "Duplicates", "Noise / personal — parked", "PII — excluded (governance)"];

function statusOf(r) {
  if (r.approved) return "approved";
  return "unreviewed";
}

function renderRollup() {
  const pool = batch.filter(r => statusFilter === "all" || statusOf(r) === statusFilter);
  const counts = {};
  pool.forEach(r => { const g = groupOf(r); counts[g] = (counts[g] || 0) + 1; });
  const approved = batch.filter(r => r.approved).length;
  const tabs = [
    `<button class="ftab ${activeGroup === null ? "active" : ""}" type="button" onclick="setGroup(null)">All files <b>${pool.length}</b></button>`,
    ...GROUP_ORDER.filter(g => counts[g]).map(g =>
      `<button class="ftab ${activeGroup === g ? "active" : ""}" type="button" onclick="setGroup('${g.replace(/'/g, "\\'")}')">${esc(g)} <b>${counts[g]}</b></button>`),
  ].join("");
  $("#rollup").innerHTML = batch.length
    ? `<span class="meta">Categories:</span>${tabs}${approved ? `<span class="meta">· ${approved} approved</span>` : ""}`
    : `<span class="meta">Drop files above — when they land, filter them here by what they're for (CUSMA evidence, noise, scans, …).</span>`;
}

function setGroup(g) {
  activeGroup = g;
  renderRollup(); renderResults();
}

function resultCard(r, idx) {
  const chips = [
    `<span class="chip ${/PII|noise/i.test(r.category) ? (/PII/.test(r.category) ? "bad" : "noise") : "t2"}">${esc(r.category || "?")}</span>`,
    ...(r.tags || []).filter(t => !["pii", "noise"].includes(t)).map(t => `<span class="chip">${esc(t)}</span>`),
    r.duplicate_of ? `<span class="chip warn">duplicate of ${esc(r.duplicate_of[0])}</span>` : "",
    r.recognized_in_corpus ? `<span class="chip ok">recognized — already in corpus</span>` : "",
    r.needs_ocr ? `<span class="chip warn">needs OCR</span>` : "",
    r.ocr ? `<span class="chip ok">OCR'd</span>` : "",
  ].filter(Boolean).join("");
  const parts = (r.part_matches || []).map(p =>
    `• ${esc(p.part)}${p.used_in ? ` → ${esc(p.used_in)} (${esc(p.supplier)}, origin ${esc(p.origin)})` : ` — ${esc(p.note || "")}`
    }`).join("<br>");
  return `
    <div class="res">
      <div class="topline"><span class="name">${esc(r.name)}</span><span class="conf">${((r.size || 0) / 1024).toFixed(0)} KB · conf ${esc(r.confidence ?? "-")}</span></div>
      <div class="chips">${chips}</div>
      ${r.supplier_or_customer ? `<div class="meta">${esc(r.supplier_or_customer)}</div>` : ""}
      <div class="verdict">${esc(r.error || r.verdict)}</div>
      ${r.doc_numbers?.length ? `<div class="meta">doc numbers: ${esc(r.doc_numbers.join(", "))}</div>` : ""}
      ${parts ? `<div class="parts">${parts}</div>` : ""}
      <div class="snippet">${esc(r.snippet)}</div>
      <div class="foot"><label class="verify ${r.approved ? "verified" : ""}"><input type="checkbox" ${r.approved ? "checked" : ""} onchange="markReviewed(this,${idx},'drop-${esc(r.verify_key || r.md5 || r.name)}')"> ${r.approved ? "approved" : "mark reviewed"}</label></div>
    </div>`;
}

function renderResults() {
  const list = batch.map((r, i) => ({ r, i }))
    .filter(({ r }) => statusFilter === "all" || statusOf(r) === statusFilter)
    .filter(({ r }) => (activeGroup ? groupOf(r) === activeGroup : true));
  $("#results").innerHTML = list.map(({ r, i }) => (r.error && !r.category)
    ? `<div class="err">${esc(r.name)}: ${esc(r.error)}</div>` : resultCard(r, i)).join("") ||
    `<div class="meta">${batch.length ? "nothing matches this filter — try another category or click ‘All files’" : "drop something to see results"}</div>`;
}

async function markReviewed(el, i, key) {
  const r = batch[i];
  if (!r) return;
  r.approved = el.checked;
  try {
    await api("/api/verify", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, verified: el.checked, by: REVIEWER })
    });
  } catch (e) { /* approvals persist when the server responds; keep UI state anyway */ }
  renderRollup(); renderResults(); loadState();
}

/* --------------------------------------------------------------- full rebuild */
async function buildFolder() {
  $("#build").disabled = true;
  $("#buildmeta").textContent = "building… (triage + OCR of scans + full pipeline; a minute or two for a big folder)";
  const res = await api("/api/build", { method: "POST" });
  $("#build").disabled = false;
  const box = $("#buildout");
  box.style.display = "block";
  if (!res.ok) {
    $("#buildmeta").textContent = "build failed";
    box.innerHTML = `<span class="err">${esc(res.err || "unknown error")}</span>`;
    return;
  }
  $("#buildmeta").textContent = `built from ${res.files} documents`;
  const t = res.triage || {};
  box.innerHTML = `
    <div class="meta">triage: ${esc(t.files ?? res.files)} files · OCR'd ${esc(t.ocr_texts ?? 0)} scans · buckets ${esc(JSON.stringify(t.buckets || {}))}</div>
    <pre class="runout" style="display:block">${esc(res.log || "")}</pre>
    <div class="badges">
      <a class="btn" href="${res.links.index}" target="_blank">Open the built demo</a>
      <a class="btn" href="${res.links.passport}" target="_blank">Passport (built)</a>
      <a class="btn" href="${res.links.tracker}" target="_blank">CUSMA tracker (built)</a>
      <a class="btn ghost" href="/demo_ingest/pipeline_report.json" target="_blank">Pipeline report</a>
    </div>`;
  loadState();
}

/* ----------------------------------------------------- collections review UI */
async function loadState() {
  const s = await api("/api/state");
  const bits = [];
  for (const [k, v] of Object.entries(s.collections || {})) bits.push(`${k}: ${v}`);
  $("#stagedinfo").textContent = s.ingest
    ? `· dropped-folder workspace: ${s.ingest.staged_files} staged${s.ingest.built ? " · certifications built" : ""}` : "";
  $("#state-line").textContent =
    `Collections: ${bits.join(" · ")} — discrepancies: ${s.discrepancies} — human-approved: ${s.verified_count} — LLM: ${s.llm}`;
  $("#here").textContent = s.here || "";
  const sel = $("#kind");
  sel.innerHTML = Object.keys(s.collections || {}).sort()
    .map(k => `<option value="${esc(k)}">${esc(k)} (${s.collections[k]})</option>`).join("");
  if (sel.value) loadCollection();
}

async function loadCollection() {
  const kind = $("#kind").value;
  const f = $("#filter").value.trim().toLowerCase();
  const recs = await api(`/api/collection/${encodeURIComponent(kind)}`);
  const list = recs.filter(r => !f || JSON.stringify(r).toLowerCase().includes(f))
    .filter(r => collStatus === "all" || (collStatus === "approved" ? r.verified : !r.verified));
  $("#count").textContent = `${list.length} / ${recs.length} shown`;
  $("#records").innerHTML = list.slice(0, 200).map(r => {
    const keyFields = {
      invoice: `doc ${r.doc_no || "—"}`, purchase_order: `PO ${r.po_no || "—"}`,
      bom_line: `${r.input_pn} → ${r.parent}`, tracker_input: r.input_pn,
      cert: r.cert_type, email: r.subject || "", edi_doc: r.po_no,
      mill_cert: `heat ${r.heat_no}`, ap_entry: r.reference || "",
      dpp_draft_row: r.field_label, cost_row: r.part, sec232_row: r.part,
    }[r.kind] || "";
    return `
    <div class="rec">
      <div class="topline"><b>${esc(keyFields)}</b><span class="conf">conf ${esc(r.confidence)} · ${esc(r.extraction_method)}</span></div>
      <div class="src">${esc(r.source)}</div>
      <div class="foot">
        <label class="verify ${r.verified ? "verified" : ""}">
          <input type="checkbox" ${r.verified ? "checked" : ""} onchange="toggleVerify(this,'${esc2attr(r.verify_key)}')"> ${r.verified ? "verified" : "mark verified"}
        </label>
        <a class="src" href="/demo/evidence/${bucket(r.source)}/${esc2attr(r.source.split("#")[0])}" target="_blank">open source</a>
      </div>
    </div>`;
  }).join("") || `<div class="meta">no records match</div>`;
}

function bucket(src) {
  const p = String(src);
  if (p.startsWith("06_Quality") || p.startsWith("ty/")) return "02_TRACK3_QUALITY";
  if (p.startsWith("01_Company/") || p.startsWith("02_Sales/customer") || !p.includes("/")) return "04_CONTEXT_SUPPORT";
  return "01_CORE_TRACK2";
}

async function toggleVerify(el, key) {
  const verified = el.checked;
  const res = await api("/api/verify", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key, verified, by: REVIEWER })
  });
  if (res.ok) {
    el.parentElement.classList.toggle("verified", verified);
    el.parentElement.childNodes[el.parentElement.childNodes.length - 1].textContent = verified ? "verified" : "mark verified";
    loadState();
  }
}

async function rerun() {
  $("#rerun").disabled = true;
  $("#rerun").textContent = "rebuilding…";
  const res = await api("/api/rerun", { method: "POST" });
  $("#runout").style.display = "block";
  $("#runout").textContent = res.tail || (res.ok ? "done" : "failed");
  $("#rerun").disabled = false;
  $("#rerun").textContent = "Rebuild the showroom pages";
  loadState();
}

/* ------------------------------------------------------- demo-user profile UI */
function askDemoUser() { /* no-op placeholder: demo runs as Demo User, no popups */ }

$("#profilechip").addEventListener("click", e => {
  e.stopPropagation();
  $("#profilepop").classList.toggle("open");
});
document.addEventListener("click", e => {
  if (!e.target.closest("#profilewrap")) $("#profilepop").classList.remove("open");
});
$("#resetbtn").addEventListener("click", async e => {
  e.stopPropagation();
  await api("/api/reset", { method: "POST" });
  $("#profilepop").classList.remove("open");
  $("#state-line").textContent += " · approvals reset";
  loadCollection();
});

/* ------------------------------------------------------------------- wire-up */
const dz = $("#dropzone"), fi = $("#fileinput"), foli = $("#folderinput");
dz.addEventListener("click", () => fi.click());
dz.addEventListener("dragover", e => { e.preventDefault(); dz.classList.add("drag"); });
dz.addEventListener("dragleave", () => dz.classList.remove("drag"));
dz.addEventListener("drop", e => {
  e.preventDefault(); dz.classList.remove("drag");
  const plain = Array.from(e.dataTransfer.files || []);
  collectFromDataTransfer(e.dataTransfer).then(files => {
    classifyBatch(files.length ? files : plain);
  });
});
fi.addEventListener("change", () => classifyBatch(Array.from(fi.files)));
foli.addEventListener("change", () => {
  const items = Array.from(foli.files).map(f => ({
    payload: f,
    relpath: f.webkitRelativePath ? stripRoot(f.webkitRelativePath) : f.name
  }));
  classifyBatch(items);
});
$("#browsebtn").addEventListener("click", e => { e.stopPropagation(); fi.click(); });
$("#folderbtn").addEventListener("click", e => { e.stopPropagation(); foli.click(); });
$("#statusseg").addEventListener("click", e => {
  const b = e.target.closest("button[data-s]"); if (!b) return;
  statusFilter = b.dataset.s;
  [...e.currentTarget.querySelectorAll("button")].forEach(x => x.classList.toggle("active", x === b));
  renderRollup(); renderResults();
});
$("#collseg").addEventListener("click", e => {
  const b = e.target.closest("button[data-s]"); if (!b) return;
  collStatus = b.dataset.s;
  [...e.currentTarget.querySelectorAll("button")].forEach(x => x.classList.toggle("active", x === b));
  loadCollection();
});
$("#build").addEventListener("click", buildFolder);
$("#kind").addEventListener("change", loadCollection);
$("#filter").addEventListener("input", loadCollection);
$("#rerun").addEventListener("click", rerun);
loadState();
