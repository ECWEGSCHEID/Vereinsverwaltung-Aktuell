#!/bin/bash
# EC Wegscheid – Werbung auf StockTV einrichten (direkt am StockTV-Raspberry, ohne SSH).
# Aufruf im Terminal des Raspberrys (Strg+Alt+T), Bahnnummer am Ende:
#   curl -fsSL https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell/werbung-einrichten.sh | bash -s 1
# Kopiert ecw_werbung_anzeige.py ins Home-Verzeichnis und trägt den Autostart ein (labwc oder X11/LXDE).
# StockTV selbst wird nicht verändert.
set -e
BAHN="$1"
case "$BAHN" in 1|2|3|4) ;; *) echo "Bitte Bahn 1-4 angeben, z. B.: ... | bash -s 1"; exit 1;; esac
QUELLE=https://ecwegscheid.github.io/Vereinsverwaltung-Aktuell
ZIEL="$HOME/ecw_werbung_anzeige.py"
echo "== EC Wegscheid Werbung – Bahn $BAHN – Benutzer $(whoami) auf $(hostname)"
curl -fsSL "$QUELLE/ecw_werbung_anzeige.py?t=$(date +%s)" -o "$ZIEL"
chmod +x "$ZIEL"
command -v chromium-browser >/dev/null || command -v chromium >/dev/null || echo "WARNUNG: Chromium nicht gefunden – Werbung kann nicht angezeigt werden."
BEFEHL="/usr/bin/python3 $ZIEL --bahn $BAHN"
# labwc (Wayland, Raspberry Pi OS ab Ende 2024)
if pgrep -x labwc >/dev/null || [ -d "$HOME/.config/labwc" ]; then
  mkdir -p "$HOME/.config/labwc"; touch "$HOME/.config/labwc/autostart"
  sed -i '/ecw_werbung_anzeige.py/d' "$HOME/.config/labwc/autostart"
  echo "$BEFEHL &" >> "$HOME/.config/labwc/autostart"
  echo "Autostart eingetragen: ~/.config/labwc/autostart"
fi
# X11 / LXDE / wayfire: XDG-Autostart
mkdir -p "$HOME/.config/autostart"
cat > "$HOME/.config/autostart/ecw-werbung-anzeige.desktop" <<DESK
[Desktop Entry]
Type=Application
Name=ECW Werbung StockTV
Exec=$BEFEHL
X-GNOME-Autostart-enabled=true
NoDisplay=true
DESK
echo "Autostart eingetragen: ~/.config/autostart/ecw-werbung-anzeige.desktop"
echo "== Test (zeigt nur den Status, öffnet nichts):"
/usr/bin/python3 "$ZIEL" --bahn "$BAHN" --test || true
echo "== Fertig. Bitte den Raspberry neu starten: sudo reboot"
