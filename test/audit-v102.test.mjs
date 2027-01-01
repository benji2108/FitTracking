// Corrections reprises de la v88 de Bruce (2027-01-01) dans la version iPhone, v102. Sa marque « série sans réponse » (nc) n'est pas
// reprise : ici les répétitions se règlent avant « Série faite », une série validée est donc dite. cas-charges.json : ses cas,
// sans nc ni développé militaire (aux haltères chez lui, réglage à lui).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chargerCarnet, StockageFactice } from "./banc.mjs";
import { DC, TRI, JOUR, avecCtx, avecCtxSansSs } from "./fixtures.mjs";
import { reunirSeances } from "../fusion.js";
import { e1rm, texteNote } from "../niveaux.js";

const q = JSON.stringify, EL = "Élévations latérales poulie", LENDEMAIN = "2026-11-10";
const faite = (jour, nom, series, plus = {}) => ({ [`carnet:seance:${jour}`]: { sale: false, doc: { jour, type: "push", note: "", maj: `${jour}T17:00:00.000Z`,
  exos: [{ nom, series: series.map(([c, r, e], i) => ({ c, r, e, t: `17:0${i}:00` })), ...plus }] } } });
const ctxDe = (nom, S, R) => ({ rotation: ["push"], programme: { push: [nom] }, exercices: [{ nom, seance: "push", groupe: "pecs", schema: { series: S, reps: R } }], historique: {} });
async function cible(nom, S, R, ...seances) {
  const b = await chargerCarnet({ stockage: Object.assign({ "carnet:ctx": ctxDe(nom, S, R) }, ...seances) });
  return b.json(`(({ sens, c, rs }) => [sens, c, rs])(lignesDe(${q(nom)}).ci)`);
}
const fois = (n, x) => Array(n).fill(x);

test("règle de charge : les cas de Bruce", async () => {
  const cas = JSON.parse(readFileSync(new URL("cas-charges.json", import.meta.url)));
  const b = await chargerCarnet({ stockage: { "carnet:ctx": { historique: {}, exercices: [] } } });
  b.evaluer(`PLAFONDS["haltère"] = 28`);   // ses haltères
  const r = b.json(`${q(cas)}.map((x) => { ctx.exercices = [{ nom: x.nom, schema: { series: x.S, reps: x.R } }]; ctx.historique = { [x.nom]: { jour: x.jour, series: x.series } };
    ctx.progres = x.avant ? { [x.nom]: [[x.avant.jour, 0, 0, x.avant.series]] } : {};
    const p = cible({ jour: x.jour, series: x.series, rir: x.rir, vu: x.vu }, x.nom); return p && { sens: p.sens, c: p.c, rs: p.rs }; })`);
  cas.forEach((c, i) => assert.deepEqual(r[i], c.attendu, q(c)));
});
test("petite charge : des répétitions avant un cran de 50 %, puis le cran", async () => {
  assert.deepEqual(await cible(EL, 3, 12, faite("2026-11-05", EL, fois(3, [5, 12, 2]))), ["garde", 5, [13, 13, 13]]);
  assert.equal((await cible(EL, 3, 12, faite("2026-11-05", EL, fois(3, [5, 18, 2]))))[0], "monte");
});
test("poids du corps : une de plus que ce qui a été tenu, et l'acquis reste", async () => {
  assert.deepEqual(await cible("Tractions", 4, 6, faite("2026-11-05", "Tractions", fois(4, [0, 8]))), ["pdc", 0, [9, 9, 9, 9]]);
  assert.deepEqual(await cible("Tractions", 4, 6, faite("2026-11-05", "Tractions", [[0, 7], [0, 7], [0, 6], [0, 5]])), ["pdc", 0, [7, 7, 6, 6]]);
});
test("pause : pas de seconde baisse après une reprise tenue ou une séance facile ; « pas comptée » arrête la pause", async () => {
  const avant = faite("2026-10-02", DC, fois(4, [60, 8, 2]));
  assert.deepEqual(await cible(DC, 4, 8, avant, faite("2026-10-22", DC, fois(3, [55, 8, 2]))), ["garde", 55, [8, 8, 8]]);
  assert.equal((await cible(DC, 4, 8, avant, faite("2026-10-22", DC, fois(3, [55, 4, 0]))))[0], "reprise");   // pas tenue : on redescend
  assert.deepEqual(await cible(DC, 4, 8, faite("2026-10-20", DC, fois(4, [60, 8, 4]))), ["garde", 60, [8, 8, 8]]);
  assert.equal((await cible(DC, 4, 8, faite("2026-10-20", DC, fois(4, [60, 8, 2])), faite("2026-11-05", DC, [[20, 8]], { hp: true })))[0], "monte");
});

const regler = (b, iso) => b.evaluer(`{ const M = ${Date.parse(iso)}, V = Date; globalThis.Date = class extends V { constructor(...a) { if (a.length) super(...a); else super(M); } static now() { return M; } }; }`);
test("minuit : la séance en cours reste d'un seul tenant, au retour à l'écran comme au rechargement", async () => {
  const partage = new StockageFactice();
  const A = await chargerCarnet({ maintenant: `${JOUR}T23:56:00+01:00`, partage, stockage: avecCtxSansSs() });
  A.evaluer(`validerSerie(${q(DC)}); validerSerie(${q(DC)}); globalThis.__r = 0; location.reload = () => { __r++; }`);
  regler(A, `${LENDEMAIN}T00:03:00+01:00`); A.visibilite(false); A.visibilite(true);
  assert.equal(A.json("__r"), 0);
  const B = await chargerCarnet({ maintenant: `${LENDEMAIN}T00:03:00+01:00`, partage });
  assert.equal(B.json("jour"), JOUR); assert.equal(B.json("minu?.mode"), "repos");
  B.evaluer(`validerSerie(${q(DC)})`);
  assert.equal(B.json("doc.exos[0].series.length"), 3);
  // La série d'après minuit compte pour la suite : toujours en cours à 1 h 50, plus à 2 h 10.
  assert.equal((await chargerCarnet({ maintenant: `${LENDEMAIN}T01:50:00+01:00`, partage })).json("jour"), JOUR);
  const C = await chargerCarnet({ maintenant: `${LENDEMAIN}T02:10:00+01:00`, partage });
  assert.equal(C.json("jour"), LENDEMAIN); assert.equal(C.json("minu"), null);
});
test("minuit : séance terminée, le retour à l'écran passe au nouveau jour", async () => {
  const A = await chargerCarnet({ maintenant: `${JOUR}T23:56:00+01:00`, stockage: avecCtxSansSs() });
  A.evaluer(`validerSerie(${q(DC)}); terminerSeance(); globalThis.__r = 0; location.reload = () => { __r++; }`);
  regler(A, `${LENDEMAIN}T00:03:00+01:00`); A.visibilite(false); A.visibilite(true);
  assert.equal(A.json("__r"), 1);
});
test("minuit : la fatigue part de la vraie première série", async () => {
  const b = await chargerCarnet({ stockage: avecCtx() });
  b.evaluer(`ctx.doses = {}; ctx.demi_vie = { pecs: 30 }; doc.exos = [{ nom: ${q(DC)}, series: [{ c: 40, r: 6, t: "23:50:00" }, { c: 40, r: 6, t: "00:05:00" }] }]; sauver()`);
  assert.deepEqual(b.json(`Object.keys(doses()).filter((k) => k.startsWith(${q(JOUR)}))`), [`${JOUR}T23:50`]);
});

test("deux onglets : deux repas de la même minute restent, les séries d'après minuit restent à la fin", () => {
  const base = { jour: JOUR, type: "push", exos: [], note: "", maj: "2026-11-09T10:00:00.000Z" }, r = (id) => ({ ...base, repas: [{ id, t: "12:30", note: id }] });
  for (const b of [base, null]) assert.deepEqual(reunirSeances(b, r("a1"), r("b7")).repas.map((x) => x.id), ["a1", "b7"]);
  const d = (...ts) => ({ ...base, exos: [{ nom: DC, series: ts.map((t) => ({ c: 40, r: 6, t })) }] });
  assert.deepEqual(reunirSeances(d("23:50:00"), d("23:50:00", "00:05:00"), d("23:50:00", "23:57:00")).exos[0].series.map((x) => x.t), ["23:50:00", "23:57:00", "00:05:00"]);
});
test("plus de 12 répétitions : la série compte pour 12, et la séance est dans Progrès", async () => {
  assert.equal(e1rm(25.5, 13), e1rm(25.5, 12));
  const b = await chargerCarnet({ stockage: avecCtx(faite("2026-11-05", TRI, [[25.5, 15]])) });
  assert.ok(b.json(`progresExos()[${q(TRI)}].pts.at(-1)[1]`) > 25.5);
});
test("trophées : un cap passé par le nouveau calcul ne s'annonce pas, celui d'aujourd'hui si", async () => {
  const b = await chargerCarnet({ stockage: avecCtx({ "carnet:trophees-vus": ["x"] }) });
  b.evaluer(`localStorage.removeItem("carnet:trophees-v102"); localStorage.removeItem("carnet:trophees-jour"); ecrire("carnet:trophees-vus", ["x"]);
    annoncerTrophees([{ id: "vieux", titre: "Vieux", obtenu: true }, { id: "neuf", titre: "Neuf", obtenu: true, date: jour }])`);
  assert.deepEqual(b.stockage()["carnet:trophees-jour"].titres, ["Neuf"]);
  b.evaluer(`annoncerTrophees([{ id: "muscle", titre: "Muscle", obtenu: true }])`);   // ensuite, comme avant
  assert.deepEqual(b.stockage()["carnet:trophees-jour"].titres, ["Neuf", "Muscle"]);
});
test("durées et niveaux : jamais « 4h60 », ni un chiffre au-delà du palier écrit", async () => {
  assert.equal((await chargerCarnet()).json("hm(299.7)"), "5h00");
  assert.equal(texteNote(1.98), "Débutant 1,9"); assert.equal(texteNote(2), "Novice 2");
});
