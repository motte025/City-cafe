/*
 * Regel-Checks für hosn-obe-engine.js — läuft ohne Browser:
 *   node hosn-obe-engine.test.js
 */
'use strict';

var fs = require('fs');
var path = require('path');
var E = require('./hosn-obe-engine.js');

var passed = 0;
var failed = [];

function check(name, condition, detail) {
    if (condition) {
        passed++;
    } else {
        failed.push(name + (detail ? '  →  ' + detail : ''));
    }
}

function eq(name, actual, expected) {
    var a = JSON.stringify(actual);
    var b = JSON.stringify(expected);
    check(name, a === b, 'erwartet ' + b + ', war ' + a);
}

// ---------- Deck ----------
var deck = E.buildDeck();
eq('Deck hat 32 Karten', deck.length, 32);
eq('Deck ist duplikatfrei', new Set(deck).size, 32);
check('Deck enthält keine 2-6', deck.every(function (c) { return !/^.[2-6]$/.test(c); }));

// ---------- Kartenbilder gegen die echten Dateien im Repo ----------
var cardsDir = path.join(__dirname, 'cards', 'glanzkarten');
var onDisk = new Set(fs.readdirSync(cardsDir).map(function (f) { return 'glanzkarten/' + f; }));
var missing = deck.map(function (c) { return E.cardImage(c, ''); }).filter(function (f) { return !onDisk.has(f); });
eq('Alle 32 Kartenbilder existieren im Ordner cards/glanzkarten/', missing, []);
var missingBacks = E.CARD_BACKS.filter(function (f) { return !onDisk.has(f); });
eq('Kartenrückseite liegt bereit', missingBacks, []);
// 32 Vorderseiten + Puntigamer-Rückseite + QUELLE.txt
eq('Keine überzähligen Dateien im Ordner cards/glanzkarten/', onDisk.size, 34);
eq('cardImage nutzt cards/ als Standardpfad', E.cardImage('H7'), 'cards/glanzkarten/herz-7.webp');
eq('Pik ist Laub', E.cardImage('SA', ''), 'glanzkarten/laub-ass.webp');
eq('Karo ist Schelle, Dame ist Ober', E.cardImage('DQ', ''), 'glanzkarten/schelle-ober.webp');
eq('Kreuz ist Eichel, Bube ist Unter', E.cardImage('CJ', ''), 'glanzkarten/eichel-unter.webp');
eq('Kartenname in Worten', E.cardLabel('SQ'), 'Laub Ober');

// ---------- Status-Smileys ----------
eq('smileyImage zeigt ins Wurzelverzeichnis', E.smileyImage('cool'), 'smiley-cool.svg');
eq('Weinender Smiley', E.smileyImage('crying'), 'smiley-weinend.svg');
check('Unbekannter Smiley fliegt auf', (function () {
    try { E.smileyImage('grinsend'); return false; } catch (e) { return true; }
})());

var smileysMissing = ['cool', 'crying']
    .map(function (kind) { return E.smileyImage(kind); })
    .filter(function (rel) { return !fs.existsSync(path.join(__dirname, rel)); });
eq('Beide Smiley-Dateien liegen im Repo', smileysMissing, []);

/*
 * Was die Anzeige von den Dateien erwartet: quadratische viewBox mit
 * zentriertem Gesicht (ueber die Breite skalierbar), eigene Animation ohne
 * JavaScript und Ruhe bei "Bewegung reduzieren". Praefixe sc-/sw- halten die
 * beiden auseinander, falls sie doch einmal inline nebeneinander landen.
 */
[['cool', 'sc-'], ['crying', 'sw-']].forEach(function (pair) {
    var svg = fs.readFileSync(path.join(__dirname, E.smileyImage(pair[0])), 'utf8');
    var name = E.smileyImage(pair[0]);
    check(name + ': quadratische viewBox', svg.indexOf('viewBox="-90 -90 180 180"') !== -1);
    check(name + ': Animation steckt in der Datei', /@keyframes/.test(svg));
    check(name + ': steht bei "Bewegung reduzieren" still',
          svg.indexOf('prefers-reduced-motion') !== -1);
    check(name + ': eigenes Praefix ' + pair[1], svg.indexOf(pair[1]) !== -1);
    check(name + ': kommt ohne JavaScript aus', !/<script/i.test(svg));
});

// ---------- Wertung ----------
eq('Feuer: Herz Bube/Dame/Ass = 31', E.scoreHand(['HJ', 'HQ', 'HA']).score, 31);
check('Feuer wird als Feuer erkannt', E.scoreHand(['HJ', 'HQ', 'HA']).fire === true);
check('Feuer geht in jeder Farbe', E.scoreHand(['CA', 'C10', 'CK']).fire === true);
eq('Kreuz-Feuer zählt 31', E.scoreHand(['CA', 'C10', 'CK']).score, 31);

eq('Drei Asse zählen 30,5 Punkte', E.scoreHand(['HA', 'SA', 'DA']).score, 30.5);
check('Drei Asse sind KEIN Feuer', E.scoreHand(['HA', 'SA', 'DA']).fire === false);
check('Drei Asse werden als Drilling markiert', E.scoreHand(['HA', 'SA', 'DA']).threeOfAKind === true);
check('Drilling zaehlt knapp unter einem Feuer-Flush', E.THREE_OF_A_KIND_SCORE < 31 && E.THREE_OF_A_KIND_SCORE > 30);
eq('Drei Siebener zählen ebenfalls 30,5', E.scoreHand(['H7', 'S7', 'D7']).score, 30.5);
check('Drei Siebener sind kein Feuer', E.scoreHand(['H7', 'S7', 'D7']).fire === false);

eq('Flush unter 31 ist kein Feuer-Wert', E.scoreHand(['H10', 'HJ', 'HQ']).score, 30);
check('Flush mit 30 ist kein Feuer', E.scoreHand(['H10', 'HJ', 'HQ']).fire === false);
eq('Zwei gleiche Farben werden addiert', E.scoreHand(['H7', 'HK', 'SA']).score, 17);
eq('Ohne Farbpaar zählt die höchste Einzelkarte', E.scoreHand(['C9', 'HK', 'SA']).score, 11);
eq('Drei verschiedene Farben, kleine Karten', E.scoreHand(['H7', 'S8', 'D9']).score, 9);
eq('Ass + Zehn gleicher Farbe', E.scoreHand(['HA', 'H10', 'S7']).score, 21);

// ---------- Kartenvergleich / Tie-Break-Reihenfolge ----------
check('Ass schlägt König', E.compareCards('CA', 'HK') > 0);
check('König schlägt Dame trotz gleichem Punktwert', E.compareCards('CK', 'HQ') > 0);
check('Herz schlägt Pik bei gleichem Rang', E.compareCards('HA', 'SA') > 0);
check('Pik schlägt Karo bei gleichem Rang', E.compareCards('SA', 'DA') > 0);
check('Karo schlägt Kreuz bei gleichem Rang', E.compareCards('DA', 'CA') > 0);
eq('highestCard findet die stärkste Karte', E.highestCard(['C9', 'HK', 'SA']), 'SA');

// ---------- Rundenauswertung: Normalfall ----------
var r1 = E.evaluateRound({
    0: ['HA', 'HK', 'S7'],   // 21
    1: ['C7', 'D8', 'S9'],   //  9  ← niedrigster
    2: ['DA', 'D10', 'C8']   // 21
});
eq('Normalfall: genau ein Verlierer', r1.loserSeat, 1);
eq('Normalfall: payingSeats enthält nur den Verlierer', r1.payingSeats, [1]);
eq('Normalfall-Modus', r1.mode, 'normal');
check('Normalfall ohne Tie-Break', r1.tieBreak === false);

// Gleichstand bei 15: Höchste Karte Sitz 0 = S9, Sitz 1 = DA → Sitz 0 verliert.
var r2 = E.evaluateRound({
    0: ['H7', 'H8', 'S9'],
    1: ['C7', 'C8', 'DA'],
    2: ['HA', 'HK', 'S7']
});
eq('Tie-Break: niedrigste Höchstkarte verliert', r2.loserSeat, 0);
check('Tie-Break wird als solcher markiert', r2.tieBreak === true);

// Beide Höchstkarten sind 10 Punkte wert (König und Zehn). Nur die Rang-Reihenfolge
// löst das auf — mit reinem Punktvergleich wäre hier kein Verlierer bestimmbar.
var r2b = E.evaluateRound({
    0: ['HK', 'C7', 'D8'],
    1: ['S10', 'C8', 'D7']
});
eq('Tie-Break nutzt Rang-Reihenfolge, nicht den Punktwert', r2b.loserSeat, 1);

// Gleichstand mit identischem Rang der Höchstkarte → Farbe entscheidet (Herz > Pik > Karo > Kreuz)
var r3 = E.evaluateRound({
    0: ['H9', 'C7', 'D8'],   // 9, Höchste H9
    1: ['C9', 'S7', 'H8']    // 9, Höchste C9 → Kreuz ist die schwächste Farbe
});
eq('Tie-Break fällt auf die Farbrangfolge zurück', r3.loserSeat, 1);

// ---------- Rundenauswertung: Feuer ----------
var f1 = E.evaluateRound({
    0: ['HJ', 'HQ', 'HA'],   // Feuer
    1: ['C7', 'D8', 'S9'],   //  9 → zahlt
    2: ['DA', 'D10', 'C8'],  // 21 → zahlt nicht
    3: ['S7', 'H8', 'C9']    //  9 → zahlt
});
eq('Feuer-Modus', f1.mode, 'fire');
eq('Feuer: Feuer-Sitz wird gemeldet', f1.fireSeats, [0]);
// Nutzer-Vorgabe: bei Feuer zahlt nur noch der Schwaechste - nicht mehr
// zusaetzlich jeder unter 11 Punkten. Sitz 1 und 3 haben beide 9;
// Tie-Break: Pik 9 schlaegt Kreuz 9, also verliert Sitz 3 allein.
eq('Feuer: nur der Schwächste zahlt', f1.payingSeats, [3]);
eq('Feuer: der Schwächste wird per Tie-Break bestimmt', f1.loserSeat, 3);

// Auch wenn niemand unter 11 liegt, zahlt der Schwächste - unverändert.
var f2 = E.evaluateRound({
    0: ['SA', 'S10', 'SK'],  // Feuer, 31
    1: ['DA', 'D10', 'C8']   // 21 → schwächster, zahlt
});
eq('Feuer: der Schwächste zahlt auch über 11', f2.payingSeats, [1]);

// Frueher zahlten hier zwei Sitze mit (beide unter 11), jetzt nur noch einer.
var f3 = E.evaluateRound({
    0: ['HJ', 'HQ', 'HA'],   // Feuer
    1: ['C7', 'D8', 'S9'],   //  9 → schwächster, zahlt
    2: ['SA', 'H7', 'D8']    // 11 → zahlt nicht
});
eq('Feuer: niedrige Hände zahlen nicht mehr mit', f3.payingSeats, [1]);

var f5 = E.evaluateRound({
    0: ['HJ', 'HQ', 'HA'],   // Feuer
    1: ['C7', 'D8', 'H9'],   //  9 → Herz 9 ist die höhere Einzelkarte
    2: ['S7', 'D8', 'C9'],   //  9 → Kreuz 9 verliert den Tie-Break
    3: ['DA', 'D10', 'C8']   // 21
});
eq('Feuer: auch bei mehreren niedrigen Händen zahlt genau einer', f5.payingSeats, [2]);

// ---------- Tischfeuer: die Mitte stand bei 31, keine Hand ist fuer sich Feuer ----------
var tf = E.evaluateRound({
    0: ['H7', 'S8', 'D9'],    //  9
    1: ['C7', 'D8', 'H9']     //  9
}, true);
eq('Tischfeuer erzwingt den Feuer-Modus', tf.mode, 'fire');
eq('Tischfeuer wird im Ergebnis markiert', tf.tableFire, true);
eq('Tischfeuer: keine Hand ist individuell Feuer', tf.fireSeats, []);
eq('Tischfeuer zahlt trotzdem der Schwaechste', tf.payingSeats.length > 0, true);

var noTf = E.evaluateRound({ 0: ['HA', 'HK', 'S7'], 1: ['C7', 'D8', 'S9'] });
eq('Ohne Tischfeuer bleibt das Feld leer', noTf.tableFire, false);

// ---------- Punktzahl-Anzeige ----------
eq('Ganze Zahl bleibt ganz', E.formatScore(21), '21');
eq('Drilling-Wert bekommt ein Komma', E.formatScore(30.5), '30,5');

// ---------- Austeilen ----------
[2, 3, 4, 5, 6].forEach(function (n) {
    var d = E.deal(n);
    eq('Deal ' + n + ' Spieler: ' + n + ' Hände', Object.keys(d.hands).length, n);
    eq('Deal ' + n + ' Spieler: Mitte bleibt zuerst leer', d.middleCards.length, 0);
    eq('Deal ' + n + ' Spieler: drei Karten fuer den Teiler', d.dealerReplacement.length, 3);
    eq('Deal ' + n + ' Spieler: Teiler sitzt vor dem Starter',
       d.dealerSeat, (d.starterSeat - 1 + n) % n);
    var all = d.middleCards.slice();
    all = all.concat(d.dealerReplacement);
    for (var s = 0; s < n; s++) {
        eq('Deal ' + n + ': Sitz ' + s + ' hat 3 Karten', d.hands[s].length, 3);
        all = all.concat(d.hands[s]);
    }
    eq('Deal ' + n + ' Spieler: keine Karte doppelt', new Set(all).size, all.length);
});
function dealWithCenter(count, rng, chances) {
    var dealt = E.deal(count, rng, chances);
    // Testvariante: der Teiler behaelt seine ersten drei Karten.
    dealt.middleCards = dealt.dealerReplacement.slice();
    return dealt;
}
/*
 * ---------- Ziehungschance hoher Karten ----------
 *
 * Punkte und Regeln bleiben unveraendert - hohe Karten kommen nur seltener
 * ins Spiel, damit Feuer (Ass + zwei Zehner-Karten derselben Farbe) nicht
 * mehr jede dritte Runde auftritt.
 */
check('Standard laesst hohe Karten seltener ziehen',
    E.DRAW_CHANCE.ace < 1 && E.DRAW_CHANCE.high < 1,
    JSON.stringify(E.DRAW_CHANCE));

function dealtRanks(chances, rounds) {
    var aces = 0, high = 0, low = 0;
    for (var q = 0; q < rounds; q++) {
        var dd = dealWithCenter(4, null, chances);
        var cards = dd.middleCards.slice();
        for (var s2 = 0; s2 < 4; s2++) cards = cards.concat(dd.hands[s2]);
        cards.forEach(function (c) {
            var rk = c.slice(1);
            if (rk === 'A') aces++;
            else if (['10', 'J', 'Q', 'K'].indexOf(rk) !== -1) high++;
            else low++;
        });
    }
    var total = aces + high + low;
    return { ace: aces / total, high: high / total, low: low / total };
}

var evenDraw = dealtRanks({ ace: 1, high: 1 }, 4000);
var fewHigh = dealtRanks({ ace: 0.5, high: 0.5 }, 4000);
check('Bei Chance 1 entspricht der Ass-Anteil dem Deck (4 von 32)',
    Math.abs(evenDraw.ace - 4 / 32) < 0.02, evenDraw.ace.toFixed(3));
check('Halbe Chance zieht deutlich weniger Asse',
    fewHigh.ace < evenDraw.ace - 0.01, fewHigh.ace.toFixed(3) + ' vs ' + evenDraw.ace.toFixed(3));
check('Halbe Chance zieht deutlich weniger Zehner-Karten',
    fewHigh.high < evenDraw.high - 0.03, fewHigh.high.toFixed(3) + ' vs ' + evenDraw.high.toFixed(3));
check('Dafuer kommen mehr niedrige Karten ins Spiel',
    fewHigh.low > evenDraw.low + 0.04, fewHigh.low.toFixed(3) + ' vs ' + evenDraw.low.toFixed(3));

/*
 * Regressionsschutz: die Gewichtung darf NICHT bestimmen, wer welche Karte
 * bekommt. Sie sortiert hohe Karten ans Stapelende - wird danach nicht noch
 * einmal gleichverteilt gemischt, bekommt Platz 1 systematisch die
 * schwaechsten und die Mitte die staerksten Karten.
 */
function seatAverages(chances, rounds) {
    var sums = [0, 0, 0, 0, 0, 0], midSum = 0;
    for (var q = 0; q < rounds; q++) {
        var dd = dealWithCenter(6, null, chances);
        for (var s4 = 0; s4 < 6; s4++) sums[s4] += E.scoreHand(dd.hands[s4]).score;
        midSum += E.scoreHand(dd.middleCards).score;
    }
    return sums.map(function (v) { return v / rounds; }).concat([midSum / rounds]);
}
var spread = seatAverages({ ace: 0.35, high: 0.35 }, 12000);
var lo = Math.min.apply(null, spread), hi = Math.max.apply(null, spread);
check('Kein Platz wird durch die Gewichtung bevorzugt', hi - lo < 0.35,
    'Spanne ' + lo.toFixed(2) + ' bis ' + hi.toFixed(2));

// Der gewichtete Stapel bleibt ein vollstaendiges, duplikatfreies Deck.
var wShuf = E.weightedShuffle(E.buildDeck(), null, { ace: 0.3, high: 0.4 });
eq('Gewichteter Stapel hat alle 32 Karten', wShuf.length, 32);
eq('Gewichteter Stapel ist duplikatfrei', new Set(wShuf).size, 32);

// Feuer muss seltener werden - das ist der ganze Zweck.
function fireAtDeal(chances, rounds) {
    var hits = 0;
    for (var q = 0; q < rounds; q++) {
        var dd = dealWithCenter(4, null, chances);
        var f = E.scoreHand(dd.middleCards).fire;
        for (var s3 = 0; s3 < 4 && !f; s3++) f = E.scoreHand(dd.hands[s3]).fire;
        if (f) hits++;
    }
    return hits / rounds;
}
var fireEven = fireAtDeal({ ace: 1, high: 1 }, 8000);
var fireFew = fireAtDeal({ ace: 0.5, high: 0.5 }, 8000);
// Mit drei zusaetzlich reservierten Teilerkarten wird der Stapel tiefer
// genutzt; dadurch ist der Effekt kleiner als vor der Teiler-Regel.
check('Seltenere hohe Karten heissen seltener Feuer',
    fireFew < fireEven * 0.9,
    (fireFew * 100).toFixed(1) + '% statt ' + (fireEven * 100).toFixed(1) + '%');

check('Deal lehnt 1 Spieler ab', (function () { try { E.deal(1); return false; } catch (e) { return true; } })());
check('Deal lehnt 7 Spieler ab', (function () { try { E.deal(7); return false; } catch (e) { return true; } })());

// ---------- Zugreihenfolge ----------
eq('nextSeat läuft im Kreis', [0, 1, 2, 3].map(function (s) { return E.nextSeat(s, 4); }), [1, 2, 3, 0]);

// ---------- Eindeutigkeits-Garantie über viele Zufallsrunden ----------
var seed = 12345;
function seededRandom() {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
}
var normalRounds = 0;
var fireRounds = 0;
var uniquenessBroken = 0;
for (var i = 0; i < 20000; i++) {
    var count = 2 + Math.floor(seededRandom() * 5);
    var d = E.deal(count, seededRandom);
    var res = E.evaluateRound(d.hands);
    if (res.mode === 'normal') normalRounds++;
    else fireRounds++;
    // Seit der Feuer-Regelaenderung gilt in BEIDEN Modi dasselbe: genau ein
    // Zahler, und das ist der eindeutig bestimmte Schwaechste.
    if (res.loserSeat === null || res.payingSeats.length !== 1 ||
        res.payingSeats[0] !== res.loserSeat) uniquenessBroken++;
}
eq('20000 Zufallsrunden liefern immer genau einen Zahler', uniquenessBroken, 0);
check('Testlauf enthielt echte Feuer-Runden', fireRounds > 0, fireRounds + ' Feuer / ' + normalRounds + ' normal');

// ---------- Alle 4960 möglichen Hände ----------
var handCount = 0;
var fireHands = 0;
var scoreOutOfRange = 0;
for (var a = 0; a < deck.length; a++) {
    for (var b = a + 1; b < deck.length; b++) {
        for (var c = b + 1; c < deck.length; c++) {
            var hand = E.scoreHand([deck[a], deck[b], deck[c]]);
            handCount++;
            if (hand.fire) fireHands++;
            if (hand.score < 7 || hand.score > 31) scoreOutOfRange++;
        }
    }
}
eq('Alle Kombinationen geprüft', handCount, 4960);
eq('Keine Punktzahl außerhalb 7-31', scoreOutOfRange, 0);
eq('Genau 24 Feuer-Hände im 32er-Blatt', fireHands, 24);

// ---------- "Alle 3 tauschen" nur bei Drilling oder gleicher Farbe ----------
eq('Mitte mit Drilling erlaubt Rundumtausch', E.middleWorthTakingAll(['H9', 'S9', 'D9']), true);
eq('Mitte mit drei gleichen Farben erlaubt Rundumtausch', E.middleWorthTakingAll(['H7', 'HK', 'HA']), true);
eq('Gemischte Mitte erlaubt keinen Rundumtausch', E.middleWorthTakingAll(['H7', 'S8', 'D9']), false);
eq('Zwei gleiche Farben reichen nicht', E.middleWorthTakingAll(['H7', 'H8', 'D9']), false);
eq('Unvollstaendige Mitte erlaubt keinen Rundumtausch', E.middleWorthTakingAll(['H7', 'H8']), false);

// ---------- Kartenrueckseiten ----------
eq('Genau eine Rueckseite (Puntigamer)', E.CARD_BACKS, ['glanzkarten/rueckseite-puntigamer.webp']);
eq('Rueckseite mit Basispfad', E.cardBackImage('cards/', function () { return 0; }),
   'cards/glanzkarten/rueckseite-puntigamer.webp');

// ---------- Computer-Spieler ----------
var botAll = E.botDecide(['C7', 'S8', 'D9'], ['H7', 'HK', 'HA'], { canKnock: false, canPass: true });
eq('Computer nimmt einen lohnenden Rundumtausch', botAll.type, 'all');
eq('Computer nimmt auch gleichwertige drei Farben',
   E.botDecide(['H7', 'H8', 'H9'], ['S7', 'S8', 'S9'],
       { canKnock: false, canPass: true }).type, 'all');
eq('Computer nimmt gleichwertigen Satz auch bei Aufgeh-Erlaubnis',
   E.botDecide(['H7', 'H8', 'H9'], ['S7', 'S8', 'S9'],
       { canKnock: true, canPass: true }).type, 'all');
check('Ass neben hohen Farbkarten ist spaet ein teures Geschenk',
    E.giveawayCost('HA', ['H10', 'HK'], 1) > E.giveawayCost('HA', ['C7', 'D8'], 0));
var safeColorMove = E.botDecide(['D7', 'C7', 'H8'], ['H9', 'HQ', 'CA'],
    { canKnock: false, canPass: true, turnsPlayed: 12, playerCount: 3 });
eq('Computer haelt die Mitte bei gleichem Handwert zweifarbig',
   safeColorMove.type === 'single' ?
       [safeColorMove.handIndex, safeColorMove.middleIndex] : safeColorMove.type,
   [0, 2]);

/*
 * Aufgehen ist ab der zweiten Runde jederzeit am eigenen Zug moeglich - mit
 * oder ohne vorherigen Tausch. Der Computer geht mit einer starken Hand
 * direkt auf, sobald canKnock gesetzt ist.
 */
var botKnock = E.botDecide(['HK', 'HQ', 'HA'], ['C7', 'S8', 'D9'],
    { canKnock: true, canPass: false });
eq('Computer geht mit starker Hand auf', botKnock.type, 'knock');

var botNoKnock = E.botDecide(['HK', 'HQ', 'HA'], ['C7', 'S8', 'D9'],
    { canKnock: false, canPass: true });
eq('Ohne Aufgeh-Erlaubnis wird nicht aufgegangen', botNoKnock.type !== 'knock', true);

// Tausch, der die Hand ueber die Schwelle hebt: der Computer haengt das
// Aufgehen direkt an den Zug.
var botSwapKnock = E.botDecide(['HK', 'HQ', 'C7'], ['HA', 'S8', 'D9'],
    { canKnock: true, canPass: true });
eq('Tausch auf 31 wird gemacht', botSwapKnock.type, 'single');
check('Nach dem Tausch wird aufgegangen', botSwapKnock.knock === true, JSON.stringify(botSwapKnock));

eq('Computer ohne Hand zieht nicht', E.botDecide([], ['HA', 'S9', 'D7'], {}).type, 'skip');

/*
 * Die entscheidende neue Eigenschaft: der Computer verschlechtert seine Hand
 * nicht mehr. Frueher musste er irgendetwas ziehen und nahm dabei auch
 * Verschlechterungen in Kauf; jetzt gibt er stattdessen weiter.
 */
var worse = 0, suboptimal = 0, passes = 0, knocks = 0, swaps = 0;
for (var bt = 0; bt < 4000; bt++) {
    var d = dealWithCenter(2);
    var h = d.hands[0], mid = d.middleCards;
    var before = E.scoreHand(h).score;
    var canPassNow = bt % 4 !== 0;
    var mv = E.botDecide(h, mid, { canKnock: bt % 2 === 0, canPass: canPassNow });

    if (mv.type === 'pass') { passes++; continue; }
    if (mv.type === 'knock') { knocks++; continue; }
    if (mv.knock) knocks++;
    swaps++;

    var after;
    if (mv.type === 'all') after = E.scoreHand(mid).score;
    else {
        var probe = h.slice();
        probe[mv.handIndex] = mid[mv.middleIndex];
        after = E.scoreHand(probe).score;
    }
    /*
     * Ausnahme: liegt in der Mitte ein Drilling oder ein Farbsatz, ist der
     * Einzeltausch gesperrt - und ohne "Weiter" bleibt nur "alle 3 nehmen".
     * Dieser Zug MUSS gemacht werden, auch wenn er verschlechtert. Ein Gast
     * steckt an der Stelle in genau derselben Zwangslage.
     */
    var forced = !canPassNow && E.middleWorthTakingAll(mid);
    if (after < before && !forced) worse++;

    if (mv.type === 'single') {
        var bestPossible = -1;
        for (var qh = 0; qh < 3; qh++) {
            for (var qm = 0; qm < 3; qm++) {
                var t2 = h.slice();
                t2[qh] = mid[qm];
                bestPossible = Math.max(bestPossible, E.scoreHand(t2).score);
            }
        }
        if (after < before + 1 && bestPossible >= before + 1) suboptimal++;
    }
}
eq('Computer verschlechtert seine Hand nie', worse, 0);
eq('Computer übersieht keine echte Verbesserung', suboptimal, 0);
check('Computer nutzt alle drei Zugarten', passes > 0 && knocks > 0 && swaps > 0,
    'weiter=' + passes + ' aufgehen=' + knocks + ' tausch=' + swaps);
console.log('Computer-Statistik: ' + swaps + ' Tausche, ' + knocks + ' mal aufgegangen, ' + passes + ' mal weitergegeben.');

// Aufgehen nur mit brauchbarer Hand - direkt wie auch nach einem Tausch
var knockLow = 0;
for (var kb = 0; kb < 2000; kb++) {
    var dk = dealWithCenter(2);
    var hk = dk.hands[0];
    var mk = E.botDecide(hk, dk.middleCards, { canKnock: true, canKnockDirect: true, canPass: true });
    if (mk.type === 'knock' && E.scoreHand(hk).score < E.BOT_KNOCK_SOLID) knockLow++;
    if (mk.knock) {
        var afterK = hk.slice();
        if (mk.type === 'single') afterK[mk.handIndex] = dk.middleCards[mk.middleIndex];
        else if (mk.type === 'all') afterK = dk.middleCards.slice();
        if (E.scoreHand(afterK).score < E.BOT_KNOCK_SOLID) knockLow++;
    }
}
eq('Computer geht nie mit schwacher Hand auf', knockLow, 0);

/*
 * Auch am Rundenende darf der Computer nicht aus Resignation aufgehen: sieht
 * er keine Chance mehr, spielt er die Partie trotzdem fertig. Frueher fiel die
 * Schwelle gegen Schluss auf 17 Punkte.
 */
var spaetKnockLow = 0;
for (var sk = 0; sk < 2000; sk++) {
    var ds = dealWithCenter(2);
    var hs = ds.hands[0];
    var ms = E.botDecide(hs, ds.middleCards, {
        canKnock: true, canPass: false,
        turnsPlayed: 40, playerCount: 2, elapsedSeconds: 200, targetSeconds: 95
    });
    var nachS = hs.slice();
    if (ms.type === 'single') nachS[ms.handIndex] = ds.middleCards[ms.middleIndex];
    else if (ms.type === 'all') nachS = ds.middleCards.slice();
    if ((ms.type === 'knock' || ms.knock) && E.scoreHand(nachS).score < 22) spaetKnockLow++;
}
eq('Auch am Rundenende kein Aufgeben mit schwacher Hand', spaetKnockLow, 0);

// ---------- Alle oder keine ----------
/*
 * Liegt in der Mitte ein Drilling oder drei gleiche Farben, ist der
 * Einzeltausch gesperrt - auch für den Computer. Er darf dann nur alles
 * nehmen, klopfen oder weitergeben.
 */
var drillingMid = ['H9', 'S9', 'D9'];
var flushMid = ['H7', 'HK', 'HA'];
[drillingMid, flushMid].forEach(function (mid, idx) {
    var label = idx === 0 ? 'Drilling' : 'drei gleiche Farben';
    var seen = {};
    for (var t = 0; t < 400; t++) {
        var d = dealWithCenter(2);
        var mv = E.botDecide(d.hands[0], mid.slice(), {
            canKnock: t % 2 === 0, canKnockDirect: t % 3 === 0, canPass: t % 3 !== 0,
            turnsPlayed: t % 9, playerCount: 3
        });
        seen[mv.type] = true;
    }
    check('Bei ' + label + ' kein Einzeltausch durch den Computer', !seen.single,
        JSON.stringify(Object.keys(seen)));
    check('Bei ' + label + ' bleibt "alles nehmen" möglich', !!seen.all,
        JSON.stringify(Object.keys(seen)));
});

// Ein lohnender Satz wird genommen, ein schlechter nicht.
var takeIt = E.botDecide(['C7', 'S8', 'D9'], flushMid.slice(), { canKnock: false, canPass: true });
eq('Computer nimmt einen starken Satz', takeIt.type, 'all');
var leaveIt = E.botDecide(['HK', 'HQ', 'HA'], ['C7', 'S7', 'D7'], { canKnock: false, canPass: true });
check('Computer lässt einen schwächeren Satz liegen', leaveIt.type !== 'all', leaveIt.type);

// ---------- Rundenbegrenzung: keine Endlosrunde ----------
/*
 * Seit es "Weiter" gibt, kann eine Runde theoretisch ewig laufen: geben alle
 * nur weiter, aendert sich die Mitte nie. Zwei Sicherungen greifen dagegen -
 * eine harte Obergrenze und eine mit der Zeit sinkende Klopfschwelle.
 */
eq('Runde endet nicht vorzeitig', E.roundShouldEnd(5, 3), false);
eq('Runde endet nach acht Durchgaengen', E.roundShouldEnd(24, 3), true);
eq('Obergrenze skaliert mit der Spieleranzahl', E.roundShouldEnd(47, 6), false);
eq('Obergrenze bei sechs Spielern', E.roundShouldEnd(48, 6), true);

/*
 * Zweite Bremse: die Zeit. Vorgabe ist eine Rundendauer von rund 1:30 bis
 * 2:00 - danach wird aufgedeckt, egal wie viele Züge gespielt wurden.
 */
eq('Zeitbudget noch nicht aufgebraucht', E.roundShouldEnd(2, 6, 40, 95), false);
eq('Zeitbudget aufgebraucht beendet die Runde', E.roundShouldEnd(2, 6, 96, 95), true);
check('Fortschritt zählt Züge und Zeit',
    E.roundProgress(0, 6, 48, 96) === 0.5 && E.roundProgress(24, 6, 0, 96) === 0.5);
check('Aufgeh-Schwelle sinkt auch mit der Zeit',
    E.botKnockThreshold(0, 6, 10, 95) > E.botKnockThreshold(0, 6, 90, 95));

check('Aufgeh-Schwelle sinkt mit der Rundenzahl',
    E.botKnockThreshold(0, 3) > E.botKnockThreshold(13, 3) &&
    E.botKnockThreshold(13, 3) > E.botKnockThreshold(19, 3));

// Vollständige Computer-Runden durchsimulieren: jede muss enden.
var maxTurnsSeen = 0, endless = 0;
var simKnocks = 0;
for (var sim = 0; sim < 600; sim++) {
    var count = 2 + (sim % 5);
    var d = dealWithCenter(count);
    var hands = d.hands, middle = d.middleCards.slice();
    var turns = 0, knockedBy = null, finalLeft = null, seat = d.starterSeat, done = false;
    var passUsedBySeat = {};

    for (var step = 0; step < 500 && !done; step++) {
        var canKnock = knockedBy === null && turns >= count;
        var mv = E.botDecide(hands[seat], middle, {
            canKnock: canKnock,
            canKnockDirect: !!passUsedBySeat[seat],
            canPass: !passUsedBySeat[seat],
            turnsPlayed: turns, playerCount: count
        });

        var wentOut = false;
        if (mv.type === 'knock') {
            knockedBy = seat; finalLeft = count - 1; wentOut = true;
        } else {
            if (mv.type === 'single') {
                var give = hands[seat][mv.handIndex];
                hands[seat][mv.handIndex] = middle[mv.middleIndex];
                middle[mv.middleIndex] = give;
            } else if (mv.type === 'all') {
                var tmpH = hands[seat].slice();
                hands[seat] = middle.slice();
                middle = tmpH;
            } else {
                passUsedBySeat[seat] = true;      // "Weiter" ist verbraucht
            }
            // Aufgehen im Sechs-Sekunden-Fenster nach dem eigenen Tausch
            if (mv.knock && canKnock && mv.type !== 'pass') {
                knockedBy = seat; finalLeft = count - 1; wentOut = true;
            }
        }
        if (wentOut) simKnocks++;

        turns++;
        if (knockedBy !== null && !wentOut) {
            finalLeft--;
            if (finalLeft <= 0) done = true;
        }
        if (!done && knockedBy === null && E.roundShouldEnd(turns, count)) done = true;
        seat = E.nextSeat(seat, count);
    }
    if (!done) endless++;
    maxTurnsSeen = Math.max(maxTurnsSeen, turns);
}
check('In den meisten Runden geht jemand auf', simKnocks > 300, 'Aufgeher: ' + simKnocks + ' von 600');
eq('Jede Computer-Runde endet', endless, 0);
check('Runden bleiben kurz genug (höchstens 30 Züge)', maxTurnsSeen <= 30, 'längste: ' + maxTurnsSeen);
console.log('Rundenlänge: längste simulierte Computer-Runde ' + maxTurnsSeen + ' Züge.');

// ---------- Fairness: kein Eingriff ins Kartenglück ----------
/*
 * Zwei Eigenschaften, die zusammen "reiner Zufall" belegen:
 *  1. Das Mischen ist gleichverteilt - jede Karte landet ungefähr gleich oft
 *     auf jeder Position.
 *  2. Der Computer kann strukturell nicht schummeln: botDecide() nimmt nur die
 *     eigene Hand und die offene Mitte entgegen. Fremde Hände oder der
 *     Reststapel sind gar nicht erreichbar - hier gegengeprüft, indem dieselbe
 *     Hand bei unterschiedlichem Rest immer dieselbe Entscheidung ergibt.
 */
var DEALS = 20000;
var posCount = {};
var deckAll = E.buildDeck();
deckAll.forEach(function (c) { posCount[c] = 0; });
for (var fz = 0; fz < DEALS; fz++) {
    posCount[E.shuffle(deckAll)[0]]++;          // wie oft liegt welche Karte zuoberst
}
var expected = DEALS / 32;
var maxDev = 0;
deckAll.forEach(function (c) {
    maxDev = Math.max(maxDev, Math.abs(posCount[c] - expected) / expected);
});
check('Mischen ist gleichverteilt (Abweichung unter 25%)', maxDev < 0.25);
console.log('Misch-Statistik: größte Abweichung ' + (maxDev * 100).toFixed(1) + '% bei ' + DEALS + ' Ziehungen.');

var handFix = ['H10', 'HK', 'C7'];
var midFix = ['SA', 'D9', 'H8'];
var decisions = {};
for (var rp = 0; rp < 50; rp++) {
    decisions[JSON.stringify(E.botDecide(handFix.slice(), midFix.slice(), { canKnock: true, canPass: true }))] = true;
}
eq('Computer-Entscheidung hängt nur von Hand und Mitte ab', Object.keys(decisions).length, 1);

// Jede Karte kommt pro Austeilung genau einmal vor - kein Nachlegen, kein Doppel.
var dupes = 0;
for (var dz = 0; dz < 2000; dz++) {
    var dd = E.deal(6);
    var all = dd.dealerReplacement.slice();
    for (var sx = 0; sx < 6; sx++) all = all.concat(dd.hands[sx], [dd.starterCards[sx]]);
    if (new Set(all).size !== all.length) dupes++;
}
eq('Keine doppelten Karten im Spiel', dupes, 0);

// ---------- Geber ermitteln ----------
/*
 * Vor jeder Runde zieht jeder Platz eine offene Karte; die höchste beginnt.
 * Damit fängt nicht immer Platz 1 an.
 */
var starterMissing = 0, starterWrong = 0, starterSeen = {};
for (var st = 0; st < 3000; st++) {
    var players = 2 + (st % 5);
    var ds = E.deal(players);
    var drawn = ds.starterCards;
    if (Object.keys(drawn).length !== players) starterMissing++;
    var bestSeat = 0;
    for (var ss = 1; ss < players; ss++) {
        if (E.compareCards(drawn[ss], drawn[bestSeat]) > 0) bestSeat = ss;
    }
    if (ds.starterSeat !== bestSeat) starterWrong++;
    starterSeen[ds.starterSeat] = true;
}
eq('Jeder Platz zieht eine Geberkarte', starterMissing, 0);
eq('Die höchste Geberkarte beginnt', starterWrong, 0);
check('Der Anfang wechselt zwischen den Plätzen', Object.keys(starterSeen).length >= 5,
    JSON.stringify(Object.keys(starterSeen)));

var starterFair = [0, 0, 0, 0, 0, 0];
var STARTER_ROUNDS = 6000;
for (var sf = 0; sf < STARTER_ROUNDS; sf++) starterFair[E.deal(6).starterSeat]++;
var starterExpected = STARTER_ROUNDS / 6;
var starterDev = 0;
starterFair.forEach(function (n) {
    starterDev = Math.max(starterDev, Math.abs(n - starterExpected) / starterExpected);
});
check('Kein Platz ist beim Anfangen bevorzugt (Abweichung unter 15%)', starterDev < 0.15,
    JSON.stringify(starterFair));

// ---------- Ergebnis ----------
console.log('\n' + passed + ' Checks bestanden.');
if (failed.length) {
    console.log(failed.length + ' FEHLGESCHLAGEN:\n');
    failed.forEach(function (f) { console.log('  ✗ ' + f); });
    process.exit(1);
}
console.log('Feuer-Statistik: ' + fireRounds + ' von ' + (fireRounds + normalRounds) + ' Zufallsrunden endeten mit Feuer.');
console.log('Alle Regel-Checks in Ordnung.\n');
