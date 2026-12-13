# Die Fernbedienungen am Handy

Alles läuft über **eine Adresse**:

```
https://motte025.github.io/City-cafe/fernbedienung.html
```

Diese Seite (`fernbedienung.html`) ist nur eine Hülle mit vier Reitern; die
eigentlichen Seiten laufen darin in einem Rahmen, damit es keine doppelte Logik
gibt:

| Reiter | Seite | Wofür |
|---|---|---|
| 🎵 Musik | `yt-fernbedienung.html` | YouTube-Musik: Reiter Jetzt, Suche, Passt dazu, Listen, Mehr; Gäste wünschen, der Chef (PIN) steuert (siehe `YOUTUBE-MUSIK-SETUP.md`) |
| 🎧 DJ | `dj-fernbedienung.html` | Twitch-DJ auswählen, Qualität, Laufzeit |
| 🎤 KaraFun | `karafun-fernbedienung.html` | Karaoke am Screen (nur Chef, seit 13.12.2026): Suche, Gesang je Stimme, Listen, Battle, Warteschlange, Normal/Vollbild, QR an/aus |
| 🎰 Roulette | `roulette-vorschau-spiel/remote.html` | Roulette mit Spielmodus steuern (seit 28.09.2026; TV-Seite `roulette-vorschau-spiel/?raum=…`) |
| 🃏 Hos'n Obe | `hosn-obe.html` | Das Kartenspiel mitspielen |

Zum Speichern am Handy: die Adresse auf den Startbildschirm legen. Der Rest
läuft über die Reiter.

## Welcher Screen wird gesteuert?

Es gibt zwei Boxen (zuhause und im City Cafe). Damit ein Befehl nicht auf dem
falschen Fernseher landet:

* Jeder Screen trägt sich mit **Raumname und öffentlicher IP** in
  `djremote/boxen/<raum>` ein (alle 15 Minuten neu).
* Die Fernbedienung holt ihre eigene öffentliche IP und wählt die Box mit
  derselben IP – das ist die im selben WLAN.
* Stehen mehrere zur Auswahl, erscheinen oben Knöpfe zum Umschalten; die Wahl
  bleibt gespeichert.
* Der Raumname kommt aus der Kiosk-Adresse (`?raum=zuhause`) und gilt für
  **alle** Teile: Videos, DJ, Roulette und Kartenspiel.

## Wie die Seiten mit dem Screen reden

Über dieselbe Firebase-Verbindung wie das Kartenspiel, unter `djremote/<raum>/`:

* `yt/befehl` – was das Handy will (Suche, Start, Stopp, Spulen, Ton)
* `yt/treffer` – Suchergebnisse vom Screen zurück ans Handy
* `yt/status` – was der Screen gerade tut (inkl. laufender Hos'n-Obe-Runde)
* `yt/liste` – selbst hinzugefügte Videos (Dauerliste)
* `yt/wuensche`, `yt/warteschlange`, `yt/radio`, `yt/jetzt`, `yt/listen` – YouTube-Musik; `chef/geraete` – Chef-Anmeldung (Regeln: `docs/musik/FIREBASE-REGELN.md`)
* `roulette/…` – die Roulette-Steuerung (von Codex)

Gesucht wird **nicht** am Handy, sondern auf der Box mit `yt-dlp` – deshalb
braucht es keinen YouTube-Schlüssel und kein Google-Konto.

## Eigenheiten, die man kennen sollte

* **Schriftgrößen**: Alle Handy-Seiten sind bewusst sehr groß gesetzt – sie
  werden im Lokal bedient, oft in Eile und im Dunkeln. Lieber scrollen als
  kneifen. Ab 700 px Fensterbreite (Tablet, Rechner) schalten die Seiten auf
  kleinere Größen um.
* **Vorschläge**: Beim Öffnen holt die Video-Seite von selbst sechs Vorschläge,
  gemischt aus mehreren Suchbegriffen. Nach jedem gestarteten Video kommen
  sechs neue, die zum gerade gestarteten passen (Titelsuche – YouTubes eigene
  Seit 02.10.2026 kommt „Passt dazu“ aus YouTubes eigenem Mix (list=RD…), das liest yt-dlp).
* **Hos'n Obe hat Vorrang**: Läuft eine Runde, nimmt der Screen weder Video
  noch Stream an; beide Seiten sperren dann den Startknopf.
* **Twitch-Anmeldung** öffnet ein eigenes Fenster – `id.twitch.tv` verbietet die
  Anzeige im Rahmen. Das Token kommt per `postMessage` zurück.
* **GitHub Pages speichert 10 Minuten zwischen.** Die Seiten tragen deshalb eine
  sichtbare Fassungsnummer und holen sich einmal selbst frisch, wenn sie aus dem
  Zwischenspeicher kamen.

## Roulette auf der TV-Box

Im Roulette-Reiter gibt es **Sparsame Darstellung** und **3D-Auflösung im Sparmodus**. Diese Optionen ändern nur die Darstellung und sind auch während eines Wurfs umschaltbar. Der Dashboard-Rahmen bleibt 1280 × 720; Countdown und Schriften werden nicht mit heruntergerechnet. Technische Messwerte und Anleitung für den ODROID: [roulette-src/PERFORMANCE.md](roulette-src/PERFORMANCE.md).

