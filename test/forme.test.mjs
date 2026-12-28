import { test } from "node:test";
import assert from "node:assert/strict";
import { formeDuJour, texteForme } from "../forme.js";
import { resumeSante } from "../sante-import.js";
import { construireContexte } from "../local.js";

const S = { fc30: 55, dette: 0, cibles: { sommeil: 450 } };
const j = (o) => ({ j: "2026-12-28", vfc_bas: 38, vfc_haut: 46, ...o });

test("rien ce matin : pas de carte", () => {
  assert.equal(formeDuJour({ jours: [{ j: "2026-12-27", sommeil: 400 }], sante: S, jour: "2026-12-28" }), null);
});
test("grosse forme : pousser", () => {
  const f = formeDuJour({ jours: [j({ bb: 90, vfc: 50, fc: 52, sommeil: 480, score: 88 })], sante: S, jour: "2026-12-28" });
  assert.equal(f.niveau, "intense"); assert.equal(f.titre, "Tony"); assert.ok(f.forme.length >= 3); assert.match(f.texte, /2,5 kg/);
});
test("forme normale", () => {
  assert.equal(formeDuJour({ jours: [j({ bb: 65, vfc: 42, fc: 56, sommeil: 440 })], sante: S, jour: "2026-12-28" }).niveau, "modere");
});
test("fatigue : lever le pied", () => {
  const f = formeDuJour({ jours: [j({ bb: 50, vfc: 36, fc: 57, sommeil: 400 })], sante: S, jour: "2026-12-28" });
  assert.equal(f.niveau, "leger"); assert.equal(f.fatigue.length, 3);
});
test("très fatigué : séance légère ou repos, texte de repos adapté", () => {
  const f = formeDuJour({ jours: [j({ bb: 30, vfc: 30, fc: 62, sommeil: 300, score: 50 })], sante: { ...S, dette: 400 }, jour: "2026-12-28" });
  assert.equal(f.niveau, "repos"); assert.match(f.texteRepos, /besoin/); assert.equal(f.fond.length, 1);
  assert.match(texteForme(f), /très fatigué/);
});
test("le contexte local porte la carte du jour", () => {
  const brut = { jours: {} };
  for (let k = 0; k < 10; k++) brut.jours[`2026-12-${String(18 + k).padStart(2, "0")}`] = { fc: 55, vfc: 40 + (k % 3), sommeil: 450, bb: 70 };
  brut.jours["2026-12-28"] = { fc: 55, vfc: 41, sommeil: 480, score: 85, bb: 88 };
  const ctx = construireContexte({ sante: resumeSante(brut, "2026-12-28") });
  assert.equal(ctx.aujourdhui, "2026-12-28"); assert.equal(ctx.conseil.local, true); assert.ok(["intense", "modere"].includes(ctx.conseil.niveau));
});
