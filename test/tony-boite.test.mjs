// Tony par le Mac : protocole du ticket GitHub (2026-12-27).
import { test } from "node:test";
import assert from "node:assert/strict";
import { corpsQuestion, lireQuestion, promptDe, deposerQuestion, attendreReponse, MARQUE_REPONSE } from "../tony-boite.js";

test("la question fait l'aller-retour dans le corps du ticket, le fil réduit si c'est trop long", () => {
  const q = { uid: "u1", genre: "tony", message: "Je monte ?", contexte: "Programme", seance: "x", fil: [{ qui: "moi", texte: "a", heure: "10:00" }] };
  const lu = lireQuestion(corpsQuestion(q));
  assert.deepEqual(lu.fil, [{ qui: "moi", texte: "a" }]);
  assert.equal(lu.message, "Je monte ?");
  const long = lireQuestion(corpsQuestion({ ...q, fil: Array.from({ length: 200 }, () => ({ qui: "moi", texte: "z".repeat(1000) })) }));
  assert.ok(long.fil.length < 60 && long.fil.length > 0);
  assert.equal(lireQuestion("rien"), null);
});

test("le prompt du Mac : données, fil, message ; pour une analyse, les fichiers image à lire", () => {
  const p = promptDe({ genre: "tony", message: "Q", contexte: "C", fil: [{ qui: "tony", texte: "yo" }] });
  assert.match(p, /^Mes données[^\n]*\nC\n\nCe qu'on s'est déjà dit aujourd'hui :\nTony : yo\n\nMon nouveau message :\nQ$/);
  const a = promptDe({ genre: "analyse", message: "Exercice : Curl" }, [{ legende: "Départ", local: "/tmp/x/image-1.jpg" }]);
  assert.match(a, /Image 1 \(Départ\) : lis le fichier \/tmp\/x\/image-1\.jpg\n\nExercice : Curl/);
});

test("dépôt : images en fichiers puis ticket « tony <uid> » ; attente : la réponse marquée, l'humeur lue", async () => {
  const appels = [];
  const f = async (url, o = {}) => { appels.push({ url, methode: o.method || "GET", corps: o.body && JSON.parse(o.body) }); return { ok: true, status: 200, json: async () => ({ number: 42 }) }; };
  const n = await deposerQuestion({ cle: "k", uid: "u9", genre: "analyse", message: "m", images: [{ legende: "Départ", base64: "QUJD" }], fetch: f });
  assert.equal(n, 42);
  assert.equal(appels[0].methode, "PUT"); assert.match(appels[0].url, /contents\/tony\/u9-1\.jpg$/); assert.equal(appels[0].corps.content, "QUJD");
  assert.equal(appels[1].corps.title, "tony u9");
  assert.deepEqual(lireQuestion(appels[1].corps.body).images, [{ legende: "Départ", chemin: "tony/u9-1.jpg" }]);

  let tour = 0;
  const g = async () => ({ ok: true, status: 200, json: async () => (tour++ ? [{ body: "autre" }, { body: `${MARQUE_REPONSE}\nMonte de 2,5 kg.\nHUMEUR: content | belle séance` }] : []) });
  const r = await attendreReponse({ cle: "k", numero: 42, fetch: g, dormir: async () => {} });
  assert.equal(r.texte, "Monte de 2,5 kg.");
  assert.equal(r.humeur.expression, "content");
});

test("Mac muet : une panne qu'on retentera (reseau), clé refusée : une erreur de clé", async () => {
  const vide = async () => ({ ok: true, status: 200, json: async () => [] });
  await assert.rejects(attendreReponse({ cle: "k", numero: 1, fetch: vide, delai: 0, dormir: async () => {} }), (e) => e.reseau && /Mac ne répond pas/.test(e.message));
  const refus = async () => ({ ok: false, status: 401, json: async () => ({}) });
  await assert.rejects(deposerQuestion({ cle: "k", uid: "u", genre: "tony", message: "m", fetch: refus }), (e) => e.cle);
});
