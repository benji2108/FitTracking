// Le carnet autonome : contexte construit sur le téléphone (local.js), import des données de Santé
// (sante-import.js), onglet Santé et réglages dans le vrai app.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { construireContexte, programmeValide, PROGRAMME_DEFAUT, CATALOGUE } from "../local.js";
import { lireExport, lireDate, phaseDe, fusionner, resumeSante } from "../sante-import.js";
import { lireHumeur, messagesPourApi } from "../coach.js";
import { chargerCarnet } from "./banc.mjs";

const q = JSON.stringify;

// ── local.js

test("contexte : programme Push / Pull / Legs par défaut, schéma du programme, groupes du catalogue", () => {
  const c = construireContexte({});
  assert.deepEqual(Object.keys(c.programme), ["push", "pull", "legs"]);
  assert.equal(c.programme.push[0], "Développé couché barre");
  const dc = c.exercices.find((x) => x.nom === "Développé couché barre");
  assert.deepEqual([dc.groupe, dc.seance, dc.schema], ["pecs", "push", { series: 4, reps: 6 }]);
  assert.deepEqual(c.rotation, ["push", "pull", "legs"]);
  assert.equal(c.demi_vie.quadriceps, 48);
});

test("contexte : le schéma et la séance du programme priment sur le catalogue ; supersets dans les deux sens", () => {
  const programme = { push: [{ nom: "Curl biceps", series: 5, reps: 7, ss: "Dips" }, { nom: "Dips", series: 3, reps: 10 }], pull: [], legs: [] };
  const c = construireContexte({ programme });
  const curl = c.exercices.find((x) => x.nom === "Curl biceps");
  assert.deepEqual([curl.seance, curl.schema], ["push", { series: 5, reps: 7 }]);
  assert.deepEqual(c.supersets, { "Curl biceps": "Dips", Dips: "Curl biceps" });
});

test("contexte : un exercice ajouté à la main a son groupe ; inconnu, il garde une fiche vide", () => {
  const programme = { push: [{ nom: "Machine maison", series: 3, reps: 12 }, { nom: "Mystère", series: 3, reps: 12 }], pull: [], legs: [] };
  const c = construireContexte({ programme, perso: { "Machine maison": { groupe: "pecs", secondaires: [] } } });
  assert.equal(c.exercices.find((x) => x.nom === "Machine maison").groupe, "pecs");
  assert.equal(c.exercices.find((x) => x.nom === "Mystère").groupe, "");
});

test("programmeValide : bornes des séries et répétitions, entrées vides retirées, séance absente = défaut", () => {
  const p = programmeValide({ push: [{ nom: " A ", series: 99, reps: 0 }, { nom: "" }, null], pull: [] });
  assert.deepEqual(p.push, [{ nom: "A", series: 10, reps: 10 }]);
  assert.deepEqual(p.pull, []);
  assert.deepEqual(p.legs, PROGRAMME_DEFAUT.legs);
});

test("catalogue : chaque nom est unique et chaque groupe est une zone de la silhouette", () => {
  const noms = CATALOGUE.map((x) => x.nom);
  assert.equal(new Set(noms).size, noms.length);
  const zones = ["pecs", "dorsaux", "haut du dos", "lombaires", "épaules", "épaules arrière", "triceps", "biceps", "avant-bras",
    "quadriceps", "ischios", "fessiers", "adducteurs", "mollets", "abdos"];
  for (const x of CATALOGUE) assert.ok(zones.includes(x.groupe), x.nom);
});

// ── sante-import.js

const EXPORT = [
  "pas|2026-11-08T00:00:00+01:00|2026-11-08T23:59:59+01:00|8 432",
  "pas|2026-11-09T00:00:00+01:00|2026-11-09T23:59:59+01:00|2100",
  "fc_repos|2026-11-09T07:00:00+01:00|2026-11-09T07:00:00+01:00|54",
  "vfc|2026-11-09T03:00:00+01:00|2026-11-09T03:00:00+01:00|48,5",
  "vfc|2026-11-09T05:00:00+01:00|2026-11-09T05:00:00+01:00|51,5",
  // la nuit du 8 au 9 : phases du bracelet, et un « au lit » de l'iPhone qui ne doit pas compter en plus
  "sommeil|2026-11-08T23:10:00+01:00|2026-11-09T01:00:00+01:00|Sommeil principal",
  "sommeil|2026-11-09T01:00:00+01:00|2026-11-09T02:30:00+01:00|Sommeil profond",
  "sommeil|2026-11-09T02:30:00+01:00|2026-11-09T02:40:00+01:00|Éveillé",
  "sommeil|2026-11-09T02:40:00+01:00|2026-11-09T06:40:00+01:00|Core",
  "sommeil|2026-11-09T04:00:00+01:00|2026-11-09T05:00:00+01:00|REM",
  "sommeil|2026-11-08T22:30:00+01:00|2026-11-09T07:00:00+01:00|Au lit",
  "poids|2026-11-09T07:30:00+01:00|2026-11-09T07:30:00+01:00|78,4",
  "n'importe quoi",
  "pas|pas une date||12",
].join("\n");

test("lireExport : pas additionnés, VFC moyennée, poids, lignes illisibles comptées", () => {
  const r = lireExport(EXPORT);
  assert.equal(r.jours["2026-11-08"].pas, 8432);
  assert.equal(r.jours["2026-11-09"].pas, 2100);
  assert.equal(r.jours["2026-11-09"].fc, 54);
  assert.equal(r.jours["2026-11-09"].vfc, 50);
  assert.equal(r.jours["2026-11-09"].poids, 78.4);
  assert.equal(r.ignorees, 2);
});

test("lireExport : la nuit va au jour du réveil, phases sans double compte, « au lit » ignoré quand il y a des phases", () => {
  const n = lireExport(EXPORT).jours["2026-11-09"];
  // principal 110 + profond 90 + core 240 (REM 04-05 recouvre core) = 440 min endormi
  assert.equal(n.sommeil, 440);
  assert.deepEqual([n.profond, n.leger, n.paradoxal, n.eveil], [90, 350, 60, 10]);
  assert.deepEqual([n.couche, n.leve], ["23:10", "06:40"]);
});

test("lireExport : sans phases, « au lit » fait la nuit ; un JSON déjà résumé passe tel quel", () => {
  const r = lireExport("sleep|2026-11-09 00:00|2026-11-09 07:30|In Bed");
  assert.equal(r.jours["2026-11-09"].sommeil, 450);
  const j = lireExport(q({ jours: { "2026-11-09": { pas: 10 } } }));
  assert.deepEqual(j.jours, { "2026-11-09": { pas: 10 } });
});

test("lireDate : ISO, format français court et long ; phaseDe : français et anglais", () => {
  assert.equal(lireDate("2026-11-09T07:12:00+01:00").toISOString(), "2026-11-09T06:12:00.000Z");
  assert.deepEqual([lireDate("09/11/2026 07:12").getDate(), lireDate("09/11/2026 07:12").getHours()], [9, 7]);
  const l = lireDate("9 nov. 2026 à 07:12");
  assert.deepEqual([l.getMonth(), l.getDate(), l.getMinutes()], [10, 9, 12]);
  assert.equal(lireDate("hier"), null);
  assert.deepEqual(["Sommeil paradoxal", "Deep", "Principal", "Awake", "In Bed", "Endormi", "???"].map(phaseDe),
    ["paradoxal", "profond", "leger", "eveil", "lit", "endormi", null]);
});

test("fusionner puis resumeSante : un jour réimporté remplace ses mesures ; repères FC, VFC, dette, régularité", () => {
  let brut = null;
  for (let k = 0; k < 10; k++) {
    const j = `2026-11-0${k}`.replace("0-", "");
    if (k === 0) continue;
    brut = fusionner(brut, { jours: { [`2026-11-0${k}`]: { fc: 50 + k, vfc: 40 + k, sommeil: 400, couche: k % 2 ? "23:00" : "23:30" } } }, "2026-11-09T08:00:00Z");
    void j;
  }
  brut = fusionner(brut, { jours: { "2026-11-09": { pas: 5000, poids: 80 } } });
  const r = resumeSante(brut, "2026-11-09", { sommeilCible: 450 });
  const auj = r.jours.at(-1);
  assert.deepEqual([auj.j, auj.fc, auj.pas], ["2026-11-09", 59, 5000]);
  assert.equal(auj.poids, undefined);
  assert.deepEqual(r.pesees, [["2026-11-09", 80]]);
  assert.equal(r.sante.fc30, 55);
  assert.ok(auj.vfc_bas < 45 && auj.vfc_haut > 45);
  assert.equal(r.sante.dette, 7 * 50);
  assert.equal(r.sante.regularite.nuits, 9);
  assert.equal(auj.coucher, 300);   // 23:00 = 300 min après 18 h
  assert.equal(resumeSante(null, "2026-11-09"), null);
});

// ── coach.js

test("lireHumeur : la dernière ligne choisit le portrait et quitte le texte ; sans elle, neutre", () => {
  assert.deepEqual(lireHumeur("Repose-toi.\nHUMEUR: repos | VFC basse"), { texte: "Repose-toi.", humeur: { expression: "repos", raison: "VFC basse" } });
  assert.deepEqual(lireHumeur("Allez.\n**HUMEUR: sévère** | séance sautée"), { texte: "Allez.", humeur: { expression: "severe", raison: "séance sautée" } });
  assert.deepEqual(lireHumeur("Juste du texte"), { texte: "Juste du texte", humeur: { expression: "neutre" } });
  assert.equal(lireHumeur("x\nHUMEUR: furieux").humeur.expression, "neutre");
});

test("messagesPourApi : alterne en commençant par l'utilisateur, fusionne deux tours du même rôle", () => {
  const fil = [{ qui: "tony", texte: "Salut" }, { qui: "moi", texte: "a" }, { qui: "moi", texte: "b" }, { qui: "tony", texte: "c" }];
  assert.deepEqual(messagesPourApi(fil, "d"), [
    { role: "user", content: "a\n\nb" }, { role: "assistant", content: "c" }, { role: "user", content: "d" }]);
});

// ── le vrai app.js

test("appli : sans rien de stocké, le programme par défaut et la séance du jour selon la rotation", async () => {
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  assert.equal(b.json("ctx.local"), true);
  assert.equal(b.json("seanceDuJour().type"), "push");
  assert.equal(b.json("exosAffiches(seanceDuJour())[0]"), "Développé couché barre");
  // La rotation reprend après la dernière séance faite.
  const hier = { jour: "2026-11-08", type: "push", exos: [{ nom: "Développé couché barre", series: [{ c: 60, r: 6, t: "18:00" }] }], note: "" };
  const b2 = await chargerCarnet({ local: true, stockage: { "carnet:seance:2026-11-08": { doc: hier, sale: false } } });
  await b2.attendre();
  assert.equal(b2.json("prochaine()"), "pull");
});

test("appli : le programme modifié dans les réglages change la séance après la fermeture", async () => {
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  b.evaluer(`progEcrit({ ...lireProgramme(), push: [{ nom: "Dips", series: 5, reps: 8 }] }); fermerReglages();`);
  await b.attendre();
  assert.deepEqual(b.json("exosAffiches(seanceDuJour())"), ["Dips"]);
  assert.deepEqual(b.json(`schemaDe("Dips")`), { series: 5, reps: 8 });
  assert.equal(b.json(`lignesDe("Dips").L.length`), 5);
});

test("appli : l'import du presse-papiers remplit l'onglet Santé (tuiles nuit, FC, VFC, pas) et le poids", async () => {
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  b.evaluer(`importerSante(${q(EXPORT.replaceAll("2026-11-08", "2026-11-08"))})`);
  await b.attendre();
  assert.equal(Object.keys(b.stockage()["carnet:sante-brut"].jours).length, 2);
  const h = b.evaluer(`onglet = "sante"; sante()`);
  assert.match(h, /Nuit<\/div>\s*<div class="t-val">7h20/);
  assert.match(h, /FC au repos/);
  assert.match(h, /VFC/);
  assert.match(h, /2\u202f100|2 100/);
  assert.deepEqual(b.json("pesees().at(-1)"), ["2026-11-09", 78.4]);
  assert.match(b.evaluer("contexteDeTony()"), /2026-11-09 : sommeil 7h20, FC repos 54, VFC 50 ms, 2100 pas/);
});

test("appli : rien d'importé, l'onglet Santé explique le raccourci ; un presse-papiers vide est dit", async () => {
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  assert.match(b.evaluer(`onglet = "sante"; sante()`), /rien d'importé pour l'instant.*RACCOURCI\.md/s);
  b.evaluer(`importerSante("")`); await b.attendre();
  assert.match(b.evaluer(`$("#toast").innerHTML`), /presse-papiers est vide/);
  assert.equal("carnet:sante-brut" in b.stockage(), false);
});

test("appli : une séance ancienne n'est jamais retirée, même la mémoire pleine", async () => {
  const vieille = { jour: "2026-01-02", type: "push", exos: [], note: "" };
  const b = await chargerCarnet({ local: true, stockage: { "carnet:seance:2026-01-02": { doc: vieille, sale: false } } });
  b.evaluer(`{ const vrai = localStorage.setItem.bind(localStorage);
    localStorage.setItem = (k, v) => { if (k === "carnet:seance:2026-11-09") throw new Error("QuotaExceededError"); vrai(k, v); }; }`);
  b.evaluer(`validerSerie("Développé couché barre")`);
  assert.ok("carnet:seance:2026-01-02" in b.stockage());
});

test("appli : charge de départ et fourchette du programme, proposées tant que l'exercice n'a pas d'historique", async () => {
  const b = await chargerCarnet({ local: true });
  await b.attendre();
  b.evaluer(`progEcrit({ ...lireProgramme(), push: [{ nom: "Développé couché guidé", series: 4, reps: 8, repsMax: 12, charge: 65 }, { nom: "Cardio", series: 1, reps: 600 }] });
    ecrire("carnet:mesure:Cardio", "duree"); fermerReglages();`);
  await b.attendre();
  assert.deepEqual(b.json(`schemaDe("Développé couché guidé")`), { series: 4, reps: 8, repsMax: 12, charge: 65 });
  assert.deepEqual(b.json(`lignesDe("Développé couché guidé").L.map((l) => [l.c, l.r])`), [[65, 8], [65, 8], [65, 8], [65, 8]]);
  assert.match(b.json(`lignesDe("Développé couché guidé").ci.texte`), /départ : 65 kg pour 8–12/);
  assert.deepEqual(b.json(`lignesDe("Cardio").L.map((l) => l.r)`), [600]);
  assert.match(b.json("contexteDeTony()"), /Développé couché guidé 4×8–12 \(départ 65 kg\)/);
});

test("appli : la rotation choisie (Pull → Push → Legs → repos) mène la séance du jour, repos sauté après un jour off", async () => {
  const s = (j, type) => ({ [`carnet:seance:${j}`]: { doc: { jour: j, type, exos: [{ nom: "Leg curl", series: [{ c: 60, r: 10, t: "18:00" }] }], note: "" }, sale: false } });
  const rot = { "carnet:reglages": { rotation: ["pull", "push", "legs", "repos"] } };
  let b = await chargerCarnet({ local: true, stockage: rot }); await b.attendre();
  assert.equal(b.json("prochaine()"), "pull");
  b = await chargerCarnet({ local: true, stockage: { ...rot, ...s("2026-11-08", "legs") } }); await b.attendre();
  assert.equal(b.json("prochaine()"), "repos");
  b = await chargerCarnet({ local: true, stockage: { ...rot, ...s("2026-11-07", "legs") } }); await b.attendre();
  assert.equal(b.json("prochaine()"), "pull");
  b = await chargerCarnet({ local: true, stockage: { ...rot, ...s("2026-11-08", "pull") } }); await b.attendre();
  assert.equal(b.json("prochaine()"), "push");
  assert.match(b.json("contexteDeTony()"), /rotation Pull → Push → Legs → repos/);
});
