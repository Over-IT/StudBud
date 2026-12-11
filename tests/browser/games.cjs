const assert = require('node:assert/strict');
const questionGameNames = {
    classic: 'Brain Blitz',
    survival: 'Brainstorm Battle',
    quizrace: 'Brainwave Speedway',
    rush: 'Vault Raiders',
    quizlab: 'Signal Surge'
};

async function runGameLayoutChecks(page) {
    const { width, height } = page.viewportSize(), diagnostic = `${width}x${height}`;
    await page.locator('#sidebar [data-target="multiplayer-view"]').click();
    await page.locator('#multiplayer-view.active').waitFor();
    for (const screen of ['host', 'join', 'solo']) {
        await page.locator(`[data-multiplayer-tab="${screen}"]`).click();
        const layout = await page.evaluate(() => {
            const title = document.getElementById('active-view-title');
            const titleBox = title.getBoundingClientRect();
            const visible = element => element.getClientRects().length > 0;
            const measure = element => {
                const box = element.getBoundingClientRect(), style = getComputedStyle(element);
                return { text: element.textContent.trim(), width: box.width, height: box.height,
                    contentWidth: box.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 2,
                    font: style.font };
            };
            const workspace = document.getElementById('workspace-tabs');
            const tabs = [...workspace.querySelectorAll('button')].filter(visible);
            const context = document.createElement('canvas').getContext('2d');
            const cramped = [...tabs, ...document.querySelectorAll('.multiplayer-tab')].filter(visible)
                .map(measure).filter(item => {
                    context.font = item.font;
                    return item.text.split(/\s+/).some(word => context.measureText(word).width > item.contentWidth + 1);
                }).map(item => item.text);
            const lastTab = tabs.at(-1).getBoundingClientRect(), workspaceBox = workspace.getBoundingClientRect();
            return { titleWidth: titleBox.width, cramped,
                unusedTabSpace: workspaceBox.right - lastTab.right,
                cards: [...document.querySelectorAll('.multiplayer-mode')].filter(visible).map(measure),
                overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 };
        });
        assert.equal(layout.overflow, false, `${diagnostic}/${screen}: Games never scrolls horizontally`);
        assert.deepEqual(layout.cramped, [], `${diagnostic}/${screen}: navigation labels never split inside a word`);
        if (width <= 600) {
            assert.ok(layout.titleWidth >= 180, `${diagnostic}/${screen}: heading has room beside or above the wallet`);
            assert.ok(layout.unusedTabSpace < 16, `${diagnostic}/${screen}: hidden guest tabs do not leave empty columns`);
        }
        for (const card of layout.cards) {
            assert.ok(card.width >= 160, `${diagnostic}/${screen}: ${card.text} has readable card width`);
        }
    }
    await page.locator('[data-multiplayer-tab="host"]').click();
    if (width === 1366 || width === 320) {
        await setGameDeck(page);
        await page.evaluate(() => {
            const app = window.NexusApp, cloud = window.StudBudCloud, api = window.StudBudCommunityGames;
            window.__challengeTest = { user: cloud.user, offline: cloud.offlineMode, create: api.createRoom,
                open: app.openHostedGame, navigate: app.Router.navigate };
            cloud.user = { id: 'browser-sender', user_metadata: { username: 'Sender' } };
            cloud.offlineMode = false;
            api.createRoom = async (...args) => { window.__challengeTest.args = args; return { room_code: 'TEST' }; };
            app.openHostedGame = room => { window.__challengeTest.room = room; };
            app.Router.navigate = route => { window.__challengeTest.route = route; };
            app.openFriendChallenge('browser-bud', 'Test Bud');
        });
        try {
            const dialog = page.locator('#friend-challenge-dialog');
            await dialog.waitFor({ state: 'visible' });
            await dialog.locator('[name="mode"]').selectOption('chess');
            assert.equal(await dialog.locator('[name="timeLimit"]').isVisible(), false);
            assert.equal(await dialog.locator('[name="chessClock"]').isVisible(), true);
            assert.equal(await dialog.locator('[name="questionReward"]').isVisible(), false);
            await dialog.locator('[name="mode"]').selectOption('quizrace');
            await dialog.locator('[name="goalType"]').selectOption('points');
            await dialog.locator('[name="pointLimit"]').fill('7');
            assert.equal(await dialog.locator('[name="timeLimit"]').isVisible(), false);
            assert.equal(await dialog.locator('[name="questionReward"]').isVisible(), false);
            await dialog.locator('[type="submit"]').click();
            await page.waitForFunction(() => window.__challengeTest.room);
            const sent = await page.evaluate(() => ({ args: window.__challengeTest.args, route: window.__challengeTest.route }));
            assert.equal(sent.args[3], 'quizrace');
            assert.equal(sent.args[4].goal_type, 'points');
            assert.equal(sent.args[4].point_limit, 7);
            assert.equal(sent.args[4].allow_late_join, false);
            assert.equal(sent.args[5], 'browser-bud');
            assert.equal(sent.route, 'multiplayer');
        } finally {
            await page.evaluate(() => {
                const app = window.NexusApp, cloud = window.StudBudCloud, api = window.StudBudCommunityGames;
                const saved = window.__challengeTest;
                document.getElementById('friend-challenge-dialog')?.remove();
                cloud.user = saved.user; cloud.offlineMode = saved.offline; api.createRoom = saved.create;
                app.openHostedGame = saved.open; app.Router.navigate = saved.navigate;
                delete window.__challengeTest;
            });
        }
    }
    const savedTouch = await page.evaluate(() => window.NexusApp.AppState.get('settings').gameTouchControls);
    try {
        await setGameDeck(page);
        await startPractice(page, 'river', 0);
        assert.equal(await page.locator('.mpg-score > span').textContent(), 'Haul (lbs)');
        await page.locator('.mpg-audio-settings > summary[aria-label="Settings"]').click();
        const touch = page.getByRole('checkbox', { name: 'Touchscreen controls', exact: true });
        await touch.check();
        for (const enabled of [false, true]) {
            await touch.setChecked(enabled);
            assert.equal(await page.locator('.mpg-overlay').evaluate(el => el.classList.contains('has-touch')), enabled,
                `${diagnostic}: in-game toggle applies immediately`);
            assert.equal(await page.evaluate(() => window.NexusApp.AppState.get('settings').gameTouchControls), enabled ? 'on' : 'off',
                'in-game changes save the shared touch preference');
        }
        await page.evaluate(() => window.NexusApp.closePractice());
        await startPractice(page, 'river', 0);
        await page.locator('.mpg-audio-settings > summary[aria-label="Settings"]').click();
        assert.equal(await touch.isChecked(), true, 'the next game restores the saved touch preference');
        await page.evaluate(() => {
            const s = window.NexusApp.practiceSession;
            s.keys.add('KeyD');
            s.justPressed.add('Space');
            s.mouse.down = true;
        });
        await touch.uncheck();
        assert.equal(await page.evaluate(() => {
            const s = window.NexusApp.practiceSession;
            return s.keys.size === 0 && s.justPressed.size === 0 && !s.mouse.down;
        }), true, 'hiding controls releases held movement and actions');
        await page.locator('.mpg-audio-settings > summary[aria-label="Settings"]').click();
        await page.locator('.mpg-leave').click();
        await page.locator('.mpg-results').waitFor({ state: 'visible' });
        assert.match(await page.locator('.mpg-results [aria-label="Final standings"] b').first().innerText(), /\d[\d,]* lbs$/);
        await page.locator('.mpg-exit').click();
    } finally {
        await page.evaluate(savedTouch => {
            const app = window.NexusApp;
            app.closePractice();
            app.AppState.set('settings', { ...app.AppState.get('settings'), gameTouchControls: savedTouch });
        }, savedTouch);
    }
    assert.deepEqual(await page.locator('.multiplayer-mode-picker [data-mode]').evaluateAll(buttons => buttons.map(button => button.dataset.mode)),
        ['classic', 'survival', 'quizrace', 'rush', 'quizlab', 'chess', 'skyline', 'river', 'market', 'miner', 'duel', 'shooter', 'defense']);
    if (width === 1366) {
        for (const [mode, name] of Object.entries(questionGameNames)) {
            const button = page.locator(`.multiplayer-mode[data-mode="${mode}"]`);
            assert.equal(await button.locator('strong').innerText(), name);
            await button.click();
            assert.equal(await page.locator('#multiplayer-preview-title').innerText(), name);
        }
    }
    if (width === 1366 || width === 320) {
        await page.locator('.multiplayer-mode[data-mode="shooter"]').click();
        await page.locator('#host-game-goal').selectOption('points');
        assert.equal(await page.locator('#host-game-points').isVisible(), true);
        assert.match(await page.locator('#host-game-points-label').innerText(), /Kills to win/);
        assert.equal(await page.locator('#host-game-time').isVisible(), false);
        await page.locator('.multiplayer-mode[data-mode="chess"]').click();
        assert.equal(await page.locator('#host-chess-clock').isVisible(), true);
        assert.equal(await page.locator('#host-game-goal').isVisible(), false);
        for (const mode of ['rush', 'quizlab']) {
            await startPractice(page, mode, 0);
            const quiz = page.locator('.mpg-question');
            await quiz.waitFor({ state: 'visible' });
            const answer = await page.evaluate(() => {
                const q = window.NexusApp.practiceSession.question;
                return q.options.findIndex(option => option === q.card.back);
            });
            await quiz.locator(`[data-q="${answer}"]`).click();
            await quiz.locator('.mpg-reward-panel').waitFor({ state: 'visible' });
            assert.equal(await quiz.locator('[data-quiz-choice]').count(), 3);
            await quiz.locator('[data-quiz-choice="0"]').click();
            await quiz.locator('[data-quiz-choice="-1"]').click();
            await page.waitForFunction(() => window.NexusApp.practiceSession.question !== null);
            await quiz.locator('.mpg-q-leave').click();
            await page.locator('.mpg-exit').click();
        }
        await startPractice(page, 'quizrace', 1);
        const race = page.locator('.mpg-question');
        await race.waitFor({ state: 'visible' });
        assert.equal(await race.locator('.mpg-q-track').isVisible(), true);
        const raceAnswer = await page.evaluate(() => {
            const q = window.NexusApp.practiceSession.question;
            return q.options.findIndex(option => option === q.card.back);
        });
        await race.locator(`[data-q="${raceAnswer}"]`).click();
        await page.waitForFunction(() => window.NexusApp.practiceSession.score > 0);
        await page.waitForFunction(() => window.NexusApp.practiceSession.question && !window.NexusApp.practiceSession.question.locked);
        await race.locator('.mpg-q-exit').click();
        await race.waitFor({ state: 'hidden' });
        await page.waitForTimeout(800);
        assert.equal(await race.isVisible(), false, 'exiting questions does not immediately reopen them');
        await page.locator('.mpg-q-resume').click();
        await race.waitFor({ state: 'visible' });
        await race.locator('.mpg-q-leave').click();
        await page.locator('.mpg-exit').click();
        await startPractice(page, 'shooter', 0);
        await page.evaluate(() => {
            const s = window.NexusApp.practiceSession;
            s.game.kills = 3; s.game.deaths = 2; s.setGoal(3);
        });
        await page.locator('.mpg-leave').click();
        assert.match(await page.locator('.mpg-results [aria-label="Final standings"] b').first().innerText(), /3 kills.*K\/D 1\.50.*2 deaths/);
        await page.locator('.mpg-exit').click();
        await startPractice(page, 'chess', 1);
        await page.evaluate(() => {
            const game = window.NexusApp.practiceSession.game, cells = Array(64).fill('.');
            cells[60] = 'K'; cells[4] = 'k'; cells[24] = 'R'; cells[16] = 'p';
            game.state.board = cells.join('');
            game.request({ kind: 'move', from: 24, to: 16, revision: game.state.revision });
        });
        const battle = page.locator('.mpg-question');
        await battle.waitFor({ state: 'visible' });
        assert.match(await battle.locator('.mpg-q-duel').innerText(), /DUEL/);
        const battleAnswer = await page.evaluate(() => {
            const q = window.NexusApp.practiceSession.question;
            return q.options.findIndex(option => option === q.card.back);
        });
        await battle.locator(`[data-q="${battleAnswer}"]`).click();
        await page.waitForFunction(() => window.NexusApp.practiceSession.game.state.board[16] === 'R');
        await page.locator('.mpg-leave').click();
        await page.locator('.mpg-exit').click();
    }
    await startPractice(page, 'survival', 3);
    const question = page.locator('.mpg-question');
    await question.waitFor({ state: 'visible' });
    assert.match(await question.locator('.mpg-q-team').textContent(), /team:.*Blue \d+\/20.*Red \d+\/20/);
    assert.equal(await question.locator('.mpg-q-leave').isVisible(), true);
    const wrong = await page.evaluate(() => {
        const q = window.NexusApp.practiceSession.question;
        return q.options.findIndex(option => option !== q.card.back);
    });
    await question.locator(`[data-q="${wrong}"]`).click();
    await page.waitForFunction(() => window.NexusApp.practiceSession?.answered === 1);
    assert.equal(await page.evaluate(() => window.NexusApp.practiceSession.score), 0);
    await page.waitForFunction(() => !window.NexusApp.practiceSession.question);
    await question.waitFor({ state: 'visible' });
    await question.locator('.mpg-q-skip').click();
    await question.waitFor({ state: 'visible' });
    const correct = await page.evaluate(() => {
        const q = window.NexusApp.practiceSession.question;
        return q.options.findIndex(option => option === q.card.back);
    });
    await question.locator(`[data-q="${correct}"]`).click();
    await page.waitForFunction(() => window.NexusApp.practiceSession?.score > 0);
    await page.waitForFunction(() => !window.NexusApp.practiceSession.question);
    await question.waitFor({ state: 'visible' });
    await question.locator('.mpg-q-leave').click();
    await page.locator('.mpg-results').waitFor({ state: 'visible' });
    await page.locator('.mpg-exit').click();

    await page.evaluate(() => {
        const app = window.NexusApp, api = window.StudBudCommunityGames;
        window.hostLobbyTest = { gameUser: app.gameUser, sync: app.syncArcadeSession,
            setTeams: api.setGameTeams, kick: api.kickPlayer, room: app.hostedGameRoom };
        app.gameUser = () => ({ id: 'host' });
        app.syncArcadeSession = () => {};
        app.hostedGameRoom = { room_code: 'TEST42', host_id: 'host', mode: 'survival', status: 'waiting',
            deck_title: 'Test set', goal_type: 'time', time_limit_seconds: 300,
            state: { host_spectator: true, players: ['Alice', 'Bob', 'Carol', 'Dan'].map((nickname, i) => ({ id: `p${i}`, nickname })) } };
        api.setGameTeams = async (code, teams) => ({ ...app.hostedGameRoom,
            state: { ...app.hostedGameRoom.state, team_assignments: { ...teams } } });
        api.kickPlayer = async (code, id) => ({ ...app.hostedGameRoom,
            state: { ...app.hostedGameRoom.state, players: app.hostedGameRoom.state.players.filter(player => player.id !== id) } });
        document.getElementById('hosted-game-room').classList.remove('hidden');
        app.renderHostedGameRoom(app.hostedGameRoom);
    });
    try {
        const lobby = page.locator('#hosted-game-room');
        assert.match(await lobby.locator('#hosted-room-code').innerText(), /TEST42/);
        assert.match(await lobby.locator('#hosted-room-players').innerText(), /Alice/);
        assert.deepEqual(await lobby.evaluate(element => [...element.querySelectorAll('.lobby-player > *')]
            .filter(child => child.getBoundingClientRect().right > document.documentElement.clientWidth + 1)
            .map(child => child.textContent.trim())), [], `${diagnostic}: host player controls fit the viewport`);
        const bob = lobby.getByLabel('Team for Bob');
        const chosenTeam = await bob.inputValue() === '0' ? '1' : '0';
        await bob.selectOption(chosenTeam);
        await page.waitForFunction(value => window.NexusApp.hostedGameRoom.state.team_assignments?.p1 === Number(value), chosenTeam);
        await lobby.getByRole('button', { name: 'Shuffle teams' }).click();
        await page.waitForFunction(() => {
            const teams = Object.values(window.NexusApp.hostedGameRoom.state.team_assignments || {});
            return teams.length === 4 && teams.filter(team => team === 0).length === 2;
        });
        await lobby.getByRole('button', { name: 'Remove Dan' }).click();
        await page.waitForFunction(() => !window.NexusApp.hostedGameRoom.state.players.some(player => player.id === 'p3'));
        assert.equal(await lobby.getByLabel('Team for Dan').count(), 0);
    } finally {
        await page.evaluate(() => {
            const app = window.NexusApp, api = window.StudBudCommunityGames, saved = window.hostLobbyTest;
            app.gameUser = saved.gameUser; app.syncArcadeSession = saved.sync;
            api.setGameTeams = saved.setTeams; api.kickPlayer = saved.kick; app.hostedGameRoom = saved.room;
            document.getElementById('hosted-game-room').classList.add('hidden');
            document.querySelector('.multiplayer-tabs').classList.remove('hidden');
            app.setMultiplayerScreen('host');
            delete window.hostLobbyTest;
        });
    }

    await page.evaluate(() => {
        window.hostTestSession = new window.StudBudArcade.Session({
            room: { mode: 'classic', room_code: 'TEST42', host_id: 'host', goal_type: 'time',
                time_limit_seconds: 300, started_at: new Date().toISOString(),
                state: { host_spectator: true, players: [{ id: 'a', nickname: 'Alice' }, { id: 'b', nickname: 'Bob' }] } },
            user: { id: 'host' }, isHost: true, practice: true, api: {},
            fallbackCards: [{ front: 'One?', back: 'Two' }]
        });
        window.hostTestSession.updateHud();
    });
    const hostScreen = page.locator('.mpg-host-banner');
    assert.match(await hostScreen.innerText(), /TEST42/);
    assert.match(await page.locator('.mpg-board').innerText(), /Alice/);
    await hostScreen.getByLabel('Watch player').selectOption('b');
    assert.equal(await page.evaluate(() => window.hostTestSession.spectatorId), 'b');
    assert.equal(await hostScreen.locator('.mpg-spectator-auto').getAttribute('aria-pressed'), 'false');
    await page.evaluate(() => { window.hostTestSession.destroy(); delete window.hostTestSession; });

    for (const [mode, spectator] of [['classic', false], ['skyline', false], ['skyline', true]]) {
        await page.evaluate(({ mode, spectator }) => {
            const room = { mode, room_code: 'TEST42', host_id: 'host', goal_type: 'time', time_limit_seconds: 300,
                started_at: new Date(Date.now() - 1000).toISOString(),
                state: { host_spectator: spectator, start_scheduled: true,
                    players: [...(spectator ? [] : [{ id: 'host', nickname: 'Host' }]), { id: 'a', nickname: 'Alice' }, { id: 'b', nickname: 'Bob' }] } };
            const channel = { on() { return this; }, subscribe(callback) { callback('SUBSCRIBED'); }, send() {} };
            const api = { openChannel: () => channel, getGameClient: () => ({ removeChannel() {} }),
                getCards: async () => [{ front: 'One?', back: 'Two' }], serverNow: () => Date.now(), reportScore: async () => true };
            window.kickedPlayers = [];
            const session = window.hostTestSession = new window.StudBudArcade.Session({
                room, user: { id: 'host' }, isHost: true, api,
                onKickPlayer: async id => {
                    window.kickedPlayers.push(id);
                    room.state.players = room.state.players.filter(player => player.id !== id);
                    session.updateRoom(room);
                }
            });
            session.startReadyAcknowledged = true;
            session.countdown = 0;
            session.updateHud();
        }, { mode, spectator });
        const manager = mode === 'classic' && !spectator ? page.locator('.mpg-question-manage') : page.locator('.mpg-actions details').filter({ has: page.getByLabel('Manage players') });
        const playerList = mode === 'classic' && !spectator ? manager.locator('.mpg-host-players') : page.locator('.mpg-panels .mpg-host-players');
        if (mode === 'classic' && !spectator) await page.locator('.mpg-question').waitFor({ state: 'visible' });
        await manager.locator('summary').click();
        await playerList.locator('[data-kick-player="a"]').click();
        assert.match(await playerList.locator('[data-kick-player="a"]').innerText(), /Confirm remove/);
        await playerList.locator('[data-kick-player="a"]').click();
        await page.waitForFunction(() => window.kickedPlayers.includes('a'));
        assert.equal(await page.evaluate(() => window.hostTestSession.roster.has('a')), false, `${mode}: removed player leaves the live roster`);
        await page.evaluate(() => { window.hostTestSession.destroy(); delete window.hostTestSession; delete window.kickedPlayers; });
    }
}

async function setGameDeck(page) {
    await page.evaluate(() => window.NexusApp.AppState.set('flashcards', [{
        id: 'browser-game-deck', title: 'Browser checks',
        cards: [
            { id: 'one', front: 'One plus one?', back: 'Two' },
            { id: 'two', front: 'Two plus one?', back: 'Three' },
            { id: 'three', front: 'Two plus two?', back: 'Four' },
            { id: 'four', front: 'Three plus two?', back: 'Five' }
        ]
    }]));
}

async function startPractice(page, mode, botCount = 3) {
    await page.evaluate(({ mode, botCount }) => window.NexusApp.startPractice(mode, { deckId: 'browser-game-deck', seed: 42, botCount }), { mode, botCount });
    await page.locator('.mpg-objective').filter({ hasText: /^Goal: / }).waitFor({ state: 'visible' });
    await page.waitForFunction(() => window.NexusApp.practiceSession?.countdown <= 0);
}

async function runTouchChecks(page) {
    await setGameDeck(page);
    await startPractice(page, 'defense', 0);
    const shop = page.locator('[data-defense="toggle"]');
    const panel = page.locator('#mpg-defense-panel');
    const tray = page.locator('.mpg-defense-tray');
    assert.match(await page.locator('.mpg-objective').textContent(), /Protect your base/);
    assert.equal(await panel.isVisible(), false, 'shop starts minimized');
    const { width, height } = page.viewportSize();
    const collapsed = await tray.boundingBox();
    assert.ok(collapsed.width * collapsed.height < width * height * .16, 'minimized controls leave the map visible');
    await shop.tap();
    assert.equal(await panel.isVisible(), true);
    await page.getByRole('button', { name: 'Send enemies', exact: true }).tap();
    assert.match(await panel.locator('.mpg-defense-instruction').textContent(), /every rival wave/);
    await shop.tap();
    assert.equal(await panel.isVisible(), false, 'the shop can be hidden again');
    await shop.tap();
    await page.getByRole('button', { name: 'Build towers', exact: true }).tap();
    const tower = page.locator('[data-defense="build:0"]');
    assert.ok((await tower.boundingBox()).height >= 44);
    await tower.tap();
    assert.equal(await panel.isVisible(), false, 'choosing a tower makes room for placement');
    assert.match(await tray.locator('.mpg-defense-status').textContent(), /Tap an empty cell/);
    await page.getByRole('button', { name: 'Cancel', exact: true }).tap();
    assert.equal(await page.evaluate(() => window.NexusApp.practiceSession.game.buildType), null);
    await shop.tap();
    await tower.tap();
    const cell = await page.evaluate(() => {
        const session = window.NexusApp.practiceSession, game = session.game;
        const { x, y } = game.gridPoint(game.me.x, game.me.y);
        for (const dy of [0, -70, 70, -140, 140]) for (const dx of [0, -70, 70, -140, 140]) {
            if (!game.validPlacement(x + dx, y + dy, game.myTeam)) continue;
            const px = ((x + dx - game.camX) * game.zoom + session.vw / 2) * session.scale;
            const py = ((y + dy - game.camY) * game.zoom + session.vh / 2) * session.scale;
            if (document.elementFromPoint(px, py) === session.canvas) return { x: px, y: py };
        }
        return null;
    });
    assert.ok(cell, 'a legal tower cell is reachable without an overlay blocking the map');
    await page.touchscreen.tap(cell.x, cell.y);
    await page.waitForFunction(() => window.NexusApp.practiceSession.game.troops.length === 1);
    await page.touchscreen.tap(cell.x, cell.y);
    await panel.locator('.mpg-defense-tower').waitFor({ state: 'visible' });
    await shop.tap();
    assert.equal(await panel.isVisible(), false, 'tower management can also be minimized');
    await page.getByRole('button', { name: 'Earn cash', exact: true }).tap();
    await page.locator('.mpg-question').waitFor({ state: 'visible' });
    await page.locator('.mpg-q-skip').tap();
    await page.evaluate(() => window.NexusApp.closePractice());

    await startPractice(page, 'duel');
    const attack = page.getByRole('button', { name: 'Attack', exact: true });
    const jump = page.getByRole('button', { name: 'Jump', exact: true });
    const stick = page.locator('.mpg-stick');
    const [attackBox, jumpBox, stickBox] = await Promise.all([attack.boundingBox(), jump.boundingBox(), stick.boundingBox()]);
    assert.ok(stickBox.x + stickBox.width <= jumpBox.x && jumpBox.x + jumpBox.width <= attackBox.x,
        'movement stays on the left and Jump and Attack sit side by side');
    assert.ok(Math.min(attackBox.height, jumpBox.height, attackBox.width, jumpBox.width) >= 44);
    await attack.tap();
    await page.waitForFunction(() => window.NexusApp.practiceSession.game.swingCd > 0);
    await jump.tap();
    await page.waitForFunction(() => {
        const game = window.NexusApp.practiceSession.game;
        return game.jumpPulse > 0 || game.airJumpPulse > 0;
    });
    await page.evaluate(() => window.NexusApp.closePractice());
    assert.equal(await page.locator('.mpg-overlay').count(), 0, 'touch sessions clean up on exit');
}

module.exports = async function runGameChecks(page) {
    await setGameDeck(page);
    const modes = await page.evaluate(() => Object.keys(window.StudBudArcade.games));
    assert.ok(modes.length > 0);
    for (const mode of modes) {
        await startPractice(page, mode);
        if (questionGameNames[mode]) assert.equal(await page.locator('.mpg-name').innerText(), questionGameNames[mode]);
        const samples = await page.evaluate(() => new Promise(resolve => {
            const times = [];
            let previous;
            const sample = now => {
                if (previous !== undefined) times.push(now - previous);
                previous = now;
                if (times.length < 60) requestAnimationFrame(sample);
                else resolve(times);
            };
            requestAnimationFrame(sample);
        }));
        const state = await page.evaluate(() => {
            const session = window.NexusApp.practiceSession;
            return { time: session.t, width: session.canvas.width, height: session.canvas.height,
                invalidActors: session.remoteList().some(actor =>
                    'x' in actor && !Number.isFinite(actor.x) || 'y' in actor && !Number.isFinite(actor.y)) };
        });
        assert.ok(state.time > 0 && state.width > 0 && state.height > 0, `${mode}: simulation renders and advances`);
        assert.equal(state.invalidActors, false, `${mode}: actor positions remain finite`);
        if (['river', 'frenzy', 'fishing'].includes(mode)) {
            assert.equal(await page.locator('.mpg-score > span').textContent(), 'Haul (lbs)', `${mode}: live score identifies pounds`);
            assert.match(await page.locator('.mpg-board b').first().innerText(), / lbs$/, `${mode}: live standings use pounds`);
        }
        const sorted = samples.slice().sort((a, b) => a - b);
        const p95 = sorted[Math.floor((sorted.length - 1) * 0.95)];
        console.log(`${mode}: browser frame-time p95=${p95.toFixed(1)} ms, max=${sorted.at(-1).toFixed(1)} ms, frames >50 ms=${samples.filter(ms => ms > 50).length}/${samples.length}`);
        await page.locator(['classic', 'rush', 'quizlab', 'quizrace', 'survival'].includes(mode) ? '.mpg-q-leave' : '.mpg-leave').click();
        await page.locator('.mpg-results').waitFor({ state: 'visible' });
        if (['river', 'frenzy', 'fishing'].includes(mode)) {
            for (const value of await page.locator('.mpg-results [aria-label="Final standings"] b').allTextContents()) {
                assert.match(value, / lbs$/, `${mode}: final standings use pounds`);
            }
        }
        await page.locator('.mpg-exit').click();
        await page.waitForFunction(() => !window.NexusApp.practiceSession);
        assert.equal(await page.locator('.mpg-overlay').count(), 0, `${mode}: game overlays are released`);
        assert.equal(await page.evaluate(() => window.StudBudSfx.mus === null), true, `${mode}: music is released on exit`);
    }
    await startPractice(page, 'survival', 1);
    await page.locator('.mpg-question').waitFor({ state: 'visible' });
    const winningAnswer = await page.evaluate(() => {
        const s = window.NexusApp.practiceSession;
        s.correct = 19;
        s.score = 19 * s.reward;
        return s.question.options.findIndex(option => option === s.question.card.back);
    });
    await page.locator(`.mpg-question [data-q="${winningAnswer}"]`).click();
    await page.locator('.mpg-results').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => {
        const s = window.NexusApp.practiceSession;
        return s.score === 20 * s.reward && s.correct === 20;
    }), true, 'the winning answer is scored before the race closes');
    assert.match(await page.locator('.mpg-results h2').innerText(), /team wins!/);
    await page.locator('.mpg-exit').click();
};

module.exports.runLayoutChecks = runGameLayoutChecks;
module.exports.runTouchChecks = runTouchChecks;
