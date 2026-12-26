// Analyse d'une série filmée : à partir des points du corps (MediaPipe Pose, 33 repères normalisés), compte les
// répétitions, mesure l'amplitude et la durée de chaque montée (phase concentrique), repère quelques défauts, et
// juge la charge par la perte de vitesse : quand la montée ralentit nettement par rapport aux premières
// répétitions, on approche de l'échec (principe de l'entraînement basé sur la vitesse).
//
// Pur calcul, sans DOM : video.js lui donne les repères image par image (pousser), et lit l'état et le bilan.
// Les seuils sont des repères de salle, pas des mesures de laboratoire : la caméra d'un téléphone voit mal la
// profondeur, d'où des profils pensés pour une vue de profil (ou de face pour les élévations et les tractions).

// Indices BlazePose.
const P = { nez: 0, epauleG: 11, epauleD: 12, coudeG: 13, coudeD: 14, poignetG: 15, poignetD: 16,
  hancheG: 23, hancheD: 24, genouG: 25, genouD: 26, chevilleG: 27, chevilleD: 28 };
const COTE = {
  G: { epaule: P.epauleG, coude: P.coudeG, poignet: P.poignetG, hanche: P.hancheG, genou: P.genouG, cheville: P.chevilleG },
  D: { epaule: P.epauleD, coude: P.coudeD, poignet: P.poignetD, hanche: P.hancheD, genou: P.genouD, cheville: P.chevilleD },
};

/** Angle en degrés au sommet b du triangle a-b-c (coordonnées normalisées ; x corrigé du rapport d'image). */
export function angle(a, b, c, ratio = 1) {
  const v1 = [(a.x - b.x) * ratio, a.y - b.y], v2 = [(c.x - b.x) * ratio, c.y - b.y];
  const n = Math.hypot(...v1) * Math.hypot(...v2);
  if (!n) return NaN;
  return (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / n))) * 180) / Math.PI;
}

// Les profils. `mesure` rend l'angle suivi ; `depart` et `fin` sont les angles visés aux deux bouts du mouvement
// (la position de départ, et l'autre bout) ; `concentrique` dit quelle moitié est la montée (l'effort) : « aller »
// (départ → fin) ou « retour ». `points` : les repères qui doivent être bien vus. `defaut` : un contrôle image par
// image, qui rend un code de défaut ou null ; `conseils` : ce que la voix dit pour chaque code.
const PROFILS = [
  {
    id: "curl", motif: /^(?!.*leg).*curl/i, vue: "de profil, bras visible en entier",
    points: ["epaule", "coude", "poignet", "hanche"],
    mesure: (l, c) => angle(l[c.epaule], l[c.coude], l[c.poignet]),
    depart: 150, fin: 55, concentrique: "aller",
    // Le coude part en avant : le bras s'écarte du tronc.
    defaut: (l, c, p) => (p > 0.5 && angle(l[c.hanche], l[c.epaule], l[c.coude]) > 35 ? "coudes" : null),
    conseils: { fin: "Monte plus haut", depart: "Tends complètement les bras en bas", coudes: "Garde les coudes collés au corps" },
  },
  {
    id: "developpe", motif: /d[ée]velopp[ée] (épaules|militaire)|overhead|shoulder press/i, vue: "de profil ou de face, bras visibles",
    points: ["epaule", "coude", "poignet"],
    mesure: (l, c) => angle(l[c.epaule], l[c.coude], l[c.poignet]),
    depart: 85, fin: 160, concentrique: "aller",
    defaut: () => null,
    conseils: { fin: "Verrouille les bras en haut", depart: "Redescends jusqu'aux épaules" },
  },
  {
    id: "elevations", motif: /[ée]l[ée]vations? lat[ée]rales?/i, vue: "de face, corps entier",
    points: ["epaule", "coude", "hanche"],
    mesure: (l, c) => angle(l[c.hanche], l[c.epaule], l[c.coude]),
    depart: 20, fin: 85, concentrique: "aller",
    defaut: (l, c, p, a) => (a > 110 ? "haut" : null),
    conseils: { fin: "Monte jusqu'à hauteur d'épaules", depart: "Redescends les bras le long du corps", haut: "Pas plus haut que les épaules" },
  },
  {
    id: "squat", motif: /squat|fente|lunge/i, vue: "bien de profil (pas de face), corps entier",
    points: ["hanche", "genou", "cheville"],
    mesure: (l, c) => angle(l[c.hanche], l[c.genou], l[c.cheville]),
    depart: 165, fin: 95, concentrique: "retour",
    defaut: () => null,
    conseils: { fin: "Descends plus bas", depart: "Remonte jusqu'en haut, jambes tendues" },
  },
  {
    id: "rdl", motif: /soulev[ée] de terre roumain|rdl|romanian/i, vue: "bien de profil (pas de face), corps entier",
    points: ["epaule", "hanche", "genou", "cheville"],
    mesure: (l, c) => angle(l[c.epaule], l[c.hanche], l[c.genou]),
    depart: 165, fin: 105, concentrique: "retour",
    // Les genoux plient trop : le mouvement tourne au squat.
    defaut: (l, c, p) => (p > 0.6 && angle(l[c.hanche], l[c.genou], l[c.cheville]) < 135 ? "genoux" : null),
    conseils: { fin: "Descends un peu plus, fesses en arrière", depart: "Redresse-toi complètement en haut", genoux: "Garde les jambes presque tendues" },
  },
  {
    id: "tractions", motif: /traction|pull-?up|chin-?up/i, vue: "de face ou de dos, bras visibles",
    points: ["epaule", "coude", "poignet"],
    mesure: (l, c) => angle(l[c.epaule], l[c.coude], l[c.poignet]),
    depart: 150, fin: 70, concentrique: "aller",
    defaut: () => null,
    conseils: { fin: "Monte plus haut, menton au-dessus de la barre", depart: "Descends bras tendus" },
  },
];

/** Le profil d'un exercice, ou null s'il ne se filme pas encore. */
export const profilDe = (nom) => PROFILS.find((p) => p.motif.test(String(nom || ""))) || null;
export const exercicesFilmables = () => PROFILS.map((p) => p.id);

// Seuils de comptage, en progression (0 = départ, 1 = fin) : une répétition va jusqu'à HAUT puis revient sous BAS.
const HAUT = 0.85, BAS = 0.15, MOITIE = 0.5;
const VISIBLE = 0.5;   // visibilité minimale d'un repère (MediaPipe la donne de 0 à 1)

/** Réserve estimée (répétitions encore possibles) d'après la perte de vitesse, repère grossier. */
export function reserveDePerte(perte) {
  if (perte == null) return null;
  return perte < 0.15 ? 4 : perte < 0.25 ? 3 : perte < 0.35 ? 2 : perte < 0.45 ? 1 : 0;
}

/**
 * Le bilan d'une série : { reps, partielles, durees, perte, reserve, verdict, texte, defauts }.
 * `vise` : les répétitions visées (pour juger la charge).
 */
export function bilanSerie({ reps, partielles = 0, durees = [], defauts = {} }, vise) {
  const ref = durees.length >= 2 ? Math.min(durees[0], durees[1]) : durees[0];
  const pertes = durees.map((d) => Math.max(0, 1 - ref / d));
  const fin = pertes.slice(-2);
  const perte = durees.length >= 3 ? fin.reduce((s, x) => s + x, 0) / fin.length : null;
  const reserve = reserveDePerte(perte);
  let verdict = "inconnu", texte = "Pas assez de répétitions mesurées pour juger la charge.";
  if (perte != null) {
    if (vise && reps < vise - 1 && perte > 0.35) { verdict = "lourd"; texte = `Trop lourd : ${reps} sur ${vise}, et la montée a ralenti de ${Math.round(perte * 100)} %. Baisse d'un cran.`; }
    else if (perte > 0.5) { verdict = "lourd"; texte = `Très proche de l'échec (montée ${Math.round(perte * 100)} % plus lente). Garde la charge mais ne force pas plus.`; }
    else if ((!vise || reps >= vise) && perte < 0.2) { verdict = "leger"; texte = `Trop léger : la vitesse a peu baissé (${Math.round(perte * 100)} %). Tu peux monter d'un cran.`; }
    else { verdict = "bon"; texte = `Bonne charge : la montée a ralenti de ${Math.round(perte * 100)} %, tu étais proche de ${reserve} en réserve.`; }
  }
  return { reps, partielles, durees, pertes, perte, reserve, verdict, texte, defauts };
}

/**
 * Le suivi d'une série. `pousser(lm, t, ratio)` à chaque image (lm : les 33 repères ; t en ms) rend une liste
 * d'événements : { type: "rep", n, duree, perte } | { type: "partielle" } | { type: "conseil", code, texte }
 * | { type: "derniere" }. `etat` : { reps, progression, angle, cote, vu }.
 */
export function suiviSerie(nom) {
  const profil = profilDe(nom);
  if (!profil) return null;
  const sens = profil.fin - profil.depart;
  const s = {
    reps: 0, partielles: 0, durees: [], defauts: {}, lissage: null, cote: null,
    phase: "depart",      // "depart" (sous BAS), "aller" (en route vers la fin), "fin" (au-dessus de HAUT), "retour"
    pMax: 0, pMinDepart: 0, tQuitteDepart: null, tQuitteFin: null, tArriveFin: null,
    defautsRep: {}, imagesRep: 0, derniereDite: false, dits: new Set(), dernierConseil: 0,
  };
  const etat = { reps: 0, progression: 0, angle: null, cote: null, vu: false };

  function choisirCote(lm) {
    const score = (c) => profil.points.reduce((t, k) => t + (lm[COTE[c][k]]?.visibility ?? 0), 0);
    const g = score("G"), d = score("D");
    // Collant : on ne change de côté que si l'autre est nettement mieux vu.
    if (!s.cote || (s.cote === "G" ? d > g + 0.6 : g > d + 0.6)) s.cote = g >= d ? "G" : "D";
    return COTE[s.cote];
  }

  function conseil(code, t, evts) {
    if (t - s.dernierConseil < 2500) return;   // pas plus d'un conseil toutes les 2,5 s
    const texte = profil.conseils[code];
    if (!texte) return;
    s.dernierConseil = t;
    evts.push({ type: "conseil", code, texte });
  }

  function pousser(lm, t, ratio = 1) {
    const evts = [];
    if (!lm?.length) { etat.vu = false; return evts; }
    const c = choisirCote(lm);
    const vu = profil.points.every((k) => (lm[c[k]]?.visibility ?? 1) >= VISIBLE);
    etat.vu = vu; etat.cote = s.cote;
    if (!vu) return evts;
    const brut = profil.mesure(lm, c, ratio);
    if (!Number.isFinite(brut)) return evts;
    s.lissage = s.lissage == null ? brut : s.lissage * 0.55 + brut * 0.45;
    const a = s.lissage, p = (a - profil.depart) / sens;
    etat.angle = Math.round(a); etat.progression = Math.max(0, Math.min(1.2, p));

    if (s.phase !== "depart") s.pMax = Math.max(s.pMax, p);
    const d = profil.defaut?.(lm, c, p, a);
    if (s.phase !== "depart") { s.imagesRep++; if (d) s.defautsRep[d] = (s.defautsRep[d] || 0) + 1; }

    if (s.phase === "depart") {
      s.pMinDepart = Math.min(s.pMinDepart, p);
      if (p > BAS) { s.phase = "aller"; s.tQuitteDepart = t; s.pMax = p; s.defautsRep = {}; s.imagesRep = 0; }
      else s.tQuitteDepart = t;
    } else if (s.phase === "aller") {
      if (p >= HAUT) { s.phase = "fin"; s.tArriveFin = t; s.tQuitteFin = t; }
      else if (p <= BAS) {
        // Revenu sans atteindre la fin : une répétition partielle si elle est allée au moins à mi-chemin.
        if (s.pMax >= MOITIE) { s.partielles++; evts.push({ type: "partielle" }); conseil("fin", t, evts); }
        s.phase = "depart"; s.pMinDepart = p;
      }
    } else if (s.phase === "fin") {
      if (p >= HAUT) s.tQuitteFin = t;
      else s.phase = "retour";
    } else if (s.phase === "retour") {
      if (p >= HAUT) { s.phase = "fin"; s.tQuitteFin = t; }
      else if (p <= BAS) {
        // Une répétition complète.
        const duree = profil.concentrique === "aller" ? s.tArriveFin - s.tQuitteDepart : t - s.tQuitteFin;
        s.reps++; s.durees.push(Math.max(1, duree));
        for (const [code, n] of Object.entries(s.defautsRep)) if (n >= Math.max(2, s.imagesRep * 0.3)) s.defauts[code] = (s.defauts[code] || 0) + 1;
        const b = bilanSerie(s, null);
        const perte = b.pertes[b.pertes.length - 1] ?? 0;
        evts.push({ type: "rep", n: s.reps, duree, perte });
        // Les conseils de la répétition : un défaut vu, puis l'amplitude (fin pas tout à fait atteinte, départ pas
        // tout à fait retrouvé à la répétition d'avant).
        const code = Object.keys(s.defautsRep).find((k) => s.defautsRep[k] >= Math.max(2, s.imagesRep * 0.3));
        if (code) conseil(code, t, evts);
        else if (s.pMax < 1) conseil("fin", t, evts);
        else if (s.reps > 1 && s.pMinDepart > 0.05) conseil("depart", t, evts);
        if (!s.derniereDite && s.reps >= 3 && perte > 0.4) { s.derniereDite = true; evts.push({ type: "derniere" }); }
        s.phase = "depart"; s.pMinDepart = p;
      }
    }
    etat.reps = s.reps;
    return evts;
  }

  return { profil, etat, pousser, bilan: (vise) => bilanSerie(s, vise) };
}
