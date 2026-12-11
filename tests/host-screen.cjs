const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const noop = () => {};
const sandbox = {
    window: {}, document: { addEventListener: noop, getElementById: () => ({ textContent: '' }) },
    console, Math, Date, performance, Map, Set
};
vm.createContext(sandbox);
for (const file of ['communityGames.js', 'multiplayerEngine.js', 'multiplayerGames.js', 'multiplayerGames2.js', 'multiplayerGames3.js', 'chessGame.js']) {
    vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox, { filename: file });
}
const source = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
vm.runInContext(source.slice(source.indexOf('    class AppOrchestrator'), source.indexOf('    window.NexusApp ='))
    + '\nwindow.TestApp = AppOrchestrator;', sandbox);
const A = sandbox.window.StudBudArcade, P = A.Session.prototype;
const roster = () => new Map(['a', 'b'].map(id => [id, { id, nickname: id, score: 7 }]));
for (const mode of ['river', 'frenzy', 'fishing']) {
    const game = new A.games[mode]({ seed: 42 });
    const row = { s: 1234, g: mode === 'river' ? 1234 : 2 };
    assert.equal(P.valueText.call({ game }, row), '1,234 lbs', `${mode}: player and spectator standings display haul weight, not fish count`);
    assert.equal(P.metric.call({ game }, row), 1234, `${mode}: changing units preserves the winning metric`);
}
assert.equal(P.valueText.call({ game: {} }, { s: 12 }), '12 pts', 'other score-based games keep their points unit');
function spectator() {
    const s = Object.assign(Object.create(P), {
        spectator: true, isHost: true, user: { id: 'host' }, code: 'ABCDEF', mode: 'skyline',
        room: { host_id: 'host', state: { host_spectator: true } },
        roster: roster(), remotes: new Map(), readyPlayers: new Set(),
        score: 0, goal: 0, answered: 0, correct: 0, outbox: [], keys: new Set(), justPressed: new Set(),
        spectatorAuto: true, spectatorClock: 0, t: 10, countdown: 0, startedAt: 1000,
        game: { cam: { x: 0, y: 0 }, me: { x: 0, y: 0 }, net: () => ({ ex: {} }) },
        toast: noop, send: noop, sfx: noop, gameNow: () => Date.now()
    });
    return s;
}
(async () => {
    {
        const make = (id, mode, ids = ['a', 'b', 'c', 'd']) => {
            const s = Object.assign(Object.create(P), {
                user: { id }, mode, seed: 42, reward: 20, score: 0, goal: 0, answered: 0, correct: 0,
                room: { host_id: 'a', state: {} }, isHost: id === 'a', spectator: false,
                roster: new Map(ids.map(player => [player, { id: player, nickname: player, score: 0 }])),
                remotes: new Map(), outbox: [], t: 0, cardsReady: true, toast: noop, sfx: noop,
                ask: (callback, note, manual, options) => {
                    s.callback = answer => {
                        if (answer !== null) options.onAnswer(answer);
                        callback(answer);
                    };
                }
            });
            s.game = new A.games[mode](s);
            return s;
        };
        const sprint = make('a', 'classic');
        sprint.game.update();
        sprint.callback(false);
        assert.equal(sprint.score, 0, 'incorrect answers award no points');
        sprint.t = 1; sprint.game.update(); sprint.callback(null);
        assert.equal(sprint.score, 0, 'skipped answers award no points');
        sprint.t = 2; sprint.game.update(); sprint.callback(true);
        assert.equal(sprint.score, 20, 'correct answers award fixed points');
        for (let i = 0; i < 4; i++) sprint.game.reward();
        assert.equal(sprint.score, 120, 'every fifth correct answer in a streak earns double');

        const attacker = make('a', 'rush'), victim = make('b', 'rush');
        attacker.remotes.set('b', { id: 'b' });
        victim.score = 100;
        const button = { focus: noop };
        const options = { appendChild: noop, querySelector: () => button };
        const panel = { innerHTML: '', classList: { add: noop, remove: noop }, querySelector: selector => selector === '.mpg-reward-options' ? options : selector === 'p' ? {} : button };
        const box = { classList: { add: noop, remove: noop }, querySelector: () => panel };
        attacker.overlay = { querySelector: selector => selector === '.mpg-question' ? box : panel };
        sandbox.document.createElement = () => ({ dataset: {} });
        {
            attacker.game.reward();
            assert.equal(attacker.score, 20);
            attacker.game.offerReward();
            attacker.game.choices = ['steal'];
            attacker.game.chooseReward(0);
            attacker.game.chooseTarget('b');
            attacker.game.chooseTarget('b');
            assert.equal(attacker.game.pending.size, 1, 'a raid can only be sent once');
            attacker.game.closeReward();
            attacker.game.update();
            const request = attacker.outbox[0];
            victim.game.onEvent(request, { id: 'a' });
            victim.game.onEvent(request, { id: 'a' });
            assert.equal(victim.score, 75, 'duplicate steals deduct only once');
            attacker.game.onEvent(victim.outbox[0], { id: 'b' });
            attacker.game.onEvent(victim.outbox[1], { id: 'b' });
            assert.equal(attacker.score, 45, 'duplicate confirmations credit only once');
            attacker.game.offerReward();
            attacker.game.choices = ['steal'];
            attacker.game.chooseReward(0);
            attacker.game.chooseTarget('b');
            attacker.game.closeReward();
            attacker.t = 20; attacker.game.update();
            assert.equal(attacker.game.pending.size, 0, 'unconfirmed requests expire without credit');
        }
        const lab = make('a', 'quizlab');
        lab.overlay = attacker.overlay;
        lab.game.reward();
        assert.equal(lab.score, 0, 'Signal Surge requires a decision after a correct answer');
        lab.game.offerReward(); lab.game.chooseReward(0);
        assert.equal(lab.game.signalLevel, 2, 'amplify upgrades the signal');
        lab.game.chooseReward(1);
        assert.equal(lab.score, 0, 'one answer cannot buy multiple actions');
        lab.game.closeReward();
        lab.game.offerReward(); lab.game.chooseReward(1);
        assert.equal(lab.score, 40, 'decode earns base data times the signal level');
        lab.game.closeReward();
        const random = sandbox.Math.random;
        try {
            sandbox.Math.random = () => 0;
            lab.game.offerReward(); lab.game.chooseReward(2);
            assert.equal(lab.score, 200, 'a successful overload earns four times the decode value');
            lab.game.closeReward();
            sandbox.Math.random = () => .9;
            lab.game.offerReward(); lab.game.chooseReward(2);
            assert.equal(lab.score, 200, 'failed overload preserves earned data');
            assert.equal(lab.game.signalLevel, 1, 'failed overload resets the signal');
            lab.game.closeReward();
        } finally { sandbox.Math.random = random; }
        const race = make('a', 'quizrace');
        race.room.goal_type = 'points'; race.room.point_limit = 2;
        race.game.update(); race.callback(true);
        assert.equal(race.score, 1, 'a correct answer advances the car once');
        race.t = 1; race.game.update(); race.callback(false);
        assert.equal(race.score, 0, 'a wrong answer resets race progress');
        race.t = 2; race.game.update(); race.callback(true);
        race.t = 3; race.game.update(); race.callback(true);
        assert.equal(race.score, 2);
        race.game.update();
        assert.equal(race.game.finished, true, 'the first driver at the configured target finishes the race');
        assert.equal(P.valueText.call({ game: race.game }, { s: 2 }), '2 correct');
        const timedRace = make('a', 'quizrace');
        timedRace.room.goal_type = 'time'; timedRace.score = 1001; timedRace.game.update();
        assert.notEqual(timedRace.game.finished, true, 'timed races do not end at a fixed distance');

        const host = make('a', 'survival'), player = make('b', 'survival');
        assert.deepEqual({ ...host.game.teams }, { ...player.game.teams }, 'all clients shuffle the same starting roster');
        assert.equal(Object.values(host.game.teams).filter(team => team === 0).length, 2, 'teams start balanced');
        host.game.onState(player.game.net().ex, { id: 'b' });
        const snapshot = host.game.net().ex;
        player.game.teams = {};
        player.game.onState(snapshot, { id: 'a' });
        assert.deepEqual({ ...player.game.teams }, { ...host.game.teams }, 'host restores assignments after reconnect');
        const remaining = ['a', 'b', 'c'];
        const returningHost = make('a', 'survival', remaining);
        returningHost.game.onState(player.game.net().ex, { id: 'b' });
        assert.deepEqual({ ...returningHost.game.teams }, { ...host.game.teams },
            'a returning host recovers the original teams from a connected player');
        const blue = Object.keys(host.game.teams).filter(id => host.game.teams[id] === 0);
        host.score = blue.includes('a') ? 200 : 0;
        host.correct = blue.includes('a') ? 10 : 0;
        for (const id of blue.filter(id => id !== 'a')) host.remotes.set(id, { score: 200, correct: 10 });
        const rows = host.standings();
        assert.equal(host.game.resultTitle(rows), 'Blue team wins!', 'winner is based on combined team score');
        assert.equal(host.game.isWinner(rows, blue[0]), true, 'every member of the winning team wins');
        host.reward = 100;
        host.game.updateSpectator();
        assert.equal(host.game.finished, true, 'spectating host ends at 20 correct answers regardless of reward setting');
        host.roster.delete(blue[0]);
        assert.equal(host.game.teams[blue[1]], 0, 'departures do not reshuffle remaining players');
    }
    {
        const api = sandbox.window.StudBudCommunityGames, gameClient = api.gameClient;
        api.gameClient = async () => ({ rpc: async () => ({ error: { message: 'Connection lost' } }) });
        await assert.rejects(api.reportScore('ABCDEF', 12, 2, 1), /Could not save your score.*Connection lost/,
            'score RPC failures must not look like a successful save');
        api.gameClient = gameClient;
    }
    {
        const app = Object.create(sandbox.window.TestApp.prototype);
        const room = { room_code: 'ABCDEF', host_id: 'a', status: 'waiting', mode: 'survival',
            state: { players: ['a', 'b', 'c', 'd'].map(id => ({ id })) } };
        app.hostedGameRoom = room;
        app.gameUser = () => ({ id: 'a' });
        app.renderHostedGameRoom = noop;
        const teams = app.hostedTeamAssignments(room);
        const game = new A.games.survival({ mode: 'survival', seed: A.util.hashStr('ABCDEF:survival'),
            user: { id: 'a' }, roster: new Map(room.state.players.map(player => [player.id, player])),
            room, isHost: true });
        assert.deepEqual({ ...teams }, { ...game.teams }, 'lobby assignments match the automatic race assignments');
        room.state.team_assignments = { a: 1, b: 0 };
        const filled = app.hostedTeamAssignments(room);
        assert.equal(filled.a, 1); assert.equal(filled.b, 0);
        assert.equal(Object.values(filled).filter(team => team === 0).length, 2, 'new players fill the smaller team');
        const api = sandbox.window.StudBudCommunityGames, saved = api.setGameTeams;
        api.setGameTeams = async (code, selected) => ({ ...room, state: { ...room.state, team_assignments: selected } });
        try {
            await app.saveHostedTeams(filled);
            assert.deepEqual({ ...app.hostedGameRoom.state.team_assignments }, { ...filled }, 'manual teams persist in the room');
            api.setGameTeams = async () => { throw new Error('RPC missing'); };
            await assert.rejects(app.saveHostedTeams(teams), /RPC missing/, 'team save failures are surfaced');
            assert.deepEqual({ ...app.hostedGameRoom.state.team_assignments }, { ...filled }, 'failed changes do not replace saved teams');
        } finally { api.setGameTeams = saved; }
        const assigned = new A.games.survival({ mode: 'survival', seed: 1, user: { id: 'a' },
            roster: new Map(room.state.players.map(player => [player.id, player])),
            room: app.hostedGameRoom, isHost: true });
        assert.deepEqual({ ...assigned.teams }, { ...filled }, 'saved manual assignments override random teams');
    }
    {
        const app = Object.create(sandbox.window.TestApp.prototype);
        const api = sandbox.window.StudBudCommunityGames, previousGet = api.getRoom;
        const oldDocument = sandbox.document, oldCloud = sandbox.window.StudBudCloud, oldConsole = sandbox.console;
        const nodes = new Map(), node = key => {
            if (!nodes.has(key)) nodes.set(key, { textContent: '', classList: { add: noop, remove: noop } });
            return nodes.get(key);
        };
        sandbox.document = { getElementById: node, querySelector: node };
        sandbox.window.StudBudCloud = { user: { id: 'b' } };
        sandbox.console = { ...console, error: noop };
        app.hostedGameRoom = { room_code: 'ABCDEF' };
        app.destroyArcadeSession = () => { app.destroyedGame = true; };
        api.getRoom = async () => { throw new Error('You are not in this game'); };
        try {
            await app.refreshHostedGame();
            assert.equal(app.destroyedGame, true, 'removed players exit the active game');
            assert.equal(app.hostedGameRoom, null);
            assert.match(node('hosted-game-message').textContent, /removed by the host/);
        } finally {
            api.getRoom = previousGet; sandbox.document = oldDocument;
            sandbox.window.StudBudCloud = oldCloud; sandbox.console = oldConsole;
        }
        const notices = [], logs = [], savedConsole = sandbox.console;
        sandbox.console = { ...console, error: (...args) => logs.push(args) };
        try {
            let attempts = 0;
            const s = Object.assign(Object.create(P), {
                code: 'ABCDEF', score: 12, answered: 2, correct: 1, t: 0, countdown: 0,
                lastReport: { score: -1, answered: -1, at: 0 }, game: {},
                toast: message => notices.push(message),
                api: { reportScore: async () => { if (++attempts < 3) throw new Error('Connection lost'); return true; } }
            });
            assert.equal(await s.reportScore(false), false);
            assert.equal(s.lastReport.score, -1, 'a failed request does not mark its score as saved');
            assert.equal(await s.reportScore(false), false);
            assert.equal(attempts, 2, 'unchanged scores retry after a network failure');
            assert.equal(notices.length, 1, 'a connection outage does not flood the screen with notices');
            assert.equal(await s.reportScore(false), true);
            assert.equal(s.lastReport.score, 12);
            await s.reportScore(false);
            assert.equal(attempts, 3, 'confirmed unchanged scores do not upload again');
            assert.equal(logs.length, 2, 'each failed upload is logged');

            const uploads = [];
            let release;
            s.score = 20;
            s.api.reportScore = async (code, score) => {
                uploads.push(score);
                if (score === 20) await new Promise(resolve => { release = resolve; });
                return true;
            };
            const first = s.reportScore(false);
            await Promise.resolve();
            s.score = 30;
            const final = s.reportScore(true);
            assert.deepEqual(uploads, [20], 'score requests cannot reach the server out of order');
            release();
            await Promise.all([first, final]);
            assert.deepEqual(uploads, [20, 30], 'a final flush sends changes made during an in-flight save');
            assert.equal(s.lastReport.score, 30);
            assert.equal(s.reportRequest, null, 'finished uploads release the in-flight request');
            const timeout = sandbox.setTimeout;
            let finalize, finishCalls = 0, releaseFinal;
            sandbox.setTimeout = callback => { finalize = callback; };
            const host = Object.assign(Object.create(P), {
                isHost: true, user: { id: 'host' }, game: {},
                standings: () => [], send: noop, finish: noop, toast: noop,
                reportScore: () => new Promise(resolve => { releaseFinal = resolve; }),
                finishRoom: async () => { finishCalls++; }
            });
            try {
                host.hostEnd();
                const pending = finalize();
                assert.equal(finishCalls, 0, 'match finalization waits for the final score request');
                releaseFinal(true);
                await pending;
                assert.equal(finishCalls, 1);
                host.ending = false;
                host.reportScore = async () => false;
                host.hostEnd();
                await finalize();
                assert.equal(finishCalls, 1, 'a failed final upload cannot finalize an outdated score');
            } finally { sandbox.setTimeout = timeout; }
        } finally { sandbox.console = savedConsole; }
    }
    {
        const s = spectator();
        const room = { host_id: 'host', state: { host_spectator: true, players: [
            { id: 'host', nickname: 'Host', score: 999 }, { id: 'a', nickname: 'Alice', score: 7 }
        ] } };
        s.remotes.set('host', {});
        s.updateRoster(room);
        assert.equal(s.roster.has('host'), false, 'spectator host cannot leak into a stale roster or leaderboard');
        assert.equal(s.remotes.has('host'), false, 'spectator host cannot remain a combat target');
        assert.equal(s.standings().length, 1);
        s.addScore(100); s.setGoal(100);
        assert.equal(s.score, 0); assert.equal(s.goal, 0);
        let reported = false;
        s.api = { reportScore: () => { reported = true; } };
        await s.reportScore(true);
        assert.equal(reported, false, 'host does not report score/answers or earn rewards');
        assert.equal(s.ask(noop), false, 'host cannot open resource questions');
        s.keys.add('KeyD'); s.justPressed.add('KeyQ');
        assert.equal(s.axis().x, 0); assert.equal(s.down('KeyD'), false); assert.equal(s.pressed('KeyQ'), false);
    }
    {
        const s = spectator(), sent = [];
        s.game.net = () => ({ x: 99, y: 55, ex: { td: { serial: 8 } } });
        s.outbox = [{ k: 'damage', to: 'a' }, { k: 'td-error', to: 'a' }];
        s.send = packet => sent.push(packet);
        s.sendState();
        assert.equal(sent[0].spectator, true);
        assert.equal(sent[0].x, undefined, 'authority packets are not physical player packets');
        assert.equal(sent[0].s, undefined, 'authority broadcasts have no host score');
        assert.equal(sent[0].ex.td.serial, 8, 'nonplaying Defense host still broadcasts battle state');
        assert.equal(sent[0].ev.length, 1, 'authority errors propagate but player combat events do not');
        const guest = spectator();
        guest.isHost = false; guest.spectator = false; guest.user = { id: 'a' };
        let authority = 0, receivedError = 0;
        guest.game.onState = (ex, from) => { authority++; assert.equal(from.id, 'host'); assert.equal(ex.td.serial, 8); };
        guest.game.onEvent = () => receivedError++;
        guest.receive(sent[0]);
        assert.equal(authority, 1); assert.equal(receivedError, 1);
        assert.equal(guest.remotes.has('host'), false, 'clients process host authority without spawning an avatar');
        guest.receive({ ...sent[0], id: 'outsider' });
        assert.equal(authority, 1, 'unrostered nonhosts cannot send authority state');
    }
    {
        const s = spectator();
        s.remotes.set('a', { x: 100, y: 200 });
        s.remotes.set('b', { x: 300, y: 400 });
        s.updateSpectator(.1);
        assert.equal(s.spectatorId, 'a'); assert.ok(s.game.cam.x > 0);
        s.updateSpectator(8);
        assert.equal(s.spectatorId, 'b', 'automatic rotation advances every eight seconds');
        s.spectatorAuto = false;
        s.updateSpectator(20); assert.equal(s.spectatorId, 'b', 'manual mode does not rotate');
        s.nextSpectator(); assert.equal(s.spectatorId, 'a');
        s.roster.delete('a'); s.updateSpectator(.1);
        assert.equal(s.spectatorId, 'b', 'departed watched players fall back to a remaining seat');
        s.roster.clear(); s.updateSpectator(.1); assert.equal(s.spectatorId, null);
        s.connected = true; s.cardsReady = true; s.startedAt = Date.now() - 60000;
        s.matchStartAt = s.startedAt; s.startReadyAcknowledged = true; s.api = { serverNow: Date.now };
        assert.equal(s.syncStart(), true); assert.equal(s.countdown, 0, 'reconnecting host does not restart the countdown');
    }
    {
        const s = spectator();
        s.game.race = true; s.game.scoreGoal = false;
        s.room.goal_type = 'points'; s.deadline = Infinity;
        s.remotes = new Map(['a', 'b'].map(id => [id, { done: true, goal: 100 }]));
        let ended = 0; s.hostEnd = () => ended++;
        s.checkEnd();
        assert.equal(ended, 1, 'all actual finishers end a race without waiting for the spectator host');
        s.remotes.get('b').done = false; s.firstDone = 0; ended = 0; s.checkEnd();
        assert.equal(ended, 0, 'unfinished participants are still respected');
        const guest = spectator(); guest.isHost = false; guest.finish = () => assert.fail('guest ended room');
        P.hostEnd.call(guest);
    }
    {
        const s = spectator();
        s.mode = 'shooter'; s.game.scoreGoal = false;
        s.room.goal_type = 'points'; s.room.point_limit = 5; s.deadline = Infinity;
        s.remotes = new Map([['a', { score: 100, goal: 4 }], ['b', { score: 100, goal: 2 }]]);
        let ended = 0; s.hostEnd = () => ended++;
        s.checkEnd();
        assert.equal(ended, 0, 'score alone does not end a kill-target match');
        s.remotes.get('a').goal = 5; s.checkEnd();
        assert.equal(ended, 1, 'a hosted match ends at the kill target');
        s.practice = true; s.testing = false; s.finish = () => ended++;
        s.checkEnd();
        assert.equal(ended, 2, 'a solo match also ends at the kill target');
    }
    {
        let saved = 0;
        const s = spectator();
        s.mode = 'defense'; s.seed = 42; s.local = { id: 'host', color: '#fff' }; s.mouse = {};
        s.room.state.defense_teams = { a: 0, b: 1 }; s.rewardAmount = () => 20;
        s.api = { saveDefenseState: async () => { saved++; } };
        s.game = new A.games.defense(s);
        const g = s.game;
        const afterKick = new A.games.defense(s);
        afterKick.serial = 10;
        afterKick.troops = [{ owner: 'a' }, { owner: 'b' }];
        afterKick.onRoom({ state: { defense: { serial: 1 }, defense_teams: { a: 0 } } });
        assert.deepEqual(afterKick.troops.map(troop => troop.owner), ['a'], 'removed player towers disappear even if the room snapshot is older');
        assert.equal(Object.hasOwn(afterKick.wallets, 'b'), false, 'removed players no longer have a defense wallet');
        assert.equal(g.authority, true);
        assert.equal(Object.hasOwn(g.teams, 'host'), false, 'no phantom team slot for nonplaying host');
        assert.equal(Object.hasOwn(g.wallets, 'host'), false, 'no phantom personal wallet');
        assert.equal(g.troopLimitFor('a'), 40, 'host does not reduce another player tower allowance');
        const snapshot = g.snapshot();
        g.applySnapshot(snapshot);
        assert.equal(g.receivedSerial, snapshot.serial, 'spectator host can restore persisted battle without a team');
        const timer = g.waveTimer;
        g.updateSpectator(1);
        assert.ok(g.waveTimer < timer, 'spectator host continues authoritative waves');
        g.updateSpectator(4); await g.persistPromise;
        assert.equal(saved, 1, 'spectator host persists battle state');
        assert.equal(s.score, 0, 'simulation does not grant host a team score');
        const cash = g.cashFor('a');
        g.command({ k: 'td-order', action: 'answer', seq: 1 }, 'host');
        assert.equal(g.cashFor('a'), cash, 'host cannot issue player orders without a team');
    }
    {
        const api = sandbox.window.StudBudCommunityGames, calls = [], original = api.gameClient;
        api.gameClient = async () => ({ rpc: async (name, args) => { calls.push([name, args]); return { data: { ok: true } }; } });
        assert.equal((await api.setHostMode('ABCDEF', true)).ok, true);
        assert.equal(calls[0][0], 'studbud_set_host_mode'); assert.equal(calls[0][1].p_spectator, true);
        assert.equal((await api.setGameTeams('ABCDEF', { a: 0, b: 1 })).ok, true);
        assert.equal(calls[1][0], 'studbud_set_game_teams');
        assert.deepEqual({ ...calls[1][1].p_teams }, { a: 0, b: 1 });
        api.gameClient = async () => ({ rpc: async () => ({ error: { message: 'function missing' } }) });
        await assert.rejects(() => api.setHostMode('ABCDEF', true), /database setup SQL/);
        await assert.rejects(() => api.setGameTeams('ABCDEF', {}), /latest Supabase setup/);
        api.gameClient = original;
    }
    {
        const app = Object.create(sandbox.window.TestApp.prototype);
        const room = { room_code: 'ABCDEF', host_id: 'host', state: {} };
        app.hostedGameRoom = room; app.gameUser = () => ({ id: 'host' });
        let destroyed = 0, rendered = 0, errors = 0;
        app.arcadeSession = { paused: false, reportScore: async () => {}, game: { persist: noop },
            toast: () => errors++ };
        app.destroyArcadeSession = () => { destroyed++; app.arcadeSession.destroyed = true; };
        app.renderHostedGameRoom = () => rendered++;
        app.arcadeSession.reportScore = async () => false;
        sandbox.window.StudBudCommunityGames.setHostMode = async () => assert.fail('an unsaved score must block role changes');
        await app.toggleHostedHostMode();
        assert.equal(destroyed, 0); assert.equal(app.arcadeSession.paused, false);
        assert.equal(errors, 1, 'unsynced scores keep the playing role and show a retry message');
        app.arcadeSession.reportScore = async () => true;
        sandbox.window.StudBudCommunityGames.setHostMode = async () => { throw new Error('Seats full'); };
        await app.toggleHostedHostMode();
        assert.equal(app.arcadeSession.paused, false); assert.equal(destroyed, 0);
        assert.equal(app.hostedGameRoom, room, 'RPC failure leaves playing identity and room intact');
        assert.equal(errors, 2); assert.equal(app.hostRoleBusy, false);
        sandbox.window.StudBudCommunityGames.setHostMode = async () => ({ ...room, state: { host_spectator: true } });
        await app.toggleHostedHostMode();
        assert.equal(destroyed, 1); assert.equal(rendered, 1);
        assert.equal(app.hostedGameRoom.state.host_spectator, true);
        app.gameUser = () => ({ id: 'guest' });
        await app.toggleHostedHostMode(); assert.equal(destroyed, 1, 'only the room host gets role controls');
    }
    {
        const ctx = new Proxy({
            createLinearGradient: () => ({ addColorStop: noop }),
            createRadialGradient: () => ({ addColorStop: noop }),
            measureText: () => ({ width: 80 })
        }, { get: (target, key) => target[key] || noop });
        sandbox.document.createElement = () => ({ getContext: () => ctx });
        const buildChess = A.games.chess.prototype.buildBoard;
        A.games.chess.prototype.buildBoard = noop;
        try {
            for (const [mode, Game] of Object.entries(A.games)) {
                const s = spectator();
                Object.assign(s, {
                    mode, seed: 42, local: { id: 'host', color: '#60a5fa', cos: {} },
                    mouse: { x: 0, y: 0, active: false }, scale: 1, vw: 1366, vh: 768,
                    graphics: { low: true }, canvas: { style: {} },
                    overlay: { classList: { contains: () => false }, querySelector: () => ({ style: {} }) },
                    placeHud: () => { ctx.save(); return { x: 0, y: 0, scale: 1 }; },
                    rewardAmount: () => 20, api: {}, cards: []
                });
                s.game = new Game(s);
                if (mode === 'chess') {
                    let saved = 0;
                    sandbox.window.FlashcardTools = { answerKey: value => String(value).toLowerCase() };
                    s.cards = [{ front: 'One plus one', back: '2' }];
                    s.api.saveChessState = async () => { saved++; };
                    s.game.handleRequest({ kind: 'move', from: 52, to: 36, revision: 0, seq: 1 }, 'a');
                    await s.game.persistPromise;
                    assert.equal(s.game.state.board[36], 'P', 'spectator host processes participant chess moves');
                    assert.equal(saved, 1, 'spectator host persists the authoritative chess board');
                    assert.equal(s.game.side, -1, 'authority does not occupy either chess seat');
                }
                s.remotes.set('a', { id: 'a', name: 'Alice', x: 200, y: 200, tx: 200, ty: 200, cos: {}, color: '#fff', ex: {} });
                s.updateSpectator(.1);
                if (['crypto', 'frenzy', 'fishing'].includes(mode)) s.drawSpectatorSummary(ctx, 1366, 768);
                else if (mode !== 'chess') s.game.draw(ctx, 1366, 768);
                assert.equal(s.roster.has('host'), false, `${mode}: host remains outside participant roster after rendering`);
                assert.equal(s.score, 0, `${mode}: watching never awards a host score`);
            }
        } finally { A.games.chess.prototype.buildBoard = buildChess; }
    }
    {
        const sql = fs.readFileSync(path.join(root, 'supabase-setup.sql'), 'utf8');
        const rpc = sql.slice(sql.indexOf('create or replace function public.studbud_set_host_mode'), sql.indexOf('drop function if exists public.studbud_submit_game_answer'));
        assert.match(rpc, /host_id is distinct from auth\.uid\(\)/);
        assert.match(rpc, /where player ->> 'id' <> auth\.uid\(\)::text/);
        assert.match(rpc, /defense_teams.*auth\.uid\(\)::text/);
        assert.match(rpc, /v_room\.mode = 'chess' and v_room\.status <> 'waiting'/);
        assert.match(rpc, /player seats are full/);
        assert.match(rpc, /revoke all on function public\.studbud_set_host_mode\(text, boolean\) from public, anon/);
        const rewards = sql.slice(sql.indexOf('create or replace function public.studbud_pay_game_rewards'), sql.indexOf('create or replace function public.studbud_game_make_question'));
        assert.match(rewards, /for v_player in[\s\S]*?jsonb_array_elements\(v_room\.state -> 'players'\)/,
            'rewards enumerate participating players, not saved host_player');
        assert.doesNotMatch(rewards, /host_player/);
        assert.match(sql, /'host_spectator', coalesce\(\(v_room\.state ->> 'host_spectator'\)/,
            'starting room preserves persisted host role');
        assert.match(sql, /Only participating players can answer/);
        const teams = sql.slice(sql.indexOf('create or replace function public.studbud_set_game_teams'), sql.indexOf('create or replace function public.studbud_ready_game_room'));
        assert.match(teams, /host_id is distinct from auth\.uid\(\)/);
        assert.match(teams, /status <> 'waiting'/);
        assert.match(teams, /jsonb_each\(p_teams\)/);
        assert.match(teams, /jsonb_array_elements\(v_room\.state -> 'players'\)/);
        assert.match(sql, /'team_assignments', v_room\.state -> 'team_assignments'/);
        const kick = sql.slice(sql.indexOf('create or replace function public.studbud_kick_game_player'), sql.indexOf('create or replace function public.studbud_leave_game_room'));
        assert.match(kick, /mode = 'chess' and status = 'playing' then 'finished'/);
        assert.match(kick, /defense_teams.*- p_player_id::text/);
        assert.match(kick, /unit ->> 'owner' <> p_player_id::text/);
        assert.match(sql, /v_room\.host_id = v_user_id and coalesce\(\(v_room\.state ->> 'host_spectator'\)[\s\S]*?return public\.studbud_game_room_view\(v_room\)/,
            'same-account reconnect restores host view rather than adding a duplicate player');
        assert.match(source, /step\.goal === 'assignment'[\s\S]*?menu\.open = true[\s\S]*?this\.tutorialSel = step\.sel/);
    }
    console.log('Host role authority, score/reward/target filtering, camera rotation, race completion, Defense simulation/persistence, reconnect, RPC failure and SQL contracts passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
