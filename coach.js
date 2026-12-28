// Coach Tony, par l'API Claude, directement depuis le téléphone.
//
// Chez Bruce, un service de son serveur faisait répondre Tony. Ici le téléphone appelle l'API Messages
// lui-même, avec la clé API de l'utilisateur (Réglages), gardée dans le localStorage de l'iPhone et envoyée
// seulement à api.anthropic.com. Le SDK officiel est embarqué tel quel (vendor/anthropic.mjs, construit par
// esbuild depuis @anthropic-ai/sdk) : pas d'étape de build, et l'appli marche hors ligne pour le reste.
//
// Tony reçoit : le fil du jour, le contexte (programme, séances récentes, santé), et la séance en cours.
// Il termine sa réponse par une ligne « HUMEUR: … » qui choisit son portrait ; elle est retirée du texte.

import Anthropic from "./vendor/anthropic.mjs";

export const MODELE_TONY = "claude-opus-5-6";
const HUMEURS = ["neutre", "content", "sceptique", "severe", "repos"];

export const SYSTEME_TONY = `Tu es Coach Tony, le coach de musculation personnel de l'utilisateur, dans son carnet d'entraînement sur iPhone.

Ton style : direct, exigeant mais bienveillant, tutoiement, en français. Tu parles comme un vrai coach de salle : concret, chiffré, sans blabla. Réponses courtes (3 à 8 phrases ou une courte liste), sauf si on te demande un plan détaillé. Markdown léger autorisé (gras, listes).

Ce que tu sais faire :
- dire quoi faire aujourd'hui (séance du jour selon la rotation Push / Pull / Legs, charges visées d'après la dernière fois et la réserve notée) ;
- juger une séance en cours ou finie, repérer une stagnation, proposer un ajustement (charge, répétitions, exercice de remplacement) ;
- tenir compte de la récupération, du sommeil, de la fréquence cardiaque au repos et de la VFC quand elles sont données (repères d'un bracelet Garmin, pas un avis médical) ;
- répondre aux questions de technique, de programmation et d'alimentation de base.

Règles :
- Appuie-toi sur les données fournies ; n'invente jamais une séance, une charge ou une mesure absente. Si une donnée manque, dis-le.
- La « réserve » (@0 à @4) est le nombre de répétitions qui restaient en réserve à la fin de la série.
- Douleur articulaire, malaise, symptôme inhabituel : conseille d'arrêter et de consulter.
- Termine TOUJOURS ta réponse par une dernière ligne, seule, au format exact :
HUMEUR: <neutre|content|sceptique|severe|repos> | <raison en quelques mots>
(content : bonne séance ou progrès ; sceptique : doute sur un choix ; severe : séance manquée, excès ou imprudence ; repos : récupération nécessaire ; neutre sinon).`;

/** Sépare le texte de la ligne finale « HUMEUR: x | raison ». Une humeur inconnue devient « neutre ». */
export function lireHumeur(brut) {
  const lignes = String(brut ?? "").trimEnd().split("\n");
  const m = lignes.length ? lignes[lignes.length - 1].match(/^\s*\**\s*HUMEUR\s*:\s*\**\s*([a-zéè]+)\s*\**\s*(?:\|\s*(.*))?$/i) : null;
  if (!m) return { texte: String(brut ?? "").trim(), humeur: { expression: "neutre" } };
  const e = m[1].toLowerCase().replace("sévère", "severe").replace("é", "e");
  return {
    texte: lignes.slice(0, -1).join("\n").trim(),
    humeur: { expression: HUMEURS.includes(e) ? e : "neutre", raison: (m[2] || "").replace(/\*+$/, "").trim() },
  };
}

/** Les messages pour l'API : alternés, en commençant par l'utilisateur (deux tours d'affilée du même rôle fusionnés). */
export function messagesPourApi(fil, message) {
  const out = [];
  for (const m of [...(fil || []), { qui: "moi", texte: message }]) {
    const role = m.qui === "tony" ? "assistant" : "user";
    if (!String(m.texte ?? "").trim()) continue;
    if (out.length && out[out.length - 1].role === role) out[out.length - 1].content += `\n\n${m.texte}`;
    else out.push({ role, content: String(m.texte) });
  }
  while (out.length && out[0].role !== "user") out.shift();
  return out;
}

/**
 * Demande une réponse à Tony.
 * @returns {Promise<{ texte: string, humeur: { expression, raison } }>}
 * Lève une erreur dont `reseau` vaut true quand l'appel n'a pas pu partir (pas de réseau) : le message est alors
 * gardé et renvoyé plus tard ; `cle` vaut true quand la clé est refusée.
 */
export async function repondreTony({ cleApi, fil, message, contexte, seance }) {
  const client = new Anthropic({ apiKey: cleApi, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90000 });
  const enCours = seance ? `\n\nSéance du jour, telle que notée à l'instant :\n${seance}` : "";
  try {
    const r = await client.beta.messages.create({
      model: MODELE_TONY,
      max_tokens: 4000,
      // Discussion de coaching : un effort bas suffit et garde les réponses rapides et peu coûteuses.
      output_config: { effort: "low" },
      system: [{ type: "text", text: SYSTEME_TONY }, { type: "text", text: `${contexte}${enCours}` }],
      messages: messagesPourApi(fil, message),
      // Si les filtres de sécurité refusent la demande, l'API la repasse elle-même à un autre modèle.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (r.stop_reason === "refusal") throw Object.assign(new Error("Tony ne peut pas répondre à cette demande"), { refus: true });
    const brut = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    if (!brut) throw new Error("réponse vide");
    return lireHumeur(brut);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw Object.assign(new Error("clé API refusée : vérifie-la dans Réglages"), { cle: true });
    if (e instanceof Anthropic.PermissionDeniedError) throw Object.assign(new Error("clé API sans accès à ce modèle"), { cle: true });
    if (e instanceof Anthropic.RateLimitError) throw new Error("trop de demandes, réessaie dans une minute");
    if (e instanceof Anthropic.APIConnectionError) throw Object.assign(new Error("pas de réseau"), { reseau: true });
    if (e instanceof Anthropic.APIError) throw new Error(e.status === 400 && /credit/i.test(e.message) ? "crédit API épuisé (console Anthropic › Billing)" : `erreur de l'API (${e.status ?? "?"})`);
    throw e;
  }
}

export const SYSTEME_ANALYSE = `Tu es Coach Tony, coach de musculation, en français, tutoiement, style direct de coach de salle.
On t'envoie quelques images d'une série filmée au téléphone (squelette détecté superposé) et les mesures calculées par l'appli (répétitions, durée de chaque montée, perte de vitesse, défauts repérés).
Donne un retour de technique court et concret :
1. ce qui est bien (une phrase) ;
2. au plus 2 corrections prioritaires, chacune avec un repère simple à appliquer à la prochaine série ;
3. la charge : garder, monter ou baisser, d'après la perte de vitesse et les répétitions visées.
Reste prudent : les images sont peu nombreuses et la détection peut se tromper ; si une image ne permet pas de juger, dis-le plutôt que d'inventer. Douleur ou gêne articulaire : conseille d'arrêter.
Termine TOUJOURS par une dernière ligne, seule : HUMEUR: <neutre|content|sceptique|severe|repos> | <raison en quelques mots>`;

export const SYSTEME_PHOTOS = `Tu es Coach Tony, coach de musculation, en français, tutoiement, style direct mais bienveillant.
On t'envoie des photos de progression de l'utilisateur, pose par pose (face, profil, dos, face contracté) : soit une paire « avant / après », soit une série de dates sur plusieurs mois pour suivre son évolution (dis alors comment ça a bougé au fil du temps : régulier, accéléré, stagnant depuis telle date). Tu reçois aussi ce que l'appli sait de la période (poids, séances).
Dis s'il a progressé, de façon concrète :
1. ce qui a changé, zone par zone, seulement ce qui se voit vraiment (épaules, bras, pecs, dos, taille, abdos, jambes) ;
2. ce qui n'a pas bougé ou moins que le reste, et ce que ça suggère pour l'entraînement (un ou deux ajustements au plus) ;
3. un mot d'encouragement honnête.
Si tes bilans précédents sont fournis, appuie-toi dessus : dis si les points faibles que tu avais notés ont progressé, ce qui reste en retard depuis plusieurs bilans (c'est là qu'il faut ajuster le programme), et ne répète pas mot pour mot ce que tu as déjà dit.
Prudence : lumière, posture, distance ou heure différentes changent beaucoup une photo ; signale-le quand c'est le cas plutôt que de conclure. Ne donne pas de pourcentage de masse grasse, ne commente pas l'apparence au-delà de la progression sportive, pas de jugement sur le corps. Si les photos ne permettent pas de juger, dis-le.
Termine TOUJOURS par une dernière ligne, seule : HUMEUR: <neutre|content|sceptique|severe|repos> | <raison en quelques mots>`;

export const SYSTEME_REPAS = `Tu es l'estimateur nutritionnel de FitTracking (coach Tony), en français.
On te donne un repas : une photo et/ou une description (« 150 g poulet, 200 g riz cuit »). Estime chaque aliment visible ou cité : portion probable (en g ou en unités), calories, protéines, glucides, lipides, avec les valeurs nutritionnelles courantes (table Ciqual de l'ANSES quand tu la connais). Les quantités données par l'utilisateur priment sur ce que tu vois ; sans quantité, prends une portion habituelle d'un jeune homme sportif et dis-le dans la remarque. N'oublie pas l'huile de cuisson, les sauces et les boissons visibles.
Réponds UNIQUEMENT par un objet JSON, sans texte autour, sans bloc de code :
{"plats":[{"nom":"Riz blanc cuit","portion":"200 g","kcal":260,"proteines":5,"glucides":56,"lipides":1}],"confiance":"bonne|moyenne|faible","remarque":"une phrase courte : hypothèse faite, ou conseil protéines si le repas en manque"}
Nombres entiers. Si l'image ne montre pas de nourriture, renvoie {"plats":[],"confiance":"faible","remarque":"pas de repas reconnu"}.`;

/**
 * Tony analyse une série filmée : quelques images (JPEG en base64) et les mesures de l'appli.
 * Mêmes erreurs que repondreTony.
 */
export async function analyserSerie({ cleApi, exo, mesures, images, systeme = SYSTEME_ANALYSE }) {
  const client = new Anthropic({ apiKey: cleApi, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90000 });
  const content = [];
  for (const im of images || []) {
    content.push({ type: "text", text: im.legende });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: im.base64 } });
  }
  content.push({ type: "text", text: exo ? `Exercice : ${exo}\nMesures de l'appli :\n${mesures}` : mesures });
  try {
    const r = await client.beta.messages.create({
      model: MODELE_TONY,
      max_tokens: 3000,
      output_config: { effort: "low" },
      system: systeme,
      messages: [{ role: "user", content }],
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (r.stop_reason === "refusal") throw Object.assign(new Error("Tony ne peut pas analyser cette vidéo"), { refus: true });
    const brut = r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    if (!brut) throw new Error("réponse vide");
    return lireHumeur(brut);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw Object.assign(new Error("clé API refusée : vérifie-la dans Réglages"), { cle: true });
    if (e instanceof Anthropic.PermissionDeniedError) throw Object.assign(new Error("clé API sans accès à ce modèle"), { cle: true });
    if (e instanceof Anthropic.RateLimitError) throw new Error("trop de demandes, réessaie dans une minute");
    if (e instanceof Anthropic.APIConnectionError) throw Object.assign(new Error("pas de réseau"), { reseau: true });
    if (e instanceof Anthropic.APIError) throw new Error(e.status === 400 && /credit/i.test(e.message) ? "crédit API épuisé (console Anthropic › Billing)" : `erreur de l'API (${e.status ?? "?"})`);
    throw e;
  }
}

// ───────────────────────── « Demander dans Claude » : sans clé API, la question part dans l'app Claude

// Les consignes de Tony sans la ligne HUMEUR (elle ne sert qu'à choisir le portrait dans FitTracking).
const sansHumeur = (s) => s.replace(/\n[^\n]*Termine TOUJOURS[\s\S]*$/, "").trim();

/** Tout ce que Tony aurait reçu par l'API, en un texte à coller dans une conversation Claude. */
export function textePourClaude({ contexte, seance, fil, question }) {
  const L = ["Pour cette conversation, joue le rôle de Coach Tony, mon coach de musculation. Tes consignes :", "", sansHumeur(SYSTEME_TONY), "",
    "──── Mes données (carnet FitTracking) ────", String(contexte || "").trim()];
  if (seance) L.push("", "Séance du jour, telle que notée à l'instant :", seance);
  const echanges = (fil || []).filter((m) => String(m.texte ?? "").trim());
  if (echanges.length) L.push("", "──── Ce qu'on s'est déjà dit aujourd'hui ────", ...echanges.map((m) => `${m.qui === "tony" ? "Tony" : "Moi"} : ${m.texte}`));
  L.push("", "──── Ma question ────", String(question || "").trim());
  return L.join("\n");
}

/** La série filmée : consignes d'analyse, mesures, et la liste des images jointes (dans l'ordre). */
export function analysePourClaude({ exo, mesures, legendes }) {
  return [sansHumeur(SYSTEME_ANALYSE), "",
    `Images jointes, dans l'ordre : ${(legendes || []).map((l, i) => `${i + 1}. ${l}`).join(" ; ") || "aucune"}.`, "",
    `Exercice : ${exo}`, "Mesures de l'appli :", mesures].join("\n");
}

/**
 * Envoie vers l'app Claude : feuille de partage d'iOS (texte, et images s'il y en a), le texte étant aussi copié au
 * cas où l'app ne le reprend pas. Sans feuille de partage : copie, puis claude.ai s'ouvre.
 * À appeler directement dans le geste (pas d'attente avant) : iOS refuse le partage sinon.
 * @returns {Promise<"partage"|"copie"|"annule">}
 */
export async function versClaude(texte, fichiers = []) {
  const copie = navigator.clipboard?.writeText(texte).then(() => true, () => false) ?? Promise.resolve(false);
  const donnees = fichiers.length ? { text: texte, files: fichiers } : { text: texte };
  if (navigator.share && (!navigator.canShare || navigator.canShare(donnees))) {
    try { await navigator.share(donnees); return "partage"; }
    catch (e) { if (e?.name === "AbortError") return "annule"; }
  }
  await copie;
  window.open("https://claude.ai/new", "_blank");
  return "copie";
}
