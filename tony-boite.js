// Tony par le Mac : le protocole entre FitTracking (téléphone) et tony-mac/tony-mac.mjs (le Mac de l'utilisateur),
// par le dépôt GitHub privé de la boîte santé. Une question = un ticket « tony <uid> » dont le corps porte un bloc JSON ;
// la réponse = un commentaire qui commence par MARQUE_REPONSE (texte de Tony, ligne HUMEUR à la fin), puis le ticket
// est fermé par le Mac. Les images d'une série filmée vont dans tony/<uid>-<i>.jpg (API contents), effacées une fois lues.
import { DEPOT_SANTE } from "./boite-sante.js";
import { lireHumeur } from "./coach.js";

export const MARQUE_REPONSE = "<!-- reponse-tony -->";
const API = "https://api.github.com/repos/";
const LIMITE = 60000;   // le corps d'un ticket GitHub tient 65 536 caractères

/** Le corps du ticket : le JSON dans un bloc de code (lisible aussi sur github.com). */
export function corpsQuestion(q) {
  let o = { ...q, fil: (q.fil || []).map(({ qui, texte }) => ({ qui, texte })) };
  let json = JSON.stringify(o);
  while (json.length > LIMITE && o.fil.length) { o = { ...o, fil: o.fil.slice(1) }; json = JSON.stringify(o); }
  if (json.length > LIMITE) { o = { ...o, contexte: String(o.contexte || "").slice(0, LIMITE - 8000) }; json = JSON.stringify(o); }
  return "Question de FitTracking pour Tony (répondue par le Mac).\n\n```json\n" + json + "\n```";
}
export function lireQuestion(corps) {
  const m = String(corps || "").match(/```json\n([\s\S]*?)\n```/);
  try { const q = m && JSON.parse(m[1]); return q && typeof q.message === "string" ? q : null; } catch { return null; }
}

/** Ce que reçoit Claude Code sur le Mac (les consignes de Tony passent à part, en prompt système). */
export function promptDe(q, images = []) {
  const L = [];
  if (q.genre === "analyse" || q.genre === "photos" || q.genre === "repas") {
    for (const [i, im] of images.entries()) L.push(`Image ${i + 1} (${im.legende}) : lis le fichier ${im.local}`);
    L.push("", q.message);
    return L.join("\n");
  }
  L.push("Mes données (carnet FitTracking) :", String(q.contexte || "").trim());
  if (q.seance) L.push("", "Séance du jour, telle que notée à l'instant :", q.seance);
  const fil = (q.fil || []).filter((m) => String(m.texte ?? "").trim());
  if (fil.length) L.push("", "Ce qu'on s'est déjà dit aujourd'hui :", ...fil.map((m) => `${m.qui === "tony" ? "Tony" : "Moi"} : ${m.texte}`));
  L.push("", "Mon nouveau message :", q.message);
  return L.join("\n");
}

const tetes = (cle) => ({ Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" });
const panne = (message) => Object.assign(new Error(message), { reseau: true, panne: message });

async function appel(f, url, o, cle) {
  let r;
  try { r = await f(url, { ...o, headers: { ...tetes(cle), ...(o?.body ? { "Content-Type": "application/json" } : {}) }, cache: "no-store" }); }
  catch { throw panne("pas de réseau"); }
  if (r.status === 401) throw Object.assign(new Error("clé GitHub refusée : vérifie-la dans Réglages"), { cle: true });
  if (r.status === 403 || r.status === 404) throw Object.assign(new Error("la clé GitHub n'a pas accès au dépôt (Issues et Contents en écriture)"), { cle: true });
  if (!r.ok) throw panne(`GitHub répond ${r.status}`);
  return r.json();
}

/**
 * Dépose une question (et ses images) ; rend le numéro du ticket.
 * @param {{ cle, uid, genre: "tony"|"analyse", message, fil?, contexte?, seance?, images?: {legende, base64}[] }} q
 */
export async function deposerQuestion({ cle, images = [], prive = false, titre = "tony", depot = DEPOT_SANTE, fetch: f = globalThis.fetch, ...q }) {
  // prive (photos du corps) : les images vont en commentaires du ticket, que le Mac supprime en entier une fois lu ;
  // sinon en fichiers du dépôt (effacés, mais gardés dans l'historique git du dépôt privé).
  if (prive) {
    const t = await appel(f, `${API}${depot}/issues`, { method: "POST", body: JSON.stringify({ title: `${titre} ${q.uid}`, body: corpsQuestion({ ...q, images: [], enCommentaires: images.map((im) => im.legende) }) }) }, cle);
    for (const [i, im] of images.entries())
      await appel(f, `${API}${depot}/issues/${t.number}/comments`, { method: "POST", body: JSON.stringify({ body: `<!-- image ${i + 1} -->\n${im.base64}` }) }, cle);
    return t.number;
  }
  const chemins = [];
  for (const [i, im] of images.entries()) {
    const chemin = `tony/${q.uid}-${i + 1}.jpg`;
    await appel(f, `${API}${depot}/contents/${chemin}`, { method: "PUT", body: JSON.stringify({ message: "tony : image de série", content: im.base64 }) }, cle);
    chemins.push({ legende: im.legende, chemin });
  }
  const t = await appel(f, `${API}${depot}/issues`, { method: "POST", body: JSON.stringify({ title: `${titre} ${q.uid}`, body: corpsQuestion({ ...q, images: chemins }) }) }, cle);
  return t.number;
}

/**
 * Attend la réponse du Mac (relève toutes les `pas` ms, jusqu'à `delai`).
 * @returns {Promise<{ texte, humeur }>}  Lève une panne (reseau: true) si le Mac n'a pas répondu à temps.
 */
export async function attendreReponse({ cle, numero, depot = DEPOT_SANTE, fetch: f = globalThis.fetch, delai = 150e3, pas = 4e3, dormir = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const fin = Date.now() + delai;
  for (;;) {
    const coms = await appel(f, `${API}${depot}/issues/${numero}/comments?per_page=50`, {}, cle);
    const c = (coms || []).find((x) => String(x.body || "").startsWith(MARQUE_REPONSE));
    if (c) return lireHumeur(c.body.slice(MARQUE_REPONSE.length).trim());
    if (Date.now() >= fin) throw panne("ton Mac ne répond pas (allumé, pas en veille ?)");
    await dormir(pas);
  }
}
