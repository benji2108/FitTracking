// « Demander dans Claude » : le texte collé dans l'app Claude (2026-12-27).
import { test } from "node:test";
import assert from "node:assert/strict";
import { textePourClaude, analysePourClaude } from "../coach.js";

test("le texte pour Claude porte les consignes de Tony, les données, le fil et la question, sans la ligne HUMEUR", () => {
  const t = textePourClaude({ contexte: "Programme : Push", seance: "Développé 3×8 à 60 kg", fil: [{ qui: "moi", texte: "salut" }, { qui: "tony", texte: "yo" }, { qui: "moi", texte: " " }], question: "Je monte ?" });
  assert.match(t, /joue le rôle de Coach Tony/);
  assert.match(t, /Ton style : direct/);
  assert.doesNotMatch(t, /HUMEUR/);
  assert.match(t, /Programme : Push/);
  assert.match(t, /Séance du jour[^\n]*\nDéveloppé 3×8 à 60 kg/);
  assert.match(t, /Moi : salut\nTony : yo\n\n/);
  assert.match(t, /Ma question ────\nJe monte \?$/);
});

test("sans fil ni séance, ces parties n'apparaissent pas", () => {
  const t = textePourClaude({ contexte: "x", fil: [], question: "q" });
  assert.doesNotMatch(t, /déjà dit|Séance du jour/);
});

test("l'analyse de série pour Claude : consignes sans HUMEUR, images dans l'ordre, mesures", () => {
  const t = analysePourClaude({ exo: "Curl biceps", mesures: "répétitions comptées : 8", legendes: ["Position de départ", "Dernière répétition"] });
  assert.doesNotMatch(t, /HUMEUR/);
  assert.match(t, /1\. Position de départ ; 2\. Dernière répétition/);
  assert.match(t, /Exercice : Curl biceps\nMesures de l'appli :\nrépétitions comptées : 8$/);
});
