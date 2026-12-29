import { test } from "node:test";
import assert from "node:assert/strict";
import { semaineBilan, statsSemaine, demandeBilan } from "../bilan.js";

test("semaine du bilan : à partir du dimanche 18 h", () => {
  assert.deepEqual(semaineBilan(new Date(2027, 0, 3, 19, 0)), { lundi: "2026-12-28", dimanche: "2027-01-03" });
  assert.deepEqual(semaineBilan(new Date(2027, 0, 3, 17, 0)), { lundi: "2026-12-21", dimanche: "2026-12-27" });
  assert.deepEqual(semaineBilan(new Date(2026, 11, 29, 10, 0)), { lundi: "2026-12-21", dimanche: "2026-12-27" });
});
const S = (jour, type, exos) => ({ jour, type, exos: exos.map(([nom, series]) => ({ nom, series: series.map(([c, r]) => ({ c, r })) })) });
test("progrès, stagnation, poids, repas, récupération", () => {
  const seances = [
    S("2026-12-02", "pull", [["Tirage vertical", [[70, 8]]], ["Curl biceps", [[14, 8]]]]),
    S("2026-12-09", "pull", [["Tirage vertical", [[70, 8]]], ["Curl biceps", [[14, 8]]]]),
    S("2026-12-22", "pull", [["Tirage vertical", [[73, 8], [73, 8]]], ["Curl biceps", [[14, 8]]]]),
    S("2026-12-23", "push", [["Développé couché guidé", [[60, 8]]]]),
    S("2026-12-27", "autre", [["Relevé de jambes", [[0, 12], [0, 12]]]]),
  ];
  const t = statsSemaine({ lundi: "2026-12-21", seances, rotation: ["pull", "push", "legs", "repos"],
    pesees: [["2026-12-14", 70], ["2026-12-26", 70.6]],
    repasDuJour: (j) => (j === "2026-12-22" ? { kcal: 2800, proteines: 130, n: 3 } : { n: 0 }), cibles: { kcal: 3000, proteines: 126 },
    jours: [{ j: "2026-12-22", sommeil: 480, bb: 80 }, { j: "2026-12-15", sommeil: 420, bb: 70 }] });
  assert.match(t, /Séances faites : 3 \(la rotation en prévoit environ 5\)/);
  assert.match(t, /Tirage vertical : 73×8, 73×8 → en progrès \(\+4 %/);
  assert.match(t, /Curl biceps : 14×8 → stable/);
  assert.match(t, /Sans progrès sur les 3 dernières séances : Curl biceps/);
  assert.match(t, /Relevé de jambes : 12, 12 → première fois/);
  assert.match(t, /70,6 kg le 2026-12-26 \(avant : 70 kg le 2026-12-14, \+0,6 kg\)/);
  assert.match(t, /1 jour\(s\) notés sur 7, moyenne 2800 kcal et 130 g/);
  assert.match(t, /sommeil 8 h 00 \(semaine d'avant 7 h 00\), Body Battery max 80 \(semaine d'avant 70\)/);
  assert.match(demandeBilan(t), /Objectifs de la semaine/);
});
