// L'onglet Repas : noter ce qu'on mange (photo, texte ou favori), en faire estimer calories et macros par Tony (clé
// API, ou le Mac par la boîte privée), et suivre le jour et la semaine face à des cibles tirées du poids et de
// l'objectif (prise de masse, maintien, sèche). Tout est dans le localStorage (partie de l'export des Réglages) :
//   carnet:repas:<AAAA-MM-JJ>  [{ id, t, note, etat: "attente"|"ok"|"echec", numero?, photo? (base64, jusqu'à l'estimation),
//                                plats?: [{ nom, portion, kcal, proteines, glucides, lipides }], kcal, proteines, glucides,
//                                lipides, confiance?, remarque?, favori? }]
//   carnet:repas-favoris       [{ nom, plats, kcal, proteines, glucides, lipides }]
//   carnet:reglages            .objectif ("masse" | "maintien" | "seche"), .kcalAjust (± kcal sur la cible)

const CLE_JOUR = "carnet:repas:", CLE_FAV = "carnet:repas-favoris";
const lireJSON = (k, d) => { try { const x = JSON.parse(localStorage.getItem(k)); return x ?? d; } catch { return d; } };
const ecrireJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
export const repasDu = (j) => lireJSON(CLE_JOUR + j, []);
const garderJour = (j, L) => (L.length ? ecrireJSON(CLE_JOUR + j, L) : (localStorage.removeItem(CLE_JOUR + j), true));
export const favoris = () => lireJSON(CLE_FAV, []);
const reglages = () => lireJSON("carnet:reglages", {});
const regler = (o) => ecrireJSON("carnet:reglages", { ...reglages(), ...o });
const nouvelId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const heure = () => new Date().toTimeString().slice(0, 5);
const decaler = (j, n) => new Date(Date.parse(j) + n * 864e5).toISOString().slice(0, 10);

export const OBJECTIFS = { masse: { nom: "Prise de masse", kcal: 300, prot: 1.8 }, maintien: { nom: "Maintien", kcal: 0, prot: 1.6 }, seche: { nom: "Sèche", kcal: -400, prot: 2.0 } };

/**
 * Les cibles du jour. Sans dépense mesurée, l'entretien est estimé à 33 kcal/kg (jeune adulte qui s'entraîne 3 à 4
 * fois par semaine) ; l'objectif s'y ajoute, puis le réglage à la main (kcalAjust). Protéines au kilo selon
 * l'objectif, lipides 0,9 g/kg, glucides le reste.
 */
export function cibles({ poids, objectif = "masse", ajust = 0 }) {
  if (!poids) return null;
  const o = OBJECTIFS[objectif] || OBJECTIFS.masse;
  const entretien = Math.round(poids * 33 / 10) * 10;
  const kcal = entretien + o.kcal + (ajust || 0);
  const proteines = Math.round(poids * o.prot), lipides = Math.round(poids * 0.9);
  const glucides = Math.max(0, Math.round((kcal - proteines * 4 - lipides * 9) / 4));
  return { kcal, proteines, glucides, lipides, entretien };
}
export const totaux = (L) => L.filter((r) => r.etat === "ok").reduce((a, r) => ({ kcal: a.kcal + (r.kcal || 0), proteines: a.proteines + (r.proteines || 0),
  glucides: a.glucides + (r.glucides || 0), lipides: a.lipides + (r.lipides || 0) }), { kcal: 0, proteines: 0, glucides: 0, lipides: 0 });

/** La réponse de Tony (un objet JSON, éventuellement entouré de texte) en repas chiffré ; null si illisible. */
export function lireEstimation(texte) {
  const s = String(texte || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  let j; try { j = JSON.parse(s.slice(a, b + 1)); } catch { return null; }
  const n = (x) => (Number.isFinite(+x) && +x >= 0 ? Math.round(+x) : 0);
  const plats = (Array.isArray(j.plats) ? j.plats : []).filter((p) => p && typeof p.nom === "string")
    .map((p) => ({ nom: p.nom.slice(0, 80), portion: String(p.portion || "").slice(0, 60), kcal: n(p.kcal), proteines: n(p.proteines), glucides: n(p.glucides), lipides: n(p.lipides) }));
  if (!plats.length) return null;
  const somme = (k) => plats.reduce((t, p) => t + p[k], 0);
  return { plats, kcal: somme("kcal"), proteines: somme("proteines"), glucides: somme("glucides"), lipides: somme("lipides"),
    confiance: ["bonne", "moyenne", "faible"].includes(j.confiance) ? j.confiance : "", remarque: String(j.remarque || "").slice(0, 300) };
}

/** La moyenne des 7 derniers jours complets notés (aujourd'hui exclu) et le détail jour par jour (7 jours jusqu'à `jour`). */
export function semaine(jour) {
  const jours = Array.from({ length: 7 }, (_, i) => decaler(jour, i - 6));
  const D = jours.map((j) => { const L = repasDu(j); return { j, n: L.filter((r) => r.etat === "ok").length, ...totaux(L) }; });
  const notes = D.filter((x) => x.n && x.j < jour);
  const moy = notes.length ? { kcal: Math.round(notes.reduce((a, x) => a + x.kcal, 0) / notes.length), proteines: Math.round(notes.reduce((a, x) => a + x.proteines, 0) / notes.length), jours: notes.length } : null;
  return { D, moy };
}

/** L'évolution du poids sur ~30 jours (pesées [jour, kg]) : { kg, jours, parMois } ou null. */
export function tendancePoids(pesees, jour) {
  const P = (pesees || []).filter((x) => x[0] <= jour && x[0] >= decaler(jour, -35));
  if (P.length < 2) return null;
  const a = P[0], b = P[P.length - 1], jours = Math.round((Date.parse(b[0]) - Date.parse(a[0])) / 864e5);
  if (jours < 10) return null;
  const kg = Math.round((b[1] - a[1]) * 10) / 10;
  return { kg, jours, parMois: Math.round(kg / jours * 30 * 10) / 10 };
}

/** Pour Tony : cibles, aujourd'hui, la semaine. Vide si rien n'est noté. */
export function texteRepas({ jour, poids }) {
  const r = reglages(), C = cibles({ poids, objectif: r.objectif, ajust: r.kcalAjust });
  const auj = totaux(repasDu(jour)), { D, moy } = semaine(jour);
  if (!moy && !auj.kcal) return "";
  const L = [`Alimentation (estimée par Tony sur photos ou descriptions, ±20-25 %) : objectif ${(OBJECTIFS[r.objectif] || OBJECTIFS.masse).nom.toLowerCase()}${C ? `, cibles ${C.kcal} kcal, ${C.proteines} g de protéines, ${C.glucides} g de glucides, ${C.lipides} g de lipides` : ""}.`];
  const parMoment = MOMENTS.map((m) => { const G = repasDu(jour).filter((x) => momentDe(x) === m.id && x.etat === "ok"); return G.length ? `${m.nom.toLowerCase()} ${totaux(G).kcal} kcal (${G.map((x) => x.plats.map((p) => p.nom).join(", ")).join(" ; ")})` : ""; }).filter(Boolean);
  L.push(`Aujourd'hui jusqu'ici : ${auj.kcal} kcal, ${auj.proteines} g de protéines${parMoment.length ? ` — ${parMoment.join(" ; ")}` : ""}.`);
  if (moy) L.push(`Moyenne sur ${moy.jours} jour(s) notés des 7 derniers : ${moy.kcal} kcal, ${moy.proteines} g de protéines. Détail : ${D.filter((x) => x.n && x.j < jour).map((x) => `${x.j} ${x.kcal} kcal / ${x.proteines} g P`).join(" ; ")}.`);
  return L.join("\n");
}

// ───────────────────────── l'estimation : directe (clé API) ou par le Mac (ticket « repas », relu plus tard)

let estimateur = null, rafraichir = () => {}, toast = () => {}, enCours = new Set(), jourApp = null;
const legende = (r) => (r.note ? `Repas à estimer. Précision de l'utilisateur : « ${r.note} ».` : "Repas à estimer (photo seule).");

async function estimer(j, id) {
  if (!estimateur || enCours.has(id)) return;
  const r0 = repasDu(j).find((x) => x.id === id);
  if (!r0 || r0.etat === "ok") return;
  enCours.add(id);
  try {
    const images = r0.photo ? [{ legende: "Photo du repas", base64: r0.photo }] : [];
    let texte = null;
    if (estimateur.direct) texte = await estimateur.direct({ message: legende(r0), images });
    else {
      let numero = r0.numero;
      if (!numero) { numero = await estimateur.deposer({ message: legende(r0), images }); maj(j, id, { numero }); }
      for (let i = 0; i < 40 && texte == null; i++) {
        texte = await estimateur.relever(numero);
        if (texte == null) { if (!document.hidden && i < 39) await new Promise((ok) => setTimeout(ok, 5000)); else break; }
      }
      if (texte == null) return;   // le Mac répondra plus tard : relu à la prochaine ouverture
      estimateur.fermer(numero).catch(() => {});
    }
    const e = lireEstimation(texte);
    if (e) { maj(j, id, { ...e, etat: "ok", photo: undefined, numero: undefined }); toast(`Repas estimé : ${e.kcal} kcal, ${e.proteines} g de protéines`); }
    else maj(j, id, { etat: "echec", numero: undefined, remarque: String(texte).slice(0, 200) });
  } catch (e) {
    if (!e?.reseau) maj(j, id, { etat: "echec", numero: undefined, remarque: e?.message || "erreur" });
  } finally { enCours.delete(id); rafraichir(); }
}
function maj(j, id, o) {
  const L = repasDu(j), r = L.find((x) => x.id === id);
  if (!r) return;
  Object.assign(r, o);
  for (const k of Object.keys(o)) if (o[k] === undefined) delete r[k];
  garderJour(j, L);
}
/** À l'ouverture (et de temps en temps) : les repas des 3 derniers jours encore à estimer repartent. */
export function releverRepas({ jour, analyseur }) {
  if (analyseur) estimateur = analyseur;
  if (!estimateur) return;
  for (let k = 0; k < 3; k++) { const j = decaler(jour, -k); for (const r of repasDu(j)) if (r.etat === "attente") estimer(j, r.id); }
}

// ───────────────────────── la page

export const MOMENTS = [{ id: "petitdej", nom: "Petit-déj", icone: "☕" }, { id: "dejeuner", nom: "Déjeuner", icone: "🍽" },
  { id: "collation", nom: "Collation", icone: "🍌" }, { id: "diner", nom: "Dîner", icone: "🌙" }];
/** Le moment le plus probable à une heure « HH:MM » (maintenant par défaut). */
export function momentDeLHeure(t = new Date().toTimeString().slice(0, 5)) {
  return t < "10:30" ? "petitdej" : t < "15:00" ? "dejeuner" : t < "18:30" ? "collation" : "diner";
}
// Un repas noté avant les moments (v96) : rangé selon son heure.
export const momentDe = (r) => (MOMENTS.some((m) => m.id === r.moment) ? r.moment : momentDeLHeure(r.t || "12:00"));
let momentChoisi = null;

let jourVu = null, ouvert = null, note = "", gererFav = false;
if (typeof document !== "undefined") document.addEventListener("input", (e) => { if (e.target?.id === "repas-note") note = e.target.value; });

const barre = (v, c, coul) => `<div class="j-barre"><i style="width:${c ? Math.min(100, Math.round(100 * v / c)) : 0}%;background:${coul}"></i></div>`;
const ligneMacro = (nom, v, c, unite, coul) => `<div><div class="j-haut"><span><b>${v}</b> ${unite} ${nom}</span><span class="sous">${c ? `/ ${c}` : ""}</span></div>${barre(v, c, coul)}</div>`;

export function htmlRepas({ jour, jj, esc, poids, pesees, redessiner, notifier, analyseur }) {
  rafraichir = redessiner; toast = notifier; estimateur = analyseur; jourApp = jour;
  if (!jourVu || jourVu > jour) jourVu = jour;
  const j = jourVu, L = repasDu(j).sort((a, b) => (a.t || "").localeCompare(b.t || ""));
  const r = reglages(), objectif = OBJECTIFS[r.objectif] ? r.objectif : "masse";
  const C = cibles({ poids, objectif, ajust: r.kcalAjust }), T = totaux(L);
  const reste = C ? C.kcal - T.kcal : null, resteP = C ? C.proteines - T.proteines : null;
  let h = `<div class="carte repas"><div class="ra-jour"><button data-ra="avant" aria-label="jour d'avant">‹</button><b>${j === jour ? "Aujourd'hui" : j === decaler(jour, -1) ? "Hier" : jj(j)}</b>
      <button data-ra="apres" aria-label="jour d'après" ${j >= jour ? "disabled" : ""}>›</button></div>
    <div class="r-totaux">${ligneMacro("", T.kcal, C?.kcal, "kcal", C && T.kcal > C.kcal * 1.1 ? "var(--jaune)" : "var(--vert)")}
      ${ligneMacro("protéines", T.proteines, C?.proteines, "g", "var(--accent)")}
      <div class="ra-petits">${ligneMacro("glucides", T.glucides, C?.glucides, "g", "var(--ciel)")}${ligneMacro("lipides", T.lipides, C?.lipides, "g", "var(--jaune)")}</div></div>
    ${C && j === jour && L.length ? `<div class="sous">${reste > 0 ? `Encore <b>${reste} kcal</b>` : `Cible atteinte (+${-reste} kcal)`}${resteP > 0 ? ` et <b>${resteP} g de protéines</b>` : ", protéines ✓"} pour aujourd'hui.</div>` : ""}`;
  // Ajouter : le moment (deviné à l'heure, modifiable), les favoris, le champ, photo ou texte.
  const m = momentChoisi || momentDeLHeure();
  h += `<div class="ra-ajout"><div class="ra-moments">${MOMENTS.map((x) => `<button data-ra-moment="${x.id}" class="${x.id === m ? "choisi" : ""}"><span>${x.icone}</span>${x.nom}</button>`).join("")}</div>`;
  const F = favoris();
  if (F.length) h += `<div class="ra-favs">${F.map((f, i) => `<button data-ra-fav="${i}" class="${gererFav ? "gerer" : ""}">${gererFav ? "✕ " : "＋ "}${esc(f.nom)} <small>${f.kcal}</small></button>`).join("")}
      <button class="lien petit" data-ra="gerer">${gererFav ? "Fini" : "Gérer"}</button></div>`;
  h += `<input id="repas-note" value="${esc(note)}" placeholder="riz poulet, ou 150 g poulet + 200 g riz…" autocomplete="off">
    <div class="r-boutons"><button class="gros r-photo" data-ra="photo">📷 Photo</button><button class="gros secondaire r-photo" data-ra="texte">Ajouter le texte</button></div>
    <div class="sous">Ajouté en <b>${MOMENTS.find((x) => x.id === m).nom.toLowerCase()}</b>. Sans quantités, Tony prend des portions moyennes ; avec les grammes, c'est plus juste.${analyseur ? "" : " <b>Tony n'est pas branché</b> (clé GitHub ou Claude dans Réglages) : les repas sont notés et seront estimés plus tard."}</div></div>`;

  // Les repas du jour, par moment, avec le sous-total de chacun.
  if (!L.length) h += `<div class="sous" style="margin-top:8px">Aucun repas noté${j === jour ? " aujourd'hui" : " ce jour-là"}.</div>`;
  for (const mo of MOMENTS) {
    const G = L.filter((x) => momentDe(x) === mo.id);
    if (!G.length) continue;
    const st = totaux(G);
    h += `<div class="ra-groupe"><span>${mo.icone} ${mo.nom}</span><span class="sous">${st.kcal} kcal · ${st.proteines} g P</span></div>`;
    for (const x of G) {
      const titre = x.etat === "ok" ? x.plats.map((p) => p.nom).join(", ") : x.etat === "echec" ? "estimation impossible" : enCours.has(x.id) || !x.numero ? "Tony estime…" : "en attente du Mac…";
      h += `<button class="r-repas ${x.etat !== "ok" ? "attente" : ""}" data-ra-repas="${esc(x.id)}"><span class="r-t">${esc(x.t || "")}</span>
        <span class="r-nom">${esc(titre)}${x.note ? `<span class="sous">« ${esc(x.note)} »</span>` : ""}</span>
        <span class="r-k">${x.etat === "ok" ? `<b>${x.kcal}</b> kcal<br><span class="sous">${x.proteines} g P</span>` : ""}</span></button>`;
      if (ouvert === x.id) {
        h += `<div class="r-detail">${(x.plats || []).map((p) => `<div class="r-plat"><span>${esc(p.nom)} <span class="sous">${esc(p.portion || "")}</span></span>
            <span>${p.kcal} kcal · ${p.proteines} P · ${p.glucides} G · ${p.lipides} L</span></div>`).join("")}
          ${x.remarque ? `<div class="sous">${esc(x.remarque)}${x.confiance ? ` Confiance : ${esc(x.confiance)}.` : ""}</div>` : ""}
          <div class="ra-moments petit">${MOMENTS.map((y) => `<button data-ra-deplacer="${esc(x.id)}" data-vers="${y.id}" class="${y.id === mo.id ? "choisi" : ""}"><span>${y.icone}</span>${y.nom}</button>`).join("")}</div>
          <div class="ra-actions">${x.etat === "ok" ? `<button class="lien petit" data-ra-favori="${esc(x.id)}">★ En favori</button>` : `<button class="lien petit" data-ra-reessai="${esc(x.id)}">Réessayer</button>`}
          <button class="lien petit" data-ra-retirer="${esc(x.id)}">Retirer</button></div></div>`;
      }
    }
  }
  h += `</div>`;

  // La semaine
  const { D, moy } = semaine(jour), max = Math.max(C?.kcal || 0, ...D.map((x) => x.kcal)) || 1;
  h += `<div class="carte"><b>7 derniers jours</b><div class="r-semaine">${D.map((x) => `<div><i style="height:${x.n ? Math.max(3, Math.round(56 * x.kcal / max)) : 2}px" class="${x.n ? "" : "vide"}"></i><span>${"lmmjvsd"[(new Date(x.j).getDay() + 6) % 7]}</span></div>`).join("")}
      ${C ? `<b style="bottom:${Math.round(56 * C.kcal / max) + 16}px"></b>` : ""}</div>
    <div class="sous">${moy ? `Moyenne : <b>${moy.kcal} kcal</b> et <b>${moy.proteines} g de protéines</b> sur ${moy.jours} jour${moy.jours > 1 ? "s" : ""} noté${moy.jours > 1 ? "s" : ""} (aujourd'hui exclu)${C ? ` · cible ${C.kcal} kcal, ${C.proteines} g` : ""}. Un repas oublié tire la moyenne vers le bas.` : "Note tes repas quelques jours : la moyenne de la semaine est le chiffre à suivre, plus que la journée."}</div></div>`;

  // Objectif et cibles
  const t = tendancePoids(pesees, jour);
  let verdict = "";
  if (t && objectif === "masse") verdict = t.parMois < 0.2 ? "Le poids monte trop peu : ajoute 100 à 200 kcal." : t.parMois > 1 ? "Le poids monte vite : enlève 100 à 200 kcal pour limiter le gras." : "Bon rythme pour une prise de masse propre.";
  if (t && objectif === "seche") verdict = t.parMois > -0.5 ? "Le poids baisse peu : enlève 100 à 200 kcal." : t.parMois < -2.5 ? "Ça descend vite : ajoute 100 à 200 kcal pour garder ta force." : "Bon rythme de sèche.";
  if (t && objectif === "maintien") verdict = Math.abs(t.parMois) > 0.8 ? "Le poids bouge : ajuste de 100 à 200 kcal." : "Poids stable.";
  h += `<div class="carte"><b>Objectif</b><div class="periode">${Object.entries(OBJECTIFS).map(([k, o]) => `<button data-ra-objectif="${k}" class="${k === objectif ? "choisi" : ""}">${o.nom}</button>`).join("")}</div>
    ${C ? `<div class="lignes"><div><span>Entretien estimé <small class="sous">33 kcal × ${poids} kg</small></span><b>${C.entretien} kcal</b></div>
      <div><span>Cible du jour <small class="sous">${OBJECTIFS[objectif].kcal >= 0 ? "+" : "−"}${Math.abs(OBJECTIFS[objectif].kcal)}${r.kcalAjust ? ` ${r.kcalAjust > 0 ? "+" : "−"}${Math.abs(r.kcalAjust)} réglé` : ""}</small></span><b>${C.kcal} kcal</b></div>
      <div><span>Protéines <small class="sous">${String(OBJECTIFS[objectif].prot).replace(".", ",")} g/kg</small></span><b>${C.proteines} g</b></div>
      <div><span>Glucides / lipides</span><b>${C.glucides} g / ${C.lipides} g</b></div></div>
      <div class="ligne2"><button data-ra-ajust="-100">− 100 kcal</button><button data-ra-ajust="100">+ 100 kcal</button></div>` : `<div class="sous">Note ton poids (onglet Santé ou Réglages) pour calculer tes cibles.</div>`}
    ${t ? `<div class="sous">Poids : ${t.kg >= 0 ? "+" : "−"}${Math.abs(t.kg).toString().replace(".", ",")} kg en ${t.jours} jours (${t.parMois >= 0 ? "+" : "−"}${Math.abs(t.parMois).toString().replace(".", ",")} kg/mois). ${verdict}</div>`
      : objectif === "masse" ? `<div class="sous">Visée : +0,25 à +0,5 kg par mois. Pèse-toi le matin plusieurs fois par semaine : l'appli te dira s'il faut ajuster.</div>` : ""}</div>`;
  return h;
}

/** Les clics de l'onglet ; rend true s'il est traité. */
export function clicRepas(t, { jour }) {
  if (!t) return false;
  const j = jourVu || jour, d = t.dataset;
  if (d.ra === "avant") { jourVu = decaler(j, -1); ouvert = null; rafraichir(); return true; }
  if (d.ra === "apres") { jourVu = j < jour ? decaler(j, 1) : jour; ouvert = null; rafraichir(); return true; }
  if (d.raMoment) { momentChoisi = d.raMoment; rafraichir(); return true; }
  if (d.raDeplacer) { maj(j, d.raDeplacer, { moment: d.vers }); rafraichir(); return true; }
  if (d.ra === "gerer") { gererFav = !gererFav; rafraichir(); return true; }
  if (d.ra === "texte") {
    const n = (document.getElementById("repas-note")?.value ?? note).trim();
    if (!n) { toast("Décris le repas dans le champ : « 150 g poulet, 200 g riz »"); return true; }
    ajouter(j, { note: n }); return true;
  }
  if (d.ra === "photo") { prendrePhoto(j); return true; }
  if (d.raFav != null) {
    const F = favoris(), f = F[+d.raFav];
    if (!f) return true;
    if (gererFav) { F.splice(+d.raFav, 1); ecrireJSON(CLE_FAV, F); if (!F.length) gererFav = false; rafraichir(); return true; }
    const L = repasDu(j);
    L.push({ id: nouvelId(), t: j === jour ? heure() : "", note: "", moment: momentChoisi || momentDeLHeure(), etat: "ok", favori: f.nom, plats: f.plats, kcal: f.kcal, proteines: f.proteines, glucides: f.glucides, lipides: f.lipides });
    garderJour(j, L); toast(`${f.nom} ajouté`); rafraichir(); return true;
  }
  if (d.raRepas) { ouvert = ouvert === d.raRepas ? null : d.raRepas; rafraichir(); return true; }
  if (d.raRetirer) { garderJour(j, repasDu(j).filter((x) => x.id !== d.raRetirer)); ouvert = null; rafraichir(); return true; }
  if (d.raReessai) { maj(j, d.raReessai, { etat: "attente", numero: undefined, remarque: undefined }); estimer(j, d.raReessai); rafraichir(); return true; }
  if (d.raFavori) {
    const x = repasDu(j).find((y) => y.id === d.raFavori);
    if (!x) return true;
    const nom = prompt("Nom du favori :", x.note || x.plats.map((p) => p.nom).join(", ").slice(0, 40));
    if (!nom?.trim()) return true;
    ecrireJSON(CLE_FAV, [...favoris().filter((f) => f.nom !== nom.trim()), { nom: nom.trim().slice(0, 40), plats: x.plats, kcal: x.kcal, proteines: x.proteines, glucides: x.glucides, lipides: x.lipides }]);
    toast(`« ${nom.trim()} » en favori : un geste pour l'ajouter`); rafraichir(); return true;
  }
  if (d.raObjectif) { regler({ objectif: d.raObjectif }); rafraichir(); return true; }
  if (d.raAjust) { regler({ kcalAjust: Math.max(-800, Math.min(800, (reglages().kcalAjust || 0) + +d.raAjust)) }); rafraichir(); return true; }
  return false;
}

function ajouter(j, { note: n = "", photo = null }) {
  const id = nouvelId(), L = repasDu(j);
  L.push({ id, t: j === jourApp ? heure() : "", moment: momentChoisi || momentDeLHeure(), note: n, etat: "attente", ...(photo ? { photo } : {}) });
  if (!garderJour(j, L)) { toast("Mémoire du téléphone pleine : repas non noté"); return; }
  note = ""; momentChoisi = null; const champ = document.getElementById("repas-note"); if (champ) champ.value = "";
  rafraichir(); estimer(j, id);
}

function prendrePhoto(j) {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = "image/*"; inp.setAttribute("capture", "environment");
  inp.onchange = async () => {
    const f = inp.files?.[0]; if (!f) return;
    try { ajouter(j, { note: (document.getElementById("repas-note")?.value ?? note).trim(), photo: await reduire(f) }); }
    catch (e) { toast(`Photo illisible : ${e.message}`); }
  };
  inp.click();
}
// La photo réduite à 640 px (JPEG, base64 sans en-tête), par <img> pour respecter l'orientation.
async function reduire(fichier, large = 640) {
  const url = URL.createObjectURL(fichier);
  try {
    const im = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("format non lu")); i.src = url; });
    const k = Math.min(1, large / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    c.getContext("2d").drawImage(im, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.72).split(",")[1];
  } finally { URL.revokeObjectURL(url); }
}
