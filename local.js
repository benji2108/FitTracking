// Le carnet autonome : tout vit sur le téléphone, rien ne vient d'un PC ni d'une base.
//
// Chez Bruce, un PC poussait un « contexte » (programme, liste des exercices, supersets, données de la montre…).
// Ici ce contexte est construit sur place (construireContexte) à partir :
//   - du catalogue d'exercices ci-dessous (groupe musculaire, secondaires, séance, schéma par défaut) ;
//   - du programme Push / Pull / Legs, modifiable dans l'appli (carnet:programme) ;
//   - des exercices ajoutés à la main (carnet:exos-perso) ;
//   - des données de Santé (Apple) importées par le raccourci iOS (sante-import.js).
// Fonctions pures : testées sans navigateur.

// Groupe principal, secondaires (½ série chacun), séance d'origine, schéma par défaut, alias pour la recherche.
// Les groupes sont ceux de la silhouette (ZONES d'app.js).
const E = (nom, groupe, secondaires, seance, series, reps, alias = "") => ({ nom, groupe, secondaires, seance, schema: { series, reps }, alias });

export const CATALOGUE = [
  // ── Push
  E("Développé couché barre", "pecs", ["triceps", "épaules"], "push", 4, 6, "bench press"),
  E("Développé couché haltères", "pecs", ["triceps", "épaules"], "push", 4, 8, "dumbbell bench"),
  E("Développé couché guidé", "pecs", ["triceps", "épaules"], "push", 4, 8, "smith bench"),
  E("Développé incliné barre", "pecs", ["triceps", "épaules"], "push", 4, 8, "incline bench"),
  E("Développé incliné haltères", "pecs", ["triceps", "épaules"], "push", 3, 10, "incline dumbbell"),
  E("Développé incliné Smith", "pecs", ["triceps", "épaules"], "push", 3, 10, "smith incline"),
  E("Écarté machine", "pecs", [], "push", 3, 12, "pec deck butterfly fly"),
  E("Écarté poulie", "pecs", [], "push", 3, 12, "cable fly crossover"),
  E("Écarté poulie haute", "pecs", [], "push", 3, 12, "high to low fly"),
  E("Écarté haltères", "pecs", [], "push", 3, 12, "dumbbell fly"),
  E("Dips", "pecs", ["triceps", "épaules"], "push", 3, 10, "dips"),
  E("Pompes", "pecs", ["triceps", "épaules"], "push", 3, 15, "push up"),
  E("Développé militaire", "épaules", ["triceps"], "push", 4, 8, "overhead press shoulder press"),
  E("Développé épaules haltères", "épaules", ["triceps"], "push", 3, 10, "dumbbell shoulder press"),
  E("Élévations latérales haltères", "épaules", [], "push", 3, 15, "lateral raise"),
  E("Élévations latérales poulie", "épaules", [], "push", 3, 15, "cable lateral raise"),
  E("Triceps poulie basse", "triceps", [], "push", 3, 12, "pushdown extension corde"),
  E("Triceps poulie derrière la tête", "triceps", [], "push", 3, 12, "overhead extension"),
  E("Extension triceps allongé haltère", "triceps", [], "push", 3, 12, "skull crusher barre front"),
  E("Kickback triceps", "triceps", [], "push", 3, 12, "kickback"),
  // ── Pull
  E("Tractions", "dorsaux", ["biceps", "haut du dos"], "pull", 4, 8, "pull up chin up"),
  E("Tirage vertical", "dorsaux", ["biceps"], "pull", 4, 10, "lat pulldown"),
  E("Tirage horizontal prise serrée", "haut du dos", ["dorsaux", "biceps"], "pull", 4, 10, "seated row rowing assis"),
  E("Tirage horizontal prise moyenne", "haut du dos", ["dorsaux", "biceps"], "pull", 4, 10, "seated row rowing assis"),
  E("Rowing barre", "haut du dos", ["dorsaux", "biceps", "lombaires"], "pull", 4, 8, "barbell row"),
  E("Rowing haltère", "haut du dos", ["dorsaux", "biceps"], "pull", 3, 10, "dumbbell row one arm"),
  E("Rowing unilatéral poulie à genoux", "dorsaux", ["biceps"], "pull", 3, 12, "single arm cable row"),
  E("Rowing inversé", "haut du dos", ["biceps"], "pull", 3, 10, "inverted row"),
  E("Pullover poulie", "dorsaux", [], "pull", 3, 12, "straight arm pulldown"),
  E("Pullover haltère", "dorsaux", ["pecs"], "pull", 3, 12, "dumbbell pullover"),
  E("Face pull", "épaules arrière", ["haut du dos"], "pull", 3, 15, "face pull"),
  E("Écarté inversé machine", "épaules arrière", ["haut du dos"], "pull", 3, 15, "reverse pec deck"),
  E("Oiseau haltères", "épaules arrière", ["haut du dos"], "pull", 3, 15, "rear delt fly"),
  E("Haussement d'épaules", "haut du dos", [], "pull", 3, 12, "shrug trapèzes"),
  E("Curl biceps", "biceps", ["avant-bras"], "pull", 3, 10, "dumbbell curl"),
  E("Curl barre", "biceps", ["avant-bras"], "pull", 3, 10, "barbell curl"),
  E("Curl marteau", "biceps", ["avant-bras"], "pull", 3, 12, "hammer curl"),
  E("Curl biceps poulie", "biceps", [], "pull", 3, 12, "cable curl"),
  E("Curl incliné haltères", "biceps", [], "pull", 3, 12, "incline curl"),
  E("Curl pupitre", "biceps", [], "pull", 3, 12, "preacher curl"),
  E("Curl inversé", "avant-bras", ["biceps"], "pull", 3, 12, "reverse curl"),
  E("Extension lombaire au banc", "lombaires", ["fessiers", "ischios"], "pull", 3, 12, "back extension"),
  // ── Legs
  E("Squat barre", "quadriceps", ["fessiers", "adducteurs", "lombaires"], "legs", 4, 6, "back squat"),
  E("Presse à cuisses", "quadriceps", ["fessiers", "adducteurs"], "legs", 4, 10, "leg press"),
  E("Squat bulgare", "quadriceps", ["fessiers"], "legs", 3, 10, "bulgarian split squat fentes"),
  E("Fentes haltères", "quadriceps", ["fessiers"], "legs", 3, 10, "lunges"),
  E("Leg extension", "quadriceps", [], "legs", 3, 12, "leg extension"),
  E("Soulevé de terre", "ischios", ["fessiers", "lombaires", "haut du dos"], "legs", 3, 5, "deadlift"),
  E("Soulevé de terre roumain", "ischios", ["fessiers", "lombaires"], "legs", 3, 8, "romanian deadlift rdl"),
  E("Leg curl", "ischios", [], "legs", 3, 12, "seated leg curl"),
  E("Leg curl unijambe", "ischios", [], "legs", 3, 12, "single leg curl"),
  E("Hip thrust", "fessiers", ["ischios"], "legs", 3, 10, "hip thrust"),
  E("Adducteurs machine", "adducteurs", [], "legs", 3, 15, "adduction"),
  E("Abducteurs machine", "fessiers", [], "legs", 3, 15, "abduction"),
  E("Mollets", "mollets", [], "legs", 4, 12, "calf raise"),
  E("Crunch poulie", "abdos", [], "legs", 3, 15, "cable crunch"),
  E("Relevé de jambes suspendu", "abdos", [], "legs", 3, 12, "hanging leg raise"),
];

// Le programme de départ : un Push / Pull / Legs classique de salle, que l'utilisateur modifie dans l'appli.
// Chaque entrée : { nom, series, reps } ; « ss » : le partenaire de superset (facultatif).
export const PROGRAMME_DEFAUT = {
  push: [
    { nom: "Développé couché barre", series: 4, reps: 6 },
    { nom: "Développé incliné haltères", series: 3, reps: 10 },
    { nom: "Développé épaules haltères", series: 3, reps: 10 },
    { nom: "Élévations latérales haltères", series: 3, reps: 15 },
    { nom: "Écarté poulie", series: 3, reps: 12 },
    { nom: "Triceps poulie basse", series: 3, reps: 12 },
  ],
  pull: [
    { nom: "Tractions", series: 4, reps: 8 },
    { nom: "Tirage horizontal prise serrée", series: 4, reps: 10 },
    { nom: "Tirage vertical", series: 3, reps: 10 },
    { nom: "Face pull", series: 3, reps: 15 },
    { nom: "Curl biceps", series: 3, reps: 10 },
    { nom: "Curl marteau", series: 3, reps: 12 },
  ],
  legs: [
    { nom: "Presse à cuisses", series: 4, reps: 10 },
    { nom: "Soulevé de terre roumain", series: 3, reps: 8 },
    { nom: "Leg curl", series: 3, reps: 12 },
    { nom: "Leg extension", series: 3, reps: 12 },
    { nom: "Squat bulgare", series: 3, reps: 10 },
    { nom: "Mollets", series: 4, reps: 12 },
  ],
};
export const SEANCES = ["push", "pull", "legs"];

// Demi-vie de la fatigue par groupe (heures), même modèle que le carnet de Bruce : bras et épaules 24 h,
// pecs et dos 30 h, jambes 48 h.
export const DEMI_VIE = {
  biceps: 24, triceps: 24, "avant-bras": 24, "épaules": 24, "épaules arrière": 24, abdos: 24, cou: 24,
  pecs: 30, dorsaux: 30, "haut du dos": 30, lombaires: 30,
  quadriceps: 48, ischios: 48, fessiers: 48, adducteurs: 48, mollets: 48,
};
export const GROUPES = Object.keys(DEMI_VIE).filter((g) => g !== "cou");

/** Le programme lu, nettoyé : trois séances, des entrées valides (séries 1-10, répétitions 1-100). */
export function programmeValide(p) {
  const out = {};
  for (const s of SEANCES) {
    const l = Array.isArray(p?.[s]) ? p[s] : PROGRAMME_DEFAUT[s];
    out[s] = l.filter((x) => x && typeof x.nom === "string" && x.nom.trim()).map((x) => ({
      nom: x.nom.trim(),
      series: Math.max(1, Math.min(10, Math.round(Number(x.series) || 3))),
      reps: Math.max(1, Math.min(900, Math.round(Number(x.reps) || 10))),
      // Haut de la fourchette (« 8–12 ») et charge de départ (kg, tant que l'exercice n'a aucune séance notée).
      ...(Number(x.repsMax) > Number(x.reps) ? { repsMax: Math.min(900, Math.round(Number(x.repsMax))) } : {}),
      ...(Number.isFinite(Number(x.charge)) && x.charge !== null && x.charge !== "" && Number(x.charge) >= 0 ? { charge: Math.round(Number(x.charge) * 4) / 4 } : {}),
      ...(x.ss ? { ss: String(x.ss) } : {}),
    }));
  }
  return out;
}

/** La fiche d'un exercice : celle du catalogue, sinon celle ajoutée à la main, sinon une fiche vide. */
export function exerciceDe(nom, perso = {}) {
  return CATALOGUE.find((x) => x.nom === nom) || (perso[nom] ? { nom, ...perso[nom] } : null);
}

/**
 * Le contexte qu'utilisait le carnet de Bruce (ctx), construit sur le téléphone.
 * @param programme  { push: [{nom, series, reps, ss}], pull: [...], legs: [...] }
 * @param perso      { nom: { groupe, secondaires, seance } } : exercices ajoutés à la main
 * @param sante      résultat de resumeSante (sante-import.js), ou null
 */
/** La rotation choisie dans Réglages : les trois séances, dans un ordre, puis éventuellement « repos ». */
import { formeDuJour } from "./forme.js";

export function rotationValide(r) {
  if (!Array.isArray(r)) return [...SEANCES];
  const s = r.filter((x) => SEANCES.includes(x));
  if (s.length !== 3 || new Set(s).size !== 3) return [...SEANCES];
  return r[3] === "repos" ? [...s, "repos"] : s;
}

export function construireContexte({ programme, perso = {}, sante = null, rotation = null } = {}) {
  const prog = programmeValide(programme);
  const exercices = new Map();
  for (const x of CATALOGUE) exercices.set(x.nom, { ...x, schema: { ...x.schema } });
  for (const [nom, x] of Object.entries(perso || {})) if (!exercices.has(nom))
    exercices.set(nom, { nom, groupe: x.groupe || "", secondaires: x.secondaires || [], seance: x.seance || "autre", alias: "" });
  // Le schéma visé est celui du programme (il prime sur le défaut du catalogue) ; la séance aussi.
  const supersets = {};
  for (const s of SEANCES) for (const e of prog[s]) {
    const x = exercices.get(e.nom) || { nom: e.nom, groupe: "", secondaires: [], alias: "" };
    exercices.set(e.nom, { ...x, seance: s, schema: { series: e.series, reps: e.reps, ...(e.repsMax ? { repsMax: e.repsMax } : {}), ...(e.charge != null ? { charge: e.charge } : {}) } });
    if (e.ss && prog[s].some((y) => y.nom === e.ss)) { supersets[e.nom] = e.ss; supersets[e.ss] = e.nom; }
  }
  const ctx = {
    local: true,
    programme: Object.fromEntries(SEANCES.map((s) => [s, prog[s].map((e) => e.nom)])),
    exercices: [...exercices.values()],
    supersets,
    schema: { series: 3, reps: 10 },
    rotation: rotationValide(rotation),
    demi_vie: { ...DEMI_VIE },
  };
  if (sante) Object.assign(ctx, sante);   // jours, sante, pesees (sante-import.js)
  // La forme du jour (forme.js) : la carte de Tony en haut de la séance, tirée des mesures Garmin du matin.
  if (sante?.sante?.jour) { ctx.aujourdhui = sante.sante.jour; const f = formeDuJour({ jours: sante.jours, sante: sante.sante, jour: sante.sante.jour }); if (f) ctx.conseil = f; }
  return ctx;
}
