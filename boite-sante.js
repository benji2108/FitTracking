// La boîte aux lettres santé : le raccourci iOS « FitTracking Santé » (lancé chaque matin par une automatisation)
// dépose les mesures de Santé dans un ticket (issue) d'un dépôt GitHub privé ; l'appli relève les tickets ouverts à
// l'ouverture, importe leur texte (même format que le presse-papiers, sante-import.js) et ferme chaque ticket lu.
// La clé GitHub (jeton à grain fin, limité à ce dépôt, « Issues : lecture et écriture ») reste sur le téléphone.
import { lireExport, fusionner } from "./sante-import.js";

export const DEPOT_SANTE = "benji2108/fittracking-sante";
const API = "https://api.github.com/repos/";

/**
 * Relève la boîte : lit les tickets ouverts, du plus ancien au plus récent, fusionne leurs mesures dans `brut`.
 * @param {{ cle: string, brut: object|null, depot?: string, fetch?: Function }} o
 * @returns {Promise<{ brut: object|null, tickets: number, jours: number, lignes: number, ignorees: number }>}
 *   `brut` inchangé si rien n'est arrivé. Lève une Error (message en français) si GitHub refuse.
 */
export async function releverBoite({ cle, brut, depot = DEPOT_SANTE, fetch: f = globalThis.fetch }) {
  const tetes = { Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const rep = await f(`${API}${depot}/issues?state=open&sort=created&direction=asc&per_page=50`, { headers: tetes, cache: "no-store" });
  if (rep.status === 401) throw new Error("clé GitHub refusée (expirée ou mal copiée)");
  if (rep.status === 403 || rep.status === 404) throw new Error("la clé GitHub n'a pas accès au dépôt " + depot);
  if (!rep.ok) throw new Error(`GitHub répond ${rep.status}`);
  const tickets = (await rep.json()).filter((t) => !t.pull_request && /^sante\b/i.test(t.title || ""));   // les tickets « tony … » sont pour le Mac
  let jours = new Set(), lignes = 0, ignorees = 0, lus = 0;
  for (const t of tickets) {
    const r = lireExport(t.body || "");
    lignes += r.lignes; ignorees += r.ignorees;
    if (Object.keys(r.jours).length) { brut = fusionner(brut, r); for (const j of Object.keys(r.jours)) jours.add(j); }
    lus++;
    // Fermé une fois lu (même vide : un ticket illisible ne doit pas revenir à chaque ouverture).
    try { await f(`${API}${depot}/issues/${t.number}`, { method: "PATCH", headers: { ...tetes, "Content-Type": "application/json" }, body: JSON.stringify({ state: "closed" }) }); } catch {}
  }
  return { brut, tickets: lus, jours: jours.size, lignes, ignorees };
}

/**
 * Un programme envoyé depuis le Mac (ticket « programme », bloc JSON { programme, perso?, mesures? }) : le plus
 * récent des tickets ouverts, et les numéros à fermer une fois appliqué (ou refusé).
 * @returns {Promise<{ envoi: object|null, numeros: number[] }>}
 */
export async function lireProgrammeEnvoye({ cle, depot = DEPOT_SANTE, fetch: f = globalThis.fetch }) {
  const tetes = { Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const rep = await f(`${API}${depot}/issues?state=open&sort=created&direction=asc&per_page=50`, { headers: tetes, cache: "no-store" });
  if (!rep.ok) return { envoi: null, numeros: [] };
  const tickets = (await rep.json()).filter((t) => !t.pull_request && /^programme\b/i.test(t.title || ""));
  let envoi = null;
  for (const t of tickets) {
    const m = String(t.body || "").match(/```json\n([\s\S]*?)\n```/);
    try { const j = m && JSON.parse(m[1]); if (j && typeof j.programme === "object") envoi = j; } catch {}
  }
  return { envoi, numeros: tickets.map((t) => t.number) };
}
export async function fermerTickets({ cle, numeros, depot = DEPOT_SANTE, fetch: f = globalThis.fetch }) {
  const tetes = { Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" };
  for (const n of numeros) { try { await f(`${API}${depot}/issues/${n}`, { method: "PATCH", headers: tetes, body: JSON.stringify({ state: "closed" }) }); } catch {} }
}

/**
 * Des photos envoyées depuis le Mac (ticket « photos-envoi … ») : le corps porte la liste { jour, pose, parts } en
 * bloc JSON, les commentaires les morceaux de chaque JPEG en base64 (« <!-- photo i/k --> », un commentaire GitHub
 * tient 65 536 caractères). Rend les photos reconstituées, par ticket ; un ticket incomplet est laissé pour plus tard.
 * @returns {Promise<{ numero, photos: { jour, pose, jpeg }[] }[]>}
 */
export async function lirePhotosEnvoyees({ cle, depot = DEPOT_SANTE, fetch: f = globalThis.fetch }) {
  const tetes = { Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const rep = await f(`${API}${depot}/issues?state=open&sort=created&direction=asc&per_page=50`, { headers: tetes, cache: "no-store" });
  if (!rep.ok) return [];
  const out = [];
  for (const t of (await rep.json()).filter((x) => !x.pull_request && /^photos-envoi\b/.test(x.title || ""))) {
    const m = String(t.body || "").match(/```json\n([\s\S]*?)\n```/);
    let liste; try { liste = JSON.parse(m[1]); } catch { continue; }
    if (!Array.isArray(liste)) continue;
    const morceaux = new Map();
    for (let page = 1; page <= 20; page++) {
      const r = await f(`${API}${depot}/issues/${t.number}/comments?per_page=100&page=${page}`, { headers: tetes, cache: "no-store" });
      if (!r.ok) break;
      const coms = await r.json();
      for (const c of coms) { const x = String(c.body || "").match(/^<!-- photo (\d+)\/(\d+) -->\n([A-Za-z0-9+/=\s]+)$/); if (x) morceaux.set(`${x[1]}/${x[2]}`, x[3].replace(/\s/g, "")); }
      if (coms.length < 100) break;
    }
    const photos = liste.map((p, i) => ({ jour: p.jour, pose: p.pose, jpeg: Array.from({ length: p.parts }, (_, k) => morceaux.get(`${i + 1}/${k + 1}`)) }));
    if (photos.some((p) => p.jpeg.some((x) => x == null))) continue;   // encore en cours d'envoi
    out.push({ numero: t.number, photos: photos.map((p) => ({ ...p, jpeg: p.jpeg.join("") })) });
  }
  return out;
}

/**
 * Des séances passées envoyées depuis le Mac (ticket « seance … ») : le corps porte en bloc JSON
 * { jour, type, exos: [{ nom, series: [{ c, r }] }] }. Rend les séances lisibles avec le numéro de leur ticket.
 */
export async function lireSeancesEnvoyees({ cle, depot = DEPOT_SANTE, fetch: f = globalThis.fetch }) {
  const tetes = { Authorization: `Bearer ${cle}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" };
  const rep = await f(`${API}${depot}/issues?state=open&sort=created&direction=asc&per_page=50`, { headers: tetes, cache: "no-store" });
  if (!rep.ok) return [];
  const out = [];
  for (const t of (await rep.json()).filter((x) => !x.pull_request && /^seance\b/i.test(x.title || ""))) {
    const m = String(t.body || "").match(/```json\n([\s\S]*?)\n```/);
    let s = null; try { s = JSON.parse(m[1]); } catch {}
    const exos = Array.isArray(s?.exos) ? s.exos.filter((e) => typeof e?.nom === "string" && Array.isArray(e.series))
      .map((e) => ({ nom: e.nom, series: e.series.filter((x) => Number.isFinite(x?.c) && Number.isFinite(x?.r) && x.r > 0).map((x) => ({ c: x.c, r: x.r, ...(x.u === "s" ? { u: "s" } : {}) })) }))
      .filter((e) => e.series.length) : [];
    out.push({ numero: t.number, seance: /^\d{4}-\d{2}-\d{2}$/.test(s?.jour) && exos.length ? { jour: s.jour, type: ["push", "pull", "legs", "autre"].includes(s.type) ? s.type : "autre", exos } : null });
  }
  return out;
}
