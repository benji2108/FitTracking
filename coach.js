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

/**
 * Tony analyse une série filmée : quelques images (JPEG en base64) et les mesures de l'appli.
 * Mêmes erreurs que repondreTony.
 */
export async function analyserSerie({ cleApi, exo, mesures, images }) {
  const client = new Anthropic({ apiKey: cleApi, dangerouslyAllowBrowser: true, maxRetries: 1, timeout: 90000 });
  const content = [];
  for (const im of images || []) {
    content.push({ type: "text", text: im.legende });
    content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: im.base64 } });
  }
  content.push({ type: "text", text: `Exercice : ${exo}\nMesures de l'appli :\n${mesures}` });
  try {
    const r = await client.beta.messages.create({
      model: MODELE_TONY,
      max_tokens: 3000,
      output_config: { effort: "low" },
      system: SYSTEME_ANALYSE,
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
