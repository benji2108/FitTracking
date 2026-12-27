// L'onglet Photos : des photos de progression prises toujours de la même façon (4 poses guidées, ombre de la première
// photo pour se replacer, contrôle de la lumière par rapport à la première), un comparateur avant / après, et l'avis de
// Tony. Les photos restent dans le téléphone (IndexedDB « carnet-photos-progres » : « carnet-photos » est déjà la file
// d'envoi des photos de l'appli de Bruce, avec une autre structure) ; elles ne partent que si on demande l'avis
// de Tony, réduites, et le ticket qui les porte est supprimé du dépôt par le Mac une fois lu.

export const POSES = [
  { id: "face", nom: "Face", consigne: "De face, bras le long du corps légèrement écartés, pieds largeur de hanches. Relâché : ventre ni rentré ni gonflé." },
  { id: "profil", nom: "Profil", consigne: "Tourné à 90°, côté gauche vers le téléphone, bras le long du corps, regard droit devant. Relâché." },
  { id: "dos", nom: "Dos", consigne: "De dos, bras légèrement écartés, pieds largeur de hanches. Relâché." },
  { id: "biceps", nom: "Face contracté", consigne: "De face, double biceps : bras levés, coudes à hauteur d'épaules, tout contracté (abdos compris)." },
];
// Le mannequin d'exemple de chaque pose (SVG dessiné ici, pas de photo de personne réelle).
const MEMBRE = 'fill="none" stroke="#94a3b8" stroke-width="11" stroke-linecap="round" stroke-linejoin="round"';
export function mannequin(pose) {
  const corps = (bras) => `<circle cx="50" cy="22" r="12" fill="#94a3b8"/><path d="M45 34h10v8H45z" fill="#94a3b8"/>
    <path d="M30 44Q50 40 70 44L66 100L68 114H32L34 100Z" fill="#94a3b8"/>${bras}
    <path d="M42 112L40 155L40 190M58 112L60 155L60 190" ${MEMBRE}/>`;
  const svg = (x) => `<svg class="mannequin" viewBox="0 0 100 200" aria-hidden="true">${x}</svg>`;
  if (pose === "face") return svg(corps(`<path d="M31 50L24 88L23 120M69 50L76 88L77 120" ${MEMBRE}/>`)
    + `<circle cx="50" cy="92" r="1.6" fill="#475569"/>`);
  if (pose === "dos") return svg(corps(`<path d="M31 50L24 88L23 120M69 50L76 88L77 120" ${MEMBRE}/>`)
    + `<path d="M50 46V108M38 56Q43 66 40 74M62 56Q57 66 60 74" fill="none" stroke="#475569" stroke-width="1.6"/>`);
  if (pose === "biceps") return svg(corps(`<path d="M31 49L12 50L14 26M69 49L88 50L86 26" ${MEMBRE}/><circle cx="14" cy="23" r="5" fill="#94a3b8"/><circle cx="86" cy="23" r="5" fill="#94a3b8"/>`)
    + `<path d="M44 70H56M44 80H56M44 90H56" stroke="#475569" stroke-width="1.6"/>`);
  // Profil : côté gauche vers le téléphone, regard vers la gauche de l'image.
  return svg(`<circle cx="50" cy="22" r="12" fill="#94a3b8"/><circle cx="38" cy="23" r="3" fill="#94a3b8"/><path d="M46 34h8v8h-8z" fill="#94a3b8"/>
    <path d="M42 44Q34 56 38 70Q40 96 42 114H60Q62 96 60 70Q62 52 58 44Z" fill="#94a3b8"/>
    <path d="M50 50L49 88L48 120" ${MEMBRE.replace("#94a3b8", "#64748b")}/><path d="M51 112L50 155L51 190L41 191" ${MEMBRE}/>`);
}

export const CONSEILS = [
  "Même endroit, même heure : le matin, à jeun, avant l'entraînement (le pump et le repas changent tout).",
  "Même lumière : face à une fenêtre ou une lampe, jamais à contre-jour. L'indicateur compare à ta première photo.",
  "Même tenue (boxer ou short), même distance : téléphone posé debout à hauteur de nombril, à 2 m environ.",
  "Toutes les 2 à 4 semaines suffit : d'une semaine à l'autre, on ne voit rien.",
];

// ───────────────────────── stockage (IndexedDB) : { id: "AAAA-MM-JJ:pose", jour, pose, blob, lum, rb, t }
let db = null;
const ouvrirDB = () => db ? Promise.resolve(db) : new Promise((ok, ko) => {
  const r = indexedDB.open("carnet-photos-progres", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("photos", { keyPath: "id" });
  r.onsuccess = () => ok((db = r.result)); r.onerror = () => ko(r.error);
});
const req = (mode, f) => ouvrirDB().then((d) => new Promise((ok, ko) => { const q = f(d.transaction("photos", mode).objectStore("photos")); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); }));
const toutes = () => req("readonly", (s) => s.getAll());
const garder = (p) => req("readwrite", (s) => s.put(p));
const effacer = (id) => req("readwrite", (s) => s.delete(id));

// ───────────────────────── lumière : luminance moyenne (0-255) et rapport rouge / bleu (chaleur)
export function mesurerLumiere(source) {
  const c = document.createElement("canvas"); c.width = 48; c.height = 64;
  const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(source, 0, 0, 48, 64);
  const d = g.getImageData(0, 0, 48, 64).data;
  let R = 0, G = 0, B = 0; const n = d.length / 4;
  for (let i = 0; i < d.length; i += 4) { R += d[i]; G += d[i + 1]; B += d[i + 2]; }
  R /= n; G /= n; B /= n;
  return { lum: 0.2126 * R + 0.7152 * G + 0.0722 * B, rb: R / Math.max(1, B) };
}
/** Écart à la lumière de référence : { ok, texte }. Seuils : ±12 % de luminance, ±8 % de chaleur. */
export function comparerLumiere(m, ref) {
  if (!ref) return { ok: true, texte: "Première photo de cette pose : elle servira de référence de lumière." };
  const dl = (m.lum - ref.lum) / Math.max(1, ref.lum), dc = (m.rb - ref.rb) / Math.max(0.01, ref.rb);
  const pb = [];
  if (Math.abs(dl) > 0.12) pb.push(`${dl < 0 ? "plus sombre" : "plus claire"} (${dl > 0 ? "+" : ""}${Math.round(dl * 100)} %)`);
  if (Math.abs(dc) > 0.08) pb.push(dc > 0 ? "plus chaude (jaune)" : "plus froide (bleue)");
  return pb.length ? { ok: false, texte: `Lumière ${pb.join(", ")} que ta première photo.` } : { ok: true, texte: "Lumière proche de ta première photo ✓" };
}

// ───────────────────────── état de l'onglet
let photos = null, urls = new Map(), charge = false, rafraichir = () => {};
let choixPose = "face", avant = null, apres = null, avis = null, attente = false, effaceConfirm = null, mode = "evolution";

/** Les dates à montrer pour suivre l'évolution : toutes s'il y en a peu, sinon la dernière de chaque mois (la toute
 *  première gardée). `max` : au plus tant de dates, réparties régulièrement, première et dernière toujours là. */
export function datesEvolution(J, max = Infinity) {
  let d = J;
  if (J.length > 12) {
    const parMois = new Map();
    for (const j of J) parMois.set(j.slice(0, 7), j);
    parMois.set(J[0].slice(0, 7), J[0]);   // le premier mois : la photo de départ
    d = [...parMois.values()].sort();
  }
  if (d.length <= max) return d;
  const pas = (d.length - 1) / (max - 1);
  return [...new Set(Array.from({ length: max }, (_, i) => d[Math.round(i * pas)]))];
}
const ecartTexte = (a, b) => { const sem = Math.round((Date.parse(b) - Date.parse(a)) / (7 * 864e5)); return sem < 5 ? `+${sem} sem.` : `+${ecartMois(a, b)} mois`; };
const ecartMois = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / (30.44 * 864e5)));
const urlDe = (p) => { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(p.blob)); return urls.get(p.id); };
// Les photos enregistrées par la v88 (dans « carnet-photos », par erreur) sont recopiées une fois dans la bonne base.
async function migrer() {
  try {
    if (localStorage.getItem("carnet:photos-migrees")) return;
    const anc = await new Promise((ok, ko) => {
      const r = indexedDB.open("carnet-photos", 2);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("file")) r.result.createObjectStore("file", { keyPath: "id", autoIncrement: true }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error);
    });
    if (anc.objectStoreNames.contains("photos")) {
      const vieilles = await new Promise((ok, ko) => { const q = anc.transaction("photos").objectStore("photos").getAll(); q.onsuccess = () => ok(q.result); q.onerror = () => ko(q.error); });
      for (const p of vieilles) if (p?.id && p.blob) await garder(p);
    }
    anc.close();
    localStorage.setItem("carnet:photos-migrees", "1");
  } catch {}
}
export const rechargerPhotos = () => recharger();
async function recharger() {
  await migrer();
  photos = (await toutes().catch(() => [])).sort((a, b) => a.id.localeCompare(b.id));
  for (const [id, u] of urls) if (!photos.some((p) => p.id === id)) { URL.revokeObjectURL(u); urls.delete(id); }
  rafraichir();
}
const jours = () => [...new Set((photos || []).map((p) => p.jour))].sort();
const de = (jour, pose) => (photos || []).find((p) => p.jour === jour && p.pose === pose);
const reference = (pose) => (photos || []).find((p) => p.pose === pose);   // la plus ancienne (tri par id = date)

/** Le HTML de l'onglet (synchrone, d'après ce qui est chargé) ; `redessiner` est rappelé quand ça change. */
// ───────────────────────── la mémoire des bilans de Tony (localStorage, partie de l'export des Réglages)
export const CLE_BILANS = "carnet:bilans-photo";
export const lireBilans = () => { try { const x = JSON.parse(localStorage.getItem(CLE_BILANS)); return Array.isArray(x) ? x : []; } catch { return []; } };
/** Ajoute un bilan { le, dates, mode, texte } (les 30 derniers sont gardés) ; rend la liste. */
export function garderBilan(b) {
  const texte = String(b.texte || "").replace(/\n*HUMEUR:.*$/s, "").trim();
  if (!texte) return lireBilans();
  const L = [...lireBilans(), { le: b.le, dates: b.dates, mode: b.mode, texte: texte.slice(0, 6000) }].slice(-30);
  try { localStorage.setItem(CLE_BILANS, JSON.stringify(L)); } catch {}
  return L;
}
/** Les derniers bilans, du plus ancien au plus récent, en texte pour Tony (vide s'il n'y en a pas). */
export function texteBilans(L = lireBilans(), n = 3, max = 1800) {
  const D = L.slice(-n);
  if (!D.length) return "";
  return [`Tes bilans photo précédents (${D.length}, du plus ancien au plus récent) :`,
    ...D.map((b) => `— Bilan du ${b.le} (${b.mode === "evolution" ? "évolution" : "avant / après"}, photos du ${b.dates?.[0]} au ${b.dates?.at(-1)}) :\n${b.texte.length > max ? b.texte.slice(0, max) + "…" : b.texte}`)].join("\n");
}
let effaceBilan = null;
const carteBilans = (md, jj) => {
  const L = lireBilans();
  if (!L.length) return "";
  return `<div class="carte"><b>Bilans de Tony</b>
    <div class="sous">${L.length} bilan${L.length > 1 ? "s" : ""} gardé${L.length > 1 ? "s" : ""}. Tony relit les derniers à chaque nouvelle analyse, pour suivre tes points faibles dans le temps.</div>
    ${L.map((b, i) => [b, i]).reverse().map(([b, i]) => `<details class="pause ph-bilan"><summary>${jj(b.le)} · ${b.mode === "evolution" ? "évolution" : "avant / après"} (${jj(b.dates?.[0] || b.le)} → ${jj(b.dates?.at(-1) || b.le)})</summary>
      <div class="ph-avis">${md(b.texte)}</div>
      <button class="lien petit" data-ph-bilan="${i}">${effaceBilan === i ? "Toucher encore pour effacer" : "Effacer ce bilan"}</button></details>`).join("")}</div>`;
};

export function htmlPhotos({ redessiner, esc, jj, avecTony, md = esc }) {
  rafraichir = redessiner;
  mdBilans = md; jjBilans = jj;
  if (!charge) { charge = true; recharger(); }
  if (!photos) return `<div class="carte">Chargement des photos…</div>`;
  const J = jours();
  if (avant && !J.includes(avant)) avant = null;
  if (apres && !J.includes(apres)) apres = null;
  const a = avant || J[0], b = apres || J[J.length - 1];
  let h = `<div class="carte"><b>Photos de progression</b>
    <div class="sous">${J.length ? `${J.length} séance${J.length > 1 ? "s" : ""} photo, la dernière le ${jj(J[J.length - 1])}.` : "Aucune photo pour l'instant."} Elles restent dans ton téléphone.</div>
    <button class="ph-go" data-ph="nouvelle">📸 Nouvelle séance photo (4 poses)</button>
    <button class="ph-second" data-ph="importer">🖼 Ajouter d'anciennes photos</button>
    <details class="pause"${J.length ? "" : " open"}><summary>Les 4 poses et les conseils</summary>
      <div class="ph-poses">${POSES.map((p) => `<div>${mannequin(p.id)}<span>${esc(p.nom)}</span></div>`).join("")}</div>
      <ul class="ph-conseils">${CONSEILS.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></details></div>`;
  if (!J.length) return h + carteSauvegarde();
  const nomPose = esc(POSES.find((x) => x.id === choixPose).nom);
  h += `<div class="carte"><div class="periode">${[["evolution", "Évolution"], ["duo", "Avant / après"]].map(([m, t]) => `<button data-ph-mode="${m}" class="${m === mode ? "choisi" : ""}">${t}</button>`).join("")}</div>
    <div class="motifs">${POSES.map((p) => `<button data-ph-pose="${p.id}" class="${p.id === choixPose ? "choisi" : ""}">${esc(p.nom)}</button>`).join("")}</div>`;
  if (mode === "evolution") {
    const D = datesEvolution(J).filter((j) => de(j, choixPose));
    const mois = D.length > 1 ? ecartMois(D[0], D[D.length - 1]) : 0;
    h += D.length ? `<div class="sous">${D.length} photo${D.length > 1 ? "s" : ""} « ${nomPose} »${mois ? ` sur ${mois} mois` : ""}${J.length > 12 ? " (une par mois)" : ""}, de la plus ancienne à la plus récente.</div>
      <div class="ph-frise">${D.map((j, i) => `<figure><img src="${urlDe(de(j, choixPose))}" alt="${nomPose} du ${jj(j)}"><figcaption>${jj(j)}${i ? `<small>${ecartTexte(D[0], j)}</small>` : "<small>départ</small>"}</figcaption></figure>`).join("")}</div>`
      : `<div class="sous">Pas encore de photo « ${nomPose} ».</div>`;
    if (J.length < 2) h += `<div class="sous">Reprends tes photos toutes les 2 à 4 semaines : l'évolution se voit sur 2 à 3 mois et plus.</div>`;
    else if (avecTony) {
      const S = datesEvolution(J, 5);
      h += `<button class="ph-tony" data-ph="tony-evolution" ${attente ? "disabled" : ""}>${attente ? "Tony regarde ton évolution…" : `Tony : mon évolution sur ${Math.max(1, ecartMois(J[0], J[J.length - 1]))} mois (${S.length} dates, 4 poses)`}</button>`;
    }
    if (avis) h += `<div class="ph-avis">${avis}</div>`;
    h += `</div>`;
    return h + seancesPhoto(J, jj);
  }
  h += `<div class="ph-duo">${[["avant", a], ["apres", b]].map(([cote, j]) => {
      const p = de(j, choixPose);
      return `<div><select data-ph-date="${cote}" aria-label="date ${cote}">${J.map((x) => `<option value="${x}" ${x === j ? "selected" : ""}>${jj(x)}</option>`).join("")}</select>
        ${p ? `<img src="${urlDe(p)}" alt="${esc(POSES.find((x) => x.id === choixPose).nom)} du ${jj(j)}">` : `<div class="ph-vide">pas de photo « ${esc(POSES.find((x) => x.id === choixPose).nom)} » ce jour-là</div>`}</div>`;
    }).join("")}</div>`;
  const pa = de(a, choixPose), pb = de(b, choixPose);
  if (pa && pb && a !== b) { const l = comparerLumiere(pb, pa); if (!l.ok) h += `<div class="sous ph-alerte">⚠ ${esc(l.texte.replace("ta première photo", "la photo d'avant"))} La comparaison est moins fiable.</div>`; }
  if (avecTony && a !== b) h += `<button class="ph-tony" data-ph="tony" ${attente ? "disabled" : ""}>${attente ? "Tony compare tes photos…" : `Tony : ai-je progressé ? (${jj(a)} → ${jj(b)})`}</button>`;
  else if (a === b) h += `<div class="sous">Choisis deux dates différentes pour comparer.</div>`;
  if (avis) h += `<div class="ph-avis">${avis}</div>`;
  return h + `</div>` + seancesPhoto(J, jj);
}
let mdBilans = (x) => x, jjBilans = (x) => x;
const seancesPhoto = (J, jj) => carteBilans(mdBilans, jjBilans) + `<div class="carte"><b>Séances photo</b>${J.slice().reverse().map((j) => `<div class="ph-ligne"><span>${jj(j)} · ${POSES.filter((p) => de(j, p.id)).length}/4</span>
    <button class="lien petit" data-ph-efface="${j}">${effaceConfirm === j ? "Toucher encore pour effacer" : "Effacer"}</button></div>`).join("")}</div>` + carteSauvegarde();
const carteSauvegarde = () => `<div class="carte"><b>Sauvegarde des photos</b>
    <div class="sous">Les photos ne sont pas dans l'export des Réglages. Garde-en une copie (Fichiers, iCloud Drive) ; l'import les ajoute (même date et même pose : remplacée).</div>
    <div class="ligne2"><button data-ph="exporter">Exporter</button><button data-ph="importer-fichier">Importer un fichier…</button></div>
    ${etatSauvegarde ? `<div class="sous ph-alerte">${etatSauvegarde}</div>` : ""}</div>`;

// ───────────────────────── sauvegarde : { format: "fittracking-photos-1", photos: [{ jour, pose, jpeg (base64) }] }
let etatSauvegarde = "";
const enBase64 = (blob) => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = () => ko(r.error); r.readAsDataURL(blob); });
async function exporterPhotos() {
  if (!photos?.length) { etatSauvegarde = "Aucune photo à exporter."; rafraichir(); return; }
  etatSauvegarde = "Préparation…"; rafraichir();
  const liste = [];
  for (const p of photos) liste.push({ jour: p.jour, pose: p.pose, jpeg: await enBase64(p.blob) });
  const nom = `fittracking-photos-${new Date().toISOString().slice(0, 10)}.json`;
  const f = new File([JSON.stringify({ format: "fittracking-photos-1", date: new Date().toISOString(), photos: liste })], nom, { type: "application/json" });
  etatSauvegarde = `${liste.length} photos dans ${nom}.`; rafraichir();
  if (navigator.canShare?.({ files: [f] })) { navigator.share({ files: [f], title: nom }).catch(() => {}); return; }
  const a = document.createElement("a"); a.href = URL.createObjectURL(f); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
/** Lit une sauvegarde et l'ajoute ; rend le nombre de photos ajoutées. */
export async function importerSauvegarde(texte, { avancement = () => {} } = {}) {
  const j = JSON.parse(texte);
  if (j?.format !== "fittracking-photos-1" || !Array.isArray(j.photos)) throw new Error("ce fichier n'est pas une sauvegarde de photos FitTracking");
  let n = 0;
  for (const p of j.photos) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(p?.jour) || !POSES.some((x) => x.id === p.pose) || typeof p.jpeg !== "string") continue;
    const brut = Uint8Array.from(atob(p.jpeg), (c) => c.charCodeAt(0));
    const x = await versJpeg(new Blob([brut], { type: "image/jpeg" }));   // repasse par <img> : orientation, taille, lumière
    await garder({ id: `${p.jour}:${p.pose}`, jour: p.jour, pose: p.pose, ...x, t: Date.now(), importee: true });
    avancement(++n, j.photos.length);
  }
  return n;
}
function choisirSauvegarde() {
  const inp = document.createElement("input"); inp.type = "file"; inp.accept = "application/json,.json";
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f) return;
    try {
      const n = await importerSauvegarde(await f.text(), { avancement: (i, t) => { etatSauvegarde = `Import… ${i}/${t}`; rafraichir(); } });
      etatSauvegarde = `${n} photo${n > 1 ? "s" : ""} importée${n > 1 ? "s" : ""} ✓`;
    } catch (e) { etatSauvegarde = `Import impossible : ${e.message}`; }
    await recharger();
  };
  inp.click();
}

/** Les clics de l'onglet (data-ph…). Rend true si le clic était pour lui. */
export function clicPhotos(t, { analyser, md, toast, jour }) {
  if (!t) return false;
  if (t.dataset.ph === "nouvelle") { ouvrirSeance({ jour, toast }); return true; }
  if (t.dataset.ph === "importer") { ouvrirImport({ jour, toast }); return true; }
  if (t.dataset.ph === "exporter") { exporterPhotos(); return true; }
  if (t.dataset.ph === "importer-fichier") { choisirSauvegarde(); return true; }
  if (t.dataset.phPose) { choixPose = t.dataset.phPose; rafraichir(); return true; }
  if (t.dataset.phMode) { mode = t.dataset.phMode; avis = null; rafraichir(); return true; }
  if (t.dataset.ph === "tony-evolution" && analyser) { demanderTony({ analyser, md, evolution: true }); return true; }
  if (t.dataset.phBilan != null) {
    const i = Number(t.dataset.phBilan);
    if (effaceBilan !== i) { effaceBilan = i; rafraichir(); return true; }
    const L = lireBilans(); L.splice(i, 1); try { localStorage.setItem(CLE_BILANS, JSON.stringify(L)); } catch {}
    effaceBilan = null; rafraichir(); return true;
  }
  if (t.dataset.phEfface) {
    const j = t.dataset.phEfface;
    if (effaceConfirm !== j) { effaceConfirm = j; setTimeout(() => { if (effaceConfirm === j) { effaceConfirm = null; rafraichir(); } }, 4000); rafraichir(); return true; }
    effaceConfirm = null;
    Promise.all((photos || []).filter((p) => p.jour === j).map((p) => effacer(p.id))).then(recharger);
    return true;
  }
  if (t.dataset.ph === "tony" && analyser) { demanderTony({ analyser, md }); return true; }
  return false;
}
export function changementPhotos(el) {
  if (!el?.dataset?.phDate) return false;
  if (el.dataset.phDate === "avant") avant = el.value; else apres = el.value;
  avis = null; rafraichir(); return true;
}

// Réduit une photo pour l'envoi : 480 px de large, JPEG (base64 sans en-tête).
async function reduite(blob, large = 480) {
  const im = await createImageBitmap(blob);
  const c = document.createElement("canvas"); c.width = large; c.height = Math.round(im.height * large / im.width);
  c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.72).split(",")[1];
}
async function demanderTony({ analyser, md, evolution = false }) {
  const J = jours();
  // Évolution : jusqu'à 5 dates réparties sur toute la période ; avant / après : les deux dates choisies.
  const D = evolution ? datesEvolution(J, 5) : [avant || J[0], apres || J[J.length - 1]];
  const a = D[0], b = D[D.length - 1];
  attente = true; avis = null; rafraichir();
  const images = [];
  for (const p of POSES) for (const [i, j] of D.entries()) {
    const x = de(j, p.id);
    const quand = evolution ? (i ? ecartTexte(a, j) : "départ") : i ? "après" : "avant";
    if (x) images.push({ legende: `${p.nom}, ${quand} (${j})`, base64: await reduite(x.blob, evolution ? 400 : 480) });
  }
  try {
    const r = await analyser({ avant: a, apres: b, images, dates: D });
    avis = md(r.texte);
    garderBilan({ le: new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10), dates: D, mode: evolution ? "evolution" : "duo", texte: r.texte });
  } catch (e) { avis = `Tony n'a pas pu répondre : ${e.message}`; }
  attente = false; rafraichir();
}

// ───────────────────────── la séance photo : caméra, ombre de la référence, lumière, compte à rebours
function ouvrirSeance({ jour, toast }) {
  const dlg = document.getElementById("photo-cap"), corps = document.getElementById("photo-cap-corps");
  let flux = null, face = "user", i = 0, minuteur = 0, prise = null, ombre = true, lumiereT = 0;
  const $ = (s) => corps.querySelector(s);
  const parler = (t) => { try { const u = new SpeechSynthesisUtterance(t); u.lang = "fr-FR"; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {} };
  corps.innerHTML = `<div class="film-tete"><b class="pc-titre"></b><button type="button" class="film-x" data-pc="fermer" aria-label="Fermer">✕</button></div>
    <div class="pc-consigne sous"></div>
    <div class="pc-scene"><video playsinline muted autoplay></video><img class="pc-ombre" alt=""><img class="pc-prise" alt="" hidden><div class="pc-decompte"></div>
      <div class="pc-exemple" hidden></div></div>
    <div class="pc-lumiere"></div>
    <div class="film-bas pc-bas"></div>`;
  const video = $("video");
  dlg.showModal();

  async function camera() {
    flux?.getTracks().forEach((t) => t.stop());
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1080 }, height: { ideal: 1920 } }, audio: false });
    video.srcObject = flux; await video.play();
    corps.classList.toggle("miroir", face === "user");
  }
  function etape() {
    const p = POSES[i], ref = reference(p.id);
    $(".pc-titre").textContent = `${i + 1}/4 · ${p.nom}`;
    $(".pc-consigne").textContent = p.consigne;
    const o = $(".pc-ombre");
    if (ref && ombre) { o.src = urlDe(ref); o.hidden = false; } else o.hidden = true;
    $(".pc-prise").hidden = true; video.hidden = false; prise = null;
    // Avant chaque pose : le mannequin d'exemple en grand, avec la consigne.
    const ex = $(".pc-exemple");
    ex.innerHTML = `${mannequin(p.id)}<b>${p.nom}</b><p>${p.consigne}</p><button type="button" class="film-go" data-pc="place">Je me place</button>`;
    ex.hidden = false;
    $(".pc-bas").innerHTML = `<button type="button" data-pc="camera">🔄</button>${ref ? `<button type="button" data-pc="ombre">${ombre ? "Ombre ✓" : "Ombre"}</button>` : ""}<button type="button" class="film-go" data-pc="declencher">Prendre (5 s)</button>`;
  }
  function verifierLumiere() {
    if (video.readyState >= 2 && !prise && !minuteur) {
      const l = comparerLumiere(mesurerLumiere(video), reference(POSES[i].id));
      const el = $(".pc-lumiere"); el.textContent = l.texte; el.className = `pc-lumiere ${l.ok ? "ok" : "ko"}`;
    }
    lumiereT = setTimeout(verifierLumiere, 600);
  }
  function declencher() {
    $(".pc-exemple").hidden = true;
    let n = 5;
    const tic = () => {
      if (n === 0) { minuteur = 0; $(".pc-decompte").textContent = ""; capturer(); return; }
      $(".pc-decompte").textContent = n; parler(String(n)); n--; minuteur = setTimeout(tic, 1000);
    };
    $(".pc-bas").innerHTML = `<button type="button" data-pc="annuler">Annuler</button>`;
    parler(POSES[i].nom); minuteur = setTimeout(tic, 900);
  }
  function capturer() {
    const w = video.videoWidth, h = video.videoHeight, k = Math.min(1, 1280 / Math.max(w, h));
    const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(video, 0, 0, c.width, c.height);   // l'image telle que la caméra la voit (pas en miroir)
    const m = mesurerLumiere(c);
    c.toBlob((blob) => {
      prise = { blob, ...m };
      const im = $(".pc-prise"); im.src = URL.createObjectURL(blob); im.hidden = false; video.hidden = true; $(".pc-ombre").hidden = true;
      parler("Photo prise");
      const l = comparerLumiere(m, reference(POSES[i].id));
      const el = $(".pc-lumiere"); el.textContent = l.texte; el.className = `pc-lumiere ${l.ok ? "ok" : "ko"}`;
      $(".pc-bas").innerHTML = `<button type="button" data-pc="refaire">Reprendre</button><button type="button" class="film-go" data-pc="garder">${i < 3 ? "Garder, pose suivante" : "Garder et finir"}</button>`;
    }, "image/jpeg", 0.85);
  }
  async function garderPrise() {
    try { await garder({ id: `${jour}:${POSES[i].id}`, jour, pose: POSES[i].id, blob: prise.blob, lum: prise.lum, rb: prise.rb, t: Date.now() }); }
    catch (err) { $(".pc-lumiere").textContent = `Photo pas enregistrée : ${err?.message || err}`; $(".pc-lumiere").className = "pc-lumiere ko"; return; }
    URL.revokeObjectURL($(".pc-prise").src);
    await recharger();
    if (++i < POSES.length) etape(); else { quitter(); toast("Séance photo enregistrée"); }
  }
  function quitter() {
    clearTimeout(minuteur); clearTimeout(lumiereT);
    flux?.getTracks().forEach((t) => t.stop());
    corps.removeEventListener("click", clic); dlg.removeEventListener("cancel", annuler);
    if (dlg.open) dlg.close();
    corps.innerHTML = ""; rafraichir();
  }
  const annuler = (e) => { e.preventDefault(); quitter(); };
  function clic(e) {
    const a = e.target.closest("[data-pc]")?.dataset.pc;
    if (a === "fermer") quitter();
    else if (a === "camera") { face = face === "user" ? "environment" : "user"; camera().catch(() => {}); }
    else if (a === "ombre") { ombre = !ombre; etape(); $(".pc-exemple").hidden = true; }
    else if (a === "place") $(".pc-exemple").hidden = true;
    else if (a === "declencher") declencher();
    else if (a === "annuler") { clearTimeout(minuteur); minuteur = 0; $(".pc-decompte").textContent = ""; etape(); $(".pc-exemple").hidden = true; }
    else if (a === "refaire") { URL.revokeObjectURL($(".pc-prise").src); etape(); $(".pc-exemple").hidden = true; }
    else if (a === "garder") garderPrise();
  }
  corps.addEventListener("click", clic); dlg.addEventListener("cancel", annuler);
  etape();
  camera().then(verifierLumiere).catch(() => {
    $(".pc-lumiere").textContent = "Caméra refusée : autorise-la dans Réglages › Safari › Caméra (ou à la question d'iOS), puis réessaie.";
  });
}

// ───────────────────────── anciennes photos : une date, puis une image (facultative) par pose
async function versJpeg(fichier) {
  // Par un <img> : l'orientation EXIF de l'iPhone est appliquée. Ramenée à 1280 px au plus, en JPEG.
  const url = URL.createObjectURL(fichier);
  try {
    const im = new Image(); im.src = url; await im.decode();
    const k = Math.min(1, 1280 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    const m = mesurerLumiere(c);
    const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.85));
    return { blob, ...m };
  } finally { URL.revokeObjectURL(url); }
}
function ouvrirImport({ jour, toast }) {
  const dlg = document.getElementById("photo-cap"), corps = document.getElementById("photo-cap-corps");
  const choix = {};
  corps.innerHTML = `<div class="film-tete"><b>Anciennes photos</b><button type="button" class="film-x" data-pi="fermer" aria-label="Fermer">✕</button></div>
    <label class="pi-date">Date des photos <input type="date" max="${jour}" value="${jour}"></label>
    <div class="sous">Choisis une image par pose (celles que tu n'as pas, laisse-les vides).</div>
    <div class="pi-liste">${POSES.map((p) => `<label class="pi-ligne">${mannequin(p.id)}<span><b>${p.nom}</b><small data-pi-etat="${p.id}">pas d'image</small></span>
      <input type="file" accept="image/*" data-pi-pose="${p.id}" hidden><span class="pi-btn">Choisir</span></label>`).join("")}</div>
    <div class="pi-statut" role="status"></div>
    <div class="film-bas"><button type="button" class="film-go" data-pi="garder">Enregistrer</button></div>`;
  dlg.showModal();
  // Les messages s'écrivent dans la fenêtre : le toast de l'appli resterait caché derrière elle.
  const dire = (t) => { corps.querySelector(".pi-statut").textContent = t; };
  const $ = (s) => corps.querySelector(s);
  const change = (e) => {
    const pose = e.target.dataset.piPose; if (!pose) return;
    const f = e.target.files?.[0]; if (!f) return;
    choix[pose] = f; $(`[data-pi-etat="${pose}"]`).textContent = f.name || "image choisie ✓";
  };
  const clic = async (e) => {
    const a = e.target.closest("[data-pi]")?.dataset.pi;
    if (a === "fermer") quitter();
    else if (a === "garder") {
      const j = $(".pi-date input").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(j) || j > jour) { dire("Choisis une date valide (pas dans le futur)."); return; }
      const poses = Object.keys(choix);
      if (!poses.length) { dire("Choisis au moins une image (touche « Choisir » à côté d'une pose)."); return; }
      e.target.disabled = true; e.target.textContent = "Enregistrement…";
      try {
        for (const pose of poses) { const x = await versJpeg(choix[pose]); await garder({ id: `${j}:${pose}`, jour: j, pose, ...x, t: Date.now(), importee: true }); }
        await recharger(); quitter(); toast(`${poses.length} photo${poses.length > 1 ? "s" : ""} ajoutée${poses.length > 1 ? "s" : ""} au ${j.split("-").reverse().join("/")}`);
      } catch (err) { e.target.disabled = false; e.target.textContent = "Enregistrer"; dire(`Pas enregistré : ${err?.message || err}. Essaie une autre photo.`); }
    }
  };
  function quitter() { corps.removeEventListener("change", change); corps.removeEventListener("click", clic); dlg.removeEventListener("cancel", annuler); if (dlg.open) dlg.close(); corps.innerHTML = ""; rafraichir(); }
  const annuler = (e) => { e.preventDefault(); quitter(); };
  corps.addEventListener("change", change); corps.addEventListener("click", clic); dlg.addEventListener("cancel", annuler);
}
