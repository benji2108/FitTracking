#!/usr/bin/env python3
# Les données du bracelet lues directement dans Garmin Connect, depuis le Mac (lancé par launchd plusieurs fois par
# jour, fr.fittracking.garmin). Rien à faire sur l'iPhone : le résumé des 7 derniers jours est déposé dans le ticket
# « sante » du dépôt privé, au format { "jours": { "AAAA-MM-JJ": {...} } } que lit sante-import.js, et l'appli le
# relève à l'ouverture comme avant. Un ticket « sante » encore ouvert (pas encore lu) est mis à jour au lieu d'en
# ouvrir un autre.
#
# Par jour : pas, fc (FC au repos), vfc (moyenne de la nuit, ms), poids (kg), sommeil / profond / leger / paradoxal /
# eveil (minutes), couche / leve (« HH:MM »), score (score de sommeil), bb (Body Battery au réveil, la plus haute
# du jour), stress (moyen). La nuit compte pour le jour du réveil, comme dans Garmin.
#
# --essai : affiche le résumé sans rien envoyer. --jours N : nombre de jours (7 par défaut).
import json, subprocess, sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from garminconnect import Garmin

JETONS = Path.home() / ".fittracking-garmin" / "jetons"
DEPOT = "benji2108/fittracking-sante"
GH = next((p for p in ("/opt/homebrew/bin/gh", "/usr/local/bin/gh") if Path(p).exists()), "gh")

def journal(m): print(f"{datetime.now():%Y-%m-%d %H:%M:%S} {m}", flush=True)

def sur(f, *a):
    try: return f(*a)
    except Exception as e: journal(f"  {f.__name__}{a} : {e}"); return None

def minutes(s): return round(s / 60) if isinstance(s, (int, float)) and s > 0 else None

def heure(ms):
    # Les horodatages « Local » de Garmin sont l'heure locale écrite comme si c'était de l'UTC.
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%H:%M") if ms else None

def jour_de(g, j):
    d = {}
    s = sur(g.get_user_summary, j) or {}
    if s.get("totalSteps") is not None: d["pas"] = int(s["totalSteps"])
    if s.get("restingHeartRate"): d["fc"] = int(s["restingHeartRate"])
    if s.get("bodyBatteryHighestValue") is not None: d["bb"] = int(s["bodyBatteryHighestValue"])
    if (s.get("averageStressLevel") or -1) >= 0: d["stress"] = int(s["averageStressLevel"])

    n = (sur(g.get_sleep_data, j) or {}).get("dailySleepDTO") or {}
    ph = {k: minutes(n.get(c)) for k, c in (("profond", "deepSleepSeconds"), ("leger", "lightSleepSeconds"),
                                             ("paradoxal", "remSleepSeconds"), ("eveil", "awakeSleepSeconds"))}
    total = minutes(n.get("sleepTimeSeconds"))
    if total:
        d["sommeil"] = total
        d.update({k: v for k, v in ph.items() if v})
        if heure(n.get("sleepStartTimestampLocal")): d["couche"] = heure(n["sleepStartTimestampLocal"])
        if heure(n.get("sleepEndTimestampLocal")): d["leve"] = heure(n["sleepEndTimestampLocal"])
        sc = ((n.get("sleepScores") or {}).get("overall") or {}).get("value")
        if sc: d["score"] = int(sc)

    h = ((sur(g.get_hrv_data, j) or {}).get("hrvSummary") or {}).get("lastNightAvg")
    if h: d["vfc"] = int(h)
    return d

def poids(g, debut, fin):
    r = sur(g.get_body_composition, debut, fin) or {}
    out = {}
    for p in r.get("dateWeightList") or []:
        kg = (p.get("weight") or 0) / 1000
        j = p.get("calendarDate")
        if j and 30 < kg < 250: out[j] = round(kg, 2)
    return out

def gh(*a, entree=None):
    return subprocess.run([GH, *a], input=entree, capture_output=True, text=True, check=True).stdout

def deposer(corps):
    ouverts = json.loads(gh("issue", "list", "-R", DEPOT, "--state", "open", "--json", "number,title", "--limit", "100"))
    sante = [t["number"] for t in ouverts if t["title"].lower().startswith("sante")]
    if sante:
        gh("issue", "edit", str(sante[-1]), "-R", DEPOT, "--body-file", "-", entree=corps)
        return f"ticket #{sante[-1]} mis à jour"
    url = gh("issue", "create", "-R", DEPOT, "--title", "sante garmin", "--body-file", "-", entree=corps).strip()
    return f"ticket créé {url.rsplit('/', 1)[-1]}"

def main():
    essai = "--essai" in sys.argv
    n = int(sys.argv[sys.argv.index("--jours") + 1]) if "--jours" in sys.argv else 7
    if not JETONS.exists():
        journal("pas de jetons Garmin : lance garmin-connexion.py une fois"); sys.exit(2)
    g = Garmin()
    g.login(str(JETONS))
    auj = date.today()
    js = [(auj - timedelta(days=k)).isoformat() for k in range(n - 1, -1, -1)]
    jours = {j: jour_de(g, j) for j in js}
    for j, kg in poids(g, js[0], js[-1]).items(): jours.setdefault(j, {})["poids"] = kg
    jours = {j: d for j, d in jours.items() if d}
    try: g.client.dump(str(JETONS))   # jetons rafraîchis
    except Exception: pass
    corps = json.dumps({"source": "garmin", "jours": jours}, ensure_ascii=False, indent=1)
    if essai: print(corps); return
    if not jours: journal("Garmin n'a rien rendu"); return
    journal(f"{len(jours)} jours lus, {deposer(corps)}")

if __name__ == "__main__":
    try: main()
    except subprocess.CalledProcessError as e: journal(f"gh a échoué : {e.stderr.strip()}"); sys.exit(1)
    except Exception as e: journal(f"échec : {e}"); sys.exit(1)
