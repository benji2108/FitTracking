// « Filmer la série » : la caméra de l'iPhone, la détection du corps (MediaPipe Pose, dans le téléphone, rien
// n'est envoyé), le comptage et les conseils à voix haute pendant la série, puis un bilan : répétitions, perte de
// vitesse, verdict sur la charge, et, à la demande, l'analyse de Tony sur 3 images clés (coach.js).
//
// Chargé à la demande (import dynamique depuis app.js) : le détecteur pèse ~20 Mo, téléchargés à la première
// utilisation puis gardés par le service worker, ce qui permet de filmer ensuite sans réseau.

import { suiviSerie, profilDe } from "./analyse-mouvement.js";
import { analysePourClaude, versClaude } from "./coach.js";

const MP = new URL("./vendor/mediapipe/", import.meta.url).href;
// Les segments dessinés (indices BlazePose) : bras, tronc, jambes.
const OS = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28]];

let detecteur = null, chargement = null;
async function chargerDetecteur() {
  if (detecteur) return detecteur;
  chargement ||= (async () => {
    const { PoseLandmarker } = await import("./vendor/mediapipe/vision_bundle.mjs");
    const fileset = { wasmLoaderPath: `${MP}vision_wasm_internal.js`, wasmBinaryPath: `${MP}vision_wasm_internal.wasm` };
    const options = (delegate) => ({ baseOptions: { modelAssetPath: `${MP}pose_landmarker_lite.task`, delegate }, runningMode: "VIDEO", numPoses: 1 });
    try { detecteur = await PoseLandmarker.createFromOptions(fileset, options("GPU")); }
    catch { detecteur = await PoseLandmarker.createFromOptions(fileset, options("CPU")); }
    return detecteur;
  })();
  try { return await chargement; } catch (e) { chargement = null; throw e; }
}

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function parler(texte, couper = false) {
  const sy = globalThis.speechSynthesis;
  if (!sy) return;
  if (couper) sy.cancel();
  const u = new SpeechSynthesisUtterance(texte);
  u.lang = "fr-FR"; u.rate = 1.1;
  sy.speak(u);
}

function dessinerSquelette(g, lm, w, h, couleur) {
  g.lineWidth = Math.max(3, w / 120); g.strokeStyle = couleur; g.fillStyle = couleur;
  for (const [a, b] of OS) {
    if ((lm[a].visibility ?? 1) < 0.4 || (lm[b].visibility ?? 1) < 0.4) continue;
    g.beginPath(); g.moveTo(lm[a].x * w, lm[a].y * h); g.lineTo(lm[b].x * w, lm[b].y * h); g.stroke();
  }
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
    if ((lm[i].visibility ?? 1) < 0.4) continue;
    g.beginPath(); g.arc(lm[i].x * w, lm[i].y * h, g.lineWidth * 1.3, 0, Math.PI * 2); g.fill();
  }
}

/**
 * Ouvre l'écran de film pour l'exercice `nom`.
 * `vise` : répétitions visées ; `analyser({ exo, mesures, images })` : Tony regarde la série (ou null) ; `noter(reps)` : note la série avec ce nombre de
 * répétitions ; `fermer()` : appelé à la fermeture.
 */
export function ouvrirFilm({ nom, vise, analyser, noter, fermer }) {
  const profil = profilDe(nom);
  const dlg = document.getElementById("film"), corps = document.getElementById("film-corps");
  let flux = null, raf = 0, verrou = null, face = "user", suivi = null, enregistre = false, fini = false;
  let tDebut = 0, tDerniereRep = 0, meilleurP = 0, compte = 0, bilan = null, tony = null;
  const caps = { depart: null, cur: null, premiere: null, derniere: null };
  const nouvelleCap = () => { const c = document.createElement("canvas"); c.width = 384; c.height = 288; return c; };

  corps.innerHTML = `<div class="film-tete"><b>${esc(nom)}</b><button type="button" class="film-x" data-film="fermer" aria-label="Fermer">✕</button></div>
    <div class="film-scene"><video playsinline muted autoplay></video><canvas></canvas>
      <div class="film-reps">0</div><div class="film-msg"></div><div class="film-conseil"></div></div>
    <div class="film-vitesse"></div>
    <div class="film-bas"><button type="button" data-film="camera">🔄 Caméra</button><button type="button" class="film-go" data-film="go" disabled>Chargement…</button></div>
    <div class="film-bilan" hidden></div>`;
  const video = corps.querySelector("video"), toile = corps.querySelector("canvas"), g = toile.getContext("2d");
  const $ = (s) => corps.querySelector(s);
  const msg = (t) => { $(".film-msg").textContent = t; };
  dlg.showModal();
  msg(`Pose le téléphone à 2-3 m, ${profil.vue}.`);

  async function demarrerCamera() {
    flux?.getTracks().forEach((t) => t.stop());
    flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
    video.srcObject = flux; await video.play();
    corps.classList.toggle("miroir", face === "user");
  }

  function capturer(cible, lm) {
    const c = cible || nouvelleCap(), cg = c.getContext("2d");
    cg.drawImage(video, 0, 0, c.width, c.height);
    if (lm) dessinerSquelette(cg, lm, c.width, c.height, "#a3e635");
    return c;
  }
  const copier = (src) => { const c = nouvelleCap(); c.getContext("2d").drawImage(src, 0, 0); return c; };

  function boucle() {
    raf = requestAnimationFrame(boucle);
    if (video.readyState < 2 || !detecteur) return;
    const w = video.videoWidth, h = video.videoHeight;
    if (toile.width !== w) { toile.width = w; toile.height = h; }
    const t = performance.now();
    let lm = null;
    try { lm = detecteur.detectForVideo(video, t)?.landmarks?.[0] || null; } catch { return; }
    g.clearRect(0, 0, w, h);
    if (lm) dessinerSquelette(g, lm, w, h, enregistre ? "#4ade80" : "#e5e7eb");
    if (!enregistre || fini) {
      if (!enregistre && !fini) msg(lm ? `Corps détecté. ${profil.vue[0].toUpperCase()}${profil.vue.slice(1)}, puis « Démarrer ».` : `Pose le téléphone à 2-3 m, ${profil.vue}.`);
      return;
    }
    if (t < tDebut) return;   // compte à rebours
    const evts = suivi.pousser(lm, t, w / h);
    const e = suivi.etat;
    msg(e.vu ? "" : "Je ne te vois pas en entier : recule ou tourne-toi.");
    if (lm && e.vu) {
      if (!caps.depart) caps.depart = capturer(null, lm);
      if (e.progression >= 0.85 && e.progression > meilleurP) { meilleurP = e.progression; caps.cur = capturer(caps.cur, lm); }
    }
    for (const ev of evts) {
      if (ev.type === "rep") {
        tDerniereRep = t; meilleurP = 0;
        if (caps.cur) { if (ev.n === 1) caps.premiere = copier(caps.cur); caps.derniere = copier(caps.cur); }
        $(".film-reps").textContent = ev.n;
        const barre = document.createElement("i");
        barre.style.height = `${Math.round(100 * Math.max(0.15, 1 - ev.perte))}%`;
        barre.className = ev.perte > 0.4 ? "rouge" : ev.perte > 0.2 ? "orange" : "";
        $(".film-vitesse").append(barre);
        parler(String(ev.n), true);
      } else if (ev.type === "partielle") {
        parler("Pas comptée");
      } else if (ev.type === "conseil") {
        $(".film-conseil").textContent = ev.texte;
        parler(ev.texte);
      } else if (ev.type === "derniere") {
        $(".film-conseil").textContent = "Ça ralentit : dernière répétition";
        parler("Dernière !");
      }
    }
    // Arrêt tout seul : 7 s sans répétition après au moins une (on est loin du téléphone).
    if (e.reps >= 1 && t - tDerniereRep > 7000) terminer();
  }

  function demarrer() {
    suivi = suiviSerie(nom); enregistre = true; fini = false; compte = 0;
    Object.keys(caps).forEach((k) => { caps[k] = null; });
    $(".film-reps").textContent = "0"; $(".film-vitesse").innerHTML = ""; $(".film-conseil").textContent = "";
    $(".film-bilan").hidden = true; $(".film-scene").hidden = false; $(".film-vitesse").hidden = false;
    tDebut = performance.now() + 3000; tDerniereRep = tDebut;
    parler("En place. 3, 2, 1, go !", true);
    const go = $(".film-go"); go.textContent = "Terminer la série"; go.dataset.film = "stop";
  }

  function terminer() {
    if (fini) return;
    fini = true; enregistre = false;
    bilan = suivi.bilan(vise);
    parler(`Série terminée : ${bilan.reps} répétition${bilan.reps > 1 ? "s" : ""}. ${bilan.verdict === "lourd" ? "Charge lourde." : bilan.verdict === "leger" ? "Trop léger." : ""}`, true);
    afficherBilan();
    preparerImages();
  }

  // Les images clés en fichiers JPEG, prêtes avant le geste : la feuille de partage d'iOS doit s'ouvrir sans attente.
  let fichiers = [];
  const IMAGES = () => [["Position de départ", caps.depart], ["Première répétition, au bout du mouvement", caps.premiere], ["Dernière répétition, au bout du mouvement", caps.derniere]].filter(([, c]) => c);
  function preparerImages() {
    fichiers = [];
    IMAGES().forEach(([legende, c], i) => c.toBlob((bl) => { if (bl) fichiers[i] = Object.assign(new File([bl], `serie-${i + 1}.jpg`, { type: "image/jpeg" }), { legende }); }, "image/jpeg", 0.8));
  }
  function mesuresTexte() {
    const b = bilan;
    return [`répétitions comptées : ${b.reps}${vise ? ` (visées : ${vise})` : ""}`, `répétitions partielles : ${b.partielles}`,
      `durée de chaque montée (ms) : ${b.durees.map((d) => Math.round(d)).join(", ") || "aucune"}`,
      `perte de vitesse en fin de série : ${b.perte == null ? "non mesurable" : `${Math.round(b.perte * 100)} %`}`,
      `défauts repérés : ${Object.entries(b.defauts).map(([k, n]) => `${profil.conseils[k] || k} (${n} rép.)`).join(", ") || "aucun"}`,
      `verdict de l'appli : ${b.texte}`].join("\n");
  }
  function demanderDansClaude() {
    const f = fichiers.filter(Boolean);
    const texte = analysePourClaude({ exo: nom, mesures: mesuresTexte(), legendes: f.map((x) => x.legende) });
    versClaude(texte, f).then((r) => {
      const zone = $(".film-tony");
      if (r === "copie") zone.textContent = "Texte copié : colle-le dans Claude (les images n'ont pas pu être jointes).";
      else if (r === "partage") zone.textContent = "Envoyé vers Claude. Si le texte n'apparaît pas, il est aussi copié : colle-le.";
    });
  }

  function afficherBilan() {
    const b = bilan, defs = Object.entries(b.defauts).map(([k, n]) => `<li>${esc(profil.conseils[k] || k)} (${n} rép.)</li>`).join("");
    const box = $(".film-bilan");
    box.hidden = false; $(".film-scene").hidden = true;
    const go = $(".film-go"); go.textContent = "Refaire"; go.dataset.film = "go";
    box.innerHTML = `<div class="film-chiffres"><div><b>${b.reps}</b><span>rép.${vise ? ` / ${vise}` : ""}</span></div>
        <div><b>${b.perte == null ? "–" : `${Math.round(b.perte * 100)} %`}</b><span>perte de vitesse</span></div>
        <div><b>${b.reserve ?? "–"}</b><span>réserve estimée</span></div></div>
      <p class="film-verdict ${b.verdict}">${esc(b.texte)}</p>
      ${b.partielles ? `<p class="sous">${b.partielles} répétition${b.partielles > 1 ? "s" : ""} trop courte${b.partielles > 1 ? "s" : ""}, pas comptée${b.partielles > 1 ? "s" : ""}.</p>` : ""}
      ${defs ? `<ul class="film-defauts">${defs}</ul>` : ""}
      <div class="film-actions">
        ${b.reps ? `<button type="button" class="film-noter" data-film="noter">Noter ${b.reps} rép.</button>` : ""}
        ${analyser ? `<button type="button" data-film="tony" ${caps.premiere || caps.depart ? "" : "disabled"}>Demander à Tony</button>` : ""}
        <button type="button" data-film="claude">Demander dans Claude ↗</button>
      </div>
      <div class="film-tony">${tony ? esc(tony) : ""}</div>
      <p class="sous">Mesures approximatives (caméra du téléphone) : un repère, pas un verdict de coach diplômé.</p>`;
  }

  async function demanderTony() {
    const zone = $(".film-tony"), bouton = corps.querySelector('[data-film="tony"]');
    if (!analyser) { zone.textContent = "Ajoute ta clé GitHub (Tony sur le Mac) ou ta clé API Claude dans Réglages."; return; }
    bouton.disabled = true; zone.textContent = "Tony regarde ta série…";
    const images = IMAGES().map(([legende, c]) => ({ legende, base64: c.toDataURL("image/jpeg", 0.75).split(",")[1] }));
    const mesures = mesuresTexte();
    try {
      const r = await analyser({ exo: nom, mesures, images });
      tony = r.texte; zone.textContent = r.texte;
    } catch (e) {
      zone.textContent = `Tony n'a pas pu répondre : ${e.message}`;
      bouton.disabled = false;
    }
  }

  function quitter() {
    cancelAnimationFrame(raf);
    flux?.getTracks().forEach((t) => t.stop());
    verrou?.release?.().catch(() => {});
    globalThis.speechSynthesis?.cancel();
    corps.removeEventListener("click", clic);
    dlg.removeEventListener("cancel", annuler);
    if (dlg.open) dlg.close();
    corps.innerHTML = "";
    fermer?.();
  }
  const annuler = (e) => { e.preventDefault(); quitter(); };

  function clic(e) {
    const b = e.target.closest("[data-film]");
    if (!b) return;
    const a = b.dataset.film;
    if (a === "fermer") quitter();
    else if (a === "go") demarrer();
    else if (a === "stop") terminer();
    else if (a === "camera") { face = face === "user" ? "environment" : "user"; demarrerCamera().catch(() => {}); }
    else if (a === "noter") { const n = bilan.reps; quitter(); noter(n); }
    else if (a === "tony") demanderTony();
    else if (a === "claude") demanderDansClaude();
  }
  corps.addEventListener("click", clic);
  dlg.addEventListener("cancel", annuler);

  (async () => {
    try {
      await demarrerCamera();
    } catch (e) {
      msg(e?.name === "NotAllowedError" ? "Caméra refusée : Réglages de l'iPhone › Safari › Caméra, puis réessaie." : `Caméra indisponible (${e?.message || e}).`);
      $(".film-go").textContent = "Caméra indisponible";
      return;
    }
    try { verrou = await navigator.wakeLock?.request("screen"); } catch {}
    msg("Chargement du détecteur (la première fois : ~20 Mo)…");
    try { await chargerDetecteur(); }
    catch (e) { msg(`Le détecteur n'a pas pu se charger (${e?.message || e}). Vérifie le réseau la première fois.`); $(".film-go").textContent = "Indisponible"; return; }
    const go = $(".film-go"); go.disabled = false; go.textContent = "Démarrer";
    boucle();
  })();
}
