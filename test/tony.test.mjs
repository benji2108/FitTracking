// L'onglet Tony : les fonctions pures de tony.js, puis le vrai app.js contre une base factice.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { visageTony, messagesTony, attendTony, erreurTony, marqueTony, seancePourTony } from "../tony.js";
import { chargerCarnet } from "./banc.mjs";

const B = (texte, heure = "14:30") => ({ qui: "bruce", texte, heure }), T = (texte, heure = "14:31") => ({ qui: "tony", texte, heure });
const textes = (M) => M.map((m) => m.texte);

test("visage : une image existante par humeur, neutre pour une humeur inconnue", () => {
  for (const e of ["neutre", "content", "sceptique", "severe", "repos", "toString", undefined])
    assert.ok(existsSync(new URL(`../${visageTony({ expression: e }).image}`, import.meta.url)), String(e));
  assert.equal(visageTony({ expression: "severe", raison: "pas de séance depuis 6 jours" }).raison, "pas de séance depuis 6 jours");
  assert.equal(visageTony(null).image, "tony/neutre.jpg");
});

test("fil : publié, puis en attente, puis pas parti ; le suivi dit où en est chaque message", () => {
  const etat = { doc: { fil: [B("a"), T("b"), { qui: "autre", texte: "x" }, T("  ")] },
    attente: [{ uid: "u1", genre: "dire", texte: "c", pris: "2026-12-10T10:00:00Z" }, { uid: "u2", genre: "dire", texte: "d", pris: null }] };
  const M = messagesTony(etat, [{ uid: "u2", genre: "dire", texte: "d", t: 0 }, { uid: "u3", genre: "dire", texte: "e", t: 0 }]);
  assert.deepEqual(textes(M), ["a", "b", "c", "d", "e"]);   // u2, déjà déposé, n'est pas montré deux fois
  assert.deepEqual(M.map((m) => m.suivi), [undefined, undefined, "ecrit", "depose", "envoi"]);
});

test("fil : le message en cours dans la page Sport est montré, celui du téléphone pas en double", () => {
  const doc = { fil: [], en_attente: { texte: "depuis Herdr", heure: "10:00" } };
  assert.deepEqual(messagesTony({ doc, attente: [] }).map((m) => [m.texte, m.suivi]), [["depuis Herdr", "ecrit"]]);
  assert.equal(messagesTony({ doc, attente: [{ uid: "u", genre: "dire", texte: "depuis Herdr ", pris: "x" }] }).length, 1);
});

test("fil : une discussion neuve vide ce qui précède sans attendre le serveur", () => {
  const etat = { doc: { fil: [B("a"), T("b")] }, attente: [] };
  assert.deepEqual(textes(messagesTony(etat, [{ uid: "n", genre: "nouvelle" }, { uid: "m", genre: "dire", texte: "c", t: 0 }])), ["c"]);
});

test("attente, erreur et marque de lecture", () => {
  const erreur = { texte: "perdu", raison: "délai" };
  assert.equal(attendTony({}), false);
  assert.equal(attendTony({}, [{ uid: "u", refus: "trop long" }]), false);
  assert.equal(attendTony({ attente: [{ uid: "u" }] }), true);
  assert.equal(erreurTony({ doc: { fil: [], erreur }, attente: [] }), erreur);
  assert.equal(erreurTony({ doc: { fil: [], erreur }, attente: [{ uid: "u" }] }), null);
  assert.equal(marqueTony({ doc: { fil: [B("a")] } }), "");
  assert.notEqual(marqueTony({ doc: { jour: "j", fil: [T("a")] } }), marqueTony({ doc: { jour: "j", fil: [T("a"), T("a")] } }));
});

test("séance jointe : rien sans série notée, sinon l'essentiel du jour", () => {
  const o = { format: (xs) => xs.map((x) => `${x.c}×${x.r}`).join(", "), faites: 2, prevues: 10, reste: ["Dips"] };
  assert.equal(seancePourTony({ jour: "2026-12-10", type: "push", exos: [{ nom: "A", series: [] }] }, o), "");
  assert.equal(seancePourTony(null, o), "");
  assert.equal(seancePourTony({ jour: "2026-12-10", type: "push", note: "mal dormi", exos: [{ nom: "A", hp: true, series: [{ c: 30, r: 6 }, { c: 30, r: 5 }] }] }, o),
    "2026-12-10 · push · séance en cours, 2 séries faites sur 10\n- A : 30×6, 30×5 (hors progression)\nEncore à faire : Dips\nNote de la séance : mal dormi");
});

// ── le vrai app.js : Tony répond par l'API Claude (coach.js), remplacée ici par une réponse jouée.

const CLE = { "carnet:cle-claude": "sk-ant-cle-de-test-1234567890abcdef" };
const fil = (b) => b.evaluer(`$("#t-fil").innerHTML`);
const ouvrir = async (b) => { b.evaluer(`onglet = "tony"; dessiner()`); await b.attendre(); };
// Tony joué : chaque appel est gardé (b.json("__appels")) ; `reponse` : texte rendu, ou une erreur à lever.
function jouerTony(b, reponse = "Vas-y.") {
  b.evaluer(`globalThis.__appels = []; globalThis.__reponse = ${JSON.stringify(reponse)};
    repondreTony = async (a) => { __appels.push(a);
      const r = globalThis.__reponse;
      if (r && r.erreur) throw Object.assign(new Error(r.erreur), { reseau: !!r.reseau });
      return { texte: r, humeur: { expression: "content", raison: "bonne question" } }; };`);
}

test("appli : message envoyé, répondu ; la réponse est mise en forme et échappée, l'humeur change le portrait", async () => {
  const b = await chargerCarnet({ stockage: CLE });
  jouerTony(b, "**32,5 kg** <script>");
  await ouvrir(b);
  assert.match(fil(b), /data-tony-idee/);
  b.evaluer(`direATony("Je monte <b>?")`); await b.attendre();
  assert.equal(b.json("__appels.length"), 1);
  assert.equal(b.json("__appels[0].message"), "Je monte <b>?");
  assert.match(fil(b), /Je monte &lt;b&gt;\?/);
  assert.match(fil(b), /<b>32,5 kg<\/b> &lt;script&gt;/);
  assert.doesNotMatch(fil(b), /Tony écrit/);
  assert.equal(b.json("tonyEtat.doc.humeur.expression"), "content");
  assert.equal(b.json("tonyLu"), b.json("marqueTony(tonyEtat)"));
  // Le deuxième message emporte le fil du jour.
  b.evaluer(`direATony("Et demain ?")`); await b.attendre();
  assert.deepEqual(b.json("__appels[1].fil.map((m) => m.qui)"), ["moi", "tony"]);
});

test("appli : sans aucune clé, le message n'est pas envoyé et l'appli dit où la mettre", async () => {
  const b = await chargerCarnet({});
  jouerTony(b);
  await ouvrir(b); b.evaluer(`direATony("allo")`); await b.attendre();
  assert.equal(b.json("__appels.length"), 0);
  assert.match(fil(b), /Pas envoyé : ajoute ta clé GitHub \(Tony sur le Mac\) ou une clé API Claude dans Réglages/);
});

test("appli : sans réseau, le message est gardé, survit au rechargement et part une seule fois", async () => {
  const b = await chargerCarnet({ stockage: CLE });
  jouerTony(b, { erreur: "pas de réseau", reseau: true });
  await ouvrir(b); b.evaluer(`direATony("allo")`); await b.attendre();
  assert.match(fil(b), /Pas encore parti : pas de réseau/);
  assert.equal(b.json("tonyEnvois.length"), 1);
  const b2 = await chargerCarnet({ stockage: b.stockage() });
  jouerTony(b2, "Reçu.");
  await ouvrir(b2); await b2.attendre();
  assert.equal(b2.json("__appels.length"), 1);
  assert.equal(b2.json("tonyEnvois.length"), 0);
  assert.equal((fil(b2).match(/allo/g) || []).length, 1);
  assert.match(fil(b2), /Reçu\./);
});

test("appli : une erreur de l'API est dite avec sa raison, et « Renvoyer » repose la question", async () => {
  const b = await chargerCarnet({ stockage: CLE });
  jouerTony(b, { erreur: "clé API refusée : vérifie-la dans Réglages" });
  await ouvrir(b); b.evaluer(`direATony("un")`); await b.attendre();
  assert.match(fil(b), /Tony n'a pas pu répondre \(clé API refusée/);
  assert.match(fil(b), /data-tony-renvoyer/);
  b.evaluer(`globalThis.__reponse = "Ok."; clicTony({ dataset: {}, hasAttribute: (a) => a === "data-tony-renvoyer" })`); await b.attendre();
  assert.equal(b.json("__appels.at(-1).message"), "un");
  assert.doesNotMatch(fil(b), /n'a pas pu répondre/);
});

test("appli : les séries du jour et le contexte (programme, séances passées) partent avec le message", async () => {
  const doc = { jour: "2026-11-09", type: "push", exos: [{ nom: "Développé couché guidé", series: [{ c: 32.5, r: 6, e: 2, t: "16:50" }] }], note: "" };
  const hier = { jour: "2026-11-06", type: "legs", exos: [{ nom: "Presse à cuisses", series: [{ c: 120, r: 10, e: 2, t: "18:00" }] }], note: "jambes lourdes" };
  const b = await chargerCarnet({ stockage: { ...CLE, "carnet:seance:2026-11-09": { doc, sale: false }, "carnet:seance:2026-11-06": { doc: hier, sale: false } } });
  jouerTony(b);
  b.evaluer(`direATony("et là ?")`); await b.attendre();
  assert.match(b.json("__appels[0].seance"), /séance en cours.*\n- Développé couché guidé : 32,5×6@2/);
  const c = b.json("__appels[0].contexte");
  assert.match(c, /push : Développé couché barre 4×6/);
  assert.match(c, /2026-11-06 · legs\n {2}- Presse à cuisses : 120×10@2\n {2}note : jambes lourdes/);
});

test("appli : « Nouvelle » demande un second toucher, puis vide le fil", async () => {
  const b = await chargerCarnet({ stockage: CLE });
  jouerTony(b, "Salut.");
  await ouvrir(b); b.evaluer(`direATony("un")`); await b.attendre();
  assert.equal(b.json("tonyEtat.doc.fil.length"), 2);
  const bouton = `clicTony({ dataset: {}, hasAttribute: (a) => a === "data-tony-nouvelle" })`;
  b.evaluer(bouton); await b.attendre(); assert.equal(b.json("tonyEtat.doc.fil.length"), 2);
  b.evaluer(bouton); await b.attendre(); assert.equal(b.json("tonyEtat.doc.fil.length"), 0);
});

test("appli : le fil change de jour à 4 h, pas à minuit", async () => {
  const d = { doc: { jour: "2026-11-08", fil: [{ qui: "moi", texte: "hier", heure: "23:00" }, { qui: "tony", texte: "ok", heure: "23:01" }] }, attente: [] };
  const tard = await chargerCarnet({ maintenant: "2026-11-09T02:00:00+01:00", stockage: { ...CLE, "carnet:tony": d } });
  assert.equal(tard.json("docTony().fil.length"), 2);
  const matin = await chargerCarnet({ maintenant: "2026-11-09T09:00:00+01:00", stockage: { ...CLE, "carnet:tony": d } });
  assert.equal(matin.json("docTony().fil.length"), 0);
});
