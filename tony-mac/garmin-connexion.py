#!/usr/bin/env python3
# Connexion à Garmin Connect, une seule fois, dans le Terminal du Mac. Ton identifiant et ton mot de passe ne sont
# pas gardés : seuls les jetons de session (valables environ un an) sont enregistrés dans ~/.fittracking-garmin/jetons,
# lisibles par toi seul. garmin-sante.py s'en sert ensuite chaque jour sans rien te demander.
import getpass, os, sys
from pathlib import Path
from garminconnect import Garmin

JETONS = Path.home() / ".fittracking-garmin" / "jetons"

def main():
    print("Connexion à Garmin Connect (le mot de passe ne s'affiche pas quand tu le tapes).")
    email = input("E-mail Garmin : ").strip()
    mdp = getpass.getpass("Mot de passe Garmin : ")
    g = Garmin(email, mdp, prompt_mfa=lambda: input("Code reçu par e-mail ou SMS : ").strip())
    JETONS.mkdir(parents=True, exist_ok=True)
    os.chmod(JETONS, 0o700)
    g.login()
    g.client.dump(str(JETONS))
    for f in JETONS.iterdir(): os.chmod(f, 0o600)
    print(f"Connecté : {g.get_full_name() or 'compte Garmin'}. Jetons enregistrés, tu peux fermer.")

if __name__ == "__main__":
    try: main()
    except KeyboardInterrupt: sys.exit(1)
    except Exception as e: print(f"Échec de la connexion : {e}"); sys.exit(1)
