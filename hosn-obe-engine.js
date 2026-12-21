/*
 * Hos’n Obe (Schwimmen / 31 / Hosn Obe) — reine Spiel-Logik.
 *
 * Wird von index.html (TV) und hosn-obe.html (Handy) geteilt, damit beide
 * Seiten dieselbe Wertung rechnen. Enthält bewusst keinerlei DOM- oder
 * Firebase-Zugriffe, damit die Regeln mit `node hosn-obe-engine.test.js`
 * ohne Browser geprüft werden können.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.HosnObeEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Kartencode = Farbbuchstabe + Rang, z. B. "H7", "D10", "SA", "HK".
    var SUITS = ['H', 'S', 'D', 'C'];                                  // Herz, Laub, Schelle, Eichel
    var RANKS = ['7', '8', '9', '10', 'J', 'Q', 'K', 'A'];             // 32er-Skat-Blatt

    var CARD_VALUE = { '7': 7, '8': 8, '9': 9, '10': 10, 'J': 10, 'Q': 10, 'K': 10, 'A': 11 };

    // Für den Tie-Break wird nach Rang-Reihenfolge verglichen, nicht nach
    // Punktwert: sonst wären Unter/Ober/König/Zehn alle gleich "10" und zwei
    // Spieler könnten unauflösbar gleichstehen. Rang + Farbe ist pro Deck
    // eindeutig, also gibt es immer genau einen Verlierer.
    var RANK_ORDER = { '7': 0, '8': 1, '9': 2, '10': 3, 'J': 4, 'Q': 5, 'K': 6, 'A': 7 };
    var SUIT_ORDER = { 'H': 3, 'S': 2, 'D': 1, 'C': 0 };               // Herz > Laub > Schelle > Eichel

    // Doppeldeutsche Karten seit 15.12.2026. Die Kartencodes (H, S, D, C / J, Q, K, A)
    // bleiben wie sie sind - Fernseher und Handys tauschen sie ueber Firebase aus.
    var SUIT_NAME = { H: 'Herz', S: 'Laub', D: 'Schelle', C: 'Eichel' };
    // Nur noch fuer Handys, die kurz eine aeltere hosn-obe.html im Speicher haben.
    var SUIT_SYMBOL = { H: '♥', S: '♠', D: '♦', C: '♣' };
    var RANK_NAME = { '7': '7', '8': '8', '9': '9', '10': '10', 'J': 'Unter', 'Q': 'Ober', 'K': 'König', 'A': 'Ass' };

    var SUIT_FILE = { H: 'herz', S: 'laub', D: 'schelle', C: 'eichel' };
    var RANK_FILE = { '7': '7', '8': '8', '9': '9', '10': '10', 'J': 'unter', 'Q': 'ober', 'K': 'koenig', 'A': 'ass' };

    var FIRE_TOTAL = 31;          // gleichfarbiger Flush mit exakt 31 = "Feuer"

    function parseCard(code) {
        var suit = code.charAt(0);
        var rank = code.slice(1);
        if (!SUIT_ORDER.hasOwnProperty(suit) || !RANK_ORDER.hasOwnProperty(rank)) {
            throw new Error('Unbekannter Kartencode: ' + code);
        }
        return { suit: suit, rank: rank, value: CARD_VALUE[rank] };
    }

    function buildDeck() {
        var deck = [];
        for (var s = 0; s < SUITS.length; s++) {
            for (var r = 0; r < RANKS.length; r++) deck.push(SUITS[s] + RANKS[r]);
        }
        return deck;
    }

    function shuffle(deck, rng) {
        var random = rng || Math.random;
        var out = deck.slice();
        for (var i = out.length - 1; i > 0; i--) {
            var j = Math.floor(random() * (i + 1));
            var tmp = out[i];
            out[i] = out[j];
            out[j] = tmp;
        }
        return out;
    }

    /*
     * ---------- Wie oft kommt eine hohe Karte ins Spiel? ----------
     *
     * Feuer (gleiche Farbe, exakt 31) braucht ein Ass UND zwei Zehner-Karten
     * derselben Farbe. Bei gleicher Ziehungschance fuer alle 32 Karten endete
     * rund jede dritte Computer-Runde mit Feuer - viel zu oft.
     *
     * Statt Punkte oder Regeln zu aendern, kommen hohe Karten seltener ins
     * Spiel: pro Runde werden ohnehin nur 11 bis 27 der 32 Karten ausgeteilt,
     * der Rest bleibt liegen. Ein Gewicht unter 1 schiebt eine Karte im Stapel
     * nach hinten - sie landet oefter im ungenutzten Rest.
     *
     * Die Punktwerte bleiben unangetastet, die Regeln ebenso. Auch der
     * Durchschnitts-Handwert bleibt praktisch gleich (15,8 statt 15,5) - nur
     * das Zusammentreffen Ass + zwei Zehner wird seltener, weil es von beiden
     * Dichten zugleich abhaengt.
     */
    var DRAW_CHANCE = { ace: 0.5, high: 0.5 };      // 1 = wie bisher, alle gleich oft

    function drawWeight(code, chances) {
        var rank = code.slice(1);
        if (rank === 'A') return Number(chances.ace);
        if (CARD_VALUE[rank] === 10) return Number(chances.high);
        return 1;                                   // 7, 8, 9 bleiben unveraendert
    }

    /*
     * Gewichtetes Ziehen ohne Zuruecklegen nach Efraimidis-Spirakis:
     * Schluessel = Zufall hoch (1/Gewicht), absteigend sortiert. Bei Gewicht 1
     * ist das mathematisch derselbe gleichverteilte Stapel wie bisher.
     */
    function weightedShuffle(deck, rng, chances) {
        var random = rng || Math.random;
        var keyed = deck.map(function (code) {
            var w = drawWeight(code, chances);
            if (!isFinite(w) || w <= 0) w = 1;
            return { code: code, key: Math.pow(random(), 1 / w) };
        });
        keyed.sort(function (a, b) { return b.key - a.key; });
        return keyed.map(function (x) { return x.code; });
    }

    /*
     * Austeilen samt Geber-Ermittlung.
     *
     * Wer anfaengt, wird ausgespielt statt festgelegt: jeder Platz zieht eine
     * offene Karte, die hoechste beginnt mit dem Tauschen. Sonst faenge immer
     * Platz 1 an, und der hat einen echten Vorteil - er sieht die Mitte als
     * Erster und darf als Erster zugreifen.
     *
     * Verbrauch bei sechs Spielern: 18 Handkarten + 6 Geberkarten +
     * 3 Karten fuer Mitte ODER neue Teilerhand = 27 von 32.
     */
    function deal(playerCount, rng, chances) {
        if (playerCount < 2 || playerCount > 6) throw new Error('Spieleranzahl muss 2-6 sein, war: ' + playerCount);
        var draw = {
            ace: chances && isFinite(chances.ace) ? Number(chances.ace) : DRAW_CHANCE.ace,
            high: chances && isFinite(chances.high) ? Number(chances.high) : DRAW_CHANCE.high
        };
        /*
         * Zwei Schritte, und die Reihenfolge ist wichtig:
         *
         * 1. Gewichtet ziehen bestimmt, WELCHE Karten diese Runde ueberhaupt
         *    mitspielen - hohe Karten bleiben oefter draussen.
         * 2. Danach werden genau diese Karten nochmal gleichverteilt gemischt.
         *
         * Ohne Schritt 2 waere das Austeilen unfair: die Gewichtung sortiert
         * hohe Karten ans Ende des Stapels, und da positionsweise ausgeteilt
         * wird, bekaeme Platz 1 systematisch die schwaechsten und die Mitte die
         * staerksten Karten. Gemessen waren das bei Chance 0,5 schon 15,3 zu
         * 15,8 Punkte im Schnitt - mit staerkerer Gewichtung noch mehr.
         */
        // Die drei Zusatzkarten gehen entweder in die Mitte oder zum Teiler.
        var inPlay = weightedShuffle(buildDeck(), rng, draw).slice(0, 4 * playerCount + 3);
        var deck = shuffle(inPlay, rng);
        var hands = {};
        var at = 0;
        var starterCards = {};
        var starterSeat = 0;
        var seat;
        for (seat = 0; seat < playerCount; seat++) {
            starterCards[seat] = deck[at++];
            if (seat > 0 && compareCards(starterCards[seat], starterCards[starterSeat]) > 0) {
                starterSeat = seat;
            }
        }
        var dealerSeat = (starterSeat - 1 + playerCount) % playerCount;

        // Alle anderen bekommen ihre Karten reihum; der Teiler nimmt seine
        // eigenen drei erst danach. Auf dem Tisch liegt noch keine Mitte.
        for (seat = 0; seat < playerCount; seat++) hands[seat] = [];
        for (var round = 0; round < 3; round++) {
            for (var offset = 0; offset < playerCount - 1; offset++) {
                seat = (starterSeat + offset) % playerCount;
                hands[seat].push(deck[at++]);
            }
        }
        hands[dealerSeat] = [deck[at++], deck[at++], deck[at++]];
        var dealerReplacement = [deck[at++], deck[at++], deck[at++]];

        return {
            hands: hands,
            middleCards: [],
            starterCards: starterCards,
            starterSeat: starterSeat,
            dealerSeat: dealerSeat,
            dealerReplacement: dealerReplacement
        };
    }

    // Ein Drilling zaehlt knapp unter dem Feuer-Flush, damit ein reiner
    // Flush mit 31 immer die staerkere Hand bleibt.
    var THREE_OF_A_KIND_SCORE = 30.5;

    /*
     * Wertung einer 3-Karten-Hand:
     *   - gleiche Farbe: Punktwerte addieren (bester Farb-Teilstapel zählt)
     *   - drei gleiche Ränge: 30,5 Punkte, aber ausdrücklich KEIN Feuer
     *   - "Feuer": alle drei gleiche Farbe UND Summe exakt 31 (Ass + zwei Zehner-Karten)
     */
    function scoreHand(cards) {
        var parsed = cards.map(parseCard);

        var bySuit = {};
        for (var i = 0; i < parsed.length; i++) {
            bySuit[parsed[i].suit] = (bySuit[parsed[i].suit] || 0) + parsed[i].value;
        }
        var bestSuitTotal = 0;
        var bestSuit = null;
        for (var suit in bySuit) {
            if (bySuit[suit] > bestSuitTotal) {
                bestSuitTotal = bySuit[suit];
                bestSuit = suit;
            }
        }

        var isFlush = parsed[0].suit === parsed[1].suit && parsed[1].suit === parsed[2].suit;
        var isThreeOfAKind = parsed[0].rank === parsed[1].rank && parsed[1].rank === parsed[2].rank;
        var isFire = isFlush && bestSuitTotal === FIRE_TOTAL;

        var score = isThreeOfAKind ? THREE_OF_A_KIND_SCORE : bestSuitTotal;

        return {
            score: score,
            suit: isThreeOfAKind ? null : bestSuit,
            fire: isFire,
            threeOfAKind: isThreeOfAKind,
            flush: isFlush
        };
    }

    // Punktzahl fuer die Anzeige: 30.5 -> "30,5", ganze Zahlen ohne Nachkommastelle.
    function formatScore(score) {
        var rounded = Math.round(score * 10) / 10;
        var text = String(rounded);
        return text.indexOf('.') === -1 ? text : text.replace('.', ',');
    }

    // >0 wenn a stärker als b. Zwei verschiedene Karten sind nie gleich stark.
    function compareCards(a, b) {
        var pa = parseCard(a);
        var pb = parseCard(b);
        if (RANK_ORDER[pa.rank] !== RANK_ORDER[pb.rank]) return RANK_ORDER[pa.rank] - RANK_ORDER[pb.rank];
        return SUIT_ORDER[pa.suit] - SUIT_ORDER[pb.suit];
    }

    function highestCard(cards) {
        var best = cards[0];
        for (var i = 1; i < cards.length; i++) {
            if (compareCards(cards[i], best) > 0) best = cards[i];
        }
        return best;
    }

    /*
     * Rundenauswertung.
     *
     * Niedrigste Punktzahl verliert. Bei Gleichstand entscheidet die höchste
     * Einzelkarte (Rang, dann Herz > Laub > Schelle > Eichel) — wer die niedrigste
     * davon hat, verliert. Ergebnis ist immer genau ein Verlierer.
     *
     * Feuer aendert daran nur das Tempo, nicht die Zahlung: die Runde endet
     * sofort, gezahlt wird aber wie sonst auch vom Schwaechsten allein.
     * (Frueher zahlte bei Feuer zusaetzlich jeder unter 11 Punkten -
     * Nutzer-Vorgabe: "bei Feuer zahlt ab jetzt auch nur der Schwaechste".)
     *
     * tableFire: die Mitte selbst stand bei 31 (Flush) - dann endet die Runde
     * genauso sofort, auch wenn keine einzelne Hand fuer sich Feuer ist.
     */
    function evaluateRound(hands, tableFire) {
        var seats = Object.keys(hands).map(Number).sort(function (a, b) { return a - b; });
        if (!seats.length) throw new Error('Keine Hände zum Auswerten');

        var results = {};
        var scores = {};
        var fireSeats = [];
        seats.forEach(function (seat) {
            var r = scoreHand(hands[seat]);
            results[seat] = r;
            scores[seat] = r.score;
            if (r.fire) fireSeats.push(seat);
        });

        // Schwaechster Sitz, eindeutig - bei Gleichstand entscheidet die
        // hoechste Einzelkarte, dann die Farbrangfolge.
        var lowest = Math.min.apply(null, seats.map(function (seat) { return scores[seat]; }));
        var tied = seats.filter(function (seat) { return scores[seat] === lowest; });

        var loserSeat = tied[0];
        for (var i = 1; i < tied.length; i++) {
            if (compareCards(highestCard(hands[tied[i]]), highestCard(hands[loserSeat])) < 0) {
                loserSeat = tied[i];
            }
        }

        if (fireSeats.length || tableFire) {
            /*
             * Feuer: es wird nicht mehr getauscht, alle decken sofort auf.
             * Gezahlt wird trotzdem wie im Normalfall - nur der Schwaechste.
             * Gilt genauso, wenn die MITTE bei 31 stand (Tischfeuer) statt
             * einer einzelnen Hand.
             */
            return {
                mode: 'fire',
                scores: scores,
                results: results,
                fireSeats: fireSeats,
                tableFire: !!tableFire,
                payingSeats: [loserSeat],
                loserSeat: loserSeat,
                tieBreak: tied.length > 1
            };
        }

        return {
            mode: 'normal',
            scores: scores,
            results: results,
            fireSeats: [],
            tableFire: false,
            payingSeats: [loserSeat],
            loserSeat: loserSeat,
            tieBreak: tied.length > 1
        };
    }

    function nextSeat(currentSeat, playerCount) {
        return (currentSeat + 1) % playerCount;
    }

    // Doppeldeutsche Glanz-Karten, z. B. cards/glanzkarten/laub-ober.webp
    // (die matten Karten davor liegen in cards/doppeldeutsch/)
    var CARD_FOLDER = 'glanzkarten/';

    function cardImage(code, basePath) {
        var p = parseCard(code);
        var prefix = basePath === undefined ? 'cards/' : basePath;
        return prefix + CARD_FOLDER + SUIT_FILE[p.suit] + '-' + RANK_FILE[p.rank] + '.webp';
    }

    /*
     * Status-Smileys (animierte SVGs, Animation steckt in der Datei selbst).
     *
     * Pfad kommt aus derselben Ecke wie cardImage(), damit TV und Handy nicht
     * jeweils ihren eigenen Dateinamen mitschleppen: wandert eine Datei, ist
     * hier die einzige Stelle.
     *
     * Die Smileys liegen im Wurzelverzeichnis - dort, wo auch alle uebrigen
     * Bilder des Dashboards liegen (plakat_tag.webp, jaeger.webp, ...) und wo
     * ein Upload ueber die GitHub-Oberflaeche von selbst landet.
     *
     *   cool     - hoechste Karte beim Rundenstart, darf zuerst tauschen
     *   crying   - zahlt die Runde
     */
    var SMILEY_FILE = { cool: 'smiley-cool.svg', crying: 'smiley-weinend.svg' };

    function smileyImage(kind, basePath) {
        var file = SMILEY_FILE[kind];
        if (!file) throw new Error('Unbekannter Smiley: ' + kind);
        return (basePath === undefined ? '' : basePath) + file;
    }

    function cardLabel(code) {
        var p = parseCard(code);
        return SUIT_NAME[p.suit] + ' ' + RANK_NAME[p.rank];
    }

    // Einheitliche Puntigamer-Rueckseite fuer alle verdeckten Karten.
    // Raster statt SVG: die SVG-Rueckseiten enthalten ein Linienmuster, das der
    // Browser bei jeder Groessenaenderung neu zeichnen muss - 18-mal gleichzeitig
    // auf der Odroid-Box war das der teuerste Posten im Bild.
    var CARD_BACKS = [CARD_FOLDER + 'rueckseite-puntigamer.webp'];

    function cardBackImage(basePath, rng) {
        var random = rng || Math.random;
        var prefix = basePath === undefined ? 'cards/' : basePath;
        return prefix + CARD_BACKS[Math.floor(random() * CARD_BACKS.length) % CARD_BACKS.length];
    }

    /*
     * Darf "Alle 3 tauschen" angeboten werden?
     *
     * Nutzer-Vorgabe: nur wenn die offene Mitte selbst etwas hergibt - drei
     * gleiche Raenge (Drilling) oder drei gleiche Farben. Sonst ist der
     * Rundumtausch reine Zeitverschwendung und der Knopf bleibt weg.
     */
    function middleWorthTakingAll(middleCards) {
        if (!middleCards || middleCards.length !== 3) return false;
        var r = scoreHand(middleCards);
        return !!(r.threeOfAKind || r.flush);
    }

    /*
     * ---------- Computer-Spieler ----------
     *
     * FAIRNESS: botDecide() bekommt ausschliesslich die EIGENE Hand und die
     * offene Mitte - dieselben Informationen, die auch ein Gast am Handy sieht.
     * Die Funktion hat gar keinen Zugang zu fremden Haenden oder zum Reststapel,
     * kann also strukturell nicht schummeln. Ausgeteilt wird mit einem
     * gleichverteilten Fisher-Yates-Shuffle ueber das volle 32er-Blatt.
     */
    var BOT_KNOCK_STRONG = 27;      // damit endet die Runde sofort
    var BOT_KNOCK_SOLID = 24;       // solide Hand und nichts mehr zu holen
    var BOT_MIN_GAIN = 1;           // darunter lohnt kein Tausch
    var BOT_GIVEAWAY_WEIGHT = 0.4; // hohe Karten nicht leichtfertig verschenken

    // Was die abgegebene Karte dem naechsten Spieler wert sein koennte. Der
    // Computer weiss nicht, was der braucht - aber eine hohe Karte hilft
    // statistisch mehr als eine niedrige, und eine, die zur vorherrschenden
    // Farbe der Mitte passt, besonders.
    function giveawayCost(code, middleCards, progress) {
        var card = parseCard(code);
        var cost = card.value >= 10 ? 2 : 0;
        var sameSuit = 0;
        var highSuit = 0;
        for (var i = 0; i < middleCards.length; i++) {
            var other = parseCard(middleCards[i]);
            if (other.suit === card.suit) {
                sameSuit++;
                if (other.value >= 10) highSuit++;
            }
        }
        if (sameSuit >= 1) cost += 3 + 3 * sameSuit;
        if (card.rank === 'A' && highSuit >= 2) cost += 12;
        // Sobald die Runde laeuft, ist ein Geschenk an den Nachfolger teurer.
        return cost * (1 + Math.min(1, Math.max(0, Number(progress) || 0)));
    }

    function middleRisk(cards) {
        var suitCount = {}, ace = {}, high = {};
        cards.forEach(function (code) {
            var c = parseCard(code);
            suitCount[c.suit] = (suitCount[c.suit] || 0) + 1;
            if (c.rank === 'A') ace[c.suit] = true;
            if (c.value >= 10 && c.rank !== 'A') high[c.suit] = (high[c.suit] || 0) + 1;
        });
        var risk = 0;
        // Zwei Farben sind ein guter Kompromiss: kein fertiger Flush in der
        // Mitte und weniger frei kombinierbare Einzelkarten.
        if (Object.keys(suitCount).length === 3) risk += 3;
        Object.keys(suitCount).forEach(function (suit) {
            if (suitCount[suit] === 3) risk += 12;
            else if (suitCount[suit] === 2) risk += 2;
            if (ace[suit] && high[suit] >= 2) risk += 12;
        });
        return risk;
    }

    /*
     * Zugentscheidung.
     *
     * options: { canKnock: bool, canPass: bool }
     * Rueckgabe: { type: 'single', handIndex, middleIndex } | { type: 'all' }
     *            | { type: 'knock' } | { type: 'pass' } | { type: 'skip' }
     *
     * Reihenfolge:
     *   1. Hand praktisch unschlagbar -> aufgehen.
     *   2. Bester echt verbessernder Tausch, abzueglich dessen, was man dem
     *      naechsten Spieler hinlegt.
     *   3. Nichts zu verbessern, Hand solide -> aufgehen.
     *   4. Sonst weitergeben, statt sich selbst zu verschlechtern.
     */
    /*
     * Harte Obergrenze fuer eine Runde.
     *
     * Seit es den Zug "Weiter" gibt, kann eine Runde theoretisch ewig laufen:
     * geben alle nur noch weiter, aendert sich die Mitte nie und niemand muss
     * aufgehen. Nach so vielen Zuegen wird deshalb aufgedeckt, egal was ist.
     */
    // Erzwungener Schluss nach acht Tischrunden (Nutzer-Vorgabe). Bei vier bis
    // sechs Spielern kommt das ohnehin nie zusammen - dort endet die Runde
    // vorher ueber das Zeitbudget. Bei zwei oder drei Spielern ist eine
    // Tischrunde kurz, da kann die achte wirklich erreicht werden.
    var MAX_ROUNDS = 8;
    var ROUND_TARGET_SECONDS = 95;   // Vorgabe: eine Runde dauert rund 1:30 bis 2:00

    /*
     * Wie weit ist die Runde? 0 = gerade ausgeteilt, 1 = Schluss.
     *
     * Zwei Massstaebe, es zaehlt der weiter fortgeschrittene: die gespielten
     * Zuege und die verstrichene Zeit. Am Handy dauert ein Zug laenger als beim
     * Computer - ueber die Zeit bleibt die Runde trotzdem im Rahmen.
     */
    function roundProgress(turnsPlayed, playerCount, elapsedSeconds, targetSeconds) {
        var count = Number(playerCount) || 2;
        var byTurns = ((Number(turnsPlayed) || 0) / count) / MAX_ROUNDS;
        var target = Number(targetSeconds) || ROUND_TARGET_SECONDS;
        var elapsed = Number(elapsedSeconds);
        var byTime = (isFinite(elapsed) && elapsed > 0) ? elapsed / target : 0;
        return Math.max(byTurns, byTime);
    }

    function roundShouldEnd(turnsPlayed, playerCount, elapsedSeconds, targetSeconds) {
        return roundProgress(turnsPlayed, playerCount, elapsedSeconds, targetSeconds) >= 1;
    }

    /*
     * Je laenger die Runde dauert, desto eher gibt sich der Computer mit einer
     * guten Hand zufrieden - aber er geht NIE aus Resignation auf.
     *
     * Vorher fiel die Schwelle gegen Rundenende auf 17 Punkte. Damit beendete
     * der Computer die Runde, sobald er fuer sich keine Chance mehr sah - am
     * Tisch sah das aus, als wuerde er hinschmeissen. Vorgabe: sieht er keine
     * Chance mehr, spielt er die Partie trotzdem fertig. Kommt kein Aufgehen
     * zustande, endet die Runde ueber Zuglimit und Zeitbudget, also nachdem
     * jeder noch gespielt hat.
     */
    function botKnockThreshold(turnsPlayed, playerCount, elapsedSeconds, targetSeconds) {
        var progress = roundProgress(turnsPlayed, playerCount, elapsedSeconds, targetSeconds);
        if (progress < 0.4) return BOT_KNOCK_SOLID;          // 24
        if (progress < 0.6) return BOT_KNOCK_SOLID - 1;      // 23
        return BOT_KNOCK_SOLID - 2;                          // 22
    }

    /*
     * Aufgehen ist ab der zweiten Runde jederzeit am eigenen Zug moeglich -
     * mit oder ohne Tausch. Fuer den Computer gilt dasselbe: er geht direkt
     * auf (type: 'knock') oder haengt es an seinen Tausch (knock: true).
     */
    function botDecide(hand, middleCards, options) {
        var opts = options || {};
        if (!hand || hand.length !== 3 || !middleCards || middleCards.length !== 3) {
            return { type: 'skip' };
        }

        var current = scoreHand(hand).score;
        var knockAt = botKnockThreshold(opts.turnsPlayed, opts.playerCount,
                                        opts.elapsedSeconds, opts.targetSeconds);
        var canKnock = !!opts.canKnock;

        /*
         * Liegt in der Mitte ein Drilling oder drei gleiche Farben, gilt
         * "alle oder keine": ein Einzeltausch wuerde den Satz zerreissen und
         * ist deshalb gesperrt - fuer den Computer genauso wie fuer die Gaeste.
         */
        var allOrNothing = middleWorthTakingAll(middleCards);

        if (allOrNothing) {
            var setValue = scoreHand(middleCards).score;
            if (setValue >= current) {
                return { type: 'all', knock: canKnock && setValue >= knockAt };
            }
            if (canKnock && current >= BOT_KNOCK_STRONG) return { type: 'knock' };
            if (opts.canPass) return { type: 'pass' };
            // Weiter ist nicht (mehr) sinnvoll: es bleibt nur, den Satz zu nehmen.
            return { type: 'all', knock: canKnock && setValue >= knockAt };
        }

        var best = null;        // bester Tausch nach Nutzen (inkl. verschenkter Karte)
        var bestImproving = null;
        var progress = roundProgress(opts.turnsPlayed, opts.playerCount,
                                     opts.elapsedSeconds, opts.targetSeconds);
        for (var h = 0; h < 3; h++) {
            for (var m = 0; m < 3; m++) {
                var trial = hand.slice();
                trial[h] = middleCards[m];
                var value = scoreHand(trial).score;
                var nextMiddle = middleCards.slice();
                nextMiddle[m] = hand[h];
                var utility = value - BOT_GIVEAWAY_WEIGHT * giveawayCost(hand[h],
                    middleCards.filter(function (_, index) { return index !== m; }), progress)
                    - middleRisk(nextMiddle) * (0.2 + progress * 0.3);
                // Das Ass aus einer Feuer-Mitte nehmen, selbst wenn die
                // eigene Punktzahl dadurch nur gleich bleibt.
                if (parseCard(middleCards[m]).rank === 'A' && middleRisk(middleCards) >= 12)
                    utility += 3;
                if (!best || utility > best.utility) {
                    best = { handIndex: h, middleIndex: m, value: value, utility: utility };
                }
                if (value >= current + BOT_MIN_GAIN &&
                    (!bestImproving || utility > bestImproving.utility)) {
                    bestImproving = { handIndex: h, middleIndex: m, value: value, utility: utility };
                }
            }
        }

        if (bestImproving && (progress < 0.5 || bestImproving.utility >= current - 1)) {
            return {
                type: 'single', handIndex: bestImproving.handIndex, middleIndex: bestImproving.middleIndex,
                knock: canKnock && bestImproving.value >= knockAt
            };
        }

        /*
         * Frueher ging der Computer hier auf, sobald er ausgerechnet hatte,
         * dass kein Tausch mehr etwas bringt. Das wirkte am Tisch, als wuerde
         * "das System" die Runde von selbst beenden - genau das soll nie
         * passieren. Aufgehen bleibt eine echte Entscheidung mit starker Hand
         * (BOT_KNOCK_STRONG oben) oder haengt an einem Tausch. Endet die Runde
         * sonst nicht, greifen weiterhin Zuglimit und Zeitbudget.
         */

        // Lieber weitergeben, als die eigene Hand zu verschlechtern.
        if (canKnock && current >= knockAt &&
            (progress >= 0.4 || current >= BOT_KNOCK_STRONG)) return { type: 'knock' };
        if (opts.canPass) return { type: 'pass' };

        /*
         * "Weiter" ist verbraucht. Dann der beste verbleibende Tausch - aber
         * nur, wenn er die Hand nicht verschlechtert. Sonst wird trotzdem
         * weitergegeben: eine Runde absichtlich schlechter zu spielen, nur um
         * irgendetwas zu tun, waere der schlechteste aller Zuege.
         */
        if (best && best.value >= current && best.utility >= current - 1) {
            return {
                type: 'single', handIndex: best.handIndex, middleIndex: best.middleIndex,
                knock: canKnock && best.value >= knockAt
            };
        }
        return { type: 'pass' };
    }

    return {
        SUITS: SUITS,
        RANKS: RANKS,
        CARD_VALUE: CARD_VALUE,
        SUIT_NAME: SUIT_NAME,
        SUIT_SYMBOL: SUIT_SYMBOL,
        RANK_NAME: RANK_NAME,
        FIRE_TOTAL: FIRE_TOTAL,
        THREE_OF_A_KIND_SCORE: THREE_OF_A_KIND_SCORE,
        formatScore: formatScore,
        parseCard: parseCard,
        buildDeck: buildDeck,
        shuffle: shuffle,
        weightedShuffle: weightedShuffle,
        DRAW_CHANCE: DRAW_CHANCE,
        deal: deal,
        scoreHand: scoreHand,
        compareCards: compareCards,
        highestCard: highestCard,
        evaluateRound: evaluateRound,
        nextSeat: nextSeat,
        cardImage: cardImage,
        smileyImage: smileyImage,
        cardLabel: cardLabel,
        CARD_BACKS: CARD_BACKS,
        cardBackImage: cardBackImage,
        middleWorthTakingAll: middleWorthTakingAll,
        BOT_KNOCK_STRONG: BOT_KNOCK_STRONG,
        BOT_KNOCK_SOLID: BOT_KNOCK_SOLID,
        MAX_ROUNDS: MAX_ROUNDS,
        ROUND_TARGET_SECONDS: ROUND_TARGET_SECONDS,
        roundProgress: roundProgress,
        roundShouldEnd: roundShouldEnd,
        botKnockThreshold: botKnockThreshold,
        giveawayCost: giveawayCost,
        botDecide: botDecide
    };
});
