/*
 * YouTube-Musik: Warteschlange, Radio-Mix, Stimmungs-Playlists - reine Logik.
 *
 * Wird von index.html (TV) und yt-fernbedienung.html (Handy) geteilt. Der TV
 * ist die einzige Quelle der Wahrheit fuer die Reihenfolge (siehe
 * YOUTUBE-MUSIK-SETUP.md, Abschnitt 5). Hier stehen bewusst keine DOM- und
 * Firebase-Zugriffe, nur Zustand rein, Zustand raus - geprueft mit
 *   node yt-warteschlange.test.js
 *
 * Zustand (alles, was der TV fuer die Entscheidung braucht):
 *   {
 *     eintraege: [ Eintrag ],      die Warteschlange (Firebase yt/warteschlange)
 *     radio:     { seed, titel: [Titel] },
 *     jetzt:     Eintrag | null,   der laufende Song
 *     modus:     'aus' | 'warteschlange' | 'radio' | 'playlist',
 *     gespielt:  [ { videoId, kuenstler, ts } ],   fuer den Radio-Filter
 *     letzterWunschTs: ms,         letzter Gaeste-/Chef-Wunsch (Radio-Zeitgrenze)
 *     seedVonWunsch: bool          letzter Song war ein Wunsch -> neuer Mix
 *   }
 * Eintrag: { id, videoId, titel, kanal, dauer, dauerSek, kuenstler, songtitel,
 *            quelle: 'wunsch'|'playlist'|'radio'|'chef', von, pos, ts }
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.YtWarteschlange = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Vorgaben aus der Spec (Abschnitt 11) - der Betreiber kann sie aendern.
    var MAX_OFFENE_WUENSCHE = 5;        // je Geraet (von); seit 07.12.2026 = Kontingent je Stunde
    // Gast-Kontingent (Betreiber 07.12.2026): jeder Gast darf 5 Titel je Stunde wuenschen; das Fenster
    // beginnt mit dem ersten angenommenen Wunsch, nach 60 Minuten gibt es wieder 5.
    var WUNSCH_PRO_FENSTER = 5;
    var WUNSCH_FENSTER_MS = 60 * 60000;
    var MAX_WUNSCH_SEKUNDEN = 10 * 60;   // laengere Videos nur fuer den Chef
    var RADIO_MAX_MIN = 60;             // Radio ohne neuen Wunsch, dann Rotation
    var RADIO_SPERRE_MS = 3600 * 1000;   // schon gespielt: 1 h nicht wieder (bis 07.12.2026: 2 h)
    var RADIO_NACHLADEN_UNTER = 5;      // weniger Titel uebrig -> neuen Mix holen
    var MAX_JE_KUENSTLER_IN_FOLGE = 2;
    var POS_SCHRITT = 1000;
    // "Passt dazu" folgt jedem neuen Titel (Wunsch des Betreibers): zu jedem Song
    // ein frischer Mix. false = Seed bleibt beim Wunsch, nachgeladen erst unter 5.
    var MIX_JE_TITEL = true;
    // Gaeste-Wuensche kommen fruehestens auf diesen Platz der Schlange (Wunsch
    // des Betreibers: "ab fuenf"), hinter schon wartende Wuensche und Chef-
    // "Als Naechstes". Ist die Schlange kuerzer, hinten an. 1 = ganz vorn.
    var WUNSCH_AB_PLATZ = 3;           // Betreiber 07.12.2026: ab Platz 3 (vorher 5)

    // Gast-Schutz (Betreiber 20.12.2026): Wuensche nur im Lokal (Standort, Umkreis 30 m),
    // QR-Code am TV wechselt alle 30 min, ein Handy bleibt nach dem Scannen bis 04:00
    // freigeschaltet, danach ist alles gesperrt bis zum naechsten Scan. Chef-Handys nie.
    var QR_WECHSEL_MS = 30 * 60000;
    var QR_NACHLAUF_MS = 5 * 60000;      // der vorige Code gilt nach dem Wechsel noch so lange
    var GAST_SPERRE_STUNDE = 4;          // 04:00 frueh: alle Freischaltungen enden
    var ORT_RADIUS_M = 30;
    var ORT_SPIEL_MAX_M = 30;            // Messungenauigkeit, die hoechstens zugunsten des Gasts zaehlt
    var ORT_GENAU_MAX_M = 150;           // ungenauer gemessen: nochmal versuchen

    /** Letzte 04:00-Grenze (Ortszeit) bis jetztMs. */
    function sperrGrenze(jetztMs) {
        var d = new Date(jetztMs);
        d.setHours(GAST_SPERRE_STUNDE, 0, 0, 0);
        if (d.getTime() > jetztMs) d.setDate(d.getDate() - 1);
        return d.getTime();
    }
    /** Freischaltung (Zeitpunkt des Scans) gilt noch? */
    function freiGueltig(freiTs, jetztMs) {
        freiTs = Number(freiTs) || 0;
        return freiTs > 0 && freiTs >= sperrGrenze(jetztMs) && freiTs <= jetztMs + 60000;
    }
    /** Nummer des 30-Minuten-Fensters (wechselt um :00 und :30). */
    function qrFenster(jetztMs) { return Math.floor(jetztMs / QR_WECHSEL_MS); }
    /** codes = { <fenster>: code } -> gilt der gescannte Code jetzt? */
    function qrCodeGueltig(codes, k, jetztMs) {
        if (!k || !codes) return false;
        var f = qrFenster(jetztMs);
        if (codes[f] === k) return true;
        return codes[f - 1] === k && jetztMs - f * QR_WECHSEL_MS < QR_NACHLAUF_MS;
    }
    /** Abstand zweier Punkte { lat, lon } in Metern. */
    function abstandMeter(a, b) {
        var r = 6371000, rad = Math.PI / 180;
        var dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
        var h = Math.sin(dLat / 2) * Math.sin(dLat / 2)
              + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * r * Math.asin(Math.min(1, Math.sqrt(h)));
    }
    /** Ist der Gast im Lokal? abstand/genau in Metern (vom Handy gemessen). */
    function ortPruefen(abstand, genau) {
        if (abstand === null || abstand === undefined || abstand === '' || !isFinite(Number(abstand))) {
            return { ok: false, grund: '📍 Standort fehlt – Wünsche gehen nur im Lokal' };
        }
        abstand = Number(abstand);
        genau = Math.max(0, Number(genau) || 0);
        if (genau > ORT_GENAU_MAX_M) return { ok: false, grund: '📍 Standort zu ungenau – bitte gleich nochmal versuchen' };
        if (abstand - Math.min(genau, ORT_SPIEL_MAX_M) > ORT_RADIUS_M) {
            return { ok: false, grund: '📍 Wünsche gehen nur im Lokal' };
        }
        return { ok: true };
    }
    /**
     * Musikerkennung: info vom W1 (yt-dlp) -> { ok, grund }.
     * info = { kategorien: [..], dauer, alter, live, track, kuenstler } oder { fehler: true }
     */
    function musikUrteil(info) {
        if (!info || info.fehler) return { ok: false, grund: 'Video konnte nicht geprüft werden – bitte nochmal versuchen' };
        if (info.live) return { ok: false, grund: 'Livestreams gehen nicht' };
        if ((Number(info.alter) || 0) >= 18) return { ok: false, grund: 'Nicht erlaubt (ab 18)' };
        if ((Number(info.dauer) || 0) > MAX_WUNSCH_SEKUNDEN) return { ok: false, grund: 'Zu lang (höchstens 10 Minuten)' };
        var kat = Array.isArray(info.kategorien) ? info.kategorien : [];
        if (kat.indexOf('Music') >= 0 || String(info.track || '').trim()) return { ok: true };
        return { ok: false, grund: '🎵 Nur Musik – das ist kein Musikvideo' };
    }

    function liste(state) { return (state && state.eintraege) || []; }

    function sortiert(eintraege) {
        return eintraege.slice().sort(function (a, b) {
            return (a.pos - b.pos) || ((a.ts || 0) - (b.ts || 0));
        });
    }

    function sekunden(eintrag) {
        if (!eintrag) return 0;
        if (typeof eintrag.dauerSek === 'number') return eintrag.dauerSek;
        // "3:40" oder "1:02:03"
        var teile = String(eintrag.dauer || '').split(':').map(Number);
        if (!teile.length || teile.some(isNaN)) return 0;
        return teile.reduce(function (s, t) { return s * 60 + t; }, 0);
    }

    // Offen = noch in der Schlange ODER gerade laufend: sonst koennte ein Handy,
    // dessen erster Wunsch sofort anlaeuft, gleich drei Songs hintereinander
    // stellen (Abnahme: "dritter Wunsch eines Handys wird abgelehnt").
    function offeneWuensche(state, von) {
        var laufend = state && state.jetzt && state.jetzt.quelle === 'wunsch' && state.jetzt.von === von ? 1 : 0;
        return laufend + liste(state).filter(function (e) {
            return e.quelle === 'wunsch' && e.von === von;
        }).length;
    }

    function istDoppelt(state, videoId) {
        return liste(state).some(function (e) { return e.videoId === videoId; });
    }

    /**
     * Kommt ein Wunsch in die Warteschlange? -> { ok: true } | { ok: false, grund }
     * opt.istChef: Chef darf auch lange Videos und unbegrenzt viele.
     */
    function wunschPruefen(state, wunsch, opt) {
        opt = opt || {};
        // Ohne videoId geht es nur mit Suchtext (Titel aus einer Platzhalter-Playlist).
        var hatId = wunsch && /^[A-Za-z0-9_-]{11}$/.test(String(wunsch.videoId || ''));
        if (!wunsch || (!hatId && !String(wunsch.suche || '').trim())) {
            return { ok: false, grund: 'Ungültiges Video' };
        }
        if (hatId ? istDoppelt(state, wunsch.videoId)
                  : liste(state).some(function (e) { return e.suche && e.suche === wunsch.suche; })) {
            return { ok: false, grund: 'Steht schon in der Warteschlange' };
        }
        if (!opt.istChef) {
            if (offeneWuensche(state, wunsch.von) >= MAX_OFFENE_WUENSCHE) {
                return { ok: false, grund: 'Du hast schon ' + MAX_OFFENE_WUENSCHE + ' Wünsche offen – warte, bis einer gelaufen ist' };
            }
            if (sekunden(wunsch) > MAX_WUNSCH_SEKUNDEN) {
                return { ok: false, grund: 'Zu lang (höchstens 10 Minuten)' };
            }
        }
        return { ok: true };
    }

    /**
     * Gast-Kontingent. stand = { <von>: { start, n } }.
     * -> { rest, n, resetInMs } (rest = noch freie Wuensche in diesem Fenster)
     */
    function wunschKontingent(stand, von, jetztMs) {
        var e = stand && stand[von];
        if (!e || jetztMs - e.start >= WUNSCH_FENSTER_MS) return { rest: WUNSCH_PRO_FENSTER, n: 0, resetInMs: 0 };
        return { rest: Math.max(0, WUNSCH_PRO_FENSTER - e.n), n: e.n, resetInMs: e.start + WUNSCH_FENSTER_MS - jetztMs };
    }
    /** Einen angenommenen Wunsch buchen -> neuer Stand (abgelaufene Fenster fallen heraus). */
    function wunschBuchen(stand, von, jetztMs) {
        var neu = {};
        Object.keys(stand || {}).forEach(function (k) {
            if (jetztMs - stand[k].start < WUNSCH_FENSTER_MS) neu[k] = stand[k];
        });
        var e = neu[von];
        neu[von] = e ? { start: e.start, n: e.n + 1 } : { start: jetztMs, n: 1 };
        return neu;
    }
    function kontingentGrund(kt) {
        var min = Math.max(1, Math.ceil(kt.resetInMs / 60000));
        return 'Du hast deine ' + WUNSCH_PRO_FENSTER + ' Wünsche für diese Stunde verbraucht – in ' + min + (min === 1 ? ' Minute' : ' Minuten') + ' darfst du wieder ' + WUNSCH_PRO_FENSTER + ' wünschen';
    }

    /** Position zwischen zwei Nachbarn (Mittelwert), fuer Einfuegen und Ziehen. */
    function posZwischen(vorher, nachher) {
        if (vorher == null && nachher == null) return POS_SCHRITT;
        if (vorher == null) return nachher - POS_SCHRITT;
        if (nachher == null) return vorher + POS_SCHRITT;
        return (vorher + nachher) / 2;
    }

    /**
     * Wo kommt ein neuer Eintrag hin? art:
     *   'naechstes' - Chef "Als Naechstes": ganz vorn (hinter frueheren "Als Naechstes")
     *   'wunsch'    - Gast: fruehestens Platz 3, hinter Wuensche und "Als Naechstes"
     *   'ende'      - Chef "Ans Ende", Playlist anhaengen: ganz hinten
     */
    function posFuer(state, art) {
        var s = sortiert(liste(state));
        if (!s.length) return POS_SCHRITT;
        if (art === 'naechstes') {
            var vorn = s.filter(function (e) { return e.naechstes; });
            if (!vorn.length) return posZwischen(null, s[0].pos);
            var letzter = vorn[vorn.length - 1];
            var idx = s.indexOf(letzter);
            return posZwischen(letzter.pos, s[idx + 1] ? s[idx + 1].pos : null);
        }
        if (art === 'nachwuenschen') {
            // "Passt dazu" (Chef, 07.12.2026): hinter den letzten Wunsch / Als-Naechstes / schon eingelegten
            // Passt-dazu-Titel; gibt es keinen, ganz vorn.
            var letzter = -1;
            s.forEach(function (e, j) { if (e.quelle === 'wunsch' || e.naechstes || e.passt) letzter = j; });
            if (letzter + 1 < s.length) return posZwischen(letzter >= 0 ? s[letzter].pos : null, s[letzter + 1].pos);
        }
        if (art === 'wunsch') {
            var nach = WUNSCH_AB_PLATZ - 1;   // so viele Eintraege bleiben davor
            s.forEach(function (e, j) {
                if (e.quelle === 'wunsch' || e.naechstes) nach = Math.max(nach, j + 1);
            });
            if (nach < s.length) return posZwischen(nach ? s[nach - 1].pos : null, s[nach].pos);
        }
        return s[s.length - 1].pos + POS_SCHRITT;
    }

    /** Eintrag in die Schlange (gibt neuen Zustand zurueck, alter bleibt unberuehrt). */
    function einreihen(state, eintrag, art) {
        var e = Object.assign({}, eintrag);
        e.pos = posFuer(state, art);
        if (art === 'naechstes') e.naechstes = true;
        var neu = Object.assign({}, state, { eintraege: liste(state).concat([e]) });
        if (e.quelle === 'wunsch' || e.quelle === 'chef') neu.letzterWunschTs = e.ts || neu.letzterWunschTs;
        return neu;
    }

    function entfernen(state, id) {
        return Object.assign({}, state, {
            eintraege: liste(state).filter(function (e) { return e.id !== id; })
        });
    }

    /** Chef zieht einen Eintrag: nur dessen pos aendert sich (Mittelwert der Nachbarn). */
    function verschieben(state, id, nachIndex) {
        var s = sortiert(liste(state)).filter(function (e) { return e.id !== id; });
        var eintrag = liste(state).filter(function (e) { return e.id === id; })[0];
        if (!eintrag) return state;
        nachIndex = Math.max(0, Math.min(s.length, nachIndex));
        var pos = posZwischen(nachIndex > 0 ? s[nachIndex - 1].pos : null,
                              nachIndex < s.length ? s[nachIndex].pos : null);
        return Object.assign({}, state, {
            eintraege: liste(state).map(function (e) {
                return e.id === id ? Object.assign({}, e, { pos: pos, naechstes: nachIndex === 0 || e.naechstes }) : e;
            })
        });
    }

    /**
     * Chef "Mischen": die Playlist-Titel der Schlange in zufaellige Reihenfolge bringen.
     * Fest bleiben der erste Eintrag (schon vorgeladen und vermessen - die Ueberblendung
     * soll nicht leiden), Gaestewuensche und "Als Naechstes": die Playlist-Titel tauschen
     * nur ihre eigenen Plaetze. Gleicher Kuenstler direkt hintereinander wird nach
     * Moeglichkeit vermieden. zufall: () => [0,1) (Math.random, im Test fest).
     * -> { state, geaendert: [{ id, pos }] } - nur die geaenderten pos fuer Firebase.
     */
    function mischen(state, zufall) {
        zufall = zufall || Math.random;
        var s = sortiert(liste(state));
        var idx = [];
        s.forEach(function (e, j) {
            if (j > 0 && e.quelle === 'playlist' && !e.naechstes) idx.push(j);
        });
        if (idx.length < 2) return { state: state, geaendert: [] };
        // Plaetze der Reihe nach besetzen: zufaelliger Titel eines anderen Kuenstlers als davor.
        // Hat ein Kuenstler mehr Titel uebrig, als sich sonst noch trennen liessen, kommt er
        // zuerst dran - so geht es immer auf, wenn es ueberhaupt aufgehen kann.
        var rest = idx.map(function (j) { return s[j]; });
        var reihe = s.slice();
        idx.forEach(function (j) {
            var vorher = kuenstlerVon(reihe[j - 1]);
            var zahl = {};
            rest.forEach(function (t) { var k = kuenstlerVon(t); zahl[k] = (zahl[k] || 0) + 1; });
            var erlaubt = rest.filter(function (t) { return !vorher || kuenstlerVon(t) !== vorher; });
            if (!erlaubt.length) erlaubt = rest;
            var dringend = erlaubt.filter(function (t) { return zahl[kuenstlerVon(t)] * 2 > rest.length; });
            var wahl = (dringend.length ? dringend : erlaubt);
            var t = wahl[Math.floor(zufall() * wahl.length)];
            reihe[j] = t;
            rest.splice(rest.indexOf(t), 1);
        });
        var neuePos = {};
        idx.forEach(function (j) { neuePos[reihe[j].id] = s[j].pos; });   // Plaetze bleiben, Titel wandern
        var geaendert = [];
        var eintraege = liste(state).map(function (e) {
            if (!(e.id in neuePos) || neuePos[e.id] === e.pos) return e;
            geaendert.push({ id: e.id, pos: neuePos[e.id] });
            return Object.assign({}, e, { pos: neuePos[e.id] });
        });
        return { state: Object.assign({}, state, { eintraege: eintraege }), geaendert: geaendert };
    }

    function kuenstlerVon(t) {
        return String((t && (t.kuenstler || t.kanal)) || '').toLowerCase().trim();
    }

    // --- Abwechslung im Radio-Mix (07.12.2026) --------------------------------------
    // Vorher kam im Mix fast nur derselbe Interpret: YouTube-Mixe bestehen oft zur
    // Haelfte aus einem Interpreten, und "AdeleVEVO" / "Adele - Topic" / "Adele"
    // galten als drei verschiedene. Jetzt: Interpreten werden normalisiert, im Mix
    // zaehlt jeder nur einmal, und die zuletzt gespielten Interpreten sind gesperrt.
    // Stufen (Regler "Abwechslung" am Handy): so viele zuletzt gespielte Interpreten
    // duerfen nicht gleich wieder kommen.
    // 'youtube' = Original: YouTubes Mix zum laufenden Song in YouTubes Reihenfolge (Betreiber 07.12.2026:
    // "wie die Original-Vorschlaege von YouTube"), nur nie derselbe Interpret wie der Song davor.
    // 'passend' (Standard seit 07.12.2026, "zuviel gleiche Interpreten"): Mix nur zum laufenden Song (passt), in YouTubes
    // Reihenfolge, aber jeder Interpret nur einmal und die letzten 8 gespielten Interpreten gesperrt (der laufende Interpret
    // kommt damit auch nach der Playlist-Strecke davor nicht gleich wieder).
    var ABWECHSLUNG = { youtube: 1, passend: 8, normal: 6, hoch: 12 };
    var ABWECHSLUNG_STANDARD = 'passend';
    var abwechslungAktuell = ABWECHSLUNG_STANDARD;   // vom Chef-Regler (TV setzt sie beim Start/Befehl)
    function abwechslungSetzen(stufe) { abwechslungAktuell = abwechslungGueltig(stufe); return abwechslungAktuell; }
    function abwechslungStufe() { return abwechslungAktuell; }
    function abwechslungSperre(stufe) {
        return ABWECHSLUNG[stufe] != null ? ABWECHSLUNG[stufe] : ABWECHSLUNG[abwechslungAktuell];
    }
    function abwechslungGueltig(stufe) { return ABWECHSLUNG[stufe] != null ? stufe : ABWECHSLUNG_STANDARD; }

    /** Alle Interpreten eines Titels, normalisiert ("Pitbull feat. Ne-Yo" -> pitbull, neyo). */
    // Kuenstler, die fuer den Radio-Mix als EINER zaehlen (Solo + Band, Kuenstlername + Gruppe).
    // Betreiber 07.12.2026: "zu viele Songs von Peter Fox und Seeed". Namen normalisiert (klein, ohne Leerzeichen).
    var KUENSTLER_GRUPPEN = [
        ['peterfox', 'seeed'],
        ['rammstein', 'tilllindemann', 'lindemann'],
        ['kraftklub', 'felixkummer'],
        ['diefantastischenvier', 'fantastischenvier', 'smudo', 'michihebeisen'],
        ['wirsindhelden', 'judithholofernes'],
        ['dietotenhosen', 'campino'],
        ['andreasgabalier', 'gabalier']
    ];
    // bekannt (optional): Interpreten, die in der Liste vorkommen. Steht der Songtitel eines Eintrags dort, ist er in
    // Wahrheit der Interpret (YouTube-Titel falsch herum zerlegt, z. B. "L'Amour Toujours Remix - Gigi D'Agostino").
    function kuenstlerSet(t, bekannt) {
        var roh = String((t && (t.kuenstler || t.kanal)) || '').toLowerCase();
        roh = roh.replace(/\s*[-–]\s*topic\s*$/, '').replace(/\bvevo\b/g, '').replace(/vevo$/, '')
                 .replace(/\bofficial\b|\boffiziell\w*\b/g, ' ');
        var teile = roh.split(/\s*(?:,|;|&|\+|\bfeat\.?|\bft\.?|\bfeaturing\b|\bx\b|\bvs\.?|\bwith\b)\s*/);
        var aus = [];
        teile.forEach(function (p) {
            p = p.replace(/[^a-z0-9äöüß]+/g, '');
            if (p.length >= 1 && aus.indexOf(p) < 0) aus.push(p);
        });
        KUENSTLER_GRUPPEN.forEach(function (g) {
            if (g.some(function (x) { return aus.indexOf(x) >= 0; })) {
                g.forEach(function (x) { if (aus.indexOf(x) < 0) aus.push(x); });
            }
        });
        if (bekannt && t && t.songtitel) {
            var st = String(t.songtitel).toLowerCase().replace(/[^a-z0-9äöüß]+/g, '');
            if (st.length >= 4 && bekannt.indexOf(st) >= 0 && aus.indexOf(st) < 0) aus.push(st);
        }
        return aus;
    }
    function ueberschneidet(a, b) { return a.some(function (x) { return b.indexOf(x) >= 0; }); }
    /**
     * Besteht der YouTube-Mix zum laufenden Song zu 25 % oder mehr aus demselben Interpreten (Betreiber 07.12.2026:
     * "zuviel gleiche Interpreten"), liefert das die videoIds von bis zu max Titeln ANDERER Interpreten aus dem Mix.
     * Zu denen wird ein zweiter Mix geholt: gleiche Stilrichtung, aber mehr verschiedene Interpreten.
     */
    function mixErweiterung(liste, jetzt, max) {
        liste = liste || [];
        if (!liste.length || !jetzt) return [];
        var gleich = liste.filter(function (t) { return gleicherKuenstler(t, jetzt); }).length;
        if (gleich / liste.length < 0.25) return [];
        var benutzt = [], aus = [];
        liste.forEach(function (t) {
            if (aus.length >= (max || 3) || !t || !/^[A-Za-z0-9_-]{11}$/.test(t.videoId || '')) return;
            if (gleicherKuenstler(t, jetzt)) return;
            var k = kuenstlerSet(t);
            if (!k.length || ueberschneidet(k, benutzt)) return;
            benutzt = benutzt.concat(k);
            aus.push(t.videoId);
        });
        return aus;
    }
    /** Selber Interpret (inkl. Gruppen wie Peter Fox/Seeed)? Unbekannter Interpret = nein. */
    function gleicherKuenstler(a, b) {
        var x0 = kuenstlerSet(a), y0 = kuenstlerSet(b);
        var x = kuenstlerSet(a, y0), y = kuenstlerSet(b, x0);
        if (x.length > 0 && y.length > 0 && ueberschneidet(x, y)) return true;
        // Steht der Interpret des einen (mind. 6 Zeichen) im Titel des anderen (z. B. "Amigos HitMix Medley" zu "Amigos Hitmix")?
        var nt = function (t) { return String((t && t.titel) || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ''); };
        var ta = nt(a), tb = nt(b);
        return x0.some(function (n) { return n.length >= 6 && tb.indexOf(n) >= 0; }) || y0.some(function (n) { return n.length >= 6 && ta.indexOf(n) >= 0; });
    }

    /**
     * Welche Songs als Ausgangspunkt fuer den Mix? Der laufende Song zuerst, dann
     * die zuletzt gespielten mit anderen Interpreten (hoechstens max weitere).
     * Betreiber 07.12.2026 ("was hat Schlager mit Seeed zu tun"): was Chef oder Gaeste
     * ausgesucht haben, zaehlt zuerst; Rotations-/Playlist-Songs dazwischen nur, wenn es
     * nichts Ausgesuchtes gibt. Nur die letzten 45 Minuten (jetztMs), sonst alles.
     * -> [videoId] ohne den Seed selbst.
     */
    function mixSeeds(state, seedId, max, jetztMs) {
        max = max == null ? 3 : max;
        var j = state && state.jetzt;
        var gespielt = ((state && state.gespielt) || []).slice().reverse()
            .filter(function (g) { return !jetztMs || !g.ts || jetztMs - g.ts < 45 * 60000; });
        var kandidaten = (j && j.videoId !== seedId ? [j] : []).concat(gespielt);
        var ausgesucht = function (g) { return g.quelle === 'wunsch' || g.quelle === 'chef'; };
        var seedQuelle = (j && j.videoId === seedId) ? j.quelle
            : ((((state && state.gespielt) || []).filter(function (g) { return g.videoId === seedId; })[0]) || {}).quelle;
        var gibtAusgesuchtes = ausgesucht({ quelle: seedQuelle }) || kandidaten.some(ausgesucht);
        if (gibtAusgesuchtes) {
            kandidaten = kandidaten.filter(function (g) { return g.quelle !== 'playlist'; });
            // Ausgesuchtes zuerst (stabil: neueste zuerst bleibt), dann Radio-Songs
            kandidaten = kandidaten.filter(ausgesucht).concat(kandidaten.filter(function (g) { return !ausgesucht(g); }));
        }
        var seedEintrag = (j && j.videoId === seedId) ? j
            : (((state && state.gespielt) || []).filter(function (g) { return g.videoId === seedId; })[0] || null);
        var benutzt = seedEintrag ? kuenstlerSet(seedEintrag) : [];
        var aus = [];
        kandidaten.forEach(function (g) {
            if (aus.length >= max || !g || !g.videoId || g.videoId === seedId) return;
            if (!/^[A-Za-z0-9_-]{11}$/.test(g.videoId)) return;
            var k = kuenstlerSet(g);
            if (!k.length || ueberschneidet(k, benutzt)) return;
            benutzt = benutzt.concat(k);
            aus.push(g.videoId);
        });
        return aus;
    }

    /**
     * Radio-Titel ohne kuerzlich Gespieltes und ohne das laufende Video, mit
     * Abwechslung bei den Interpreten. Die besten Titel stehen vorn:
     *   1. Interpret nicht unter den letzten N gespielten, im Mix nur einmal je Interpret
     *   2. Interpret nicht unter den letzten 2 gespielten
     *   3. alles uebrige (damit das Radio nie ausgeht), nie zweimal derselbe in Folge
     * opt: { abwechslung: 'normal' | 'hoch', laufendKuenstler: Interpret des laufenden Songs }
     */
    function titelNorm(t) {
        return String((t && (t.songtitel || t.titel)) || '').toLowerCase()
            .replace(/\(.*?\)|\[.*?\]/g, '').replace(/[^a-z0-9äöüß]+/g, '');
    }

    function radioFiltern(titel, gespielt, laufendId, jetztMs, laufendTitel, opt) {
        opt = opt || {};
        var gesperrt = {};
        var titelGesperrt = {};
        (gespielt || []).forEach(function (g) {
            if (jetztMs - (g.ts || 0) < RADIO_SPERRE_MS) {
                gesperrt[g.videoId] = true;
                if (g.songtitel) titelGesperrt[titelNorm(g)] = true;
            }
        });
        if (laufendId) gesperrt[laufendId] = true;
        if (laufendTitel) titelGesperrt[titelNorm({ songtitel: laufendTitel })] = true;
        // Anderer Upload desselben Songs (gleicher Titel) zaehlt als schon gespielt.
        titel = (titel || []).filter(function (t) {
            var n = titelNorm(t);
            return !(n && titelGesperrt[n]);
        });
        // Bekannte Interpreten der Liste (siehe kuenstlerSet): "falsch herum" zerlegte Titel erkennen
        var bekannt = [];
        (titel || []).concat(gespielt || []).forEach(function (t) { bekannt = bekannt.concat(kuenstlerSet(t)); });
        if (opt.laufendKuenstler) bekannt = bekannt.concat(kuenstlerSet({ kuenstler: opt.laufendKuenstler }));
        // Auch Interpreten, die nur im Titel stehen ("Eventline Media - Mike Leon Grosch Sarah"), zaehlen mit.
        var bekanntEinmal = bekannt.filter(function (n, i) { return n.length >= 6 && bekannt.indexOf(n) === i; });
        var nt = function (t) { return String((t && t.titel) || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, ''); };
        var ks = function (t) {
            var s = kuenstlerSet(t, bekannt), tx = nt(t);
            bekanntEinmal.forEach(function (n) { if (tx.indexOf(n) >= 0 && s.indexOf(n) < 0) s.push(n); });
            return s;
        };
        // Zuletzt gespielte Interpreten, neuester zuletzt; der laufende zaehlt mit.
        var verlauf = (gespielt || []).map(ks);
        if (opt.laufendKuenstler) {
            var lk = kuenstlerSet({ kuenstler: opt.laufendKuenstler });
            var letzter = verlauf[verlauf.length - 1];
            if (lk.length && !(letzter && ueberschneidet(letzter, lk))) verlauf.push(lk);
        }
        function gesperrteInterpreten(n) {
            var s = [];
            verlauf.slice(-n).forEach(function (k) { s = s.concat(k); });
            return s;
        }
        var einmalJeMix = (opt.abwechslung || abwechslungAktuell) !== 'youtube';
        var stufe1 = einmalJeMix ? gesperrteInterpreten(abwechslungSperre(opt.abwechslung)) : [];   // youtube: nichts sperren, Reihenfolge bleibt
        var stufeHalb = gesperrteInterpreten(Math.ceil(abwechslungSperre(opt.abwechslung) / 2));
        var stufe2 = gesperrteInterpreten(2);
        var benutzt = [];
        var t1 = [], t2 = [], t3 = [], t4 = [], t5 = [];
        (titel || []).forEach(function (t) {
            if (!t || gesperrt[t.videoId]) return;
            gesperrt[t.videoId] = true;
            var k = ks(t);
            if (!k.length) { t1.push(t); return; }               // Interpret unbekannt: nicht sperren
            // 1 frischer Interpret (einmal je Mix), 2 frisch aber schon einmal im Mix, 3 nicht in der
            // letzten halben Sperre, 4 nicht in den letzten 2, 5 alles uebrige (Radio geht nie aus)
            if (!ueberschneidet(k, stufe1)) {
                if (!einmalJeMix || !ueberschneidet(k, benutzt)) { t1.push(t); benutzt = benutzt.concat(k); } else t2.push(t);
            }
            else if (!ueberschneidet(k, stufeHalb)) t3.push(t);
            else if (!ueberschneidet(k, stufe2)) t4.push(t);
            else t5.push(t);
        });
        // Nie zweimal derselbe Interpret direkt hintereinander (auch nicht nach dem
        // zuletzt gespielten), soweit die Titel dafuer reichen.
        var ergebnis = [];
        var rest = t1.concat(t2, t3, t4, t5);
        var davor = verlauf.length ? verlauf[verlauf.length - 1] : [];
        while (rest.length) {
            var i = 0;
            while (i < rest.length - 1 && ks(rest[i]).length && ueberschneidet(ks(rest[i]), davor)) i++;
            var t = rest.splice(i, 1)[0];
            ergebnis.push(t);
            davor = ks(t);
        }
        return ergebnis;
    }

    /** Die naechsten n Titel in Spielreihenfolge: erst die Schlange, dann Radio. */
    // Die Vorschau spielt weiter() n-mal im Kopf durch: so zeigt der TV genau die
    // Reihenfolge, in der die Songs wirklich kommen (vorher eigene Regeln -> die
    // Anzeige wich ab, z. B. bei "hoechstens 2 vom selben Kuenstler").
    function vorschau(state, n, jetztMs, opt) {
        if (!state || state.modus === 'aus' || !state.modus) return sortiert(liste(state)).slice(0, n);
        var aus = [], st = state;
        for (var i = 0; i < n; i++) {
            var r = weiter(st, jetztMs || 0, opt);
            if (r.aktion !== 'spielen') break;
            aus.push(r.eintrag);
            st = r.state;
        }
        return aus;
    }

    function radioAbgelaufen(state, jetztMs, maxMin) {
        var grenze = (maxMin == null ? RADIO_MAX_MIN : maxMin) * 60000;
        return !!state && jetztMs - (state.letzterWunschTs || 0) >= grenze;
    }

    /**
     * Was kommt als Naechstes? Bei Songende, Ueberspringen oder Musikstart.
     * -> { state, aktion: 'spielen' | 'rotation', eintrag }
     * Der gespielte Song wandert nach "gespielt" (Radio-Filter); kam er aus der
     * Schlange, ist er dort schon raus.
     */
    function weiter(state, jetztMs, opt) {
        opt = opt || {};
        var st = Object.assign({ eintraege: [], gespielt: [], modus: 'aus' }, state);
        var gespielt = st.gespielt.slice();
        if (st.jetzt) {
            gespielt.push({ videoId: st.jetzt.videoId, kuenstler: st.jetzt.kuenstler || st.jetzt.kanal || '',
                            songtitel: st.jetzt.songtitel || '', quelle: st.jetzt.quelle || '', ts: jetztMs });
            gespielt = gespielt.filter(function (g) { return jetztMs - g.ts < RADIO_SPERRE_MS; }).slice(-100);
        }
        var seedVonWunsch = !!(st.jetzt && (st.jetzt.quelle === 'wunsch' || st.jetzt.quelle === 'chef'));
        var s = sortiert(st.eintraege);
        // Festgelegter naechster Titel (Betreiber 07.12.2026: ab 50 s vor Songende kein Tauschen mehr, damit die
        // Lautstaerke-Anpassung des Supervisors sicher klappt): st.fix = { id, videoId, quelle, eintrag }.
        // Ein Eintrag der Schlange kommt vor alle anderen; ein Radio-Titel spielt vor der Schlange.
        var fix = st.fix && st.fix.videoId ? st.fix : null;
        if (fix && fix.quelle !== 'radio') {
            var fe = s.filter(function (e) { return e.id === fix.id; })[0];
            if (fe) s = [fe].concat(s.filter(function (e) { return e !== fe; }));
        }
        if (fix && fix.quelle === 'radio' && fix.eintrag && st.modus !== 'aus') {
            var ft = Object.assign({ quelle: 'radio', id: 'radio-' + fix.videoId }, fix.eintrag);
            return {
                aktion: 'spielen',
                eintrag: ft,
                state: Object.assign({}, st, {
                    radio: Object.assign({}, st.radio, {
                        titel: ((st.radio && st.radio.titel) || []).filter(function (x) { return x.videoId !== fix.videoId; })
                    }),
                    jetzt: ft, modus: 'radio', gespielt: gespielt, seedVonWunsch: seedVonWunsch, fix: null
                })
            };
        }
        if (s.length) {
            var naechster = s[0];
            var modus = naechster.quelle === 'playlist' ? 'playlist' : 'warteschlange';
            return {
                aktion: 'spielen',
                eintrag: naechster,
                state: Object.assign({}, st, {
                    eintraege: st.eintraege.filter(function (e) { return e.id !== naechster.id; }),
                    jetzt: naechster, modus: modus, gespielt: gespielt, seedVonWunsch: seedVonWunsch, fix: null
                })
            };
        }
        // Schlange leer: Radio, sofern nicht aus und die Zeit nicht abgelaufen.
        // Eine zu Ende gelaufene Playlist geht ins Radio ueber (Spec 5.4 sagt nur,
        // dass sie selbst keine Zeitgrenze hat).
        var radioErlaubt = opt.radio !== false && st.modus !== 'aus'
            && !radioAbgelaufen(st, jetztMs, opt.radioMaxMin);
        if (radioErlaubt) {
            var titel = radioFiltern(st.radio && st.radio.titel, gespielt,
                                     st.jetzt && st.jetzt.videoId, jetztMs, st.jetzt && st.jetzt.songtitel,
                                     { abwechslung: st.abwechslung });
            if (titel.length) {
                var t = Object.assign({ quelle: 'radio', id: 'radio-' + titel[0].videoId }, titel[0]);
                return {
                    aktion: 'spielen',
                    eintrag: t,
                    state: Object.assign({}, st, {
                        radio: Object.assign({}, st.radio, {
                            titel: (st.radio.titel || []).filter(function (x) { return x.videoId !== t.videoId; })
                        }),
                        jetzt: t, modus: 'radio', gespielt: gespielt, seedVonWunsch: seedVonWunsch, fix: null
                    })
                };
            }
        }
        return {
            aktion: 'rotation',
            eintrag: null,
            state: Object.assign({}, st, { jetzt: null, modus: 'aus', gespielt: gespielt, seedVonWunsch: false })
        };
    }

    /** Muss ein neuer Radio-Mix geholt werden? -> videoId des seed oder null. */
    function radioSeedNoetig(state) {
        if (!state || !state.jetzt) return null;
        var seed = state.radio && state.radio.seed;
        var rest = (state.radio && state.radio.titel ? state.radio.titel.length : 0);
        // Seed ist der laufende Wunsch - NICHT der Radio-Titel danach (sonst
        // wechselte der Mix nach jedem Wunsch gleich zweimal).
        if (MIX_JE_TITEL && seed !== state.jetzt.videoId) return state.jetzt.videoId;
        var istWunsch = state.jetzt.quelle === 'wunsch' || state.jetzt.quelle === 'chef';
        if (istWunsch && seed !== state.jetzt.videoId) return state.jetzt.videoId;
        if (rest < RADIO_NACHLADEN_UNTER && seed !== state.jetzt.videoId) return state.jetzt.videoId;
        return null;
    }

    /** Chef "Stopp": Musik aus, zurueck zur Rotation - die Schlange bleibt. */
    function stopp(state) {
        return Object.assign({}, state, { jetzt: null, modus: 'aus' });
    }

    // --- Stimmungs-Playlists nach Uhrzeit (Wiener Zeit) ----------------------

    function minuten(hhmm) {
        var m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || '').trim());
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
    }

    /** "21:00-08:00" -> passt die Minute des Tages hinein? (auch ueber Mitternacht) */
    function zeitPasst(bereich, minuteDesTages) {
        var teile = String(bereich || '').split('-');
        if (teile.length !== 2) return false;
        var von = minuten(teile[0]), bis = minuten(teile[1]);
        if (von == null || bis == null) return false;
        if (von === bis) return true;                       // ganzer Tag
        if (von < bis) return minuteDesTages >= von && minuteDesTages < bis;
        return minuteDesTages >= von || minuteDesTages < bis;   // ueber Mitternacht
    }

    /** Playlist fuer "Musik starten" ohne konkreten Song. -> Playlist oder null */
    function stimmungsPlaylist(playlists, minuteDesTages) {
        var mitZeit = (playlists || []).filter(function (p) { return p && p.zeit; });
        for (var i = 0; i < mitZeit.length; i++) {
            if (zeitPasst(mitZeit[i].zeit, minuteDesTages)) return mitZeit[i];
        }
        return (playlists && playlists[0]) || null;
    }

    function wienerMinute(datum) {
        var teile = new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).formatToParts(datum || new Date());
        var h = 0, m = 0;
        teile.forEach(function (t) { if (t.type === 'hour') h = Number(t.value); if (t.type === 'minute') m = Number(t.value); });
        return h * 60 + m;
    }

    // --- Titel aufbereiten (Spec 6.4) ----------------------------------------
    // "Helene Fischer - Atemlos durch die Nacht (Official Video) [4K]"
    //   -> { kuenstler: 'Helene Fischer', songtitel: 'Atemlos durch die Nacht' }

    // Woerter, die nur Verpackung sind. Eine Klammer, die nur daraus (und aus
    // Jahreszahlen) besteht, faellt weg; "Live" gehoert NICHT dazu.
    var ZUSATZ = ['official', 'officiel', 'oficial', 'offizielles', 'offizieller', 'offizielle',
        'music', 'musik', 'video', 'musikvideo', 'musicvideo', 'musikvid', 'offical', 'videoclip', 'clip', 'audio', 'lyrics', 'lyric',
        'hd', 'hq', 'uhd', '4k', '8k', '1080p', '720p', 'remaster', 'remastered', 'visualizer',
        'visualiser', 'explicit', 'mv', 'the', 'full', 'new', 'with', 'version'];
    var ZUSATZ_SET = {};
    ZUSATZ.forEach(function (w) { ZUSATZ_SET[w] = true; });

    function nurZusatz(text) {
        var woerter = String(text).toLowerCase().split(/[\s\/|,&+\-–]+/).filter(Boolean);
        if (!woerter.length) return true;
        if (woerter.indexOf('live') >= 0) return false;
        var echteZusatzwoerter = woerter.filter(function (w) { return ZUSATZ_SET[w]; }).length;
        return echteZusatzwoerter > 0 && woerter.every(function (w) { return ZUSATZ_SET[w] || /^(19|20)\d\d$/.test(w); })
            && !woerter.every(function (w) { return w === 'the' || w === 'new' || w === 'with' || w === 'full' || w === 'version'; });
    }

    // Klammerinhalt aufraeumen: reine Verpackung weg, gemischte Teile kuerzen
    // ("Club Mix / Visualizer" -> "Club Mix").
    function klammerAufraeumen(inhalt, kanalNorm) {
        var t = String(inhalt).trim();
        if (/^(19|20)\d\d$/.test(t)) return { weg: true, jahr: Number(t) };
        if (nurZusatz(t)) return { weg: true };
        if (kanalNorm && normal(t) === kanalNorm) return { weg: true };
        var teile = t.split(/\s*[\/|]\s*/);
        if (teile.length > 1) {
            var rest = teile.filter(function (x) { return !nurZusatz(x); });
            if (!rest.length) return { weg: true };
            return { text: rest.join(' / ') };
        }
        return { text: t };
    }

    function normal(s) {
        return String(s || '').toLowerCase().replace(/[^a-z0-9äöüß]+/g, '');
    }

    function kanalName(kanal) {
        var k = String(kanal || '').trim();
        k = k.replace(/\s+and\s+.*$/i, '');               // "ICH FIND SCHLAGER TOLL and Maite Kelly"
        k = k.replace(/\s*-\s*Topic$/i, '');
        k = k.replace(/\s*\((Official|Offiziell)\)$/i, '');
        if (/VEVO$/.test(k)) {
            k = k.replace(/VEVO$/, '');
            if (k.indexOf(' ') < 0) k = k.replace(/([a-zäöü])([A-ZÄÖÜ])/g, '$1 $2');   // "RolandKaiser"
        }
        return k.trim();
    }

    function klammernAufraeumen(text, kanalNorm, info) {
        var ergebnis = String(text).replace(/\s*[(\[]\s*([^()\[\]]*?)\s*[)\]]/g, function (ganz, inhalt) {
            var k = klammerAufraeumen(inhalt, kanalNorm);
            if (k.jahr && !info.jahr) info.jahr = k.jahr;
            if (k.weg) return '';
            var auf = ganz.trim().charAt(0), zu = auf === '[' ? ']' : ')';
            return ' ' + auf + k.text + zu;
        });
        // "... 'REIM' Album" (Albumhinweis am Ende)
        ergebnis = ergebnis.replace(/\s+['"‘’„“][^'"‘’„“]+['"‘’„“]\s+Album$/i, '');
        return ergebnis.replace(/\s{2,}/g, ' ').trim();
    }

    /**
     * YouTube-Titel -> { kuenstler, songtitel, jahr }.
     * Trennt am ersten " - " / " – " (ersatzweise " | "); ohne Trenner ist der
     * Kanal (ohne " - Topic" / "VEVO") der Kuenstler. Steht der Kanal hinter dem
     * Trenner ("Oceans - Hillsong UNITED - Live"), wird getauscht.
     */
    // Hat der Textteil ein markantes Wort (>= 4 Zeichen) mit dem Kanalnamen gemeinsam?
    // (Fuellwoerter wie Music/Official/Records zaehlen nicht.)
    var KANAL_FUELL = /^(music|musik|official|offiziell|records|recordings|media|entertainment|channel|kanal|videos?|topic|vevo|tv)$/;
    function kanalWortIn(kanal, text) {
        var t = normal(String(text || '').replace(/[\(\[][^\)\]]*[\)\]]/g, ' '));   // Klammern zaehlen nicht
        return String(kanal || '').split(/[^A-Za-zÄÖÜäöüß0-9]+/).some(function (w) {
            var n = normal(w);
            return n.length >= 4 && !KANAL_FUELL.test(n) && t.indexOf(n) >= 0;
        });
    }
    function titelZerlegen(titel, kanal) {
        var info = { jahr: null };
        var kanalKlar = kanalName(kanal);
        var kanalNorm = normal(kanalKlar);
        var roh = String(titel || '').replace(/\s+/g, ' ').trim();
        // "Song – Album | Kuenstler": steht der Kanal hinter dem letzten " | ",
        // ist er der Kuenstler, und vorn steht der Song (Rest = Album).
        var strich = roh.split(/\s+\|\s+/);
        if (strich.length >= 2 && kanalNorm && normal(strich[strich.length - 1]) === kanalNorm) {
            var vorn = strich.slice(0, -1).join(' | ').split(/\s+(?:--|[-–—])\s+/)[0];
            var songVorn = klammernAufraeumen(vorn, kanalNorm, info);
            return { kuenstler: kanalKlar, songtitel: songVorn || vorn, jahr: info.jahr };
        }
        var teile = roh.split(/\s+(?:--|[-–—])\s+/);
        var mitStrich = teile.length >= 2;      // "Interpret - Song": was hinter " | " steht, ist nur Beiwerk
        if (teile.length < 2) {
            var rohr = roh.split(/\s+\|\s+/);
            if (rohr.length >= 2) teile = rohr;
        }
        var kuenstler, song;
        if (teile.length >= 2) {
            kuenstler = teile[0];
            song = teile.slice(1).join(' - ');
            // "Whigfield – Saturday Night | 90s Eurodance Classic | Summer Hitz 26 Throwback" (07.12.2026): der Zusatz
            // hinter " | " nennt oft den Kanal - er darf den Interpreten nicht nach hinten "ziehen" und gehoert nicht zum Song.
            var kern1 = mitStrich ? teile[1].split(/\s+\|\s+/)[0] : teile[1];
            if (mitStrich) song = song.split(/\s+\|\s+/)[0];
            var zweiter = normal(klammernAufraeumen(kern1, '', {}));
            if (kanalNorm && zweiter === kanalNorm && normal(teile[0]).indexOf(kanalNorm) < 0) {
                kuenstler = kern1;
                song = [teile[0]].concat(teile.slice(2)).join(' - ');
            } else if (kanalWortIn(kanalKlar, kern1) && !kanalWortIn(kanalKlar, teile[0])) {
                // "Doch du willst mich - Mike Leon Grosch (Official Video)" vom Kanal
                // "Grosch Music": der Kuenstler steht hinten (gemeinsames Wort mit dem Kanal).
                kuenstler = kern1;
                song = [teile[0]].concat(teile.slice(2)).join(' - ');
            }
        } else {
            kuenstler = kanalKlar;
            song = roh;
        }
        kuenstler = klammernAufraeumen(kuenstler, '', info);
        song = klammernAufraeumen(song, kanalNorm, info);
        // Song-Ende wie " - Official Video" (Trenner ohne Klammer)
        song = song.split(' - ').filter(function (t, i) { return i === 0 || !nurZusatz(t); }).join(' - ');
        return { kuenstler: kuenstler || kanalKlar, songtitel: song || roh, jahr: info.jahr };
    }

    return {
        titelZerlegen: titelZerlegen,
        kanalName: kanalName,
        MAX_OFFENE_WUENSCHE: MAX_OFFENE_WUENSCHE,
        MAX_WUNSCH_SEKUNDEN: MAX_WUNSCH_SEKUNDEN,
        RADIO_MAX_MIN: RADIO_MAX_MIN,
        RADIO_NACHLADEN_UNTER: RADIO_NACHLADEN_UNTER,
        WUNSCH_AB_PLATZ: WUNSCH_AB_PLATZ,
        WUNSCH_PRO_FENSTER: WUNSCH_PRO_FENSTER,
        WUNSCH_FENSTER_MS: WUNSCH_FENSTER_MS,
        wunschKontingent: wunschKontingent,
        wunschBuchen: wunschBuchen,
        QR_WECHSEL_MS: QR_WECHSEL_MS,
        ORT_RADIUS_M: ORT_RADIUS_M,
        sperrGrenze: sperrGrenze,
        freiGueltig: freiGueltig,
        qrFenster: qrFenster,
        qrCodeGueltig: qrCodeGueltig,
        abstandMeter: abstandMeter,
        ortPruefen: ortPruefen,
        musikUrteil: musikUrteil,
        kontingentGrund: kontingentGrund,
        MIX_JE_TITEL: MIX_JE_TITEL,
        sekunden: sekunden,
        sortiert: sortiert,
        offeneWuensche: offeneWuensche,
        wunschPruefen: wunschPruefen,
        posZwischen: posZwischen,
        posFuer: posFuer,
        einreihen: einreihen,
        mischen: mischen,
        entfernen: entfernen,
        verschieben: verschieben,
        radioFiltern: radioFiltern,
        kuenstlerSet: kuenstlerSet,
        gleicherKuenstler: gleicherKuenstler,
        mixErweiterung: mixErweiterung,
        mixSeeds: mixSeeds,
        abwechslungGueltig: abwechslungGueltig,
        abwechslungSetzen: abwechslungSetzen,
        abwechslungStufe: abwechslungStufe,
        vorschau: vorschau,
        radioAbgelaufen: radioAbgelaufen,
        weiter: weiter,
        radioSeedNoetig: radioSeedNoetig,
        stopp: stopp,
        zeitPasst: zeitPasst,
        stimmungsPlaylist: stimmungsPlaylist,
        wienerMinute: wienerMinute
    };
});
