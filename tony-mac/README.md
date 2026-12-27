# Tony sur le Mac

Sans clé API, Tony répond par Claude Code sur le Mac (abonnement Claude, pas de clé à payer) :

FitTracking → ticket « tony <uid> » dans le dépôt privé `benji2108/fittracking-sante` → `tony-mac.mjs` (relève toutes
les 15 s avec `gh`) → `claude -p` dans le rôle de Tony → commentaire de réponse → ticket fermé → FitTracking l'affiche.

Le Mac va chercher les questions : aucun port ouvert. Les images d'une série filmée passent par `tony/<uid>-<i>.jpg`
dans le dépôt et sont effacées une fois lues. Protocole : `../tony-boite.js`.

Le Mac doit être allumé, session ouverte. `caffeinate -s` l'empêche de se mettre en veille **sur secteur**
(écran fermé sans écran externe : il dort quand même).

## Service (launchd)

Fichier : `~/Library/LaunchAgents/fr.fittracking.tony.plist` (démarre au login, relancé s'il s'arrête).
Journal : `~/Library/Logs/tony-mac.log`.

```sh
launchctl bootout gui/$(id -u)/fr.fittracking.tony                                         # arrêter
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/fr.fittracking.tony.plist          # relancer
rm ~/Library/LaunchAgents/fr.fittracking.tony.plist                                         # retirer (après l'arrêt)
```
