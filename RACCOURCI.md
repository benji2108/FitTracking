# Raccourci iOS « FitTracking Santé »

Une web-app ne peut lire ni Garmin Connect ni l'app Santé. Le chemin est donc :

**Garmin Cirqa → Garmin Connect → Santé (Apple) → raccourci → presse-papiers → FitTracking**

## 1. Garmin Connect → Santé (une fois)

Garmin Connect › **Plus** (≡) › **Réglages** › **Applis connectées** › **Santé (Apple)** : active le partage, puis
dans Santé autorise Garmin Connect à écrire **Sommeil**, **Fréquence cardiaque au repos**, **Variabilité de la
fréquence cardiaque**, **Nombre de pas** et **Poids**.

Le bracelet ne donne au téléphone que ce que Garmin Connect recopie dans Santé : la Body Battery et le stress, propres
à Garmin, n'y passent pas (l'onglet Santé de FitTracking ne les montre donc pas).

## 2. Créer le raccourci (une fois, environ 5 minutes)

App **Raccourcis** › **+** › nomme-le **FitTracking Santé**. Ajoute ces actions dans l'ordre.

Pour chacune des cinq mesures du tableau, ajoute trois actions :

1. **Rechercher des échantillons de santé** :
   - Type : la mesure (colonne « Type dans Santé ») ;
   - ajoute le filtre **Date de début** › **est dans les derniers** › **7 jours** ;
   - pour les **pas** seulement : **Regrouper par** › **Jour** (sinon il y a des milliers d'échantillons) ;
   - Trier par : Date de début, **Limite** désactivée.
2. **Répéter avec chaque élément** (avec le résultat de la recherche).
3. Dans la boucle, une action **Texte** qui contient exactement, sans espace autour des `|` :

   ```
   pas|Date de début|Date de fin|Valeur
   ```

   - remplace `pas` par le mot de la colonne « Mot à écrire » ;
   - **Date de début**, **Date de fin** et **Valeur** sont des variables : touche le champ › *Élément répété*,
     puis choisis la propriété. Pour les deux dates, touche la variable et règle **Format de date** sur
     **ISO 8601** (avec l'heure).

| Mesure | Type dans Santé | Mot à écrire |
|---|---|---|
| Pas | Nombre de pas (regroupé par jour) | `pas` |
| FC au repos | Fréquence cardiaque au repos | `fc_repos` |
| VFC | Variabilité de la fréquence cardiaque | `vfc` |
| Sommeil | Analyse du sommeil | `sommeil` |
| Poids | Poids | `poids` |

Après les cinq boucles :

4. Une action **Texte** qui contient les cinq variables **Résultats répétés**, une par ligne (une liste dans un
   texte s'écrit une ligne par élément).
5. **Copier dans le presse-papiers** (avec ce texte).
6. Facultatif : **Afficher une notification** « Santé copiée, ouvre FitTracking ».

Le texte copié ressemble à ceci :

```
pas|2026-12-21T00:00:00+01:00|2026-12-21T23:59:59+01:00|8432
fc_repos|2026-12-22T07:02:00+01:00|2026-12-22T07:02:00+01:00|54
sommeil|2026-12-22T01:00:00+01:00|2026-12-22T02:30:00+01:00|Sommeil profond
```

## 3. Importer

Lance le raccourci, ouvre FitTracking › **Santé** › **Importer depuis le presse-papiers** (iOS demande d'autoriser le
collage la première fois). Si l'accès est refusé, un champ apparaît pour coller le texte à la main.

Un import ne remplace que les jours qu'il contient : on peut le relancer chaque jour sans rien perdre.

**Automatique** : Raccourcis › **Automatisation** › **+** › **Heure de la journée** (8 h, tous les jours) › lancer
« FitTracking Santé », sans demander. Le matin, il ne reste qu'à toucher « Importer ».

## Ce que l'appli lit

- dates : ISO 8601 de préférence ; le format français (`22/12/2026 07:12`, `22 déc. 2026 à 07:12`) passe aussi ;
- valeurs : `8 432`, `52,3` ou `52.3` ; l'unité éventuelle est ignorée (VFC en ms, poids en kg) ;
- sommeil : Profond / Paradoxal / Principal / Éveillé / Au lit / Endormi, ou Deep / REM / Core / Awake / In Bed /
  Asleep. La nuit compte pour le jour du réveil ; deux sources (iPhone et bracelet) qui se chevauchent ne comptent
  qu'une fois ; « au lit » ne sert que si le bracelet ne donne pas les phases.
- les noms anglais des types (`steps`, `resting_hr`, `hrv`, `sleep`, `weight`) passent aussi.

L'appli dit combien de lignes elle n'a pas pu lire. Si le sommeil n'apparaît pas, copie une ligne `sommeil|…` du texte
et regarde la valeur : c'est elle qui doit nommer la phase.
