const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class Element {
    constructor() { this.children = []; this.dataset = {}; this.textContent = ''; this.attributes = {}; this.style = {}; this.classList = { toggle() {}, add() {}, remove() {} }; }
    set innerHTML(value) {
        this.html = value;
        if (value.includes('data-square=')) this.squares = [...value.matchAll(/data-square="(\d+)"/g)].map(match => {
            const square = new Element(); square.dataset.square = match[1]; return square;
        });
    }
    get innerHTML() { return this.html || ''; }
    querySelector(selector) { return this.nodes?.[selector] || (this.nodes ||= {}, this.nodes[selector] = new Element()); }
    querySelectorAll() { return this.squares || []; }
    setAttribute(key, value) { this.attributes[key] = value; }
    appendChild(node) { this.children.push(node); }
    addEventListener() {}
    closest() { return this.dataset.square === undefined ? null : this; }
    contains(node) { return (this.squares || []).includes(node); }
    remove() { this.removed = true; }
}
const saved = [];
const sandbox = {
    console, Date, Math, Map, Set, performance,
    document: { getElementById: () => null, addEventListener() {}, createElement: () => new Element() },
    window: {}
};
vm.createContext(sandbox);
for (const file of ['flashcardEngine.js', 'multiplayerEngine.js', 'chessGame.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), sandbox, { filename: file });
}
const A = sandbox.window.StudBudArcade, rules = A.ChessRules;
const board = rules.initial();
assert.equal(board.length, 64);
assert.equal(rules.material(board, 0), 39);
assert.equal(rules.material(board, 1), 39);
assert.ok(rules.legal(board, 52, 36, 0), 'white pawn initial double move');
assert.ok(rules.legal(board, 12, 28, 1), 'black pawn initial double move');
assert.ok(!rules.legal(board, 52, 28, 0), 'pawn cannot move three squares');
assert.ok(!rules.legal(board, 12, 28, 0), 'cannot move the opponent piece');
assert.ok(!rules.legal(board, 56, 40, 0), 'rook cannot jump a pawn');
assert.ok(rules.legal(board, 57, 42, 0), 'knight can jump pieces');
assert.ok(!rules.legal(board, 57, 47, 0), 'knight cannot wrap around edges');
assert.ok(!rules.legal(board, 60, 62, 0), 'castling excluded from the real-time variant');
assert.ok(!rules.legal(board, -1, 0, 0));
assert.ok(!rules.legal(board, 0, 64, 1));
const sparse = (...pieces) => {
    const cells = Array(64).fill('.');
    for (const [at, piece] of pieces) cells[at] = piece;
    return cells.join('');
};
assert.ok(rules.legal(sparse([35, 'B']), 35, 8, 0));
assert.ok(!rules.legal(sparse([35, 'B'], [26, 'p']), 35, 8, 0), 'bishop paths block');
assert.ok(rules.legal(sparse([35, 'Q']), 35, 3, 0));
assert.ok(rules.legal(sparse([35, 'R']), 35, 39, 0));
assert.ok(!rules.legal(sparse([35, 'R']), 35, 28, 0));
assert.ok(rules.legal(sparse([35, 'K']), 35, 26, 0));
assert.ok(!rules.legal(sparse([35, 'K']), 35, 17, 0));
assert.ok(rules.legal(sparse([28, 'P'], [19, 'p']), 28, 19, 0), 'pawn diagonal capture');
assert.ok(!rules.legal(sparse([28, 'P']), 28, 19, 0), 'pawn cannot capture empty squares');
assert.ok(!rules.legal(sparse([28, 'P'], [20, 'p']), 28, 20, 0), 'pawn cannot capture forward');
assert.ok(!rules.legal(sparse([12, 'R'], [4, 'k'], [0, 'p']), 12, 4, 0), 'a pawn protects its king from capture');
assert.ok(!rules.legal(sparse([12, 'R'], [4, 'k'], [0, 'q']), 12, 4, 0), 'every opposing nonking piece must be removed');
assert.ok(!rules.legal(sparse([12, 'R'], [4, 'k']), 12, 4, 0), 'kings are never captured; checkmate is the win condition');
const rights = { castling: [true, true, true, true], enPassant: -1 };
const castleBoard = sparse([60, 'K'], [56, 'R'], [63, 'R'], [4, 'k'], [0, 'r'], [7, 'r']);
assert.ok(rules.legal(castleBoard, 60, 62, 0, rights));
assert.ok(rules.legal(castleBoard, 60, 58, 0, rights));
assert.ok(rules.legal(castleBoard, 4, 6, 1, rights));
const castle = rules.move(castleBoard, 60, 62, 0, rights);
assert.equal(castle.board[61], 'R');
assert.equal(castle.board[63], '.');
assert.deepEqual([...castle.castling], [false, false, true, true]);
assert.ok(!rules.legal(sparse([60, 'K'], [63, 'R'], [4, 'k'], [5, 'r']), 60, 62, 0, rights), 'cannot castle through an attacked square');
assert.ok(!rules.legal(castleBoard, 60, 62, 0, { ...rights, castling: [false, false, true, true] }), 'returned king/rook cannot regain castling rights');
const rookMove = rules.move(castleBoard, 63, 55, 0, rights);
assert.equal(rookMove.castling[0], false);
const epBoard = sparse([60, 'K'], [4, 'k'], [28, 'P'], [27, 'p']);
const ep = rules.move(epBoard, 28, 19, 0, { ...rights, enPassant: 27 });
assert.equal(ep.captured, 'p');
assert.equal(ep.board[27], '.');
assert.equal(ep.board[19], 'P');
assert.equal(ep.enPassant, -1);
assert.ok(!rules.legal(epBoard, 28, 19, 0, rights), 'en passant expires after another board move');
assert.ok(!rules.legal(sparse([31, 'K'], [28, 'P'], [27, 'p'], [24, 'r'], [4, 'k']), 28, 19, 0, { ...rights, enPassant: 27 }), 'en passant cannot expose your king');
const checked = sparse([60, 'K'], [4, 'k'], [12, 'R'], [48, 'P']);
assert.ok(rules.inCheck(checked, 1));
assert.ok(!rules.legal(checked, 48, 40, 0), 'attacker must wait while the opponent escapes check');
assert.ok(rules.legal(checked, 4, 5, 1));
assert.ok(!rules.legal(checked, 4, 20, 1), 'checked king cannot move down the attacked file');
assert.equal(rules.move(sparse([8, 'P']), 8, 0, 0).board[0], 'Q', 'white promotion');
assert.equal(rules.move(sparse([55, 'p']), 55, 63, 1).board[63], 'q', 'black promotion');

function make(userId, practice = false, chess, clockSeconds = 0) {
    const session = {
        mode: 'chess', preview: false, practice, isHost: userId === 'host', user: { id: userId },
        room: { host_id: 'host', time_limit_seconds: clockSeconds, state: { chess } }, startedAt: 200000, code: 'ABCDEF', score: 0,
        roster: new Map([['host', {}], ['guest', {}]]), remotes: new Map([['host', {}], ['guest', {}]]),
        overlay: new Element(), cards: [{ front: '1 + 1', back: '2' }, { front: '1 + 2', back: '3' }],
        questionHistory: [], countdown: 0, over: false, paused: false,
        setGoal(value) { this.goal = value; }, pressed: () => false, sendState() {}, toast(message) { this.message = message; },
        api: { saveChessState: async (code, state) => saved.push(state) },
        ask(callback, note, manual, options) {
            this.answer = callback; this.askOptions = options;
            this.question = { duel: options?.duel };
            this.lastCardIndex = options?.cardIndex;
            return true;
        },
        closeQuestion() { this.question = null; }
    };
    session.game = new A.games.chess(session);
    return session;
}
let now = 100000;
const host = make('host'), guest = make('guest');
host.api.serverNow = guest.api.serverNow = () => now;
const transmit = (from, to) => to.game.onState(JSON.parse(JSON.stringify(from.game.net().ex)), { id: from.user.id });
host.game.request({ kind: 'move', from: 52, to: 36, revision: 0 });
assert.equal(host.game.state.board[36], 'P', 'ordinary moves do not require a question');
guest.game.selectSquare(12); guest.game.selectSquare(28);
transmit(guest, host); transmit(host, guest);
assert.match(guest.message, /board changed/, 'simultaneous stale moves are rejected');
guest.game.selectSquare(12); guest.game.selectSquare(28);
transmit(guest, host); transmit(host, guest);
assert.equal(host.game.state.board, guest.game.state.board);
const old = { ...JSON.parse(JSON.stringify(host.game.state)), serial: 0, board };
guest.game.onState({ chess: old }, { id: 'host' });
assert.equal(guest.game.state.revision, 2, 'old snapshots cannot roll back moves');

host.game.state.board = sparse([60, 'K'], [4, 'k'], [24, 'R'], [16, 'p']);
host.game.request({ kind: 'move', from: 24, to: 16, revision: 2 });
const battle = host.game.state.battle;
assert.ok(battle, 'a capture starts a battle without changing the board');
assert.equal(host.game.state.board[24], 'R');
assert.deepEqual([...battle.delays], [0, 4000], 'a rook gets a four-second head start over a pawn');
transmit(host, guest);
assert.equal(guest.game.state.battle.id, battle.id);
const restored = make('host', false, JSON.parse(JSON.stringify(host.game.state)));
assert.equal(restored.game.state.battle.id, battle.id, 'capture battles persist across reconnects');
const cardIndex = host.game.battleCard(battle, 0);
const answer = { kind: 'battle-answer', battle: battle.id, attempt: 0, cardIndex, answer: host.cards[cardIndex].back };
host.game.request(answer);
assert.ok(host.message.includes('not entered'), 'early answers are rejected by the host');
now = battle.startAt;
host.game.request({ ...answer, answer: 'wrong' });
assert.equal(battle.attempts[0], 1, 'wrong answers advance to another question');
const nextCard = host.game.battleCard(battle, 0);
host.game.request({ ...answer, attempt: 1, cardIndex: nextCard, answer: host.cards[nextCard].back });
assert.equal(host.game.state.board[16], 'R', 'attacker wins with the first correct answer');
assert.equal(host.goal, 1);
assert.equal(host.game.state.battle, null);
transmit(host, guest);
assert.equal(guest.game.state.board, host.game.state.board);

for (const [attacker, defender, from, to, expected] of [
    ['B', 'n', 26, 17, [0, 0]],
    ['N', 'p', 26, 16, [0, 2000]],
    ['P', 'q', 25, 16, [8000, 0]]
]) {
    const match = make('host', true);
    match.game.state.board = sparse([60, 'K'], [4, 'k'], [from, attacker], [to, defender]);
    match.game.request({ kind: 'move', from, to, revision: 0 });
    assert.deepEqual([...match.game.state.battle.delays], expected, `${attacker} versus ${defender} uses material-point seconds`);
    assert.ok(A.ChessRules.validState(match.game.state), 'the resulting delay is valid for synchronization');
}

const raceHost = make('host'), raceGuest = make('guest');
raceHost.api.serverNow = raceGuest.api.serverNow = () => now;
raceHost.game.state.board = sparse([60, 'K'], [4, 'k'], [24, 'R'], [16, 'p']);
raceHost.game.request({ kind: 'move', from: 24, to: 16, revision: 0 });
transmit(raceHost, raceGuest);
const liveBattle = raceHost.game.state.battle;
now = liveBattle.startAt;
raceHost.game.openBattleQuestion(); raceGuest.game.openBattleQuestion();
assert.ok(raceHost.question, 'the stronger piece starts the duel first');
assert.equal(raceGuest.question, undefined, 'the weaker piece waits for its handicap');
now += liveBattle.delays[1];
raceGuest.game.openBattleQuestion();
assert.equal(raceGuest.askOptions.cardIndex, raceHost.askOptions.cardIndex, 'both players receive the same question');
assert.equal(raceGuest.askOptions.seed, raceHost.askOptions.seed, 'both players receive matching answer choices');
raceGuest.questionHistory.push({ chosen: raceGuest.cards[raceGuest.lastCardIndex].back });
raceGuest.askOptions.onAnswer(true);
assert.ok(raceGuest.game.pending, 'the guest sends an answer to the host');
transmit(raceGuest, raceHost); transmit(raceHost, raceGuest);
assert.equal(raceHost.game.state.board[24], '.', 'the first confirmed correct answer wins the battle');
assert.equal(raceHost.question, null, 'the host question closes when the battle is resolved');
assert.equal(raceGuest.question, null, 'the guest question closes when the battle is resolved');
assert.equal(raceGuest.game.pending, null, 'the host acknowledges the winning answer');

const defend = make('host', true);
defend.game.now = () => now;
defend.game.state.board = sparse([60, 'K'], [4, 'k'], [24, 'R'], [16, 'p']);
defend.game.request({ kind: 'move', from: 24, to: 16, revision: 0 });
const defenseBattle = defend.game.state.battle;
now = defenseBattle.startAt + defenseBattle.delays[1];
const defenseCard = defend.game.battleCard(defenseBattle, 1);
defend.game.handleRequest({ kind: 'battle-answer', battle: defenseBattle.id, attempt: 0, cardIndex: defenseCard,
    answer: defend.cards[defenseCard].back, seq: 1 }, 'guest');
assert.equal(defend.game.state.board[24], '.', 'defender victory removes the attacker');
assert.equal(defend.game.state.board[16], 'p', 'defender keeps its piece');
assert.equal(defend.game.state.capturePoints[1], 5);

const king = make('host', true);
king.game.now = () => now;
king.game.state.board = sparse([60, 'K'], [4, 'k'], [51, 'p']);
king.game.request({ kind: 'move', from: 60, to: 51, revision: 0 });
const kingBattle = king.game.state.battle;
now = kingBattle.startAt + kingBattle.delays[1];
const kingCard = king.game.battleCard(kingBattle, 1);
king.game.handleRequest({ kind: 'battle-answer', battle: kingBattle.id, attempt: 0, cardIndex: kingCard,
    answer: king.cards[kingCard].back, seq: 1 }, 'guest');
assert.equal(king.game.state.board[60], 'K', 'a king that loses a battle remains on its original square');
assert.equal(king.game.state.board[51], 'p');

const dragged = make('host', true), dragGame = dragged.game;
const dragEvent = { target: dragGame.squares.find(square => square.dataset.square === '52'), button: 0, pointerId: 7, clientX: 100, clientY: 100, preventDefault() {} };
dragGame.startDrag(dragEvent);
dragGame.moveDrag({ ...dragEvent, clientY: 180 });
sandbox.document.elementFromPoint = () => dragGame.squares.find(square => square.dataset.square === '36');
dragGame.endDrag({ ...dragEvent, clientY: 180 });
assert.equal(dragGame.state.board[36], 'P', 'dragging submits the same validated move as tapping');
assert.equal(dragGame.ghost, null);
const solo = make('host', true);
solo.game.update(6);
assert.equal(solo.game.state.revision, 1, 'solo opponent can play a legal move');
now = 200000;
const timed = make('host', false, undefined, 300), timedGuest = make('guest', false, undefined, 300);
timed.api.serverNow = timedGuest.api.serverNow = () => now;
assert.deepEqual([...timed.game.state.clock.remaining], [300000, 300000], 'the configured clock initializes for each player');
assert.equal(timed.game.state.clock.at, now, 'the clock starts with the shared match start');
now += 5000;
timed.game.request({ kind: 'move', from: 52, to: 36, revision: 0 });
assert.deepEqual([...timed.game.state.clock.remaining], [295000, 300000], 'only the active clock runs');
assert.equal(timed.game.state.clock.turn, 1, 'a move passes the clock to the opponent');
transmit(timed, timedGuest);
assert.equal(timedGuest.game.state.clock.remaining[0], 295000, 'clock state is synchronized');
const resumedTimed = make('host', false, JSON.parse(JSON.stringify(timed.game.state)), 300);
assert.equal(resumedTimed.game.state.clock.remaining[0], 295000, 'reconnection restores the saved clocks');
timed.game.request({ kind: 'move', from: 51, to: 35, revision: 1 });
assert.match(timed.message, /invalid/, 'a player cannot move out of turn with a clock');
timed.game.state.board = sparse([60, 'K'], [4, 'k'], [24, 'R'], [16, 'p']);
timed.game.state.clock.turn = 0;
timed.game.state.clock.at = now;
now += 3000;
timed.game.request({ kind: 'move', from: 24, to: 16, revision: 1 });
const timedBattle = timed.game.state.battle;
const pausedClock = [...timed.game.clockValues()];
now = timedBattle.startAt + 20000;
assert.deepEqual([...timed.game.clockValues()], pausedClock, 'both clocks pause throughout a capture question');
const timedCard = timed.game.battleCard(timedBattle, 0);
timed.game.request({ kind: 'battle-answer', battle: timedBattle.id, attempt: 0, cardIndex: timedCard, answer: timed.cards[timedCard].back });
assert.equal(timed.game.state.clock.turn, 1, 'the defending side moves after the battle');
now += 4000;
assert.deepEqual([...timed.game.clockValues()], [292000, 296000], 'the next clock resumes only after the battle');
timed.game.state.clock.remaining[1] = 100;
timed.game.state.clock.at = now;
now += 101;
timed.game.update(0.1);
assert.equal(timed.game.state.winner, 0, 'running out of time awards the match to the opponent');
assert.equal(timed.game.state.endReason, 'time');
assert.ok(rules.validState(timed.game.state), 'clock state can be restored');
assert.equal(saved.length > 0, true, 'host snapshots are persisted');
assert.ok(saved.every(rules.validState), 'all persisted snapshots have the expected shape');
assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'chessGame.js'), 'utf8'), /How to win &amp; special moves|Checkmate wins: threaten/, 'chess help explains only the question-powered difference, not basic chess');
assert.equal(rules.validState({ ...saved[0], board: saved[0].board.replace('K', '.') }), false, 'live states cannot lose a king');
assert.equal(rules.validState({ ...saved[0], board: saved[0].board.replace('Q', 'K') }), false, 'live states cannot duplicate a king');
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase-setup.sql'), 'utf8');
assert.match(sql, /v_room.mode = 'chess' and jsonb_array_length\(v_players\) >= 2/);
assert.match(sql, /v_room.host_id is distinct from auth.uid\(\) or v_room.mode <> 'chess'/);
assert.match(sql, /v_serial <= coalesce/);
assert.match(sql, /value::integer > 8000/, 'the database accepts the full queen-versus-pawn handicap');
assert.match(sql, /'public_deck_id', v_room.state -> 'public_deck_id'/);
assert.match(sql, /'source_deck_id', v_room.state -> 'source_deck_id'/);
assert.match(sql, /v_goal_type := 'points'; v_reward := 1/);
assert.match(sql, /set expires_at = 'infinity'::timestamptz/);
assert.match(sql, /status = case when mode = 'chess' and status = 'playing' and jsonb_array_length\(v_players\) < jsonb_array_length\(v_room.state -> 'players'\) then 'finished'/);
assert.ok((sql.match(/expires_at = case when mode = 'chess'/g) || []).length >= 3, 'king-capture, host-leave and guest-leave endings restore cleanup expiry');
const engineSource = fs.readFileSync(path.join(__dirname, '..', 'multiplayerEngine.js'), 'utf8');
assert.match(engineSource, /this.deadline = \['chess', 'defense'\]\.includes\(this.mode\) \? Infinity/);
assert.match(engineSource, /if \(this.mode === 'chess'\) this.reward = 1/);
console.log('Chess special moves, free moves, capture battles, piece advantages, authority, reconnects, safe kings, drag and solo opponents passed.');
