// La forme du jour, avant la séance : Tony lit les mesures Garmin du matin (Body Battery, VFC, FC au repos, nuit) et
// dit s'il faut pousser, suivre le plan ou lever le pied. Calculé sur le téléphone, sans appel à Claude : la carte
// est là dès l'ouverture. Fonction pure, testée sans navigateur (test/forme.test.mjs).
//
// Chaque mesure donne des points : + forme, − fatigue. Le total choisit le niveau, avec les mêmes classes que le
// conseil du PC de Bruce : intense (pousser), modere (le plan), leger (lever le pied), repos (séance légère ou rien).

const hm = (m) => { const t = Math.round(m); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")}`; };

/**
 * @param {{ jours: object[], sante: object, jour: string }} o  jours et sante : résultat de resumeSante
 * @returns {{ titre, niveau, texte, texteRepos, forme: string[], fatigue: string[], fond: string[], score: number, local: true } | null}
 *   null si aucune mesure de ce matin n'est arrivée (la nuit ou la Body Battery du jour).
 */
export function formeDuJour({ jours = [], sante = {}, jour } = {}) {
  const d = jours.find((x) => x.j === jour);
  if (!d || (d.sommeil == null && d.bb == null && d.vfc == null)) return null;
  const cible = sante?.cibles?.sommeil || 450;
  const forme = [], fatigue = [], fond = [];
  let score = 0;
  const plus = (n, t) => { score += n; forme.push(t); };
  const moins = (n, t) => { score -= n; fatigue.push(t); };

  if (d.bb != null) {
    if (d.bb >= 75) plus(1, `Body Battery ${d.bb}`);
    else if (d.bb < 40) moins(2, `Body Battery basse (${d.bb})`);
    else if (d.bb < 55) moins(1, `Body Battery moyenne (${d.bb})`);
  }
  if (d.vfc != null && d.vfc_bas != null) {
    const demi = (d.vfc_haut - d.vfc_bas) / 2;
    if (d.vfc > d.vfc_haut) plus(1, `VFC haute (${d.vfc} ms)`);
    else if (d.vfc < d.vfc_bas - demi) moins(2, `VFC bien sous ton habituel (${d.vfc} ms)`);
    else if (d.vfc < d.vfc_bas) moins(1, `VFC sous ton habituel (${d.vfc} ms)`);
  }
  if (d.fc != null && sante?.fc30) {
    const e = d.fc - sante.fc30;
    if (e >= 5) moins(2, `FC au repos haute (${d.fc} bpm, +${e})`);
    else if (e >= 3) moins(1, `FC au repos un peu haute (${d.fc} bpm)`);
    else if (e <= -2) plus(1, `FC au repos basse (${d.fc} bpm)`);
  }
  if (d.sommeil != null) {
    if (d.sommeil < cible - 90) moins(2, `nuit courte (${hm(d.sommeil)})`);
    else if (d.sommeil < cible - 45) moins(1, `nuit un peu courte (${hm(d.sommeil)})`);
    else if (d.sommeil >= cible && (d.score == null || d.score >= 80)) plus(1, `bonne nuit (${hm(d.sommeil)}${d.score ? `, score ${d.score}` : ""})`);
    if (d.score != null && d.score < 60) moins(1, `sommeil de mauvaise qualité (score ${d.score})`);
  }
  if ((sante?.dette || 0) >= 300) fond.push(`dette de sommeil sur 7 nuits : ${hm(sante.dette)}`);

  let niveau, texte;
  if (score >= 2) {
    niveau = "intense";
    texte = "Grosse forme ce matin : c'est le jour pour progresser. Tente +2,5 kg (ou +1 rep) sur tes premiers exercices si la dernière série de la fois d'avant était propre.";
  } else if (score >= -1) {
    niveau = "modere";
    texte = "Forme normale : suis le plan, charges de la dernière fois, et garde 1 à 2 reps en réserve sur la dernière série.";
  } else if (score >= -3) {
    niveau = "leger";
    texte = "Un peu de fatigue : garde tes charges sans chercher le record, retire une série sur les gros exercices et reste à 2 reps en réserve.";
  } else {
    niveau = "repos";
    texte = "Ton corps est fatigué : séance légère (environ −10 % de charge, rien à l'échec) ou décale d'un jour. Mieux vaut une séance de moins qu'une blessure.";
  }
  const texteRepos = score <= -2
    ? "Jour de repos, et tu en as besoin : couche-toi tôt ce soir, mange bien, un peu de marche suffit."
    : "Jour de repos selon la rotation : posture, étirements et un peu de marche. Demain tu reprends.";
  return { titre: "Tony", niveau, texte, texteRepos, forme, fatigue, fond, score, local: true };
}

/** Une ligne pour le contexte de Tony (questions posées dans l'onglet Tony). */
export function texteForme(f) {
  if (!f) return "";
  const n = { intense: "grosse forme", modere: "forme normale", leger: "un peu fatigué", repos: "très fatigué" }[f.niveau];
  return `Forme ce matin (mesures Garmin) : ${n}${f.forme.length ? ` ; + ${f.forme.join(", ")}` : ""}${f.fatigue.length ? ` ; − ${f.fatigue.join(", ")}` : ""}.`;
}
