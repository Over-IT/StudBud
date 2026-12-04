const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const nodes = new Map();
const sandbox = {
    window: {}, console, Map, Set, AppState: { get: () => ({}) },
    document: { getElementById: id => nodes.get(id) }
};
vm.createContext(sandbox);
for (const file of ['nameModeration.js', 'cloudSync.js', 'communityGames.js']) vm.runInContext(source(file), sandbox);
const moderation = sandbox.window.StudBudNameModeration;
const appSource = source('app.js');
vm.runInContext(appSource.slice(appSource.indexOf('    class AppOrchestrator'), appSource.indexOf('    window.NexusApp =')) +
    '\nglobalThis.app = Object.create(AppOrchestrator.prototype);', sandbox);
const app = sandbox.app;
app.multiplayerDisplayName = () => 'Student';
for (const name of ['Student', 'Class_of_2026', 'Cassidy', 'Dickinson', 'Scotty', 'Phoenix', 'Aster-7', 'Grace Hopper']) {
    assert.equal(moderation.isBlocked(name), false, `${name} is allowed`);
    assert.equal(moderation.assertAllowed(name), name);
}
const privateNames = [
    'student@example.com', 'student@parkwayschools.net', '@parkwayschools.net',
    'student_parkwayschools_net', 'studentparkwayschoolsnet', 'player_net', 'name_dot_com',
    'person_gmail_com', 'personoutlookcom', 'Ｓｔｕｄｅｎｔ＠ｅｘａｍｐｌｅ．ｃｏｍ',
    '5550100', '555_010_1234', '(555) 010-1234', 'id123456789', '123_45_6789', 'born_01_02_2009',
    '１２３４５６７'
];
for (const name of privateNames) {
    assert.equal(moderation.hasPrivateInfo(name), true, 'email/domain and long digit patterns are blocked');
    assert.throws(() => moderation.assertAllowed(name, 'Username'), error =>
        error.code === 'PRIVATE_NAME' && /Username may contain private information/.test(error.message));
    assert.throws(() => app.gameNickname(name), /private information/, 'nicknames are checked before punctuation is stripped or names are truncated');
}
for (const name of ['Ace42', 'Class_of_2026', 'Player123456', 'level20boss2026', 'Planet', 'NetRunner', 'Dotty', 'Comet']) {
    assert.equal(moderation.hasPrivateInfo(name), false, 'short numbers, years and ordinary words are allowed');
    assert.doesNotThrow(() => moderation.assertAllowed(name));
}
for (const name of ['FuCk', 'f.u.c.k', 'f_u_c_k', 'fúck', 'ＦＵＣＫ', 'sh1t', 'b!tch', 'p0rn', 'faggot', 'n1gger', 'n.i.g.g.a', 'kill yourself', 'kys', 'dick', 'd.i.c.k', 'k_y_s']) {
    assert.equal(moderation.isBlocked(name), true, 'blocked names include case, accents, full-width text, leetspeak and separators');
    assert.throws(() => moderation.assertAllowed(name, 'Nickname'), error => error.code === 'INAPPROPRIATE_NAME' && /Nickname contains inappropriate language/.test(error.message));
    assert.throws(() => app.gameNickname(name), /inappropriate language/, 'raw nicknames are checked before sanitization');
}
assert.equal(app.gameNickname('Grace Hopper'), 'Grace Hopper');
app.multiplayerDisplayName = () => 'sh1t';
assert.throws(() => app.gameNickname(), /inappropriate language/, 'unsafe stored profile defaults cannot enter games');
app.multiplayerDisplayName = () => 'student@example.com';
assert.throws(() => app.gameNickname(), /private information/, 'stored defaults cannot leak addresses through sanitization');
const sql = source('supabase-setup.sql');
const fn = name => sql.slice(sql.indexOf(`create or replace function public.${name}`)).split('$$;')[0];
for (const name of ['studbud_create_game_room(', 'studbud_join_game_room(', 'studbud_change_username(']) {
    assert.match(fn(name), /studbud_name_is_blocked\(/, `${name} enforces names on the server`);
    assert.match(fn(name), /studbud_name_has_private_info\(/, `${name} enforces privacy on the server`);
}
assert.match(fn('studbud_guard_username('), /studbud_name_has_private_info\(v_name\)/);
assert.match(fn('studbud_name_has_private_info('), /parkwayschoolsnet/);
assert.match(fn('studbud_name_has_private_info('), /\{6,\}/, 'server rejects the same seven-digit threshold');
const publicProfile = fn('studbud_set_public_profile(');
assert.doesNotMatch(publicProfile, /p_(?:bio|grade_level|study_goal|first_name|last_name|show_real_name)/,
    'public profile updates no longer accept identifying information');
assert.match(fn('studbud_name_is_blocked('), /normalize\(lower\(coalesce\(p_name, ''\)\), NFKD\)/);
assert.match(sql, /before insert or update of raw_user_meta_data on auth.users/);
assert.match(fn('studbud_guard_username('), /v_name is not distinct from/, 'unchanged legacy usernames do not prevent login or unrelated metadata changes');
assert.match(fn('studbud_guard_username('), /v_name is not null/, 'anonymous guests without usernames are allowed');
assert.match(source('index.html'), /nameModeration\.js[\s\S]*cloudSync\.js/);
assert.match(source('service-worker.js'), /nameModeration\.js/);

async function run() {
    const api = sandbox.window.StudBudCommunityGames;
    let rpcCalls = 0;
    api.getGameClient = async () => { rpcCalls++; throw new Error('Unexpected network request'); };
    api.getClient = () => { rpcCalls++; throw new Error('Unexpected network request'); };
    await assert.rejects(api.createRoom('ABC234', 'sh1t', { title: 'Test', cards: [] }, 'skyline'), /inappropriate language/);
    await assert.rejects(api.joinRoom('ABC234', 'f.u.c.k'), /inappropriate language/);
    await assert.rejects(api.changeUsername('sh1t'), /inappropriate language/);
    for (const name of ['person_gmail_com', 'player123456789', 'student@parkwayschools.net']) {
        await assert.rejects(api.changeUsername(name), /private information/);
        await assert.rejects(api.createRoom('ABC234', name, { title: 'Test', cards: [] }, 'skyline'), /private information/);
        await assert.rejects(api.joinRoom('ABC234', name), /private information/);
        const status = {};
        assert.equal(await app.submitUsernameChange(name, status), false);
        assert.match(status.textContent, /private information/);
    }
    assert.equal(rpcCalls, 0, 'blocked names never make network requests');
    const cloud = sandbox.window.StudBudCloud;
    for (const [id, value] of Object.entries({
        'signup-username': 'sh1t', 'signup-password': 'test-password', 'signup-password-confirm': 'test-password', 'signup-school': 'other'
    })) nodes.set(id, { value });
    let authStatus = '';
    cloud.setAuthStatus = text => { authStatus = text; };
    cloud.client = { auth: { signUp: async () => { throw new Error('Unsafe username reached auth'); } } };
    await cloud.handleSignup({ preventDefault() {} });
    assert.match(authStatus, /Username contains inappropriate language/);
    for (const name of ['person_gmail_com', 'player123456789', 'student@parkwayschools.net']) {
        nodes.get('signup-username').value = name;
        await cloud.handleSignup({ preventDefault() {} });
        assert.match(authStatus, /Username may contain private information/);
    }
    assert.doesNotThrow(() => cloud.usernameEmail('player123456789'), 'privacy rules do not lock legacy users out of login');
    assert.doesNotThrow(() => cloud.usernameEmail('sh1t'), 'legacy usernames can still be entered to sign in and rename');
    console.log('Client name moderation, evasion handling, safe names, explicit errors, signup/RPC gates and server enforcement wiring passed.');
}
run().catch(error => { console.error(error); process.exitCode = 1; });
