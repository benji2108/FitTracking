// Les données du bracelet (Garmin Cirqa → Garmin Connect → Santé d'Apple), importées par un raccourci iOS.
//
// Une web-app ne peut lire ni Garmin ni Santé. Le raccourci « FitTracking Santé » (voir RACCOURCI.md) lit les
// échantillons de Santé des 7 derniers jours et les copie dans le presse-papiers, une ligne par échantillon :
//     type|début|fin|valeur
// type : pas, fc_repos, vfc, sommeil, poids (les noms anglais steps, resting_hr, hrv, sleep, weight passent aussi).
// début / fin : date ISO 8601 de préférence ; le format français (22/12/2026 07:12, « 22 déc. 2026 à 07:12 ») passe.
// valeur : un nombre (« 8 432 », « 52,3 ») ou, pour le sommeil, la phase (Profond, Paradoxal, Principal, Éveillé,
// Au lit, Endormi ; ou Deep, REM, Core, Awake, In Bed, Asleep).
//
// L'appli en tire un résumé par jour (gardé : carnet:sante-brut), puis ce que lisait l'onglet Santé du carnet de
// Bruce (ctx.jours, ctx.sante, ctx.pesees) : resumeSante. Fonctions pures, testées sans navigateur.

const TYPES = {
  pas: "pas", steps: "pas", stepcount: "pas",
  fc_repos: "fc", fcrepos: "fc", resting_hr: "fc", restingheartrate: "fc", fc: "fc",
  vfc: "vfc", hrv: "vfc", heartratevariability: "vfc", heartratevariabilitysdnn: "vfc",
  sommeil: "sommeil", sleep: "sommeil", sleepanalysis: "sommeil",
  poids: "poids", weight: "poids", bodymass: "poids",
};
const MOIS = { janv: 1, jan: 1, févr: 2, fevr: 2, fév: 2, feb: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6,
  juil: 7, jul: 7, août: 8, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, déc: 12, dec: 12 };

const deux = (n) => String(n).padStart(2, "0");
const isoLocal = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;

/** Une date du raccourci en Date (heure locale du téléphone), ou null. */
export function lireDate(txt) {
  const t = String(txt ?? "").trim().replace(/\u202f|\u00a0/g, " ");
  if (!t) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(t)) { const d = new Date(t.length === 10 ? `${t}T00:00:00` : t.replace(" ", "T")); return Number.isNaN(d.getTime()) ? null : d; }
  let m = t.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})(?:[^\d]+(\d{1,2})[:h](\d{2}))?/);
  if (m) { const a = Number(m[3]) < 100 ? 2000 + Number(m[3]) : Number(m[3]); return new Date(a, Number(m[2]) - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0)); }
  m = t.toLowerCase().match(/^(\d{1,2})\s+([a-zéû]+)\.?\s+(\d{4})(?:[^\d]+(\d{1,2})[:h](\d{2}))?/);
  if (m && MOIS[m[2].replace(/\.$/, "")]) return new Date(Number(m[3]), MOIS[m[2].replace(/\.$/, "")] - 1, Number(m[1]), Number(m[4] || 0), Number(m[5] || 0));
  return null;
}
const lireNombre = (txt) => { const v = parseFloat(String(txt ?? "").replace(/[\s\u202f\u00a0]/g, "").replace(",", ".").replace(/[^\d.-]/g, "")); return Number.isFinite(v) ? v : null; };

/** La phase de sommeil d'une valeur de Santé : profond, leger, paradoxal, eveil, lit, endormi ; null si inconnue. */
export function phaseDe(txt) {
  const t = String(txt ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/profond|deep/.test(t)) return "profond";
  if (/paradox|rem\b|^rem/.test(t)) return "paradoxal";
  if (/principal|core|leger|light/.test(t)) return "leger";
  if (/eveil|awake/.test(t)) return "eveil";
  if (/au lit|in ?bed|inbed/.test(t)) return "lit";
  if (/endormi|asleep|unspecified|sommeil/.test(t)) return "endormi";
  return null;
}

// Minutes couvertes par une liste d'intervalles [début, fin] en ms, sans compter deux fois un chevauchement
// (deux sources, l'iPhone et le bracelet, écrivent parfois la même nuit).
function minutesUnion(iv) {
  const t = iv.slice().sort((a, b) => a[0] - b[0]);
  let tot = 0, d = null, f = null;
  for (const [a, b] of t) {
    if (f == null || a > f) { if (f != null) tot += f - d; d = a; f = b; } else f = Math.max(f, b);
  }
  if (f != null) tot += f - d;
  return Math.round(tot / 60000);
}

/**
 * Le texte du raccourci (ou un JSON { jours: {...} } déjà résumé) en { jours: { "AAAA-MM-JJ": {...} }, lignes, ignorees }.
 * Par jour : pas, fc, vfc, poids, sommeil (minutes endormi), profond, leger, paradoxal, eveil, couche, leve ("HH:MM").
 */
export function lireExport(texte) {
  const brut = String(texte ?? "").trim();
  if (brut.startsWith("{")) {
    try { const j = JSON.parse(brut); if (j && typeof j.jours === "object") return { jours: j.jours, lignes: Object.keys(j.jours).length, ignorees: 0 }; } catch {}
  }
  const jours = {}, nuits = {}, vfc = {};
  let lignes = 0, ignorees = 0;
  const du = (j) => (jours[j] ||= {});
  for (const l of brut.split(/\r?\n/)) {
    if (!l.trim()) continue;
    const p = l.split(/[|;\t]/).map((x) => x.trim());
    const type = TYPES[(p[0] || "").toLowerCase().replace(/[\s-]/g, "").replace(/^hkquantitytypeidentifier|^hkcategorytypeidentifier/, "")]
      || TYPES[(p[0] || "").toLowerCase()];
    const debut = lireDate(p[1]), fin = lireDate(p[2]) || debut;
    if (!type || !debut) { ignorees++; continue; }
    lignes++;
    if (type === "sommeil") {
      const ph = phaseDe(p[3]);
      if (!ph || !(fin > debut)) { ignorees++; lignes--; continue; }
      // La nuit appartient au jour du réveil : fin + 6 h (une sieste compte pour sa journée).
      const j = isoLocal(new Date(fin.getTime() + 6 * 36e5));
      ((nuits[j] ||= {})[ph] ||= []).push([debut.getTime(), fin.getTime()]);
      continue;
    }
    const v = lireNombre(p[3]);
    if (v == null) { ignorees++; lignes--; continue; }
    const j = isoLocal(debut);
    if (type === "pas") du(j).pas = (du(j).pas || 0) + Math.round(v);
    else if (type === "fc") du(j).fc = Math.round(v);
    else if (type === "vfc") (vfc[j] ||= []).push(v);
    else if (type === "poids" && v > 30 && v < 250) du(j).poids = Math.round(v * 100) / 100;
  }
  for (const [j, vs] of Object.entries(vfc)) du(j).vfc = Math.round(vs.reduce((a, b) => a + b, 0) / vs.length);
  for (const [j, n] of Object.entries(nuits)) {
    const d = du(j), stades = ["profond", "leger", "paradoxal"].filter((k) => n[k]);
    for (const k of [...stades, "eveil"]) if (n[k]) d[k] = minutesUnion(n[k]);
    // Endormi : les phases si le bracelet les donne, sinon « endormi », sinon le temps au lit.
    const endormi = stades.length ? [...stades.flatMap((k) => n[k]), ...(n.endormi || [])] : n.endormi || n.lit || [];
    if (!endormi.length) continue;
    d.sommeil = minutesUnion(endormi);
    const debut = Math.min(...endormi.map((x) => x[0])), fin = Math.max(...endormi.map((x) => x[1]));
    d.couche = new Date(debut).toTimeString().slice(0, 5);
    d.leve = new Date(fin).toTimeString().slice(0, 5);
  }
  return { jours, lignes, ignorees };
}

/** L'import ajouté à ce qu'on avait : un jour importé remplace ses mesures, les autres jours restent. */
export function fusionner(ancien, nouveau, maintenant = new Date().toISOString()) {
  const jours = { ...(ancien?.jours || {}) };
  for (const [j, d] of Object.entries(nouveau?.jours || {})) jours[j] = { ...(jours[j] || {}), ...d };
  return { jours, maj: maintenant };
}

const ecartType = (vs) => { const m = vs.reduce((a, b) => a + b, 0) / vs.length; return Math.sqrt(vs.reduce((a, b) => a + (b - m) ** 2, 0) / vs.length); };
const enMin = (hhmm) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/**
 * Ce que lisait l'onglet Santé du carnet de Bruce, tiré des jours importés.
 * @returns {{ jours, sante, pesees } | null}  null sans aucune donnée importée.
 */
export function resumeSante(brut, aujourdhui, reglages = {}) {
  const tous = Object.entries(brut?.jours || {}).sort((a, b) => a[0].localeCompare(b[0]));
  if (!tous.length) return null;
  const depuis = new Date(Date.parse(aujourdhui) - 365 * 864e5).toISOString().slice(0, 10);
  const cibleSommeil = Number(reglages.sommeilCible) || 450, ciblePas = Number(reglages.pasCible) || 8000;
  const jours = tous.filter(([j]) => j >= depuis && j <= aujourdhui).map(([j, d]) => {
    const x = { j, ...d };
    delete x.poids;
    // L'heure du coucher en minutes après 18 h (courbe « Heure de coucher » du carnet).
    if (d.couche) x.coucher = (enMin(d.couche) - 1080 + 1440) % 1440;
    return x;
  });
  // Repères sur 30 jours : FC au repos moyenne, VFC habituelle (moyenne ± écart type), posés sur chaque jour mesuré.
  const il30 = new Date(Date.parse(aujourdhui) - 30 * 864e5).toISOString().slice(0, 10);
  const r30 = jours.filter((x) => x.j >= il30);
  const fcs = r30.map((x) => x.fc).filter((v) => v != null), vfcs = r30.map((x) => x.vfc).filter((v) => v != null);
  const fc30 = fcs.length >= 3 ? Math.round(fcs.reduce((a, b) => a + b, 0) / fcs.length) : null;
  if (vfcs.length >= 5) {
    const m = vfcs.reduce((a, b) => a + b, 0) / vfcs.length, e = ecartType(vfcs);
    for (const x of jours) if (x.vfc != null) { x.vfc_bas = Math.round(m - e); x.vfc_haut = Math.round(m + e); }
  }
  // Dette de sommeil sur les 7 dernières nuits mesurées, régularité du coucher sur 14.
  const nuits7 = jours.filter((x) => x.sommeil != null).slice(-7);
  const dette = nuits7.reduce((a, x) => a + Math.max(0, cibleSommeil - x.sommeil), 0);
  const c14 = jours.filter((x) => x.coucher != null).slice(-14);
  let regularite = null;
  if (c14.length >= 4) {
    const vs = c14.map((x) => x.coucher), m = vs.reduce((a, b) => a + b, 0) / vs.length, t = Math.round(m + 1080) % 1440;
    regularite = { heure: `${deux(Math.floor(t / 60))}:${deux(t % 60)}`, ecart: Math.round(ecartType(vs)), nuits: c14.length };
  }
  const pesees = tous.filter(([, d]) => d.poids).map(([j, d]) => [j, d.poids]);
  return {
    jours,
    pesees,
    sante: {
      jour: aujourdhui,
      montre: tous[tous.length - 1][0],
      maj: brut.maj || null,
      cibles: { pas: ciblePas, seances: 3, intensif: 150, sommeil: cibleSommeil },
      fc30, dette, nuits: nuits7.length, regularite,
      routine: [], objectifs: [], alertes: [],
    },
  };
}
