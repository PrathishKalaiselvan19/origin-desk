/* Origin Desk — static site renderer (vanilla JS, no build step). */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const money = (n) => (n == null ? "—" : `$${Number(n).toFixed(2)}`);

const STR = {
  en: {
    brand: "Origin Desk", product: "Product", preview: "Preview product passport",
    role: "Reviewer · approvals signed with name + time",
    dz1: 'Documents read: <span class="mono" id="nfiles">193</span>',
    dz2: "Invoices, mill certificates, POs, supplier declarations, EDI, emails, photos — PDF, Excel, Word. English or French. They stay in the company's folder; we only read them.",
    dz3: "Live file ingest runs in the on-site demo — this page is the real analysis of the example data room.",
    choose: "Drop documents here",
    a1: "Answer today", a2: "North American content", est: "estimate",
    c1: "Input", c2: "Supplier", c3: "Made in", c4: "Value (CAD)",
    hs1: "we suggest, you decide", hs2: "Not a customs ruling. Your choice is saved with your name.",
    previewbtn: "Preview", f1: "Built at K-Dub Hacks 2026 · Track 2 · Manufacturing AI.",
    f2: "Example company and documents are fictional; values are pipeline output pending human verification.",
    todo: "Your to-do", inputs220: "What goes into this part", backedlbl: "Fields backed by documents",
    passportbacked: "Passport fields backed by documents", openfields: "open fields are stated honestly, with next steps",
    logs: "Approvals log", sign: "Sign & publish passport",
  },
  fr: {
    brand: "Origin Desk", product: "Produit", preview: "Voir le passeport produit",
    role: "Vérificateur · approbations signées nom + heure",
    dz1: 'Documents lus : <span class="mono" id="nfiles">193</span>',
    dz2: "Factures, certificats de laminoir, bons de commande, déclarations de fournisseurs, EDI, courriels, photos — PDF, Excel, Word. En français ou en anglais. Ils restent dans le dossier de l'entreprise ; nous les lisons seulement.",
    dz3: "L'ingestion de fichiers se fait en démo sur place — cette page est la vraie analyse du dossier d'exemple.",
    choose: "Déposer les documents ici",
    a1: "Réponse aujourd'hui", a2: "Contenu nord-américain", est: "estimation",
    c1: "Intrant", c2: "Fournisseur", c3: "Origine", c4: "Valeur (CAD)",
    hs1: "nous suggérons, vous décidez", hs2: "Ce n'est pas une décision douanière. Votre choix est enregistré avec votre nom.",
    previewbtn: "Voir", f1: "Construit à K-Dub Hacks 2026 · Volet 2 · IA manufacturière.",
    f2: "L'entreprise et les documents d'exemple sont fictifs ; les valeurs proviennent du pipeline, en attente de vérification humaine.",
    todo: "À faire", inputs220: "Ce qui entre dans cette pièce", backedlbl: "Champs appuyés par des documents",
    passportbacked: "Champs du passeport appuyés par des documents", openfields: "les champs ouverts sont indiqués honnêtement, avec les prochaines étapes",
    logs: "Registre des approbations", sign: "Signer et publier le passeport",
  },
};
let lang = "en";

let DESK = null;
let PARTS = null;
let current = "AMB-220";

async function boot() {
  DESK = await fetch("./data/desk.json").then(r => r.json());
  PARTS = DESK.parts;
  $("#partsel").innerHTML = Object.keys(PARTS)
    .map(p => `<option value="${p}">${esc(p)} · ${esc(PARTS[p].name.split(",")[0])}</option>`).join("");
  $("#partsel").addEventListener("change", e => render(e.target.value));
  $("#btn-en").addEventListener("click", () => setLang("en"));
  $("#btn-fr").addEventListener("click", () => setLang("fr"));
  $("#choose").addEventListener("click", () => {
    $("#dzn").style.color = "#A3471A";
  });
  $("#hs-confirm").addEventListener("click", () => hsDecision(true));
  $("#hs-other").addEventListener("click", () => hsDecision(false));
  setLang(lang);
  render(location.hash.replace("#", "") || "AMB-220");
  wireLocalBridge();
}

/* If we're running beside the live ingest backend (localhost preview), make the
   drop-zone button jump to the real uploader instead of doing nothing. On
   hosted/static (Vercel) the probe fails and the honest note stays. */
async function wireLocalBridge() {
  try {
    const r = await fetch("/api/state", { method: "GET" });
    if (!r.ok) return;
    const btn = $("#choose");
    btn.textContent = "Open the live ingest desk →";
    btn.style.fontSize = "13.5px";
    btn.addEventListener("click", () => { location.href = "/"; });
    $("#dzn").textContent = "Local preview: file ingest (drag a folder, drop a .zip, OCR) runs on the home page.";
  } catch (e) { /* hosted: no backend, keep the static note */ }
}

function setLang(l) {
  lang = l;
  $("#btn-en").setAttribute("aria-pressed", l === "en");
  $("#btn-fr").setAttribute("aria-pressed", l === "fr");
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.dataset.i18n;
    if (STR[l][k] != null) el.innerHTML = STR[l][k];
  });
  if (PARTS) render(current);
}

function hsDecision(useSuggested) {
  const d = PARTS[current].hs.options;
  const chosen = useSuggested ? d.find(o => o.suggested) : d.find(o => !o.suggested);
  const stored = JSON.parse(localStorage.getItem("od-hs") || "{}");
  stored[current] = { code: chosen.code, at: new Date().toLocaleString() };
  localStorage.setItem("od-hs", JSON.stringify(stored));
  $("#hs-done").style.display = "inline";
  $("#hs-done").textContent = `${STR[lang].brand ? "" : ""}Confirmed ${chosen.code} for ${current} — Demo User · ${stored[current].at}`;
  renderApprovals();
  const s = $("#hsopts").querySelector(".opt.sug");
  if (s && !useSuggested) {
    s.classList.remove("sug");
  }
}

function steps(part) {
  const need = part.proven.y - part.proven.x;
  return [
    { t: `Documents read · ${DESK.files_read}`, state: "done" },
    { t: `Check inputs`, sub: `${part.is_dpp ? `${need} open fields` : `${need} need proof`}`, state: "now" },
    { t: "Confirm HS code", sub: `${part.hs.options.length} suggestion${part.hs.options.length > 1 ? "s" : ""}`, state: "todo" },
    { t: STR[lang].sign, state: "todo" },
  ];
}

function render(part) {
  current = part;
  const p = PARTS[part];
  document.title = `Origin Desk — ${part} · Not ready`;

  $("#qtitle").textContent = p.is_dpp
    ? "Is the Digital Product Passport ready to send?"
    : `Can ${part} ship duty-free under CUSMA?`;

  // stepper
  $("#steps").innerHTML = steps(p).map((s, i) => {
    const dot = s.state === "done"
      ? `<span class="dot done"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3"><path d="M5 12l5 5 9-10"/></svg></span>`
      : `<span class="dot ${s.state === "now" ? "now" : "todo"}">${i + 1}</span>`;
    const cls = s.state === "done" ? "ok" : (s.state === "now" ? "" : "off");
    const link = `<li aria-hidden="true" class="link ${s.state === "done" ? "done" : ""}"></li>`;
    return (i ? link : "") + `<li><span style="display:flex;gap:14px;align-items:center">${dot}<span style="display:flex;flex-direction:column"><span class="t1 ${cls}">${esc(s.t)}</span>${s.sub ? `<span class="t2">${esc(s.sub)}</span>` : ""}</span></span></li>`;
  }).join("");

  // answer cards
  $("#verdictnote").textContent = p.is_dpp
    ? `${p.proven.y - p.proven.x} open fields - the buyer's questions are in your to-do.`
    : `Fix the ${p.todos.length} items below and this can be certified.`;
  if (p.is_dpp) {
    $("#card-regional").style.display = "none";
    $("#backed-label").textContent = STR[lang].passportbacked;
    $("#backed").innerHTML = `${p.proven.x}<small> / ${p.proven.y}</small>`;
    $("#backednote").textContent = STR[lang].openfields;
  } else {
    $("#card-regional").style.display = "";
    $("#backed-label").textContent = STR[lang].backedlbl;
    $("#regional").textContent = `${p.regional_pct}%`;
    $("#bar").innerHTML = `<span style="width:${p.regional_pct}%;background:#322A55"></span><span style="flex:1;background:#F0A63A"></span>`;
    $("#backed").innerHTML = `${p.proven.x}<small> inputs proven / ${p.proven.y}</small>`;
  }

  // to-do
  $("#todotitle").textContent = `${STR[lang].todo} · ${p.todos.length}`;
  $("#todos").innerHTML = p.todos.map((t, i) => `
    <div class="todo-row ${i === 0 ? "hot" : ""}">
      <span class="tt"><b>${esc(t.title)}</b><span>${esc(t.sub)}</span></span>
      <span class="tagline ${esc(t.tag)}">${t.tag === "high" ? "important" : "check"}</span>
      <button class="tcomplete" onclick="goto('${/HS|code/i.test(t.title) ? "hs" : "inputs-sec"}')">Review</button>
    </div>`).join("") || `<div class="todo-row"><span class="tt"><b>Nothing standing in the way.</b><span>Confirm the HS code and publish.</span></span></div>`;

  // inputs table
  $("#inputstitle").textContent = `${STR[lang].inputs220} · ${p.inputs.length} ${p.is_dpp ? "inputs" : "inputs"}`;
  $("#inputs").innerHTML = p.inputs.map(i => `
    <tr class="${i.proof === "Proven" ? "" : "warn"}">
      <td>${esc(i.description)}<span class="evdoc mono">${esc(i.input)}</span></td>
      <td>${esc(i.supplier)}</td>
      <td>${esc(i.made_in)}</td>
      <td class="mono" style="text-align:right;padding-right:20px">${esc(money(i.ext_cost_cad))}</td>
      <td style="padding-right:20px"><span class="pv ${i.tone}">${esc(i.proof)}</span>
        <span class="evdoc">${esc((i.evidence || []).join(" · ").split("/").pop().split("#")[0])}</span></td>
    </tr>`).join("");

  // HS card
  $("#hsdocs").textContent = `${p.hs.docs_checked} documents checked`;
  $("#hsopts").innerHTML = p.hs.options.map(o => `
    <div class="opt ${o.suggested ? "sug" : ""}">
      <span class="top"><span class="code">${esc(o.code)}</span>${o.suggested ? `<span class="badge-sug">SUGGESTED</span>` : ""}</span>
      <span class="desc">${esc(o.desc)}</span>
      <span class="src">Used in: ${esc(o.used_in)}</span>
    </div>`).join("");
  const sug = p.hs.options.find(o => o.suggested), other = p.hs.options.find(o => !o.suggested);
  $("#hs-confirm").textContent = `Confirm ${sug ? sug.code : "…"}`;
  $("#hs-other").style.display = other ? "" : "none";
  if (other) $("#hs-other").textContent = `Use ${other.code}`;
  const storedHs = JSON.parse(localStorage.getItem("od-hs") || "{}")[current];
  $("#hs-done").style.display = storedHs ? "inline" : "none";
  if (storedHs) {
    $("#hs-done").textContent = `Confirmed ${storedHs.code} for ${current} — Demo User · ${storedHs.at}`;
    const sel = $("[data-i18n='hs1']");
  }
  renderApprovals();
}

function renderApprovals() {
  const hs = JSON.parse(localStorage.getItem("od-hs") || "{}");
  const rows = [];
  for (const [part, h] of Object.entries(hs)) {
    rows.push({ what: `Confirmed HS ${h.code} · ${part}`, by: "Demo User", at: h.at });
  }
  for (const a of DESK.approvals || []) {
    rows.push({ what: `${a.what.split("|")[0]} verified · ${String(a.what.split("|")[1] || "").split("/").pop().split("#")[0]}`, by: a.by, at: (a.at || "").replace("T", " ").slice(0, 16) });
  }
  $("#approvals-sec").style.display = rows.length ? "" : "none";
  $("#approvals").innerHTML = rows.slice(0, 8).map(r => `
    <div class="alrow"><span>${esc(r.what)}</span><span class="who">${esc(r.by)} · ${esc(r.at)}</span></div>`).join("");
}

function goto(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth" });
}

boot();
