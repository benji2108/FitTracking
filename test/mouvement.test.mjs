// Analyse d'une série filmée (analyse-mouvement.js) : comptage, amplitude, perte de vitesse, verdict.
import test from "node:test";
import assert from "node:assert/strict";
import { angle, profilDe, suiviSerie, bilanSerie, reserveDePerte } from "../analyse-mouvement.js";

// Un bras droit de profil : épaule fixe, coude sous l'épaule, avant-bras à l'angle voulu (180 = tendu).
function brasA(deg, coudeEcarte = 0) {
  const lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0.1 }));
  const ep = { x: 0.5, y: 0.3, visibility: 0.99 };
  const r = (coudeEcarte * Math.PI) / 180;
  const co = { x: 0.5 + 0.2 * Math.sin(r), y: 0.3 + 0.2 * Math.cos(r), visibility: 0.99 };
  // Avant-bras : tourne de (180 - deg) depuis le prolongement du bras.
  const base = Math.atan2(co.y - ep.y, co.x - ep.x), rot = base - ((180 - deg) * Math.PI) / 180;
  const po = { x: co.x + 0.18 * Math.cos(rot), y: co.y + 0.18 * Math.sin(rot), visibility: 0.99 };
  lm[12] = ep; lm[14] = co; lm[16] = po; lm[24] = { x: 0.5, y: 0.7, visibility: 0.99 };
  return lm;
}

// Une série de curls : chaque répétition monte en `montee[i]` ms, redescend en 1 s, pause 0,4 s en bas.
function serieCurl(montee, { bas = 165, haut = 40, ecart = 0 } = {}) {
  const images = [];
  let t = 0;
  const pousser = (deg) => { images.push({ lm: brasA(deg, ecart), t }); t += 33; };
  for (let k = 0; k < 12; k++) pousser(bas);
  for (const m of montee) {
    for (let x = 0; x <= m; x += 33) pousser(bas + (haut - bas) * (x / m));
    for (let x = 0; x <= 1000; x += 33) pousser(haut + (bas - haut) * (x / 1000));
    for (let x = 0; x <= 400; x += 33) pousser(bas);
  }
  return images;
}

function jouer(nom, images) {
  const s = suiviSerie(nom), evts = [];
  for (const im of images) evts.push(...s.pousser(im.lm, im.t));
  return { s, evts };
}

test("angle : coude tendu ~180, plié à 90", () => {
  assert.ok(Math.abs(angle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 }) - 180) < 1e-6);
  assert.ok(Math.abs(angle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 }) - 90) < 1e-6);
});

test("profils : curl biceps oui, leg curl non, couché non", () => {
  assert.equal(profilDe("Curl biceps").id, "curl");
  assert.equal(profilDe("Curl marteau").id, "curl");
  assert.equal(profilDe("Leg curl"), null);
  assert.equal(profilDe("Développé épaules haltères").id, "developpe");
  assert.equal(profilDe("Élévations latérales haltères").id, "elevations");
  assert.equal(profilDe("Squat bulgare").id, "squat");
  assert.equal(profilDe("Soulevé de terre roumain").id, "rdl");
  assert.equal(profilDe("Tractions").id, "tractions");
  assert.equal(profilDe("Développé couché barre"), null);
  assert.equal(suiviSerie("Développé couché barre"), null);
});

test("compte 8 curls réguliers, sans conseil d'amplitude", () => {
  const { s, evts } = jouer("Curl biceps", serieCurl(Array(8).fill(900)));
  assert.equal(s.etat.reps, 8);
  assert.equal(evts.filter((e) => e.type === "rep").length, 8);
  assert.equal(evts.filter((e) => e.type === "conseil").length, 0);
  const b = s.bilan(10);
  assert.ok(b.perte < 0.1);
  assert.equal(b.verdict, "bon", b.texte);   // 8 sur 10, vitesse stable : ni trop léger (pas au but), ni lourd
});

test("vitesse stable et but atteint : trop léger", () => {
  const { s } = jouer("Curl biceps", serieCurl(Array(10).fill(800)));
  assert.equal(s.bilan(10).verdict, "leger");
});

test("montée qui ralentit fort et but manqué : trop lourd, « dernière » annoncée", () => {
  const { s, evts } = jouer("Curl biceps", serieCurl([800, 800, 950, 1150, 1500, 2000]));
  assert.equal(s.etat.reps, 6);
  const b = s.bilan(10);
  assert.equal(b.verdict, "lourd", b.texte);
  assert.equal(b.reserve, 0);
  assert.ok(evts.some((e) => e.type === "derniere"));
});

test("ralentissement modéré : bonne charge, réserve estimée", () => {
  const { s } = jouer("Curl biceps", serieCurl([800, 800, 850, 950, 1050, 1150, 1200, 1250, 1300, 1350]));
  const b = s.bilan(10);
  assert.equal(b.verdict, "bon", b.texte);
  assert.ok(b.reserve >= 1 && b.reserve <= 3);
});

test("demi-répétitions : partielles, non comptées, conseil « Monte plus haut »", () => {
  const { s, evts } = jouer("Curl biceps", serieCurl([900, 900, 900], { haut: 100 }));
  assert.equal(s.etat.reps, 0);
  assert.equal(s.bilan().partielles, 3);
  assert.ok(evts.some((e) => e.type === "conseil" && e.code === "fin"));
});

test("coudes qui partent en avant : défaut relevé", () => {
  const { s, evts } = jouer("Curl biceps", serieCurl(Array(4).fill(900), { ecart: 50 }));
  assert.equal(s.etat.reps, 4);
  assert.ok(s.bilan().defauts.coudes >= 3);
  assert.ok(evts.some((e) => e.type === "conseil" && e.code === "coudes"));
});

test("corps mal vu : rien compté", () => {
  const s = suiviSerie("Curl biceps");
  const im = serieCurl([900, 900]).map((x) => ({ ...x, lm: x.lm.map((p) => ({ ...p, visibility: 0.2 })) }));
  for (const x of im) s.pousser(x.lm, x.t);
  assert.equal(s.etat.reps, 0);
  assert.equal(s.etat.vu, false);
});

test("bilan : moins de 3 répétitions, verdict inconnu ; réserve par paliers", () => {
  assert.equal(bilanSerie({ reps: 2, durees: [800, 900] }, 10).verdict, "inconnu");
  assert.deepEqual([0.1, 0.2, 0.3, 0.4, 0.6].map(reserveDePerte), [4, 3, 2, 1, 0]);
});
