# FitTracking — version iPhone

Carnet de musculation pour iPhone, repris du carnet de Bruce ([BruceMong/FitTracking](https://github.com/BruceMong/FitTracking),
son README d'origine : `README-bruce.md`) et rendu **autonome** : plus de base Supabase, plus de PC, plus d'APK Android.
Une PWA sans framework ni build, installée depuis Safari, qui marche à la salle même sans réseau.

## Installer sur l'iPhone

1. Ouvre l'adresse GitHub Pages du dépôt dans **Safari** (pas Chrome : seul Safari installe les web-apps sur iOS).
2. Bouton **Partager** › **Sur l'écran d'accueil**. L'appli s'ouvre alors en plein écran, comme une appli native.
3. Les données vivent dans cette appli de l'écran d'accueil (pas dans Safari) : pense à **Réglages › Exporter** de temps
   en temps (Fichiers ou iCloud Drive).

## Ce que fait l'appli

- **Séance** : Push / Pull / Legs en rotation, une vue Exercice plein écran, minuteur de repos, réserve notée à chaque
  série (@0 à @4+), charge visée calculée d'après la dernière fois (double progression, autorégulation après la première
  série), échauffement, superset, remplacement d'un exercice (machine prise), fiches d'exercice illustrées.
- **Programme** (⚙ en haut à droite, ou « Modifier le programme » sous la liste) : exercices de chaque séance, séries ×
  répétitions, ordre, supersets ; catalogue de ~60 exercices, ou un exercice à toi avec son muscle.
- **Progrès** : tuiles, courbes par exercice (1RM estimé, série par série), niveaux de force (barèmes strengthlevel),
  calendrier, silhouette des muscles (volume, récupération), carte de progression et trophées.
- **Santé** : sommeil (phases), FC au repos, VFC, pas et poids du bracelet **Garmin Cirqa**, importés de l'app Santé par
  un raccourci iOS (voir [RACCOURCI.md](RACCOURCI.md)) ; alerte « allège la séance » si la FC monte ou la VFC chute ;
  ressenti du jour ; pesée.
- **Tony** : Coach Tony répond par l'**API Claude** (Claude Opus 5.6). Il reçoit ton programme, tes 12 dernières séances,
  la séance en cours, tes niveaux, ta récupération et tes 7 derniers jours de bracelet.
- **Filmer la série** (🎥 dans la vue Exercice, pour les curls, développé épaules, élévations latérales, squats et fentes,
  soulevé de terre roumain, tractions) : la caméra repère ton corps (MediaPipe Pose, dans le téléphone, rien n'est
  envoyé), compte les répétitions, dit à voix haute les corrections d'amplitude et de posture, et juge la charge par la
  perte de vitesse de la montée. En fin de série : « Noter N rép. », et « Demander à Tony » envoie 3 images clés à Tony.

## Clé API pour Tony

Tony a besoin de **ta** clé API Anthropic : crée-la sur [console.anthropic.com](https://console.anthropic.com) ›
API Keys (le compte Console est distinct de claude.ai ; usage facturé, de l'ordre de quelques centimes par échange),
puis colle-la dans **Réglages › Coach Tony**. Elle reste dans le téléphone, n'est jamais exportée, et n'est envoyée
qu'à `api.anthropic.com`, avec les données citées plus haut. Le modèle (Opus 5.6) suppose la rétention de 30 jours
standard de l'API.

## Développer

```sh
python3 -m http.server 8000      # puis http://localhost:8000
node --test test/*.test.mjs      # 563 tests (banc : test/banc.mjs)
```

- `local.js` : catalogue d'exercices, programme par défaut, construction du contexte (ce que poussait le PC de Bruce).
- `sante-import.js` : lecture du texte du raccourci, résumé par jour, repères (FC 30 j, VFC habituelle, dette, régularité).
- `fusion.js` : réunit deux versions de la séance du jour quand le carnet est ouvert dans deux onglets (repris de Bruce).
- `analyse-mouvement.js` : comptage, amplitude, défauts et perte de vitesse à partir des repères du corps (testé sans
  caméra) ; `video.js` : l'écran caméra. `vendor/mediapipe/` : MediaPipe Tasks Vision 1.5.0 et le modèle
  pose_landmarker_lite (Apache 2.0), gardés à part par le service worker.
- `coach.js` : appel à l'API Claude, consignes de Tony, humeur (portrait). `vendor/anthropic.mjs` : le SDK officiel
  `@anthropic-ai/sdk` 1.25.0 en un fichier (esbuild, `--format=esm --platform=browser`), licence dans `vendor/`.
- À chaque mise en ligne, monter `VERSION` dans `sw.js` : sinon l'iPhone garde l'ancienne version en cache.

## Crédits

Le carnet de Bruce, dont presque tout le code de saisie, de progression et de suivi vient. Fiches : free-exercise-db
(domaine public). Silhouette : MuscleMap (MIT, en tête de `corps.js`). Niveaux, carte et trophées : idées de RepLog.
Détection du corps : MediaPipe (Apache 2.0). Police Bricolage Grotesque (OFL, `polices/`).
