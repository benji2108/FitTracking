import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
const R = await import("../repas.js");

test("cibles : prise de masse à 70 kg", () => {
  const c = R.cibles({ poids: 70, objectif: "masse" });
  assert.equal(c.entretien, 2310); assert.equal(c.kcal, 2610); assert.equal(c.proteines, 126); assert.equal(c.lipides, 63);
  assert.equal(c.glucides, Math.round((2610 - 126 * 4 - 63 * 9) / 4));
  assert.equal(R.cibles({ poids: 70, objectif: "masse", ajust: 200 }).kcal, 2810);
  assert.equal(R.cibles({ poids: 0 }), null);
});

test("estimation : JSON entouré de texte, totaux recalculés, illisible → null", () => {
  const e = R.lireEstimation('Voici :\n{"plats":[{"nom":"Riz","portion":"200 g","kcal":260,"proteines":5,"glucides":56,"lipides":1},{"nom":"Poulet","portion":"150 g","kcal":247.6,"proteines":46,"glucides":0,"lipides":5}],"confiance":"bonne","remarque":"ok"}');
  assert.equal(e.kcal, 508); assert.equal(e.proteines, 51); assert.equal(e.plats.length, 2); assert.equal(e.confiance, "bonne");
  assert.equal(R.lireEstimation("pas de json"), null);
  assert.equal(R.lireEstimation('{"plats":[]}'), null);
});

test("semaine et contexte de Tony : moyenne des jours notés, aujourd'hui exclu", () => {
  const ok = (kcal, p) => ({ id: String(Math.random()), etat: "ok", plats: [{ nom: "x" }], kcal, proteines: p, glucides: 0, lipides: 0 });
  localStorage.setItem("carnet:repas:2026-12-26", JSON.stringify([ok(2000, 100), ok(600, 40)]));
  localStorage.setItem("carnet:repas:2026-12-27", JSON.stringify([ok(2400, 120), { id: "a", etat: "attente" }]));
  localStorage.setItem("carnet:repas:2026-12-28", JSON.stringify([ok(500, 30)]));
  const { moy, D } = R.semaine("2026-12-28");
  assert.deepEqual(moy, { kcal: 2500, proteines: 130, jours: 2 });
  assert.equal(D.length, 7); assert.equal(D[6].kcal, 500);
  const t = R.texteRepas({ jour: "2026-12-28", poids: 70 });
  assert.match(t, /2610 kcal/); assert.match(t, /Aujourd'hui jusqu'ici : 500 kcal/); assert.match(t, /2500 kcal, 130 g/);
});

test("tendance du poids sur un mois", () => {
  assert.deepEqual(R.tendancePoids([["2026-11-28", 70], ["2026-12-10", 70.2], ["2026-12-28", 70.6]], "2026-12-28"), { kg: 0.6, jours: 30, parMois: 0.6 });
  assert.equal(R.tendancePoids([["2026-12-27", 70], ["2026-12-28", 70.6]], "2026-12-28"), null);
});

test("moments : devinés à l'heure, anciens repas rangés selon leur heure", () => {
  assert.equal(R.momentDeLHeure("08:15"), "petitdej"); assert.equal(R.momentDeLHeure("12:40"), "dejeuner");
  assert.equal(R.momentDeLHeure("16:30"), "collation"); assert.equal(R.momentDeLHeure("20:05"), "diner");
  assert.equal(R.momentDe({ t: "19:30" }), "diner"); assert.equal(R.momentDe({ t: "19:30", moment: "collation" }), "collation");
});
