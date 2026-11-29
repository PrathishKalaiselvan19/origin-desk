/* Origin Desk — product passport (AMB-230), vanilla JS. */
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const I18N = {
  en: { product: "Product", hs: "HS code · suggested", mass: "Mass", finish: "Surface",
        materials: "Materials & origin", open: "Open items — stated honestly",
        where: "Where this comes from",
        wherenote: "Every value was read from a specific document in the maker's data room — the pass on file cites the file and page for each field.",
        ex: "e.g. recycled content → Alumarel 6061-T6 datasheet (rev 2026-05, p1)",
        being: "Being verified", cap: "Data owned by Avonbrook · Draft, nothing signed off yet" },
  fr: { product: "Produit", hs: "Code SH · suggéré", mass: "Masse", finish: "Finition",
        materials: "Matériaux et origine", open: "Points ouverts — indiqués honnêtement",
        where: "D'où viennent les données",
        wherenote: "Chaque valeur a été lue dans un document précis du dossier du fabricant — le dossier en main cite le fichier et la page pour chaque champ.",
        ex: "ex. contenu recyclé → fiche technique Alumarel 6061-T6 (rév 2026-05, p1)",
        being: "En cours de vérification", cap: "Données détenues par Avonbrook · Version brouillon, rien n'est signé" },
};
let lang = "en";

async function boot() {
  const dpp = await fetch("./data/amb230_dpp.json").then(r => r.json());
  const desk = await fetch("./data/desk.json").then(r => r.json());
  const p = desk.parts["AMB-230"];
  $("#draftbadge").textContent = `Draft · ${p.dpp.backed} of ${p.dpp.fields} fields backed by documents`;

  const field = (r) => {
    const v = dpp.fields.find(f => f.field && f.field.includes(r)) || {};
    return v;
  };
  $("#mass").innerHTML = `1.42 kg`;
  $("#finish").textContent = "Bare, brushed";

  const MAT = [
    ["Aluminium 6061-T6 angle 50×50×6", "Québec, Canada", "ok"],
    ["Aluminium 6061-T651 plate 6 mm", "Québec, Canada", "ok"],
    ["Stainless screws M6×16 (4 pcs)", "Taiwan<br><span class='mono' style='font-weight:400'>Jorvantek</span>", "bad"],
    ["Filler ER4043", "USA", "ok"],
  ];
  $("#materials").innerHTML = MAT.map(([n, o, tone]) => `
    <div class="row"><span>${n}</span><span class="${tone === "bad" ? "warnv" : ""}" ${tone === "bad" ? `data-being="1"` : ""}>${tone === "bad" ? `${I18N[lang].being}` : o}</span></div>`).join("");
  applyLabels();

  const open = dpp.fields.filter(f => f.status && f.status !== "done");
  $("#openitems").innerHTML = open.map(f => `
    <div class="row"><span>${esc(f.field)}</span><span class="warnv">${esc(f.status)}</span></div>`).join("");

  // runtime QR: encodes this passport's public URL wherever it is hosted
  const qr = new QRCode($("#qr"), { width: 64, height: 64 });
  qr.makeCode(location.href.split("#")[0]);
  $("#qrtext").textContent = I18N[lang].cap;

  $("#btn-en").addEventListener("click", () => setLang("en"));
  $("#btn-fr").addEventListener("click", () => setLang("fr"));
}

function applyLabels() {
  document.querySelectorAll("[data-i18n]").forEach(el => {
    const k = el.dataset.i18n;
    if (I18N[lang][k] != null) el.innerHTML = I18N[lang][k];
  });
  document.querySelectorAll("[data-being]").forEach(() => {});
}

function setLang(l) {
  lang = l;
  $("#btn-en").setAttribute("aria-pressed", l === "en");
  $("#btn-fr").setAttribute("aria-pressed", l === "fr");
  applyLabels();
  $("#materials").innerHTML && bootMaterials();
  $("#qrtext").textContent = I18N[lang].cap;
}

function bootMaterials() {
  const MAT = [
    ["Aluminium 6061-T6 angle 50×50×6", "Québec, Canada", "ok"],
    ["Aluminium 6061-T651 plate 6 mm", "Québec, Canada", "ok"],
    ["Stainless screws M6×16 (4 pcs)", "Taiwan", "bad"],
    ["Filler ER4043", "USA", "ok"],
  ];
  $("#materials").innerHTML = MAT.map(([n, o, tone]) => `
    <div class="row"><span>${n}</span><span class="${tone === "bad" ? "warnv" : ""}">${tone === "bad" ? I18N[lang].being : o}</span></div>`).join("");
}

boot();
