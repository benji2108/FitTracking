# FitTracking (version iPhone) — instructions Claude

Carnet de musculation autonome pour iPhone, repris du carnet de Bruce (github.com/BruceMong/FitTracking) avec son
accord : une PWA sans framework ni build (`index.html`, `app.js`, `sw.js`), à installer depuis Safari (« Sur l'écran
d'accueil »). Le détail est dans `README.md`.

- Plus de base ni de PC : tout vit dans le `localStorage` du téléphone. Le « contexte » que poussait le PC de Bruce est
  construit sur place par `local.js` (catalogue, programme Push / Pull / Legs modifiable dans Réglages).
- Santé : bracelet Garmin Cirqa → Garmin Connect → Santé → raccourci iOS (`RACCOURCI.md`) → `sante-import.js`.
- Tony : API Claude appelée depuis le téléphone (`coach.js`, SDK embarqué dans `vendor/anthropic.mjs`), clé de
  l'utilisateur gardée dans `carnet:cle-claude`, jamais exportée ni commitée.
- Le code de la montre de Bruce (appli Connect IQ, pont Android : `montre.js`, `pont.js`, appuis) reste mais dort : la
  Cirqa n'a pas d'écran. Ne pas le retirer sans le demander (ses tests protègent la saisie).
- Tests : `node --test test/*.test.mjs` (banc `test/banc.mjs` ; `local: true` pour le mode iPhone sans base rejouée).
- Chaque version publiée : monter `VERSION` dans `sw.js` (sinon le téléphone garde l'ancienne en cache).
