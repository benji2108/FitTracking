// Habillage « La règle graduée » (v103) : ce qui se vérifie sans écran.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { chargerCarnet } from "./banc.mjs";
import { DC, avecCtx } from "./fixtures.mjs";

const q = JSON.stringify, lire = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const crans = (h) => [...h.matchAll(/data-regle="([\d.]+)" class="([^"]*)"/g)].map((m) => [Number(m[1]), m[2].trim()]);

test("réglette : sept crans autour de la charge, la dernière fois marquée, jamais zéro", async () => {
  const b = await chargerCarnet({ stockage: avecCtx() });
  assert.deepEqual(crans(b.json(`regle(${q(DC)}, 42.5, 2.5, false)`)), [[35, ""], [37.5, ""], [40, ""], [42.5, "ici der"], [45, ""], [47.5, ""], [50, ""]]);
  assert.deepEqual(crans(b.json(`regle(${q(DC)}, 5, 2.5, false)`)).map((x) => x[0]), [2.5, 5, 7.5, 10, 12.5, 15, 17.5]);
});
test("Liste : une seule charge se dit une fois, des charges différentes restent dans leurs cases", async () => {
  const b = await chargerCarnet({ stockage: avecCtx() }), page = () => b.evaluer(`dessiner(); document.querySelector("#app").innerHTML`);
  b.evaluer(`vue = "liste"`);
  assert.match(page(), /e-charge[^>]*>42,5<small>kg/);
  b.evaluer(`regler(${q(DC)}, 1, false, "c", 40)`);
  assert.match(page(), /40×6/);
});
test("la police est là, et gardée hors réseau", () => {
  const f = lire("index.html").match(/polices\/[\w-]+\.woff2/)[0];
  assert.ok(existsSync(new URL(`../${f}`, import.meta.url))); assert.ok(lire("sw.js").includes(`"${f}"`));
});
