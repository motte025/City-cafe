/*
 * ============================================================================
 *  YOUTUBE-FERNBEDIENUNG — NETZ-SCHICHT
 *
 *  Gleiche Bauweise wie dj-fernbedienung-net.js und bewusst dieselbe
 *  Firebase-Verbindung (anonyme Anmeldung, keine Konten, kein Login):
 *  DJ_REMOTE_NET.bereit() richtet sie ein, hier kommen nur eigene Pfade dazu.
 *
 *  Die Daten haengen als Unterzweig am DJ-Pfad:
 *
 *    djremote/<raum>/yt/befehl  : was das Handy will
 *        { id, aktion: 'suche' | 'start' | 'stop', text, videoId, titel,
 *          dauerSek, ts }
 *    djremote/<raum>/yt/treffer : Suchergebnisse vom Screen fuers Handy
 *        { id, liste: [ { videoId, titel, kanal, dauer } ], ts }
 *    djremote/<raum>/yt/status  : was der Screen gerade tut
 *        { laeuft, videoId, titel, bisWann, suche, ts }
 *
 *  Der Unterzweig erbt die Firebase-Regeln von djremote/<raum> - in der
 *  Firebase-Konsole muss dafuer nichts ergaenzt werden.
 *
 *  Je Pfad genau eine Schreibrichtung: das Handy schreibt nur "befehl", der
 *  Screen nur "treffer" und "status". So koennen sie sich nicht gegenseitig
 *  ueberschreiben.
 * ============================================================================
 */
(function (global) {
    'use strict';

    var cfg = global.DJ_REMOTE_CONFIG || {};
    // Playlists (yt/listen) gibt es nur einmal: alle Raeume nutzen die des
    // Cafes, damit zuhause und im City Cafe dieselben Listen laufen (18.10.2026).
    var LISTEN_PFAD = 'djremote/city-cafe/yt/listen';

    function pfad(raum) {
        return 'djremote/' + (raum || cfg.raum || 'city-cafe') + '/yt';
    }

    function schreiben(verb, raum, zweig, daten) {
        var inhalt = Object.assign({}, daten);
        inhalt.ts = global.firebase.database.ServerValue.TIMESTAMP;
        return verb.db.ref(pfad(raum) + '/' + zweig).set(inhalt);
    }

    function hoeren(verb, raum, zweig, rueckruf) {
        var ref = verb.db.ref(pfad(raum) + '/' + zweig);
        ref.on('value', function (schnappschuss) { rueckruf(schnappschuss.val()); });
        return function () { ref.off(); };
    }

    function karafunRaum(raum) {
        return (raum || (global.DJ_REMOTE_CONFIG || {}).raum || 'city-cafe') + '-karafun';
    }

    global.YT_REMOTE_NET = {
        istEingerichtet: function () {
            return !!(global.DJ_REMOTE_NET && DJ_REMOTE_NET.istEingerichtet());
        },
        // Verbindung und Anmeldung teilen wir uns mit der DJ-Fernbedienung.
        bereit: function () {
            if (!global.DJ_REMOTE_NET) return Promise.resolve(null);
            return DJ_REMOTE_NET.bereit();
        },

        // --- Screen (Dashboard) --------------------------------------------
        aufBefehlHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'befehl', rueckruf);
        },
        trefferMelden: function (verb, raum, id, liste, art) {
            return schreiben(verb, raum, 'treffer', {
                id: id, liste: (liste || []).slice(0, 200), // "Mehr laden" bis 75, geoeffnete Playlist bis 200
                art: art || ''                               // welche Suche der Supervisor wirklich ausgefuehrt hat
            });
        },
        statusMelden: function (verb, raum, status) {
            return schreiben(verb, raum, 'status', status);
        },

        // --- Handy ----------------------------------------------------------
        befehlSenden: function (verb, raum, befehl) {
            var daten = Object.assign({}, befehl);
            // Wer schickt? Die Firebase-Regeln pruefen von === auth.uid (YouTube-
            // Musik: Chef-Befehle nur von Chef-Geraeten, Zurueckziehen nur eigene).
            if (verb && verb.uid) daten.von = verb.uid;
            // Eigene id je Befehl: daran erkennt der Screen einen NEUEN Auftrag.
            daten.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
            return schreiben(verb, raum, 'befehl', daten).then(function () { return daten.id; });
        },
        aufTrefferHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'treffer', rueckruf);
        },

        // --- KaraFun (karafun-fernbedienung.html) ----------------------------
        //   Auftraege gehen ueber yt/befehl (aktion 'karafun', nur Chef). Zurueck meldet
        //   der Screen in einem eigenen Raum "<raum>-karafun": dort sind status und treffer
        //   durch die bestehenden Firebase-Regeln schon erlaubt, und die Musik-Seite
        //   ueberschreibt sie nicht.
        karafunMelden: function (verb, raum, stand) { return schreiben(verb, karafunRaum(raum), 'status', stand); },
        karafunTrefferMelden: function (verb, raum, t) { return schreiben(verb, karafunRaum(raum), 'treffer', t); },
        aufKarafunHoeren: function (verb, raum, rueckruf) { return hoeren(verb, karafunRaum(raum), 'status', rueckruf); },
        aufKarafunTrefferHoeren: function (verb, raum, rueckruf) { return hoeren(verb, karafunRaum(raum), 'treffer', rueckruf); },

        // --- Eigene Dauerliste (vom Handy gepflegt) --------------------------
        // Liegt in Firebase statt im Repo: so kann das Handy Videos hinzufuegen,
        // ohne dass jemand am Rechner etwas einchecken muss. nightlife.json
        // bleibt die gepflegte Grundliste, beide zusammen ergeben den Pool.
        // --- Boxen-Verzeichnis ----------------------------------------------
        // Jeder Screen traegt sich mit Raumname und oeffentlicher IP ein. Das
        // Handy waehlt daraus die Box mit derselben oeffentlichen IP - das ist
        // die im selben Netz. So genuegt EIN gespeicherter Link fuer beide
        // Screens, und ein Befehl von zu Hause landet nicht im Gasthaus.
        boxMelden: function (verb, raum, name, ip) {
            return verb.db.ref('djremote/boxen/' + raum).set({
                name: name || raum,
                ip: ip || '',
                ts: global.firebase.database.ServerValue.TIMESTAMP
            });
        },
        boxenLesen: function (verb) {
            return verb.db.ref('djremote/boxen').once('value').then(function (s) {
                var w = s.val() || {};
                return Object.keys(w).map(function (raum) {
                    return { raum: raum, name: w[raum].name || raum, ip: w[raum].ip || '',
                             ts: w[raum].ts || 0 };
                });
            }).catch(function () { return []; });
        },

        // --- Diagnose --------------------------------------------------------
        // Kurze Spur der letzten Schritte eines Handys, damit sich Probleme aus
        // der Ferne einkreisen lassen (kommt die Suche ueberhaupt an?). Nur
        // Geraeteart und Ereignis, keine persoenlichen Daten.
        diagnose: function (verb, raum, ereignis, zusatz) {
            try {
                return schreiben(verb, raum, 'diagnose', {
                    ereignis: ereignis,
                    zusatz: String(zusatz || '').slice(0, 120),
                    geraet: (navigator.userAgent || '').slice(0, 90)
                });
            } catch (e) {
                return Promise.resolve();
            }
        },

        aufListeHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'liste', rueckruf);
        },
        listeLesen: function (verb, raum) {
            return verb.db.ref(pfad(raum) + '/liste').once('value').then(function (s) {
                var w = s.val();
                return (w && Array.isArray(w.eintraege)) ? w.eintraege : [];
            }).catch(function () { return []; });
        },
        listeSchreiben: function (verb, raum, eintraege) {
            return schreiben(verb, raum, 'liste', { eintraege: (eintraege || []).slice(0, 100) });
        },
        // Zwei Screens im selben Raum (alter ODROID + Chef-TV) ueberschreiben sich
        // den Status gegenseitig - die Handy-Seiten sprangen dann hin und her.
        // Hat sich in den letzten 2 Minuten ein Chef-TV gemeldet, zaehlt nur er.
        aufStatusHoeren: function (verb, raum, rueckruf) {
            var chefZuletzt = 0;
            return hoeren(verb, raum, 'status', function (s) {
                if (s && s.chefTv) chefZuletzt = Date.now();
                else if (s && Date.now() - chefZuletzt < 120000) return;
                rueckruf(s);
            });
        },

        // --- YouTube-Musik (YOUTUBE-MUSIK-SETUP.md, Abschnitt 4) -----------
        //   yt/warteschlange/<id> : TV und Chef schreiben
        //   yt/wuensche/<id>      : Gaeste schreiben NUR hierhin (mit von = uid)
        //   yt/radio, yt/jetzt    : nur der TV schreibt
        //   chef/geraete/<uid>    : Geraet meldet sich mit der PIN als Chef an
        aufWarteschlangeHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'warteschlange', function (w) {
                rueckruf(Object.keys(w || {}).map(function (id) {
                    return Object.assign({}, w[id], { id: id });
                }));
            });
        },
        warteschlangeSetzen: function (verb, raum, id, eintrag) {
            var inhalt = Object.assign({}, eintrag);
            delete inhalt.id;
            inhalt.ts = inhalt.ts || global.firebase.database.ServerValue.TIMESTAMP;
            return verb.db.ref(pfad(raum) + '/warteschlange/' + id).set(inhalt);
        },
        warteschlangeEntfernen: function (verb, raum, id) {
            return verb.db.ref(pfad(raum) + '/warteschlange/' + id).remove();
        },
        posSetzen: function (verb, raum, id, pos) {
            return verb.db.ref(pfad(raum) + '/warteschlange/' + id + '/pos').set(pos);
        },
        neueId: function (verb, raum) {
            return verb.db.ref(pfad(raum) + '/warteschlange').push().key;
        },
        listenPfad: function () { return LISTEN_PFAD; },
        aufListenHoeren: function (verb, raum, rueckruf) {
            var ref = verb.db.ref(LISTEN_PFAD);
            ref.on('value', function (s) { rueckruf(s.val()); });
            return function () { ref.off(); };
        },
        wunschSenden: function (verb, raum, wunsch) {
            var ref = verb.db.ref(pfad(raum) + '/wuensche').push();
            var inhalt = {
                videoId: String(wunsch.videoId || ''),
                suche: String(wunsch.suche || '').slice(0, 120),
                titel: String(wunsch.titel || '').slice(0, 160),
                kanal: String(wunsch.kanal || '').slice(0, 80),
                dauer: String(wunsch.dauer || ''),
                dauerSek: Number(wunsch.dauerSek) || 0,
                von: verb.uid,
                ts: global.firebase.database.ServerValue.TIMESTAMP
            };
            // Gast-Schutz (20.12.2026): nur der Abstand zum Lokal, nie die Koordinaten des Gasts
            if (wunsch.abstand !== undefined) {
                inhalt.abstand = Math.round(Number(wunsch.abstand) || 0);
                inhalt.genau = Math.round(Number(wunsch.genau) || 0);
            }
            return ref.set(inhalt).then(function () { return ref.key; });
        },
        // Gast meldet sich mit dem gescannten QR-Code beim TV an (20.12.2026). Der TV
        // prueft den Code, merkt sich das Handy bis 04:00 und loescht den Eintrag.
        gastAnmelden: function (verb, raum, code) {
            var ref = verb.db.ref(pfad(raum) + '/wuensche').push();
            return ref.set({
                anmelden: true,
                k: String(code || '').slice(0, 40),
                von: verb.uid,
                ts: global.firebase.database.ServerValue.TIMESTAMP
            }).then(function () { return ref.key; });
        },
        aufWunschHoeren: function (verb, raum, wunschId, rueckruf) {
            var ref = verb.db.ref(pfad(raum) + '/wuensche/' + wunschId);
            ref.on('value', function (s) { rueckruf(s.val()); });
            return function () { ref.off(); };
        },
        aufNeueWuenscheHoeren: function (verb, raum, rueckruf) {
            var ref = verb.db.ref(pfad(raum) + '/wuensche');
            ref.on('child_added', function (s) { rueckruf(s.key, s.val()); });
            return function () { ref.off(); };
        },
        wunschErledigen: function (verb, raum, wunschId) {
            return verb.db.ref(pfad(raum) + '/wuensche/' + wunschId).remove();
        },
        wunschAblehnen: function (verb, raum, wunschId, grund) {
            return verb.db.ref(pfad(raum) + '/wuensche/' + wunschId + '/abgelehnt').set(String(grund || 'abgelehnt'));
        },
        radioMelden: function (verb, raum, radio) {
            return schreiben(verb, raum, 'radio', radio);
        },
        aufRadioHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'radio', rueckruf);
        },
        jetztMelden: function (verb, raum, jetzt) {
            return schreiben(verb, raum, 'jetzt', jetzt);
        },
        jetztLesen: function (verb, raum) {
            return verb.db.ref(pfad(raum) + '/jetzt').once('value').then(function (s) { return s.val(); })
                .catch(function () { return null; });
        },
        aufJetztHoeren: function (verb, raum, rueckruf) {
            return hoeren(verb, raum, 'jetzt', rueckruf);
        },
        chefAnmelden: function (verb, raum, pin, name) {
            return verb.db.ref('djremote/' + (raum || cfg.raum || 'city-cafe') + '/chef/geraete/' + verb.uid).set({
                pin: String(pin || ''),
                name: String(name || '').slice(0, 40),
                ts: global.firebase.database.ServerValue.TIMESTAMP
            });
        },
        chefAbmelden: function (verb, raum) {
            return verb.db.ref('djremote/' + (raum || cfg.raum || 'city-cafe') + '/chef/geraete/' + verb.uid).remove();
        },
        istChef: function (verb, raum) {
            return verb.db.ref('djremote/' + (raum || cfg.raum || 'city-cafe') + '/chef/geraete/' + verb.uid)
                .once('value').then(function (s) { return s.exists(); }).catch(function () { return false; });
        }
    };
})(window);
