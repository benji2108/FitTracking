// L'onglet Santé : la journée d'abord, le reste en sections repliables (état gardé dans carnet:replie).
import { test } from "node:test";
import assert from "node:assert/strict";
import { chargerCarnet } from "./banc.mjs";
import { ctxPush, JOUR } from "./fixtures.mjs";

// Un contexte avec un bloc santé minimal : sans lui, l'onglet n'affiche qu'un message d'attente.
const RAPPORT = "# Rapport\n\n## En bref\nUne semaine tenue.\n\n## Indicateurs\n| Mesure | Valeur |\n|---|---|\n| Séances | 3 |\n\n## Détail\nTexte.\n";
const ctxSante = {
  ...ctxPush,
  jours: [],
  sante: { alertes: [], objectifs: [{ texte: "Marcher 8000 pas", fait: false }], cibles: { sommeil: 480, pas: 8000, seances: 4, intensif: 150 } },
  rapports: [{ jour: "2026-11-08", md: RAPPORT }],
};
const avecSante = (plus = {}) => ({ "carnet:ctx": ctxSante, ...plus });

test("progrès : les résultats de la balance (dernière pesée, écarts, courbes) ; rien sans balance", async () => {
  const ctx = { ...ctxSante, pesees: [["2026-12-01", 84.25]],
    composition: [["2026-10-27", 27, 35, "07:40", 54, 5.2, 26.5], ["2026-11-15", 26.8, 35.2, "07:30", 54, 5.2, 26.4], ["2026-12-01", 26.3, 35.4, "07:22", 53.8, 5.2, 26.3]] };
  const b = await chargerCarnet({ stockage: { "carnet:ctx": ctx } });
  // Repliée par défaut (les mêmes courbes sont dans Santé) : l'intertitre seul, puis la section ouverte.
  assert.match(b.json("progres()"), /data-replie="p-corps" aria-expanded="false"/);
  assert.doesNotMatch(b.json("progres()"), /<b>Balance<\/b>/);
  b.evaluer(`basculerReplie("p-corps")`);
  const h = b.json("progres()");
  assert.match(h, /<b>Balance<\/b> <span class="sous">84,25 kg/);
  for (const t of ["<span>graisse</span><b>26,3 %", "<span>muscle</span><b>35,4 kg", "<h4>Masse grasse</h4>", "<h4>Muscle squelettique</h4>", "<h4>Poids</h4>"])
    assert.match(h, new RegExp(t));
  const sans = await chargerCarnet({ stockage: { "carnet:ctx": ctxSante } });
  assert.doesNotMatch(sans.json("progres()"), /<b>Balance<\/b>|p-corps/);
});

test("repas : la dépense de la montre (dernier jour complet, moyenne, écart de la cible, bilan si le jour est noté)", async () => {
  const ctx = { ...ctxSante, jours: [{ j: "2026-11-07", kcal: 2600, kcal_actif: 300 }, { j: "2026-11-08", kcal: 3000, kcal_actif: 700 }, { j: JOUR, kcal: 900 }],
    repas: { cibles: { kcal: 2600, proteines: 145 }, jour: [], semaine: [["2026-11-08", 2500, 140, 3]] } };
  const b = await chargerCarnet({ stockage: { "carnet:ctx": ctx } });
  const h = b.json("carteRepas()");
  assert.match(h, /Dépensé le 08\/11 <small class="sous">montre, dont 700 en bougeant<\/small><\/span><b>3000 kcal/);
  assert.match(h, /Dépense moyenne <small class="sous">2 derniers jours<\/small><\/span><b>2800 kcal/);   // sans aujourd'hui
  assert.match(h, /Bilan du 08\/11[^]*?<b>−500 kcal/);
  assert.match(h, /Ta cible[^]*?<b>−200 kcal/);
  const sans = await chargerCarnet({ stockage: { "carnet:ctx": ctxSante } });
  assert.doesNotMatch(sans.json("carteRepas()"), /Dépense moyenne/);
});

