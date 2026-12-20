/*
 * Checks fuer yt-warteschlange.js - laeuft ohne Browser:
 *   node yt-warteschlange.test.js
 */
'use strict';

var W = require('./yt-warteschlange.js');

var passed = 0;
var failed = [];

function check(name, condition, detail) {
    if (condition) passed++;
    else failed.push(name + (detail ? '  →  ' + detail : ''));
}

function eq(name, actual, expected) {
    var a = JSON.stringify(actual);
    var b = JSON.stringify(expected);
    check(name, a === b, 'erwartet ' + b + ', war ' + a);
}

var T0 = Date.UTC(2026, 9, 2, 18, 0, 0);   // 02.10.2026, 20:00 Wiener Zeit
var nr = 0;
function vid(n) { return ('v' + String(n) + '__________').slice(0, 11); }
function eintrag(n, quelle, von, extra) {
    return Object.assign({ id: 'e' + (++nr), videoId: vid(n), titel: 'Titel ' + n, kanal: 'Kanal ' + n,
                           dauerSek: 200, quelle: quelle || 'wunsch', von: von || 'gast1', ts: T0 + nr }, extra || {});
}
function ids(state) { return W.sortiert(state.eintraege).map(function (e) { return e.videoId; }); }
function leer() { return { eintraege: [], gespielt: [], modus: 'aus', radio: { seed: null, titel: [] } }; }

// --- Wunsch-Grenzen -----------------------------------------------------------
(function () {
    var s = leer();
    s = W.einreihen(s, eintrag(1, 'wunsch', 'handyA'), 'wunsch');
    for (var w = 2; w <= 5; w++) s = W.einreihen(s, eintrag(w, 'wunsch', 'handyA'), 'wunsch');
    var sechster = W.wunschPruefen(s, eintrag(6, 'wunsch', 'handyA'));
    eq('sechster offener Wunsch desselben Handys abgelehnt', sechster.ok, false);
    check('Ablehnung nennt den Grund', /5 Wünsche/.test(sechster.grund), sechster.grund);
    eq('anderes Handy darf noch', W.wunschPruefen(s, eintrag(8, 'wunsch', 'handyB')).ok, true);
    eq('Chef darf ueber die Grenze', W.wunschPruefen(s, eintrag(9, 'chef', 'handyA'), { istChef: true }).ok, true);
    eq('offene Wuensche zaehlen', W.offeneWuensche(s, 'handyA'), 5);
})();

(function () {
    // Erster Wunsch laeuft sofort an: zaehlt trotzdem als offen.
    var s = leer();
    s.jetzt = eintrag(20, 'wunsch', 'handyA');
    for (var w2 = 21; w2 <= 24; w2++) s = W.einreihen(s, eintrag(w2, 'wunsch', 'handyA'), 'wunsch');
    eq('laufender Wunsch zaehlt mit', W.offeneWuensche(s, 'handyA'), 5);
    eq('sechster abgelehnt, obwohl einer schon laeuft', W.wunschPruefen(s, eintrag(25, 'wunsch', 'handyA')).ok, false);
    s.jetzt = eintrag(23, 'radio', null);
    eq('Radio-Titel zaehlt nicht', W.offeneWuensche(s, 'handyA'), 4);
})();

(function () {
    var s = W.einreihen(leer(), eintrag(7, 'wunsch', 'handyA'), 'wunsch');
    var doppelt = W.wunschPruefen(s, eintrag(7, 'wunsch', 'handyB'));
    eq('dasselbe Video nicht doppelt', doppelt.ok, false);
    eq('doppelt auch fuer den Chef nicht', W.wunschPruefen(s, eintrag(7, 'chef', 'x'), { istChef: true }).ok, false);
    var lang = eintrag(8, 'wunsch', 'handyC', { dauerSek: 11 * 60 });
    eq('Gast: laenger als 10 Minuten abgelehnt', W.wunschPruefen(s, lang).ok, false);
    eq('Chef: lang erlaubt', W.wunschPruefen(s, lang, { istChef: true }).ok, true);
    eq('genau 10 Minuten erlaubt', W.wunschPruefen(s, eintrag(9, 'wunsch', 'h', { dauerSek: 600 })).ok, true);
    eq('Laenge aus "12:05" erkannt', W.wunschPruefen(s, eintrag(10, 'wunsch', 'h', { dauerSek: undefined, dauer: '12:05' })).ok, false);
    eq('ungueltige videoId', W.wunschPruefen(s, { videoId: 'abc', von: 'h' }).ok, false);
    eq('ohne videoId, aber mit Suchtext erlaubt', W.wunschPruefen(s, { videoId: '', suche: 'Roland Kaiser Joana', von: 'h' }).ok, true);
    var mitSuche = W.einreihen(s, { id: 'x1', videoId: '', suche: 'Roland Kaiser Joana', quelle: 'wunsch', von: 'h2', ts: 1 }, 'wunsch');
    eq('gleicher Suchtext doppelt abgelehnt', W.wunschPruefen(mitSuche, { videoId: '', suche: 'Roland Kaiser Joana', von: 'h3' }).ok, false);
})();

// --- Reihenfolge Chef / Gast / Playlist --------------------------------------
(function () {
    var s = leer();
    s = W.einreihen(s, eintrag(1, 'playlist', 'chef1'), 'ende');
    s = W.einreihen(s, eintrag(2, 'playlist', 'chef1'), 'ende');
    s = W.einreihen(s, eintrag(3, 'wunsch', 'gast'), 'wunsch');
    eq('kurze Schlange: Wunsch hinten an', ids(s), [vid(1), vid(2), vid(3)]);
    var p = leer();
    for (var i = 10; i < 18; i++) p = W.einreihen(p, eintrag(i, 'playlist', 'chef1'), 'ende');
    p = W.einreihen(p, eintrag(30, 'wunsch', 'gast'), 'wunsch');
    eq('Wunsch auf Platz 3', ids(p).indexOf(vid(30)), 2);
    p = W.einreihen(p, eintrag(31, 'wunsch', 'gast2'), 'wunsch');
    eq('zweiter Wunsch dahinter (Platz 4)', ids(p).indexOf(vid(31)), 3);
    p = W.einreihen(p, eintrag(5, 'chef', 'chef1'), 'naechstes');
    eq('Chef "Als Naechstes" ganz vorn', ids(p)[0], vid(5));
    p = W.einreihen(p, eintrag(6, 'chef', 'chef1'), 'naechstes');
    eq('zweites "Als Naechstes" hinter dem ersten', ids(p).slice(0, 2), [vid(5), vid(6)]);
    p = W.einreihen(p, eintrag(8, 'chef', 'chef1'), 'ende');
    eq('Chef "Ans Ende" ganz hinten', ids(p)[ids(p).length - 1], vid(8));
    p = W.einreihen(p, eintrag(32, 'wunsch', 'gast3'), 'wunsch');
    eq('Wunsch hinter den Wuenschen davor, nicht hinter "Ans Ende"', ids(p).indexOf(vid(32)), ids(p).indexOf(vid(31)) + 1);
})();

// --- Songende, Radio, Rotation ------------------------------------------------
(function () {
    var s = leer();
    s.modus = 'warteschlange';
    s = W.einreihen(s, eintrag(1, 'wunsch', 'a'), 'wunsch');
    s = W.einreihen(s, eintrag(2, 'wunsch', 'b'), 'wunsch');
    s.radio = { seed: vid(1), titel: [eintrag(50, 'radio'), eintrag(51, 'radio')] };
    s.letzterWunschTs = T0;
    var r = W.weiter(s, T0 + 1000);
    eq('Songende: erster Eintrag spielt', r.eintrag.videoId, vid(1));
    eq('Songende: aus der Schlange genommen', ids(r.state), [vid(2)]);
    r = W.weiter(r.state, T0 + 2000);
    eq('dann der zweite', r.eintrag.videoId, vid(2));
    r = W.weiter(r.state, T0 + 3000);
    eq('Schlange leer -> Radio', [r.aktion, r.eintrag.quelle, r.eintrag.videoId], ['spielen', 'radio', vid(50)]);
    eq('Modus radio', r.state.modus, 'radio');
    r = W.weiter(r.state, T0 + 4000);
    eq('naechster Radio-Titel', r.eintrag.videoId, vid(51));
    r = W.weiter(r.state, T0 + 5000);
    eq('Radio leer -> Rotation', [r.aktion, r.state.modus], ['rotation', 'aus']);
})();

(function () {
    var s = leer();
    s.modus = 'radio';
    s.jetzt = eintrag(60, 'radio');
    s.radio = { seed: vid(60), titel: [eintrag(61, 'radio')] };
    s.letzterWunschTs = T0;
    eq('59 Min ohne Wunsch: Radio weiter', W.weiter(s, T0 + 59 * 60000).aktion, 'spielen');
    eq('60 Min ohne Wunsch: zurueck zur Rotation', W.weiter(s, T0 + 60 * 60000).aktion, 'rotation');
    eq('Zeitgrenze einstellbar', W.weiter(s, T0 + 20 * 60000, { radioMaxMin: 15 }).aktion, 'rotation');
    eq('Radio aus -> Rotation', W.weiter(s, T0 + 1000, { radio: false }).aktion, 'rotation');
    var mitWunsch = W.einreihen(s, eintrag(62, 'wunsch', 'g', { ts: T0 + 70 * 60000 }), 'wunsch');
    eq('Schlange spielt auch nach Ablauf', W.weiter(mitWunsch, T0 + 71 * 60000).eintrag.videoId, vid(62));
})();

(function () {
    var s = leer();
    s.modus = 'playlist';
    s = W.einreihen(s, eintrag(70, 'playlist', 'chef'), 'ende');
    s.letzterWunschTs = T0 - 5 * 3600 * 1000;   // laengst abgelaufen
    eq('Playlist laeuft ohne Zeitgrenze', W.weiter(s, T0).eintrag.videoId, vid(70));
})();

// --- Stopp, Ueberspringen ------------------------------------------------------
(function () {
    var s = leer();
    s.modus = 'warteschlange';
    s.jetzt = eintrag(80, 'wunsch', 'a');
    s = W.einreihen(s, eintrag(81, 'wunsch', 'b'), 'wunsch');
    var g = W.stopp(s);
    eq('Stopp: Musik aus', [g.modus, g.jetzt], ['aus', null]);
    eq('Stopp: Schlange bleibt', ids(g), [vid(81)]);
    var u = W.weiter(s, T0);
    eq('Ueberspringen = Songende', u.eintrag.videoId, vid(81));
    eq('uebersprungener Song zaehlt als gespielt', u.state.gespielt.map(function (x) { return x.videoId; }), [vid(80)]);
})();

// --- Radio-Filter --------------------------------------------------------------
(function () {
    var gespielt = [{ videoId: vid(1), kuenstler: 'X', ts: T0 - 1800 * 1000 },
                    { videoId: vid(2), kuenstler: 'Y', ts: T0 - 3 * 3600 * 1000 }];
    var titel = [eintrag(1, 'radio'), eintrag(2, 'radio'), eintrag(3, 'radio'), eintrag(4, 'radio')];
    eq('vor 30 min gespielt raus, vor 3 h wieder erlaubt (Sperre 1 h), laufendes raus',
       W.radioFiltern(titel, gespielt, vid(3), T0).map(function (t) { return t.videoId; }), [vid(2), vid(4)]);
    var gleich = [1, 2, 3, 4].map(function (n) { return eintrag(90 + n, 'radio', null, { kuenstler: 'Helene' }); });
    gleich.splice(3, 0, eintrag(99, 'radio', null, { kuenstler: 'Andrea' }));
    var f = W.radioFiltern(gleich, [], null, T0).map(function (t) { return t.kuenstler; });
    // Neu 07.12.2026: Abwechslung. Im Mix zaehlt jeder Interpret zuerst nur einmal.
    check('Mix: Andrea vor dem zweiten Helene, Radio geht aber nicht aus (5 Titel)',
          f[0] === 'Helene' && f[1] === 'Andrea' && f.length === 5, JSON.stringify(f));
    var folge = [{ videoId: 'g1_________', kuenstler: 'Helene', ts: T0 - 1000 }, { videoId: 'g2_________', kuenstler: 'Helene', ts: T0 - 500 }];
    eq('Folge zaehlt ab den zuletzt gespielten', W.radioFiltern(gleich, folge, null, T0)[0].kuenstler, 'Andrea');
    // Anderer Upload desselben Songs (am W1 gesehen: "Me at the zoo" im eigenen Mix)
    var uploads = [eintrag(400, 'radio', null, { songtitel: 'Me at the zoo' }), eintrag(401, 'radio', null, { songtitel: 'Anderes Lied' })];
    eq('gleicher Songtitel wie der laufende faellt raus',
       W.radioFiltern(uploads, [], vid(399), T0, 'Me at the zoo (Remastered)').map(function (t) { return t.videoId; }), [vid(401)]);
    eq('gleicher Songtitel wie kuerzlich gespielt faellt raus',
       W.radioFiltern(uploads, [{ videoId: vid(399), songtitel: 'ME AT THE ZOO', ts: T0 - 60000 }], null, T0).length, 1);
})();

(function () {
    var s = leer();
    s.jetzt = eintrag(100, 'wunsch', 'g');
    s.radio = { seed: vid(5), titel: [1, 2, 3, 4, 5, 6].map(function (n) { return eintrag(110 + n, 'radio'); }) };
    eq('Wunsch gespielt -> neuer Mix mit Wunsch als seed', W.radioSeedNoetig(s), vid(100));
    s.radio.seed = vid(100);
    eq('seed schon aktuell -> kein neuer Mix', W.radioSeedNoetig(s), null);
    var r = leer();
    r.jetzt = eintrag(120, 'radio');
    r.radio = { seed: vid(1), titel: [eintrag(121, 'radio'), eintrag(122, 'radio')] };
    eq('weniger als 5 Radio-Titel -> nachladen', W.radioSeedNoetig(r), vid(120));
    r.radio.titel = [1, 2, 3, 4, 5].map(function (n) { return eintrag(130 + n, 'radio'); });
    eq('5 und mehr: trotzdem neuer Mix zum neuen Titel (MIX_JE_TITEL)', W.radioSeedNoetig(r), W.MIX_JE_TITEL ? vid(120) : null);
    r.radio.seed = vid(120);
    eq('gleicher Titel -> kein zweiter Mix', W.radioSeedNoetig(r), null);
})();

// --- Umsortieren -----------------------------------------------------------------
(function () {
    var s = leer();
    [1, 2, 3, 4, 5].forEach(function (n) { s = W.einreihen(s, eintrag(200 + n, 'chef', 'c'), 'ende'); });
    var vierter = W.sortiert(s.eintraege)[3];
    var neu = W.verschieben(s, vierter.id, 0);
    eq('Titel 4 auf Platz 1', ids(neu), [vid(204), vid(201), vid(202), vid(203), vid(205)]);
    var nurEiner = neu.eintraege.filter(function (e, i) { return e.pos !== s.eintraege[i].pos; });
    eq('nur eine pos geaendert', nurEiner.length, 1);
    var hinten = W.verschieben(s, W.sortiert(s.eintraege)[0].id, 4);
    eq('Titel 1 ans Ende', ids(hinten)[4], vid(201));
    eq('Mittelwert der Nachbarn', W.posZwischen(1000, 2000), 1500);
    eq('vor den ersten', W.posZwischen(null, 1000), 0);
    var weg = W.entfernen(s, vierter.id);
    eq('Eintrag entfernen', ids(weg).length, 4);
})();

// --- Vorschau fuer TV und Handy ---------------------------------------------------
(function () {
    var s = leer();
    s.modus = 'warteschlange';
    s = W.einreihen(s, eintrag(300, 'wunsch', 'g'), 'wunsch');
    s.letzterWunschTs = T0;
    s.radio = { seed: vid(300), titel: [eintrag(301, 'radio'), eintrag(300, 'radio'), eintrag(302, 'radio')] };
    var v = W.vorschau(s, 5, T0).map(function (t) { return t.videoId; });
    eq('Vorschau: Schlange, dann Radio ohne Doppelte', v, [vid(300), vid(301), vid(302)]);
    eq('Vorschau begrenzt', W.vorschau(s, 2, T0).length, 2);
    // Vorschau == wirkliche Reihenfolge, auch mit der Kuenstler-Regel (max. 2 in Folge)
    var k = leer();
    k.modus = 'radio';
    k.letzterWunschTs = T0;
    k.jetzt = Object.assign(eintrag(400, 'radio'), { kuenstler: 'Madness', songtitel: 'Our House' });
    k.gespielt = [{ videoId: vid(399), kuenstler: 'Madness', songtitel: 'Baggy Trousers', ts: T0 }];
    k.radio = { seed: vid(400), titel: [
        Object.assign(eintrag(401, 'radio'), { kuenstler: 'Madness', songtitel: 'House of Fun' }),
        Object.assign(eintrag(402, 'radio'), { kuenstler: 'Pulp', songtitel: 'Common People' }),
        Object.assign(eintrag(403, 'radio'), { kuenstler: 'Madness', songtitel: 'Our House' }),
        Object.assign(eintrag(404, 'radio'), { kuenstler: 'Blur', songtitel: 'Parklife' })] };
    var vor = W.vorschau(k, 3, T0 + 1000).map(function (t) { return t.videoId; });
    var echt = [], z = k;
    for (var i = 0; i < 3; i++) { var r = W.weiter(z, T0 + 1000); echt.push(r.eintrag.videoId); z = r.state; }
    eq('Vorschau = echte Reihenfolge', vor, echt);
    eq('gleicher Songtitel (anderer Upload) nicht in der Vorschau', vor.indexOf(vid(403)), -1);
})();

// --- Stimmungs-Playlists nach Uhrzeit ------------------------------------------------
(function () {
    var pl = [
        { nr: 1, name: 'Party Hits', zeit: '21:00-08:00' },
        { nr: 2, name: 'Schlager', zeit: '17:00-21:00' },
        { nr: 3, name: 'Après-Ski' },
        { nr: 4, name: 'Chill', zeit: '08:00-17:00' }
    ];
    function um(h, m) { return W.stimmungsPlaylist(pl, h * 60 + (m || 0)).name; }
    eq('10:00 Chill', um(10), 'Chill');
    eq('16:59 Chill', um(16, 59), 'Chill');
    eq('17:00 Schlager', um(17), 'Schlager');
    eq('21:00 Party', um(21), 'Party Hits');
    eq('23:59 Party', um(23, 59), 'Party Hits');
    eq('00:00 Party (ueber Mitternacht)', um(0), 'Party Hits');
    eq('07:59 Party', um(7, 59), 'Party Hits');
    eq('08:00 Chill', um(8), 'Chill');
    eq('ohne Zeitangaben: erste Playlist', W.stimmungsPlaylist([{ name: 'A' }, { name: 'B' }], 600).name, 'A');
    eq('leere Liste', W.stimmungsPlaylist([], 600), null);
    eq('gleiche Zeit = ganzer Tag', W.zeitPasst('00:00-00:00', 777), true);
    eq('kaputte Zeitangabe passt nicht', W.zeitPasst('abends', 1200), false);
    eq('Wiener Minute (20:00 MESZ)', W.wienerMinute(new Date(T0)), 20 * 60);
    eq('Wiener Minute im Winter (UTC+1)', W.wienerMinute(new Date(Date.UTC(2026, 11, 24, 23, 30))), 30);
})();

// --- titelZerlegen: echte Titel aus Mixen und Suchen (02.10.2026) --------------------
[
    ['Helene Fischer - Atemlos durch die Nacht', 'Helene Fischer (Official)', 'Helene Fischer', 'Atemlos durch die Nacht'],
    ['Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)', 'Rick Astley', 'Rick Astley', 'Never Gonna Give You Up'],
    ['LP - Tightrope (Official Music Video)', 'LP', 'LP', 'Tightrope'],
    ['MIKA - Happy Ending (Long Version) (Official Music Video)', 'MIKA', 'MIKA', 'Happy Ending (Long Version)'],
    ['The Weeknd & Ariana Grande – Save Your Tears (Live on The 2021 iHeart Radio Music Awards)', 'The Weeknd',
        'The Weeknd & Ariana Grande', 'Save Your Tears (Live on The 2021 iHeart Radio Music Awards)'],
    ['Lukas Graham - 7 Years [Official Music Video]', 'Lukas Graham', 'Lukas Graham', '7 Years'],
    ['Alan Walker - Faded (Live Performance)', 'Alan Walker', 'Alan Walker', 'Faded (Live Performance)'],
    ['Roland Kaiser, Maite Kelly - Warum hast du nicht nein gesagt (Club Mix / Visualizer)', 'Mein Herz schlägt Schlager and Roland Kaiser',
        'Roland Kaiser, Maite Kelly', 'Warum hast du nicht nein gesagt (Club Mix)'],
    ['DJ Ötzi - Der hellste Stern (Böhmischer Traum) (Offizielles Musikvideo)', 'ICH FIND SCHLAGER TOLL', 'DJ Ötzi', 'Der hellste Stern (Böhmischer Traum)'],
    ['Helene Fischer - Achterbahn (Live - Die Stadion-Tour)', 'Helene Fischer (Official)', 'Helene Fischer', 'Achterbahn (Live - Die Stadion-Tour)'],
    ['Maite Kelly - Sieben Leben für dich [Offizielles Video]', 'ICH FIND SCHLAGER TOLL', 'Maite Kelly', 'Sieben Leben für dich'],
    ['Stereoact feat. Kerstin Ott - Die Immer Lacht (Official Video HD)', 'Kontor.TV', 'Stereoact feat. Kerstin Ott', 'Die Immer Lacht'],
    ["GIGI D'AGOSTINO - L'AMOUR TOUJOURS ( OFFICIAL VIDEO )", "GIGI D'AGOSTINO", "GIGI D'AGOSTINO", "L'AMOUR TOUJOURS"],
    ['NENA | 99 Luftballons [1983] [Offizielles HD Musikvideo]', 'NENA', 'NENA', '99 Luftballons'],
    ["MATTHIAS REIM - Verdammt Ich Lieb Dich (OFFICIAL VIDEO) 'REIM' Album (HITBOX)", 'HITBOX', 'MATTHIAS REIM', 'Verdammt Ich Lieb Dich'],
    ['Schwarze Rose', 'Ibo - Topic', 'Ibo', 'Schwarze Rose'],
    ['Ich sterb für dich', 'VanessaMaiVEVO', 'Vanessa Mai', 'Ich sterb für dich'],
    ['Oceans (Where Feet May Fail) - Hillsong UNITED - Live in Israel', 'Hillsong UNITED', 'Hillsong UNITED', 'Oceans (Where Feet May Fail) - Live in Israel'],
    ['DJ Ötzi, Nik P. - Ein Stern (der deinen Namen trägt)', 'DJ Ötzi', 'DJ Ötzi, Nik P.', 'Ein Stern (der deinen Namen trägt)'],
    ['Ben Zucker - Was für eine geile Zeit (Live in Berlin / 2019)', 'ICH FIND SCHLAGER TOLL', 'Ben Zucker', 'Was für eine geile Zeit (Live in Berlin / 2019)'],
    ['Queen - Bohemian Rhapsody (Official Video Remastered)', 'Queen Official', 'Queen', 'Bohemian Rhapsody'],
    ['Pharrell Williams - Happy (Lyrics)', 'Lyrics Channel', 'Pharrell Williams', 'Happy'],
    ['Andreas Gabalier - Hulapalu - Official Video', 'Andreas Gabalier', 'Andreas Gabalier', 'Hulapalu'],
    ['TABI (Official Musicvideo)', 'Discofieber', 'Discofieber', 'TABI'],
    ['Mike Leon Grosch -- Nicht mal eine Stunde (Official Video)', 'Eventline Media', 'Mike Leon Grosch', 'Nicht mal eine Stunde'],
    ['Doch du willst mich - Mike Leon Grosch (Official Video)', 'Grosch Music', 'Mike Leon Grosch', 'Doch du willst mich'],
    ['Es liegt nicht an dir - Mike Leon Grosch (Official Video)', 'Grosch Music', 'Mike Leon Grosch', 'Es liegt nicht an dir'],
    ['Way Maker (Official Live Video) [feat. Priscilla Alcantara] – Holy Ground | Jeremy Riddle', 'Jeremy Riddle',
        'Jeremy Riddle', 'Way Maker (Official Live Video) [feat. Priscilla Alcantara]']   // "Live" bleibt (Spec 6.4)
].forEach(function (f) {
    var z = W.titelZerlegen(f[0], f[1]);
    eq('titelZerlegen: ' + f[0], [z.kuenstler, z.songtitel], [f[2], f[3]]);
});
eq('Jahr aus [1983]', W.titelZerlegen('NENA | 99 Luftballons [1983] [Offizielles HD Musikvideo]', 'NENA').jahr, 1983);
eq('ohne Titel: Kanal', W.titelZerlegen('', 'Roland Kaiser - Topic').kuenstler, 'Roland Kaiser');
eq('Kanalname ohne VEVO', W.kanalName('RolandKaiserVEVO'), 'Roland Kaiser');

// --- Dauer lesen ---------------------------------------------------------------------
eq('3:40 -> 220', W.sekunden({ dauer: '3:40' }), 220);
eq('1:02:03 -> 3723', W.sekunden({ dauer: '1:02:03' }), 3723);
eq('dauerSek hat Vorrang', W.sekunden({ dauer: '3:40', dauerSek: 99 }), 99);
eq('ohne Angabe 0', W.sekunden({}), 0);

// --- Mischen (Chef-Knopf) --------------------------------------------------------------
(function () {
    var e = [
        { id: 'p1', pos: 1000, quelle: 'playlist', kuenstler: 'A' },     // naechster Song: bleibt
        { id: 'p2', pos: 2000, quelle: 'playlist', kuenstler: 'B' },
        { id: 'n1', pos: 2500, quelle: 'chef', naechstes: true, kuenstler: 'X' },
        { id: 'p3', pos: 3000, quelle: 'playlist', kuenstler: 'C' },
        { id: 'w1', pos: 4000, quelle: 'wunsch', kuenstler: 'Y' },
        { id: 'p4', pos: 5000, quelle: 'playlist', kuenstler: 'D' },
        { id: 'p5', pos: 6000, quelle: 'playlist', kuenstler: 'E' },
        { id: 'p6', pos: 7000, quelle: 'playlist', kuenstler: 'F' }
    ];
    var folge = [0.9, 0.1, 0.5, 0.3, 0.7], n = 0;
    var r = W.mischen({ eintraege: e }, function () { return folge[n++ % folge.length]; });
    var pos = {}; r.state.eintraege.forEach(function (x) { pos[x.id] = x.pos; });
    eq('Mischen: naechster Song bleibt vorn', pos.p1, 1000);
    eq('Mischen: "Als Naechstes" bleibt', pos.n1, 2500);
    eq('Mischen: Wunsch bleibt', pos.w1, 4000);
    eq('Mischen: Playlist-Titel nutzen nur ihre Plaetze',
        ['p2', 'p3', 'p4', 'p5', 'p6'].map(function (id) { return pos[id]; }).sort(), [2000, 3000, 5000, 6000, 7000].sort());
    check('Mischen: Reihenfolge hat sich geaendert', r.geaendert.length > 0);
    eq('Mischen: geaendert nennt genau die verschobenen',
        r.geaendert.map(function (g) { return g.id; }).sort(),
        ['p2', 'p3', 'p4', 'p5', 'p6'].filter(function (id) {
            return pos[id] !== e.filter(function (x) { return x.id === id; })[0].pos;
        }).sort());
    eq('Mischen: alter Zustand unberuehrt', e[1].pos, 2000);
    eq('Mischen: zu wenig Playlist-Titel -> nichts', W.mischen({ eintraege: e.slice(0, 2) }).geaendert, []);
    // Gleicher Kuenstler nicht direkt hintereinander, wenn es anders geht
    var gleich = [{ id: 'a0', pos: 1, quelle: 'playlist', kuenstler: 'Z' }];
    for (var i = 1; i <= 8; i++) gleich.push({ id: 'a' + i, pos: i + 1, quelle: 'playlist', kuenstler: i <= 4 ? 'Q' : 'R' + i });
    for (var lauf = 0; lauf < 50; lauf++) {
        var g = W.mischen({ eintraege: gleich }).state.eintraege.slice().sort(function (x, y) { return x.pos - y.pos; });
        var doppelt = g.some(function (x, j) { return j > 0 && x.kuenstler === 'Q' && g[j - 1].kuenstler === 'Q'; });
        if (doppelt) { check('Mischen: Kuenstler Q nicht doppelt hintereinander (Lauf ' + lauf + ')', false); break; }
    }
    check('Mischen: Kuenstler-Abstand eingehalten (50 Laeufe)', true);
})();

// --- Chef "Passt dazu": hinter die Wuensche (07.12.2026) --------------------------------
(function () {
    var s = leer();
    for (var i = 10; i < 16; i++) s = W.einreihen(s, eintrag(i, 'playlist', 'chef1'), 'ende');
    s = W.einreihen(s, eintrag(30, 'wunsch', 'gast1'), 'wunsch');     // Platz 3
    s = W.einreihen(s, eintrag(31, 'wunsch', 'gast2'), 'wunsch');     // Platz 4
    var p1 = eintrag(40, 'playlist', 'tv', { passt: true }), p2 = eintrag(41, 'playlist', 'tv', { passt: true });
    s = W.einreihen(s, p1, 'nachwuenschen');
    s = W.einreihen(s, p2, 'nachwuenschen');
    eq('Passt dazu direkt hinter den letzten Wuenschen, in Reihenfolge', ids(s).slice(2, 6), [vid(30), vid(31), vid(40), vid(41)]);
    s = W.einreihen(s, eintrag(32, 'wunsch', 'gast3'), 'wunsch');
    eq('weiterer Wunsch kommt VOR die Passt-dazu-Titel', ids(s).slice(2, 7), [vid(30), vid(31), vid(32), vid(40), vid(41)]);
    var leer2 = W.einreihen(W.einreihen(leer(), eintrag(50, 'playlist', 'tv'), 'ende'), eintrag(51, 'playlist', 'tv', { passt: true }), 'nachwuenschen');
    eq('ohne Wuensche ganz vorn', ids(leer2), [vid(51), vid(50)]);
    eq('leere Schlange: einfach rein', ids(W.einreihen(leer(), eintrag(60, 'playlist', 'tv', { passt: true }), 'nachwuenschen')), [vid(60)]);
})();

// --- Naechster Titel ab 50 s vor Songende festgelegt (07.12.2026) ---------------------------
(function () {
    var s = leer(); s.modus = 'warteschlange'; s.letzterWunschTs = T0;
    s.jetzt = eintrag(1000, 'playlist', 'tv');
    s = W.einreihen(s, eintrag(1001, 'playlist', 'tv'), 'ende');
    s = W.einreihen(s, eintrag(1002, 'playlist', 'tv'), 'ende');
    var ersterId = W.sortiert(s.eintraege)[0].id;
    s.fix = { id: ersterId, videoId: vid(1001), quelle: 'playlist', eintrag: W.sortiert(s.eintraege)[0] };
    s = W.einreihen(s, eintrag(1003, 'chef', 'chef1'), 'naechstes');          // Chef "Als Naechstes" nach dem Festlegen
    eq('Chef-Als-Naechstes stoert den festgelegten Titel nicht', W.vorschau(s, 3, T0).map(function (e) { return e.videoId; }), [vid(1001), vid(1003), vid(1002)]);
    var r = W.weiter(s, T0);
    eq('festgelegter Titel spielt zuerst', r.eintrag.videoId, vid(1001));
    eq('Festlegung ist danach weg', r.state.fix, null);
    // gleiches ohne Festlegung: Chef-Titel waere vorn
    var o = Object.assign({}, s, { fix: null });
    eq('ohne Festlegung kommt der Chef-Titel zuerst', W.vorschau(o, 1, T0)[0].videoId, vid(1003));
    // Radio-Titel festgelegt, dann kommt ein Wunsch: Radio-Titel spielt trotzdem zuerst
    var rs = leer(); rs.modus = 'radio'; rs.letzterWunschTs = T0;
    rs.jetzt = eintrag(1010, 'wunsch', 'g');
    var rt = eintrag(1011, 'radio', null, { kuenstler: 'X' });
    rs.radio = { seed: vid(1010), titel: [rt, eintrag(1012, 'radio', null, { kuenstler: 'Y' })] };
    rs.fix = { id: 'radio-' + vid(1011), videoId: vid(1011), quelle: 'radio', eintrag: rt };
    rs = W.einreihen(rs, eintrag(1013, 'wunsch', 'g2'), 'wunsch');
    eq('festgelegter Radio-Titel vor spaetem Wunsch', W.vorschau(rs, 2, T0).map(function (e) { return e.videoId; }), [vid(1011), vid(1013)]);
    // Festgelegter Schlangen-Eintrag wurde geloescht: normal weiter
    var g = Object.assign({}, s, { eintraege: s.eintraege.filter(function (e) { return e.id !== ersterId; }) });
    eq('geloeschter festgelegter Titel: normale Reihenfolge', W.vorschau(g, 1, T0)[0].videoId, vid(1003));
})();

// --- Titel mit Zusatz hinter " | " (07.12.2026: Whigfield stand als Songtitel da) ---------------
(function () {
    var z = W.titelZerlegen('Whigfield – Saturday Night | 90s Eurodance Classic | Summer Hitz 26 Throwback', 'Summer Hitz 26');
    eq('Zusatz hinter | zieht den Interpreten nicht nach hinten', [z.kuenstler, z.songtitel], ['Whigfield', 'Saturday Night']);
    var z2 = W.titelZerlegen('Doch du willst mich - Mike Leon Grosch (Official Video)', 'Grosch Music');
    eq('Interpret hinten (Kanalwort) bleibt erkannt', [z2.kuenstler, z2.songtitel], ['Mike Leon Grosch', 'Doch du willst mich']);
    var z3 = W.titelZerlegen('Maite Kelly & Roland Kaiser | Warum hast du nicht nein gesagt | Schlagerboom 2017', 'ICH FIND SCHLAGER TOLL');
    eq('Titel nur mit | bleibt wie bisher', z3.kuenstler, 'Maite Kelly & Roland Kaiser');
})();

// --- Gast-Kontingent: 5 Wuensche je Stunde (07.12.2026) --------------------------------
(function () {
    var jetzt = T0, stand = {};
    eq('neuer Gast: 5 frei', W.wunschKontingent(stand, 'g1', jetzt).rest, 5);
    for (var i = 0; i < 5; i++) stand = W.wunschBuchen(stand, 'g1', jetzt + i * 60000);
    var kt = W.wunschKontingent(stand, 'g1', jetzt + 10 * 60000);
    eq('nach 5 Wuenschen: 0 frei', kt.rest, 0);
    eq('Zuruecksetzen 60 min nach dem ERSTEN Wunsch (noch 50 min)', Math.round(kt.resetInMs / 60000), 50);
    check('Grund nennt Minuten', /50 Minuten/.test(W.kontingentGrund(kt)) && /5 Wünsche/.test(W.kontingentGrund(kt)), W.kontingentGrund(kt));
    eq('anderer Gast unberuehrt', W.wunschKontingent(stand, 'g2', jetzt + 10 * 60000).rest, 5);
    eq('4 Wuensche -> 1 frei', W.wunschKontingent(W.wunschBuchen(W.wunschBuchen(W.wunschBuchen(W.wunschBuchen({}, 'a', jetzt), 'a', jetzt), 'a', jetzt), 'a', jetzt), 'a', jetzt).rest, 1);
    eq('nach 60 min wieder 5', W.wunschKontingent(stand, 'g1', jetzt + 60 * 60000).rest, 5);
    var neu = W.wunschBuchen(stand, 'g1', jetzt + 61 * 60000);
    eq('neues Fenster beginnt mit dem naechsten Wunsch', [neu.g1.n, neu.g1.start], [1, jetzt + 61 * 60000]);
    eq('abgelaufene Fenster fallen heraus', Object.keys(W.wunschBuchen({ alt: { start: jetzt - 2 * 3600000, n: 5 } }, 'g1', jetzt)), ['g1']);
    eq('Stand wird nicht veraendert', stand.g1.n, 5);
})();

W.abwechslungSetzen('normal');   // die folgenden Pruefungen gelten fuer die Stufe "Mehr"
// --- Abwechslung im Radio-Mix (07.12.2026) -------------------------------------------
(function () {
    var k = W.kuenstlerSet;
    eq('Interpreten: VEVO/Topic/Official fallen weg', [k({ kuenstler: 'AdeleVEVO' }), k({ kanal: 'Adele - Topic' }), k({ kuenstler: 'ADELE' })],
       [['adele'], ['adele'], ['adele']]);
    eq('Interpreten: feat./&/Komma getrennt', k({ kuenstler: 'Pitbull feat. Ne-Yo & Afrojack' }), ['pitbull', 'neyo', 'afrojack']);
    eq('Interpreten: unbekannt = leer', k({ kuenstler: '' }), []);

    // Mix, in dem Adele (in drei Schreibweisen) die Haelfte stellt
    var adele = ['Adele', 'AdeleVEVO', 'Adele - Topic'];
    var mix = [];
    for (var n = 0; n < 25; n++) {
        mix.push(n % 2 === 0 ? eintrag(500 + n, 'radio', null, { kuenstler: adele[n % 3] })
                             : eintrag(500 + n, 'radio', null, { kuenstler: 'Band ' + n }));
    }
    var f = W.radioFiltern(mix, [], null, T0).map(function (t) { return k(t)[0]; });
    check('Mix: Adele (alle Schreibweisen) nur einmal vorn', f.slice(0, 13).filter(function (x) { return x === 'adele'; }).length === 1, JSON.stringify(f.slice(0, 13)));
    check('Mix: keine Titel gehen verloren', f.length === 25, String(f.length));

    // Zuletzt gespielte Interpreten sind gesperrt: normal 6, hoch 12
    var verlauf = [];
    for (var v = 0; v < 12; v++) verlauf.push({ videoId: 'v' + String(v).padStart(10, '0'), kuenstler: 'Alt ' + v, ts: T0 - (13 - v) * 60000 });
    var kandidaten = [eintrag(600, 'radio', null, { kuenstler: 'Alt 0' }), eintrag(601, 'radio', null, { kuenstler: 'Alt 11' }),
                      eintrag(602, 'radio', null, { kuenstler: 'Neu' })];
    eq('normal: Interpret von vor 12 Songs ist wieder erlaubt, Neu zuerst', 
       W.radioFiltern(kandidaten, verlauf, null, T0).map(function (t) { return t.kuenstler; }), ['Alt 0', 'Neu', 'Alt 11']);
    eq('hoch: auch der von vor 12 Songs noch gesperrt', 
       W.radioFiltern(kandidaten, verlauf, null, T0, '', { abwechslung: 'hoch' }).map(function (t) { return t.kuenstler; }), ['Neu', 'Alt 0', 'Alt 11']);
    eq('laufender Interpret zaehlt mit (noch nicht im Verlauf)',
       W.radioFiltern([eintrag(610, 'radio', null, { kuenstler: 'Laufend' }), eintrag(611, 'radio', null, { kuenstler: 'Anders' })],
                      [], 'x', T0, '', { laufendKuenstler: 'LaufendVEVO' })[0].kuenstler, 'Anders');

    // Betreiber 07.12.2026: "zu viele Songs von Peter Fox und Seeed" - Solo + Band zaehlen als einer
    eq('Peter Fox und Seeed sind ein Interpret', W.kuenstlerSet({ kuenstler: 'Peter Fox' }).indexOf('seeed') >= 0 && W.kuenstlerSet({ kanal: 'Seeed' }).indexOf('peterfox') >= 0, true);
    var pf = leer(); pf.modus = 'radio'; pf.letzterWunschTs = T0;
    pf.jetzt = eintrag(800, 'wunsch', 'g', { kuenstler: 'Peter Fox' });
    pf.radio = { seed: pf.jetzt.videoId, titel: [] };
    var andere = ['Robin Schulz', 'Dua Lipa', 'Bruno Mars', 'Harry Styles', 'Ofenbach'];
    for (var q = 0; q < 20; q++) pf.radio.titel.push(eintrag(810 + q, 'radio', null, { kuenstler: q % 2 ? 'Seeed' : 'Peter Fox' }));
    andere.forEach(function (a, i) { pf.radio.titel.splice(i * 3, 0, eintrag(840 + i, 'radio', null, { kuenstler: a })); });
    var reihe = [], sx = pf;
    for (var z2 = 0; z2 < 10; z2++) { var r2 = W.weiter(sx, T0 + z2 * 1000); reihe.push(r2.eintrag.kuenstler); sx = r2.state; }
    var famPos = reihe.map(function (x, i) { return /Peter Fox|Seeed/.test(x) ? i : -1; }).filter(function (i) { return i >= 0; });
    check('Peter-Fox-Mix: unter den ersten 6 Songs hoechstens 1 von Peter Fox/Seeed, erst die anderen Interpreten', famPos.filter(function (p) { return p < 6; }).length <= 1 && famPos[0] >= 5, reihe.join(' | '));
    // Nur ein einziger Interpret im Mix: Radio laeuft trotzdem weiter
    var nurEiner = [1, 2, 3].map(function (i) { return eintrag(620 + i, 'radio', null, { kuenstler: 'Solo' }); });
    eq('ein Interpret allein: nichts geht verloren', W.radioFiltern(nurEiner, [], null, T0).length, 3);

    // Durchlauf ueber weiter(): Mix aus 3 Interpreten, je 8 Titel - nie derselbe zweimal hintereinander
    var s = leer();
    s.modus = 'radio';
    s.letzterWunschTs = T0;
    s.jetzt = eintrag(630, 'wunsch', 'g', { kuenstler: 'A' });
    s.radio = { seed: s.jetzt.videoId, titel: [] };
    var namen = ['A', 'B', 'C'];
    for (var m = 0; m < 24; m++) s.radio.titel.push(eintrag(640 + m, 'radio', null, { kuenstler: namen[m % 3] }));
    var folge = [], st = s;
    for (var z = 0; z < 15; z++) {
        var r = W.weiter(st, T0 + z * 1000);
        if (r.aktion !== 'spielen') break;
        folge.push(r.eintrag.kuenstler); st = r.state;
    }
    var doppelt = folge.some(function (x, i) { return i > 0 && x === folge[i - 1]; });
    check('Durchlauf: nie derselbe Interpret zweimal hintereinander', !doppelt && folge.length === 15, folge.join(''));

    // Seeds fuer den Mix: laufender Song + letzte andere Interpreten
    var ms = leer();
    ms.jetzt = eintrag(700, 'radio', null, { kuenstler: 'A' });
    ms.gespielt = [{ videoId: vid(701), kuenstler: 'B', ts: T0 }, { videoId: vid(702), kuenstler: 'AVEVO', ts: T0 }, { videoId: vid(703), kuenstler: 'C', ts: T0 },
                   { videoId: vid(704), kuenstler: 'B', ts: T0 }, { videoId: vid(705), kuenstler: 'D', ts: T0 }];
    eq('Seeds: neueste je anderer Interpret, nicht der eigene', W.mixSeeds(ms, vid(700), 3), [vid(705), vid(704), vid(703)]);
    eq('Seeds: bei fremdem Seed zaehlt der laufende Song mit', W.mixSeeds(ms, vid(705), 2), [vid(700), vid(704)]);
    // Schlager-Wuensche, dazwischen Rotationssongs (Peter Fox): die zaehlen nicht als Ausgangspunkt
    var sk = leer();
    sk.jetzt = eintrag(900, 'chef', 'g', { kuenstler: 'Anna-Maria Zimmermann' });
    sk.gespielt = [{ videoId: vid(901), kuenstler: 'Maite Kelly', quelle: 'chef', ts: T0 - 600000 },
                   { videoId: vid(902), kuenstler: 'Peter Fox', quelle: 'playlist', ts: T0 - 300000 },
                   { videoId: vid(903), kuenstler: 'Robin Schulz', quelle: 'playlist', ts: T0 - 200000 },
                   { videoId: vid(904), kuenstler: 'Helene Fischer', quelle: 'radio', ts: T0 - 100000 },
                   { videoId: vid(905), kuenstler: 'Alt', quelle: 'chef', ts: T0 - 3 * 3600000 }];
    eq('Seeds: Ausgesuchtes zuerst, Playlist-Songs nie, Songs von vor 3 h nicht', W.mixSeeds(sk, vid(900), 3, T0), [vid(901), vid(904)]);
    var nurPl = leer(); nurPl.jetzt = eintrag(910, 'playlist', 'g', { kuenstler: 'X' });
    nurPl.gespielt = [{ videoId: vid(911), kuenstler: 'Y', quelle: 'playlist', ts: T0 - 1000 }];
    eq('Seeds: reine Rotation darf Rotations-Songs nehmen', W.mixSeeds(nurPl, vid(910), 3, T0), [vid(911)]);
    eq('gleicher Interpret: Schreibweisen, Gruppen, unbekannt', [W.gleicherKuenstler({ kuenstler: 'Matthias Reim' }, { kanal: 'Matthias Reim - Topic' }),
        W.gleicherKuenstler({ kuenstler: 'Peter Fox' }, { kuenstler: 'Seeed' }), W.gleicherKuenstler({ kuenstler: 'A' }, { kuenstler: 'B' }), W.gleicherKuenstler({}, { kuenstler: 'A' })], [true, true, false, false]);
    // Gigi D'Agostino zweimal: ein Upload ist falsch herum zerlegt (Interpret = Songname)
    var g1 = eintrag(1100, 'radio', null, { kuenstler: "GIGI D'AGOSTINO", songtitel: "L'AMOUR TOUJOURS" });
    var g2 = eintrag(1101, 'radio', null, { kuenstler: "L' Amour Toujours Remix Dj Flower", songtitel: "Gigi D'Agostino", kanal: 'Flower Remix' });
    var n1 = eintrag(1102, 'radio', null, { kuenstler: 'Roland Kaiser' }), n2 = eintrag(1103, 'radio', null, { kuenstler: 'Howard Carpendale' });
    eq('falsch zerlegter Titel zaehlt als derselbe Interpret', W.gleicherKuenstler(g1, g2), true);
    var gf = W.radioFiltern([g1, n1, g2, n2], [], null, T0, '', { abwechslung: 'hoch' }).map(function (x) { return x.videoId; });
    eq('Gigi nur einmal vorn, der zweite Upload erst danach', gf.indexOf(g2.videoId) > gf.indexOf(n2.videoId), true);
    eq('Interpret im Titel des anderen zaehlt als gleich (Amigos Hitmix)', [W.gleicherKuenstler({ kuenstler: 'Amigos Hitmix', titel: 'Amigos Hitmix - Im Herzen jung' }, { kuenstler: 'Dj Sixx', titel: 'Dj Sixx - Amigos HitMix Medley 2012 HQ' }),
        W.gleicherKuenstler({ kuenstler: 'Roland Kaiser', titel: 'Roland Kaiser - Ich werde da sein' }, { kuenstler: 'Andrea Berg', titel: 'Andrea Berg - Kilimandscharo' })], [true, false]);
    // Stufe passend: YouTube-Reihenfolge, aber jeder Interpret nur einmal (Betreiber: "zuviel gleiche Interpreten")
    W.abwechslungSetzen('passend');
    var pm = [['A', 1], ['A', 2], ['B', 3], ['A', 4], ['C', 5], ['B', 6], ['D', 7]].map(function (p) { return eintrag(1200 + p[1], 'radio', null, { kuenstler: p[0] }); });
    eq('passend: je Interpret einmal vorn, YouTube-Reihenfolge sonst', W.radioFiltern(pm, [], null, T0, '', { laufendKuenstler: 'Z' }).map(function (x) { return x.kuenstler; }).slice(0, 4), ['A', 'B', 'C', 'D']);
    eq('passend: laufender Interpret nicht zuerst', W.radioFiltern(pm, [], null, T0, '', { laufendKuenstler: 'A' }).map(function (x) { return x.kuenstler; }).slice(0, 3), ['B', 'C', 'D']);
    W.abwechslungSetzen('normal');
    // Mix besteht fast nur aus dem laufenden Interpreten -> Seeds anderer Interpreten aus dem Mix
    var dom = [];
    for (var di = 0; di < 8; di++) dom.push(eintrag(1300 + di, 'radio', null, { kuenstler: 'Daniela Alfinito' }));
    dom.push(eintrag(1310, 'radio', null, { kuenstler: 'Andy Borg' }), eintrag(1311, 'radio', null, { kuenstler: 'Fantasy' }), eintrag(1312, 'radio', null, { kuenstler: 'Andy Borg' }));
    eq('Mix-Erweiterung: andere Interpreten als Seeds', W.mixErweiterung(dom, { kuenstler: 'Daniela Alfinito' }, 3), [vid(1310), vid(1311)]);
    eq('Mix-Erweiterung: nicht noetig, wenn der Mix schon bunt ist', W.mixErweiterung(pm, { kuenstler: 'Z' }, 3), []);
    // Der laufende Interpret taucht im Mix nicht wieder auf, auch nicht als Uploader-Titel (Grosch / Eventline Media)
    var gr1 = eintrag(1400, 'radio', null, { kuenstler: 'Ben Zucker', titel: 'Ben Zucker - Heute nicht' });
    var gr2 = eintrag(1401, 'radio', null, { kuenstler: 'Mike Leon Grosch', titel: 'Mike Leon Grosch - Die Hoffnung stirbt zuletzt' });
    var gr3 = eintrag(1402, 'radio', null, { kuenstler: 'Eventline Media', titel: 'Mike Leon Grosch Sarah Lombardi - Bleib wie du bist' });
    var gr4 = eintrag(1403, 'radio', null, { kuenstler: 'Roland Kaiser', titel: 'Roland Kaiser - Kein Grund zu bleiben' });
    W.abwechslungSetzen('passend');
    eq('passend: laufender Interpret (auch als Uploader-Titel) kommt nicht vor den anderen',
       W.radioFiltern([gr1, gr2, gr3, gr4], [], null, T0, '', { laufendKuenstler: 'Mike Leon Grosch' }).map(function (x) { return x.videoId; }).slice(0, 2), [gr1.videoId, gr4.videoId]);
    W.abwechslungSetzen('normal');
    eq('Abwechslung: unbekannte Stufe -> passend', [W.abwechslungGueltig('hoch'), W.abwechslungGueltig('quatsch'), W.abwechslungGueltig(undefined), W.abwechslungGueltig('youtube')], ['hoch', 'passend', 'passend', 'youtube']);
    // Stufe youtube: YouTubes Reihenfolge bleibt, nur nie derselbe Interpret wie der Song davor
    W.abwechslungSetzen('youtube');
    var yt = [['A', 1], ['A', 2], ['B', 3], ['A', 4], ['C', 5]].map(function (p) { return eintrag(950 + p[1], 'radio', null, { kuenstler: p[0] }); });
    eq('youtube: Reihenfolge wie im Mix, nie gleicher Interpret direkt danach', W.radioFiltern(yt, [], null, T0, '', { laufendKuenstler: 'A' }).map(function (x) { return x.kuenstler; }), ['B', 'A', 'C', 'A', 'A']);
    W.abwechslungSetzen('normal');
})();

// --- Gast-Schutz (20.12.2026): Standort, 04:00-Sperre, QR-Wechsel, Musikerkennung ---
(function () {
    // Ortszeit des Rechners (TV und Handys laufen in Wiener Zeit)
    var abend = new Date(2026, 11, 19, 22, 10).getTime();
    var nacht = new Date(2026, 11, 20, 3, 59).getTime();
    var frueh = new Date(2026, 11, 20, 4, 1).getTime();
    eq('Sperrgrenze am Abend = heute 04:00', W.sperrGrenze(abend), new Date(2026, 11, 19, 4, 0).getTime());
    eq('Sperrgrenze um 03:59 = gestern 04:00', W.sperrGrenze(nacht), new Date(2026, 11, 19, 4, 0).getTime());
    check('Scan 22:10 gilt um 03:59', W.freiGueltig(abend, nacht));
    check('Scan 22:10 gilt um 04:01 nicht mehr', !W.freiGueltig(abend, frueh));
    check('ohne Scan nie frei', !W.freiGueltig(0, abend));

    var f = W.qrFenster(abend);
    var codes = {}; codes[f - 1] = 'alt'; codes[f] = 'neu';
    check('aktueller Code gilt', W.qrCodeGueltig(codes, 'neu', abend));
    var wechsel = f * W.QR_WECHSEL_MS;
    check('voriger Code gilt 4 min nach dem Wechsel', W.qrCodeGueltig(codes, 'alt', wechsel + 4 * 60000));
    check('voriger Code gilt 6 min nach dem Wechsel nicht', !W.qrCodeGueltig(codes, 'alt', wechsel + 6 * 60000));
    check('unbekannter Code gilt nicht', !W.qrCodeGueltig(codes, 'foto', abend));
    check('leerer Code gilt nicht', !W.qrCodeGueltig(codes, '', abend));

    var lokal = { lat: 46.62, lon: 14.30 };
    var d = W.abstandMeter(lokal, { lat: 46.62 + 30 / 111195, lon: 14.30 });
    check('Abstand 30 m nach Norden', Math.abs(d - 30) < 0.5, d);
    check('im Lokal (12 m, ±20 m)', W.ortPruefen(12, 20).ok);
    check('am Rand (55 m, ±25 m) noch ok', W.ortPruefen(55, 25).ok);
    check('draussen (70 m, ±20 m)', !W.ortPruefen(70, 20).ok);
    check('weit weg mit grosser Ungenauigkeit (500 m, ±400 m)', !W.ortPruefen(500, 400).ok);
    check('ungenau auch nah (10 m, ±300 m)', !W.ortPruefen(10, 300).ok);
    check('ohne Standort nein', !W.ortPruefen(undefined, 10).ok && !W.ortPruefen(null, 10).ok);

    check('Musik: Kategorie Music', W.musikUrteil({ kategorien: ['Music'], dauer: 210 }).ok);
    check('Musik: Song erkannt (track)', W.musikUrteil({ kategorien: ['Entertainment'], dauer: 210, track: 'Atemlos' }).ok);
    check('kein Musikvideo', !W.musikUrteil({ kategorien: ['Comedy'], dauer: 210 }).ok);
    check('zu lang', !W.musikUrteil({ kategorien: ['Music'], dauer: 3600 }).ok);
    check('ab 18', !W.musikUrteil({ kategorien: ['Music'], dauer: 200, alter: 18 }).ok);
    check('live', !W.musikUrteil({ kategorien: ['Music'], dauer: 0, live: true }).ok);
    check('Pruefung fehlgeschlagen', !W.musikUrteil({ fehler: true }).ok && !W.musikUrteil(null).ok);
})();

if (failed.length) {
    console.log(failed.length + ' von ' + (passed + failed.length) + ' Checks fehlgeschlagen:');
    failed.forEach(function (f) { console.log('  ✗ ' + f); });
    process.exit(1);
} else {
    console.log('Alle ' + passed + ' Checks bestanden.');
}
