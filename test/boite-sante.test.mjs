// La boîte aux lettres santé (tickets GitHub déposés par le raccourci) : relève, fusion, fermeture (2026-12-27).
import { test } from "node:test";
import assert from "node:assert/strict";
import { releverBoite } from "../boite-sante.js";

const faux = (tickets, statut = 200) => {
  const appels = [];
  const f = async (url, o = {}) => {
    appels.push({ url, methode: o.method || "GET", corps: o.body, auth: o.headers?.Authorization });
    if (!o.method) return { ok: statut === 200, status: statut, json: async () => tickets };
    return { ok: true, status: 200, json: async () => ({}) };
  };
  return { f, appels };
};

test("relève les tickets ouverts, fusionne leurs jours et ferme chaque ticket lu", async () => {
  const { f, appels } = faux([
    { number: 3, title: "sante", body: "pas|2026-12-26T00:00:00+01:00|2026-12-26T23:59:59+01:00|8 432\nfc_repos|2026-12-27T07:02:00+01:00|2026-12-27T07:02:00+01:00|54" },
    { number: 4, pull_request: {}, title: "sante", body: "x" },
    { number: 6, title: "tony abc", body: "pas|2026-12-01|2026-12-01|5" },
    { number: 5, title: "sante", body: "sommeil|2026-12-27T01:00:00+01:00|2026-12-27T06:30:00+01:00|Sommeil profond\nbidon" },
  ]);
  const r = await releverBoite({ cle: "github_pat_essai", brut: { jours: { "2026-12-20": { pas: 100 } } }, fetch: f });
  assert.equal(r.tickets, 2);
  assert.equal(r.jours, 2);
  assert.equal(r.brut.jours["2026-12-26"].pas, 8432);
  assert.equal(r.brut.jours["2026-12-27"].fc, 54);
  assert.equal(r.brut.jours["2026-12-27"].sommeil, 330);
  assert.equal(r.brut.jours["2026-12-20"].pas, 100);
  assert.equal(r.ignorees, 1);
  assert.match(appels[0].url, /repos\/benji2108\/fittracking-sante\/issues\?state=open/);
  assert.equal(appels[0].auth, "Bearer github_pat_essai");
  assert.deepEqual(appels.filter((a) => a.methode === "PATCH").map((a) => [a.url.split("/").pop(), JSON.parse(a.corps).state]), [["3", "closed"], ["5", "closed"]]);
});

test("boîte vide : rien ne change", async () => {
  const brut = { jours: {} };
  const r = await releverBoite({ cle: "k", brut, fetch: faux([]).f });
  assert.equal(r.brut, brut);
  assert.equal(r.tickets, 0);
});

test("clé refusée ou sans accès : une erreur en français", async () => {
  await assert.rejects(releverBoite({ cle: "k", brut: null, fetch: faux([], 401).f }), /clé GitHub refusée/);
  await assert.rejects(releverBoite({ cle: "k", brut: null, fetch: faux([], 404).f }), /n'a pas accès/);
});

test("photos envoyées du Mac : morceaux recollés dans l'ordre, ticket incomplet laissé pour plus tard", async () => {
  const { lirePhotosEnvoyees } = await import("../boite-sante.js");
  const corps = (l) => "Photos.\n\n```json\n" + JSON.stringify(l) + "\n```";
  const tickets = [
    { number: 7, title: "photos-envoi a", body: corps([{ jour: "2025-08-19", pose: "face", parts: 2 }, { jour: "2026-06-08", pose: "dos", parts: 1 }]) },
    { number: 8, title: "photos-envoi b", body: corps([{ jour: "2026-01-01", pose: "face", parts: 2 }]) },
    { number: 9, title: "sante", body: "" },
  ];
  const coms = { 7: ["<!-- photo 1/2 -->\nCD==", "<!-- photo 1/1 -->\nAB", "<!-- photo 2/1 -->\nXY=="], 8: ["<!-- photo 1/1 -->\nAA"] };
  const f = async (url) => {
    const m = url.match(/issues\/(\d+)\/comments/);
    return { ok: true, status: 200, json: async () => (m ? (coms[m[1]] || []).map((body) => ({ body })) : tickets) };
  };
  const r = await lirePhotosEnvoyees({ cle: "k", fetch: f });
  assert.deepEqual(r, [{ numero: 7, photos: [{ jour: "2025-08-19", pose: "face", jpeg: "ABCD==" }, { jour: "2026-06-08", pose: "dos", jpeg: "XY==" }] }]);
});

test("séance passée envoyée du Mac : lue et nettoyée", async () => {
  const { lireSeancesEnvoyees } = await import("../boite-sante.js");
  const corps = (o) => "Séance.\n\n```json\n" + JSON.stringify(o) + "\n```";
  const tickets = [
    { number: 3, title: "seance 2026-12-26", body: corps({ jour: "2026-12-26", type: "pull", exos: [{ nom: "Curl biceps", series: [{ c: 14, r: 8 }, { c: "x", r: 8 }] }, { nom: "Vide", series: [] }] }) },
    { number: 4, title: "seance cassée", body: "rien" },
    { number: 5, title: "programme", body: "" },
  ];
  const f = async () => ({ ok: true, json: async () => tickets });
  assert.deepEqual(await lireSeancesEnvoyees({ cle: "k", fetch: f }), [
    { numero: 3, seance: { jour: "2026-12-26", type: "pull", exos: [{ nom: "Curl biceps", series: [{ c: 14, r: 8 }] }] } },
    { numero: 4, seance: null },
  ]);
});
