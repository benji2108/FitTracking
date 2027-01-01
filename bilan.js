// Le bilan du dimanche : à partir du dimanche 18 h, la première ouverture de l'appli demande à Tony le bilan de la
// semaine (lundi → dimanche). Les chiffres sont préparés ici (fonctions pures, test/bilan.test.mjs), Tony les commente :
// séances faites, exercices qui progressent ou stagnent, alimentation et poids, récupération, objectifs de la semaine
// suivante. Le bilan est gardé dans carnet:bilans-semaine (12 derniers) et lu dans l'onglet Progrès.

const deux = (n) => String(n).padStart(2, "0");
const iso = (d) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const plusJours = (j, n) => { const d = new Date(`${j}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
const e1rm = (c, r) => (c > 0 && r > 0 ? c * (1 + Math.min(r, 12) / 30) : 0);   // même règle que le carnet (app.js)
const moyenne = (vs) => { const v = vs.filter((x) => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const hm = (m) => { const t = Math.round(m); return `${Math.floor(t / 60)} h ${deux(t % 60)}`; };
const virgule = (v) => String(Math.round(v * 10) / 10).replace(".", ",");

/** La dernière semaine terminée (lundi → dimanche) dont le dimanche 18 h est passé, à l'heure locale. */
export function semaineBilan(maintenant = new Date()) {
  const d = new Date(maintenant);
  const recul = d.getDay() === 0 ? (d.getHours() >= 18 ? 0 : 7) : d.getDay();   // jusqu'au dimanche voulu
  d.setDate(d.getDate() - recul);
  const dimanche = iso(d);
  return { lundi: plusJours(dimanche, -6), dimanche };
}

// Le meilleur effort d'une séance sur un exercice : 1RM estimé (charge), ou répétitions (poids du corps), ou durée.
function effort(e) {
  const S = e.series || [];
  if (S.some((x) => x.u === "s")) return { v: Math.max(...S.map((x) => x.r || 0)), u: "s" };
  const r1 = Math.max(0, ...S.map((x) => e1rm(x.c, x.r)));
  if (r1) return { v: r1, u: "kg" };
  return { v: Math.max(0, ...S.map((x) => x.r || 0)), u: "reps" };
}
const resume = (e) => (e.series || []).map((x) => (x.u === "s" ? `${x.r} s` : `${x.c ? `${virgule(x.c)}×` : ""}${x.r}`)).join(", ");

/**
 * Les chiffres de la semaine, en texte pour Tony.
 * @param {{ lundi: string, seances: object[], jours?: object[], pesees?: [string, number][], repasDuJour?: (j: string) => {kcal, proteines, n}, cibles?: {kcal, proteines}|null, rotation?: string[] }} o
 */
export function statsSemaine({ lundi, seances = [], jours = [], pesees = [], repasDuJour = null, cibles = null, rotation = [] }) {
  const dimanche = plusJours(lundi, 6), avant = plusJours(lundi, -35);
  const faites = seances.filter((s) => s.exos?.some((e) => e.series?.length));
  const semaine = faites.filter((s) => s.jour >= lundi && s.jour <= dimanche).sort((a, b) => a.jour.localeCompare(b.jour));
  const L = [`Semaine du ${lundi} au ${dimanche}.`];
  const prevues = rotation.length ? Math.round(7 * rotation.filter((x) => x !== "repos").length / rotation.length) : null;
  L.push(`Séances faites : ${semaine.length}${prevues ? ` (la rotation en prévoit environ ${prevues})` : ""}${semaine.length ? ` — ${semaine.map((s) => `${s.jour} ${s.type}`).join(", ")}` : ""}.`);

  // Par exercice de la semaine : comparé au meilleur des 5 semaines d'avant ; stagnation sur les 3 dernières fois.
  const lignes = [], stagnent = [];
  const noms = [...new Set(semaine.flatMap((s) => s.exos.filter((e) => e.series?.length).map((e) => e.nom)))];
  for (const nom of noms) {
    const hist = faites.filter((s) => s.jour >= avant && s.jour <= dimanche)
      .map((s) => ({ jour: s.jour, e: s.exos.find((e) => e.nom === nom && e.series?.length) })).filter((x) => x.e)
      .sort((a, b) => a.jour.localeCompare(b.jour));
    const cette = hist.filter((x) => x.jour >= lundi), avantS = hist.filter((x) => x.jour < lundi);
    const best = (H) => H.reduce((m, x) => { const f = effort(x.e); return !m || f.v > m.v ? f : m; }, null);
    const b = best(cette), a = best(avantS);
    let verdict = "première fois récemment";
    if (a && b && a.u === b.u && a.v > 0) {
      const p = (b.v - a.v) / a.v * 100;
      verdict = p >= 1 ? `en progrès (+${Math.round(p)} %${b.u === "kg" ? `, 1RM estimé ${virgule(a.v)} → ${virgule(b.v)} kg` : ""})` : p <= -3 ? `en baisse (${Math.round(p)} %)` : "stable";
    }
    if (hist.length >= 3) {
      const t = hist.slice(-3).map((x) => effort(x.e).v);
      if (t[2] <= t[0] && t[1] <= t[0]) stagnent.push(nom);
    }
    lignes.push(`- ${nom} : ${cette.map((x) => resume(x.e)).join(" | ")} → ${verdict}`);
  }
  if (lignes.length) L.push("", "Exercices de la semaine (meilleure séance comparée aux 5 semaines d'avant) :", ...lignes);
  if (stagnent.length) L.push(`Sans progrès sur les 3 dernières séances : ${stagnent.join(", ")}.`);

  // Poids : la dernière pesée de la semaine, comparée à la dernière d'avant.
  const pS = pesees.filter(([j]) => j >= lundi && j <= dimanche), pA = pesees.filter(([j]) => j < lundi);
  if (pS.length) L.push("", `Poids : ${virgule(pS.at(-1)[1])} kg le ${pS.at(-1)[0]}${pA.length ? ` (avant : ${virgule(pA.at(-1)[1])} kg le ${pA.at(-1)[0]}, ${pS.at(-1)[1] - pA.at(-1)[1] >= 0 ? "+" : ""}${virgule(pS.at(-1)[1] - pA.at(-1)[1])} kg)` : ""}.`);
  else L.push("", `Poids : pas de pesée cette semaine${pA.length ? ` (dernière : ${virgule(pA.at(-1)[1])} kg le ${pA.at(-1)[0]})` : ""}.`);

  if (repasDuJour) {
    const R = Array.from({ length: 7 }, (_, k) => repasDuJour(plusJours(lundi, k))).filter((x) => x && x.n);
    if (R.length) L.push(`Alimentation : ${R.length} jour(s) notés sur 7, moyenne ${Math.round(moyenne(R.map((x) => x.kcal)))} kcal et ${Math.round(moyenne(R.map((x) => x.proteines)))} g de protéines${cibles ? ` (cibles ${cibles.kcal} kcal, ${cibles.proteines} g)` : ""}.`);
    else L.push("Alimentation : aucun repas noté cette semaine.");
  }

  // Récupération : moyennes de la semaine, comparées à la semaine d'avant.
  const sur = (de, a) => jours.filter((x) => x.j >= de && x.j <= a);
  const S1 = sur(lundi, dimanche), S0 = sur(plusJours(lundi, -7), plusJours(lundi, -1));
  const champs = [["sommeil", "sommeil", hm], ["score", "score sommeil", Math.round], ["bb", "Body Battery max", Math.round], ["vfc", "VFC", (v) => `${Math.round(v)} ms`],
    ["fc", "FC au repos", (v) => `${Math.round(v)} bpm`], ["stress", "stress", Math.round], ["pas", "pas", (v) => Math.round(v).toLocaleString("fr-FR")]];
  const rec = champs.map(([k, nom, f]) => {
    const m1 = moyenne(S1.map((x) => x[k])), m0 = moyenne(S0.map((x) => x[k]));
    return m1 == null ? "" : `${nom} ${f(m1)}${m0 != null ? ` (semaine d'avant ${f(m0)})` : ""}`;
  }).filter(Boolean);
  if (rec.length) L.push(`Récupération, moyennes Garmin : ${rec.join(", ")}.`);
  return L.join("\n");
}

/** La demande faite à Tony, avec les chiffres. */
export function demandeBilan(stats) {
  return `C'est le bilan du dimanche. Voici les chiffres de ma semaine :\n\n${stats}\n\n`
    + "Fais-moi le bilan, court et concret, en 5 parties titrées en gras : **La semaine** (séances faites, régularité), "
    + "**Ce qui progresse / ce qui stagne** (exercices précis, chiffres ; pour un exercice qui stagne, une solution), "
    + "**Alimentation et poids** (par rapport à ma prise de masse), **Récupération** (sommeil, Body Battery, VFC), "
    + "**Objectifs de la semaine** (3 objectifs chiffrés). Félicite ce qui le mérite, sans flatter.";
}
