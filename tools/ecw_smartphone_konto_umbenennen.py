#!/usr/bin/env python3
"""Smartphone-Konto eines Mitglieds auf eine geänderte Schreibweise umstellen.

Beispiel (Google Cloud Shell, Projekt ec-wegscheid-verwaltung-neu):
  python3 ecw_smartphone_konto_umbenennen.py --alt "Exempel Matthias" --neu "Exempel Mathias"
  python3 ecw_smartphone_konto_umbenennen.py --alt "Exempel Matthias" --neu "Exempel Mathias" --ausfuehren

Für den neuen Namen wird ein Konto nach derselben Regel wie bei der Erstanlage angelegt
(UID ecw-mobile-<Kennung aus dem Namen>). Dazu passen die Smartphone-Freigaben, die in der
Verwaltung unter dem Namen der Spielerliste gespeichert werden. Im Anmeldeverzeichnis
(smartphoneAnmeldung/mitglieder) wird der alte Eintrag ersetzt, das alte Konto wird nur gesperrt
(nicht gelöscht). Ohne --ausfuehren wird nur geprüft und nichts geändert.
"""

import argparse
import hashlib
import json
import secrets
import subprocess
import sys
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

PROJECT = "ec-wegscheid-verwaltung-neu"
AUTH = f"https://identitytoolkit.googleapis.com/v1/projects/{PROJECT}"
DOCS = f"https://firestore.googleapis.com/v1/projects/{PROJECT}/databases/(default)/documents"
DIRECTORY = f"{DOCS}/smartphoneAnmeldung/mitglieder"
DOMAIN = "login.ec-wegscheid.de"


def key(name):
    return " ".join(name.split()).casefold()


def alias_for(name):
    return hashlib.sha256(("ecw-mobile-v1:" + key(name)).encode()).hexdigest()[:32]


def request(url, headers, payload=None, method=None):
    data = None if payload is None else json.dumps(payload).encode()
    try:
        with urlopen(Request(url, data, headers, method=method), timeout=30) as response:
            return json.load(response)
    except HTTPError as error:
        try:
            text = json.load(error).get("error", {}).get("message", "")
        except (ValueError, AttributeError):
            text = ""
        raise RuntimeError(f"HTTP {error.code} {text}".strip()) from None
    except URLError:
        raise RuntimeError("Netzwerkfehler. Bitte erneut starten.") from None


def values(document, field):
    return document.get("fields", {}).get(field, {}).get("arrayValue", {}).get("values", [])


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--alt", required=True, help="Name, mit dem das Konto angelegt wurde")
    parser.add_argument("--neu", required=True, help="Name wie in der Spielerliste")
    parser.add_argument("--ausfuehren", action="store_true", help="Änderung wirklich speichern")
    args = parser.parse_args()
    alt, neu = " ".join(args.alt.split()), " ".join(args.neu.split())
    if not alt or not neu or alt == neu:
        raise RuntimeError("Alter und neuer Name müssen verschieden sein.")

    token = subprocess.check_output(["gcloud", "auth", "print-access-token"], text=True).strip()
    headers = {"Authorization": f"Bearer {token}", "X-Goog-User-Project": PROJECT,
               "Content-Type": "application/json"}

    roster = request(f"{DOCS}/appSettings/playerList", headers)
    players = [v.get("stringValue", "") for v in values(roster, "players")]
    if players.count(neu) != 1:
        raise RuntimeError(f"„{neu}“ steht nicht genau einmal in der Spielerliste. Schreibweise prüfen.")

    directory = request(DIRECTORY, headers)
    members = values(directory, "members")
    names = [m["mapValue"]["fields"]["name"]["stringValue"] for m in members]
    if any(key(n) == key(neu) for n in names):
        raise RuntimeError(f"„{neu}“ ist bereits im Anmeldeverzeichnis eingetragen.")
    treffer = [i for i, n in enumerate(names) if n == alt]
    if len(treffer) != 1:
        raise RuntimeError(f"„{alt}“ wurde nicht genau einmal im Anmeldeverzeichnis gefunden.")
    eintrag = members[treffer[0]]["mapValue"]["fields"]
    alt_uid = "ecw-mobile-" + eintrag["alias"]["stringValue"]
    alias = alias_for(neu)
    uid, adresse = "ecw-mobile-" + alias, f"{alias}@{DOMAIN}"
    if any(m["mapValue"]["fields"]["alias"]["stringValue"] == alias for m in members):
        raise RuntimeError("Die Kennung für den neuen Namen ist schon vergeben.")

    alte = request(f"{AUTH}/accounts:lookup", headers, {"localId": [alt_uid]}).get("users", [])
    neue = request(f"{AUTH}/accounts:lookup", headers, {"localId": [uid]}).get("users", [])
    if neue and (neue[0].get("email") != adresse or neue[0].get("disabled")):
        raise RuntimeError(f"Konto {uid} existiert bereits mit abweichenden Daten.")
    print(f"Spielerliste:          {neu}")
    print(f"Anmeldeverzeichnis:    {alt}  →  {neu}")
    print(f"Neues Konto:           {uid}  ({'vorhanden' if neue else 'wird angelegt'})")
    print(f"Altes Konto:           {alt_uid}  ({'wird gesperrt' if alte else 'nicht vorhanden'})")
    if not args.ausfuehren:
        print("\nNur geprüft, nichts geändert. Zum Speichern mit --ausfuehren erneut starten.")
        return

    if not neue:
        konto = request(f"{AUTH}/accounts", headers, {
            "localId": uid, "email": adresse, "displayName": neu,
            "password": "Aa1!" + secrets.token_urlsafe(32)})
        if konto.get("localId") != uid:
            raise RuntimeError("Die Konto-ID wurde nicht bestätigt.")
        print("Neues Konto angelegt.")

    members[treffer[0]] = {"mapValue": {"fields": {
        "name": {"stringValue": neu}, "alias": {"stringValue": alias}}}}
    query = urlencode({"updateMask.fieldPaths": "members",
                       "currentDocument.updateTime": directory["updateTime"]})
    neu_doc = request(f"{DIRECTORY}?{query}", headers,
                      {"fields": {"members": {"arrayValue": {"values": members}}}}, method="PATCH")
    kontrolle = [m["mapValue"]["fields"] for m in values(neu_doc, "members")]
    if not any(m["name"]["stringValue"] == neu and m["alias"]["stringValue"] == alias for m in kontrolle):
        raise RuntimeError("Das Anmeldeverzeichnis konnte nicht bestätigt werden.")
    print("Anmeldeverzeichnis gespeichert.")

    if alte:
        request(f"{AUTH}/accounts:update", headers, {"localId": alt_uid, "disableUser": True})
        print("Altes Konto gesperrt.")
    print(f"\nFertig. In der Verwaltung den Aktivierungslink für „{neu}“ neu erstellen.")


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(f"Abbruch: {error}")
