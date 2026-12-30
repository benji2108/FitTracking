// Corrections reprises des audits de Bruce (ses v85 et v86) dans la version iPhone, v101 : un test par défaut corrigé.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chargerCarnet, StockageFactice } from "./banc.mjs";
import { JOUR, DC, TRI, ELE, avecCtx } from "./fixtures.mjs";

const q = JSON.stringify, CLE = `carnet:seance:${JOUR}`;
const ouvrir = (plus = {}) => chargerCarnet({ stockage: avecCtx(plus) });
const nb = (d) => d.exos.find((e) => e.nom === DC)?.series.length ?? 0;
const passee = (j) => ({ [`carnet:seance:${j}`]: { sale: false, doc: { jour: j, type: "push", note: "", maj: `${j}T17:00:00.000Z`,
  exos: [{ nom: DC, series: [1, 2, 3, 4].map((i) => ({ c: 60, r: 6, e: 2, t: `17:0${i}:00` })) }] } } });
async function apres(j) {
  const b = await ouvrir(passee(j));
  b.evaluer("ctx.historique = {}; ctx.progres = {}; histAvant.h = {}; saisie = {}");
  return b;
}
const vu = (b) => b.json(`(() => { const { ci, L, n } = lignesDe(${q(DC)}); return [ci.sens, ci.c, n, L.length]; })()`);

test("pause : au-delà de 14 jours, charge en baisse et une série de moins ; à 14 jours, la règle habituelle", async () => {
  assert.deepEqual(vu(await apres("2026-10-26")), ["monte", 62.5, 4, 4]);
  assert.deepEqual(vu(await apres("2026-10-25")), ["reprise", 55, 3, 3]);
  const b = await apres("2026-08-01");
  assert.deepEqual(vu(b), ["reprise", 55, 3, 3]);
  b.evaluer(`for (let i = 0; i < 3; i++) validerSerie(${q(DC)})`);
  assert.equal(b.json(`resteSeries(${q(DC)})`), false);
});

test("saisie : une valeur hors bornes est refusée, l'ancienne revient ; une bonne valeur passe", async () => {
  const b = await ouvrir(), L0 = () => b.json(`lignesDe(${q(DC)}).L[0]`), avant = L0();
  for (const [champ, v] of [["c", "3240,5"], ["c", "-5"], ["r", "0"], ["r", "101"]]) {
    b.taper(DC, 0, champ, v); assert.deepEqual(L0(), avant, `${champ} ${v}`);
  }
  b.taper(DC, 0, "c", "40"); assert.equal(L0().c, 40);
  b.taper(DC, 0, "c", "500"); assert.equal(L0().c, 500);
});
test("saisie : le champ touché est sélectionné en entier, une fois par prise du doigt", async () => {
  const b = await ouvrir();
  let n = 0;
  const champ = { dataset: { champ: "c" }, select() { n++; }, closest: () => null };
  b.evenement("focusin", { target: champ }); assert.equal(n, 1);
  b.evenement("click", { target: champ }); assert.equal(n, 2);
  b.evenement("click", { target: champ }); assert.equal(n, 2);   // un second toucher place le curseur
});

async function onglets() {
  const partage = new StockageFactice(), o = () => chargerCarnet({ stockage: avecCtx(), partage, local: true });
  return { A: await o(), B: await o(), garde: () => JSON.parse(partage.getItem(CLE)).doc };
}
test("deux onglets : l'onglet en retard garde les séries notées dans l'autre", async () => {
  const { A, B, garde } = await onglets();
  A.evaluer(`for (let i = 0; i < 3; i++) validerSerie(${q(DC)})`);
  B.evaluer(`geste("journal", "Énergie", 4)`);
  assert.equal(nb(garde()), 3); assert.equal(nb(B.json("doc")), 3);
  assert.equal(garde().journal["Énergie"].v, 4);
});
test("deux onglets : une série retirée dans l'un ne revient pas par l'autre", async () => {
  const { A, B, garde } = await onglets();
  A.evaluer(`validerSerie(${q(DC)}); doc.exos[0].series[0].t = "10:00:00"; sauver(); validerSerie(${q(DC)})`);
  assert.equal(B.json("rattraperOnglet()"), true); assert.equal(nb(B.json("doc")), 2);
  B.evaluer(`retirerSerie(${q(DC)}, 0)`);
  // Horloge du banc figée : une minute de plus pour A.
  A.evaluer(`Date.now = () => ${Date.parse("2026-11-09T17:01:00+01:00")}; geste("journal", "Énergie", 4)`);
  assert.equal(nb(garde()), 1); assert.equal(garde().journal["Énergie"].v, 4);
});

test("écran allumé : deux demandes rapprochées ne prennent qu'un verrou", async () => {
  const b = await ouvrir();
  b.evaluer(`globalThis.pris = 0; navigator.wakeLock = { request: async () => { pris++; return { addEventListener() {} }; } }; ecranAllume(); ecranAllume()`);
  await b.attendre(); b.evaluer("ecranAllume()"); await b.attendre();
  assert.equal(b.json("pris"), 1);
});

test("niveau : le repère tombe dans la case de son palier", async () => {
  const b = await ouvrir(), pos = (note) => Number(b.json(`blocNiveau(${q(DC)}, { note: ${note}, palier: 1, suivant: null, valeur: 1, seuils: [] })`).match(/left:([\d.]+)%/)[1]);
  assert.deepEqual([1, 2.8, 4.5, 5].map(pos), [0, 36, 70, 90]);
});

test("durée : une séance qui passe minuit compte jusqu'au bout ; en journée, rien ne change", async () => {
  const b = await ouvrir(), duree = (fin, ...ts) => b.json(`avancement({ jour, type: "push", fin: ${fin}, exos: [{ nom: ${q(DC)}, series: ${q(ts.map((t) => ({ c: 40, r: 6, t })))} }] }).duree`);
  assert.equal(duree(new Date(2026, 10, 10, 0, 21).getTime(), "23:50:00", "00:20:00"), "31 min");
  assert.equal(duree(new Date(2026, 10, 9, 10, 35).getTime(), "10:00:00", "10:30:00"), "35 min");
});

test("couper le superset : la réserve de la série qui vient d'être faite reste demandée", async () => {
  const b = await ouvrir();
  b.evaluer(`validerSerie(${q(TRI)})`);
  assert.equal(b.json("minu.mode"), "superset"); assert.equal(b.json("minu.nom"), ELE);
  b.evaluer(`clicMinuteur({ target: { closest: (s) => (s === "[data-min]" ? { dataset: { min: "repos-seul" } } : null) } })`);
  assert.equal(b.json("minu.mode"), "repos");
  assert.deepEqual(b.json("[minu.effort?.nom, minu.effort?.i]"), [TRI, 0]);
});

test("série recopiée : la question de réserve suit sa série", async () => {
  const b = await ouvrir();
  b.evaluer(`validerSerie(${q(DC)}); validerSerie(${q(DC)})`);
  assert.equal(b.json("minu.effort.i"), 1);
  const el = { style: {}, dataset: { nom: DC, ligne: "0" } };
  const doigt = (x) => ({ target: { closest: (s) => (s === "#app .serie:not(.ech)" ? el : null) }, touches: [{ clientX: x, clientY: 0 }], changedTouches: [{ clientX: x, clientY: 0 }] });
  const cible = doigt(0); cible.target.closest = (s) => (s.startsWith("dialog") || s === "#app .serie:not(.ech)" ? el : null);
  b.evenement("touchstart", cible); b.evenement("touchend", doigt(100));
  assert.equal(nb(b.json("doc")), 3); assert.equal(b.json("minu.effort.i"), 2);
});

test("note du bilan : la feuille n'est pas réécrite pendant la saisie", async () => {
  const b = await ouvrir(), dans = (id) => b.json(`(document.activeElement = { id: ${q(id)}, dataset: {} }, saisieDans({ contains: () => true }))`);
  assert.equal(dans("note-bilan"), true); assert.equal(dans("autre"), false);
});
