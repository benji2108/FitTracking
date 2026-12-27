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

test("évolution : toutes les dates s'il y en a peu, une par mois au-delà de 12, au plus N réparties (première et dernière)", async () => {
  const { datesEvolution } = await import("../photos.js");
  const J = ["2026-01-05", "2026-01-20", "2026-02-10", "2026-03-01"];
  assert.deepEqual(datesEvolution(J), J);
  const beaucoup = Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2026, 0, 1 + i * 14)).toISOString().slice(0, 10));
  const m = datesEvolution(beaucoup);
  assert.equal(m[0], beaucoup[0]); assert.equal(m.at(-1), beaucoup.at(-1));
  assert.ok(m.length <= 11 && new Set(m.map((j) => j.slice(0, 7))).size >= m.length - 1);
  const cinq = datesEvolution(beaucoup, 5);
  assert.equal(cinq.length, 5); assert.equal(cinq[0], m[0]); assert.equal(cinq.at(-1), m.at(-1));
});

test("évolution : le premier mois ne garde que la photo de départ", async () => {
  const { datesEvolution } = await import("../photos.js");
  const J = ["2025-08-19", "2025-08-26", ...Array.from({ length: 14 }, (_, i) => `2026-${String(i % 12 + 1).padStart(2, "0")}-${i < 12 ? "05" : "20"}`)].sort();
  const d = datesEvolution(J);
  assert.equal(d[0], "2025-08-19");
  assert.ok(!d.includes("2025-08-26"));
});

test("bilans de Tony : gardés sans la ligne HUMEUR, 30 au plus, relus en texte", async () => {
  const mem = new Map();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
  const { garderBilan, lireBilans, texteBilans, CLE_BILANS } = await import("../photos.js");
  localStorage.removeItem(CLE_BILANS);
  assert.equal(texteBilans(), "");
  garderBilan({ le: "2026-12-28", dates: ["2025-08-19", "2026-12-26"], mode: "evolution", texte: "Épaules en progrès, dos en retard.\nHUMEUR: content | bien" });
  assert.deepEqual(lireBilans()[0].texte, "Épaules en progrès, dos en retard.");
  for (let i = 0; i < 35; i++) garderBilan({ le: "2027-01-01", dates: ["a", "b"], mode: "duo", texte: `n${i}` });
  assert.equal(lireBilans().length, 30);
  const t = texteBilans(undefined, 2);
  assert.match(t, /n33/); assert.match(t, /n34/); assert.doesNotMatch(t, /n32/);
});
