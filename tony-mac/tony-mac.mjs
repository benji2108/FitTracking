#!/usr/bin/env node
// Tony sur le Mac : relève les questions que FitTracking dépose dans le dépôt GitHub privé (tickets « tony … »),
// fait répondre Claude Code (abonnement de l'utilisateur, pas de clé API) dans le rôle de Tony, et poste la réponse en
// commentaire du ticket, puis le ferme. Le Mac va chercher les questions : rien n'est ouvert vers lui depuis internet.
//
// Lancé au login par launchd (fr.fittracking.tony.plist, voir README.md de ce dossier). Utilise `gh` (déjà connecté)
// et `claude`. Aucun secret ici.
import { execFile } from "node:child_process";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SYSTEME_TONY, SYSTEME_ANALYSE, SYSTEME_PHOTOS, SYSTEME_REPAS } from "../coach.js";
import { lireQuestion, MARQUE_REPONSE, promptDe } from "../tony-boite.js";

const DEPOT = process.env.TONY_DEPOT || "benji2108/fittracking-sante";
const PAUSE = 15e3;

const lancer = (cmd, args, { entree, cwd, delai = 240e3 } = {}) => new Promise((ok, ko) => {
  const p = execFile(cmd, args, { cwd, timeout: delai, maxBuffer: 20e6 }, (err, out, errout) => (err ? ko(Object.assign(err, { errout })) : ok(out)));
  if (entree != null) { p.stdin.end(entree); }
});
const gh = async (chemin, opts = []) => JSON.parse((await lancer("gh", ["api", ...opts, chemin])) || "null");
const journal = (...x) => console.log(new Date().toISOString(), ...x);

// Un repas (ticket « repas … ») : la réponse reste ouverte jusqu'à ce que l'appli la lise et ferme le ticket (le
// téléphone peut être fermé quand le Mac répond) ; le ticket fermé est ensuite supprimé en entier (retrouverPhotos).
const estRepas = (t) => /^repas\b/.test(t.title || "");
async function dejaRepondu(n) {
  const coms = (await gh(`repos/${DEPOT}/issues/${n}/comments?per_page=100`)) || [];
  return coms.some((c) => String(c.body || "").startsWith(MARQUE_REPONSE));
}
async function repondre(ticket) {
  if (estRepas(ticket) && (await dejaRepondu(ticket.number))) return;
  const q = lireQuestion(ticket.body);
  if (!q) { journal(`#${ticket.number} illisible, fermé`); await fermer(ticket.number, "Question illisible."); return; }
  const dossier = await mkdtemp(join(tmpdir(), "tony-"));
  try {
    // Les images d'une série filmée : déposées par l'appli dans tony/<uid>-<i>.jpg, lues ici puis effacées.
    const images = [];
    // Les photos du corps (prive) : une image par commentaire ; tant qu'elles ne sont pas toutes là, on attend.
    if (q.enCommentaires?.length) {
      const coms = (await gh(`repos/${DEPOT}/issues/${ticket.number}/comments?per_page=50`)) || [];
      const ims = coms.map((c) => String(c.body || "").match(/^<!-- image (\d+) -->\n([A-Za-z0-9+/=\s]+)$/)).filter(Boolean);
      if (ims.length < q.enCommentaires.length) { journal(`#${ticket.number} : images en cours d'envoi (${ims.length}/${q.enCommentaires.length})`); return; }
      for (const m of ims.sort((a, b) => a[1] - b[1])) {
        const local = join(dossier, `photo-${m[1]}.jpg`);
        await writeFile(local, Buffer.from(m[2].replace(/\s/g, ""), "base64"));
        images.push({ legende: q.enCommentaires[m[1] - 1] || `image ${m[1]}`, local });
      }
    }
    for (const [i, im] of (q.images || []).entries()) {
      const f = await gh(`repos/${DEPOT}/contents/${im.chemin}`);
      const local = join(dossier, `image-${i + 1}.jpg`);
      await writeFile(local, Buffer.from(f.content, "base64"));
      images.push({ legende: im.legende, local });
      await gh(`repos/${DEPOT}/contents/${im.chemin}`, ["-X", "DELETE", "-f", `message=tony : image lue`, "-f", `sha=${f.sha}`]).catch(() => {});
    }
    const systeme = estRepas(ticket) ? SYSTEME_REPAS : q.genre === "photos" ? SYSTEME_PHOTOS : q.genre === "analyse" ? SYSTEME_ANALYSE : SYSTEME_TONY;
    const sortie = await lancer("claude", ["-p", "--system-prompt", systeme, "--tools", images.length ? "Read" : "", "--allowedTools", "Read",
      "--no-session-persistence", "--safe-mode", "--strict-mcp-config", "--output-format", "text"], { entree: promptDe(q, images), cwd: dossier });
    const texte = sortie.trim();
    if (!texte) throw new Error("réponse vide");
    await gh(`repos/${DEPOT}/issues/${ticket.number}/comments`, ["-X", "POST", "-f", `body=${MARQUE_REPONSE}\n${texte}`]);
    if (estRepas(ticket)) { journal(`#${ticket.number} repas estimé`); return; }
    await fermer(ticket.number);
    journal(`#${ticket.number} répondu (${texte.length} car.)`);
    if (q.enCommentaires?.length) aSupprimer.set(ticket.number, Date.now());
  } finally { await rm(dossier, { recursive: true, force: true }); }
}
const fermer = async (n, raison) => {
  if (raison) await gh(`repos/${DEPOT}/issues/${n}/comments`, ["-X", "POST", "-f", `body=${MARQUE_REPONSE}\n${raison}\nHUMEUR: neutre | souci technique`]).catch(() => {});
  await gh(`repos/${DEPOT}/issues/${n}`, ["-X", "PATCH", "-f", "state=closed"]);
};

// Les tickets de photos sont supprimés en entier (images comprises) 10 min après la réponse, le temps que l'appli la lise.
// Au démarrage, ceux d'avant (Mac redémarré) sont retrouvés parmi les tickets fermés.
const aSupprimer = new Map();
async function supprimerPhotos() {
  for (const [n, t] of aSupprimer) {
    if (Date.now() - t < 10 * 60e3) continue;
    try { await lancer("gh", ["issue", "delete", String(n), "-R", DEPOT, "--yes"]); journal(`#${n} (photos) supprimé`); aSupprimer.delete(n); }
    catch (e) { journal(`#${n} suppression impossible : ${e.message}`); }
  }
}
async function retrouverPhotos() {
  const fermes = (await gh(`repos/${DEPOT}/issues?state=closed&per_page=50`).catch(() => [])) || [];
  for (const t of fermes) if ((/^tony\b/.test(t.title) && lireQuestion(t.body)?.enCommentaires?.length) || /^(photos-envoi|repas)\b/.test(t.title)) aSupprimer.set(t.number, Date.parse(t.closed_at) || 0);
}
// Les envois de photos vers l'appli (photos-envoi) : fermés par l'appli une fois importés, supprimés ici ensuite.
let derniereRecherche = 0;

const essais = new Map();
async function tour() {
  if (Date.now() - derniereRecherche > 5 * 60e3) { derniereRecherche = Date.now(); await retrouverPhotos(); }
  await supprimerPhotos();
  const tickets = (await gh(`repos/${DEPOT}/issues?state=open&sort=created&direction=asc&per_page=20`)) || [];
  for (const t of tickets.filter((x) => !x.pull_request && /^(tony|repas)\b/.test(x.title))) {
    try { await repondre(t); essais.delete(t.number); }
    catch (e) {
      const n = (essais.get(t.number) || 0) + 1; essais.set(t.number, n);
      journal(`#${t.number} échec ${n} : ${e.message} ${e.errout || ""}`.trim());
      if (n >= 3 && estRepas(t)) { await gh(`repos/${DEPOT}/issues/${t.number}/comments`, ["-X", "POST", "-f", `body=${MARQUE_REPONSE}\nEstimation impossible depuis le Mac.`]).catch(() => {}); essais.delete(t.number); continue; }
      if (n >= 3) { await fermer(t.number, `Tony n'a pas pu répondre depuis le Mac (${String(e.message).slice(0, 200)}).`).catch(() => {}); essais.delete(t.number); }
    }
  }
}

journal(`Tony sur le Mac : relève ${DEPOT} toutes les ${PAUSE / 1000} s`);
for (;;) {
  try { await tour(); } catch (e) { journal("relève impossible :", e.message); }
  await new Promise((r) => setTimeout(r, PAUSE));
}
