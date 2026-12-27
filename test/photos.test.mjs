// L'onglet Photos : contrôle de la lumière (2026-12-27).
import { test } from "node:test";
import assert from "node:assert/strict";
import { comparerLumiere, POSES } from "../photos.js";

test("lumière : proche, plus sombre, plus chaude ; sans référence, c'est la référence", () => {
  const ref = { lum: 120, rb: 1.1 };
  assert.equal(comparerLumiere({ lum: 125, rb: 1.12 }, ref).ok, true);
  const sombre = comparerLumiere({ lum: 90, rb: 1.1 }, ref);
  assert.equal(sombre.ok, false); assert.match(sombre.texte, /plus sombre \(-25 %\)/);
  assert.match(comparerLumiere({ lum: 120, rb: 1.3 }, ref).texte, /plus chaude/);
  assert.match(comparerLumiere({ lum: 120, rb: 1.1 }, null).texte, /référence/);
});

test("quatre poses, chacune avec sa consigne", () => {
  assert.deepEqual(POSES.map((p) => p.id), ["face", "profil", "dos", "biceps"]);
  assert.ok(POSES.every((p) => p.consigne.length > 30));
});

test("appli : l'onglet Photos s'affiche (sans photo : conseils ouverts, bouton de séance)", async () => {
  const { chargerCarnet } = await import("./banc.mjs");
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  b.evaluer(`allerOnglet("photos"); dessiner()`);
  await b.attendre(); b.evaluer(`dessiner()`);
  const h = b.evaluer(`$("#app").innerHTML`);
  assert.match(h, /Nouvelle séance photo/);
  assert.match(h, /Même endroit, même heure/);
});

test("la base des photos de progression n'est pas celle de la file d'envoi de l'appli (même nom = enregistrement impossible)", async () => {
  const { readFileSync } = await import("node:fs");
  const noms = (f) => [...readFileSync(new URL(`../${f}`, import.meta.url), "utf8").matchAll(/indexedDB\.open\("([^"]+)"/g)].map((m) => m[1]);
  const app = noms("app.js"), ph = noms("photos.js").filter((n) => n !== "carnet-photos");   // l'autre : la migration de la v88
  assert.deepEqual(ph, ["carnet-photos-progres"]);
  assert.ok(!app.includes(ph[0]), `${ph[0]} déjà utilisé par app.js`);
});
