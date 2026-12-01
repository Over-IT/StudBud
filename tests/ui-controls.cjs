const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

class Element {
    constructor() {
        this.children = [];
        this.dataset = {};
        this.attributes = {};
        this.handlers = {};
        this.classes = new Set();
        this.classList = {
            add: name => this.classes.add(name),
            remove: name => this.classes.delete(name),
            contains: name => this.classes.has(name),
            toggle: (name, force = !this.classes.has(name)) => {
                if (force) this.classes.add(name); else this.classes.delete(name);
                return force;
            }
        };
        this.style = { setProperty() {} };
        this.offsetHeight = 100;
        this.offsetWidth = 100;
        this.tagName = 'BUTTON';
        this.isConnected = true;
    }
    set innerHTML(value) { this.children = []; }
    appendChild(child) { child.parent = this; this.children.push(child); }
    append(...children) { children.forEach(child => this.appendChild(child)); }
    replaceWith(...elements) { this.replacements = elements; }
    remove() { this.parent.children = this.parent.children.filter(child => child !== this); }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(name, handler) { (this.handlers[name] ||= []).push(handler); }
    setPointerCapture() {}
    focus() { sandbox.document.activeElement = this; }
    getBoundingClientRect() { return { left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100 }; }
    emit(name, x, y, extra = {}) {
        for (const handler of this.handlers[name] || []) {
            handler({ type: name, pointerId: 1, pointerType: 'touch', clientX: x, clientY: y, preventDefault() {}, ...extra });
        }
    }
}

const windowHandlers = new Map();
const sandbox = {
    console, performance, Date, Math, Map, Set,
    navigator: { maxTouchPoints: 1 },
    requestAnimationFrame() {},
    document: { addEventListener() {}, getElementById: () => null, createElement: () => new Element() },
    window: {
        matchMedia: () => ({ matches: true }),
        addEventListener(name, handler) { if (!windowHandlers.has(name)) windowHandlers.set(name, new Set()); windowHandlers.get(name).add(handler); },
        removeEventListener(name, handler) { windowHandlers.get(name)?.delete(handler); }
    }
};
vm.createContext(sandbox);
for (const file of ['flashcardEngine.js', 'multiplayerEngine.js', 'multiplayerGames.js', 'multiplayerGames2.js', 'multiplayerGames3.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), sandbox, { filename: file });
}

const A = sandbox.window.StudBudArcade;
{
    const media = (touchOnly, finePointer) => query => ({
        matches: query === '(any-pointer: fine)' ? finePointer : touchOnly
    });
    const laptop = { userAgent: 'CrOS', maxTouchPoints: 5 };
    const phone = { userAgent: 'Mozilla/5.0 (Linux; Android 14; Mobile)', maxTouchPoints: 5 };
    assert.equal(A.shouldUseTouchControls('auto', media(true, false), laptop), true, 'touch-only devices get on-screen controls');
    assert.equal(A.shouldUseTouchControls('auto', media(true, true), laptop), false, 'a touchscreen with a mouse does not get phone controls');
    assert.equal(A.shouldUseTouchControls('auto', media(false, true), laptop), false, 'keyboard/mouse devices do not get phone controls');
    assert.equal(A.shouldUseTouchControls('auto', media(true, true), { userAgent: 'CrOS Android', maxTouchPoints: 5 }), false, 'Android compatibility does not identify a Chromebook as a phone');
    assert.equal(A.shouldUseTouchControls('auto', media(false, true), phone), true, 'phones get controls even when pointer media queries report a fine pointer');
    assert.equal(A.shouldUseTouchControls('auto', undefined, { userAgentData: { mobile: true }, maxTouchPoints: 5 }), true, 'mobile client hints identify touch phones');
    assert.equal(A.shouldUseTouchControls('on', media(false, true), laptop), true, 'manual show overrides device detection');
    assert.equal(A.shouldUseTouchControls('off', media(true, false), phone), false, 'manual hide overrides phone detection');
}
{
    const session = Object.create(A.Session.prototype);
    session.game = { race: true, scoreGoal: false };
    session.user = { id: 'late' };
    session.roster = new Map(['late', 'early', 'climbing', 'unknown'].map(id => [id, { id, nickname: id }]));
    session.remotes = new Map([
        ['early', { done: true, ft: 10000, goal: 900, score: 900 }],
        ['climbing', { done: false, goal: 950, score: 950 }],
        ['unknown', { done: true, ft: 0, goal: 900, score: 900 }]
    ]);
    session.done = true; session.finishMs = 12000; session.goal = session.score = 900;
    const rows = session.standings();
    assert.equal(rows.map(row => row.id).join(','), 'early,late,unknown,climbing',
        'summit finishers rank by arrival, ahead of higher airborne non-finishers; unknown times do not win');
    assert.equal(rows[1].ft, 12000, 'local finish time is retained in final standings');
    assert.equal(session.sameRank(rows[0], rows[1]), false, 'different summit arrival times are not a podium tie');
    assert.equal(session.sameRank(rows[0], { ...rows[0] }), true, 'identical finish times retain a true tie');
    session.game.race = false;
    assert.equal(session.standings()[0].id, 'climbing', 'other games retain their metric-based ranking');

    session.game = { race: true, finished: true };
    session.practice = false; session.isHost = true; session.over = false; session.countdown = -1;
    session.room = { goal_type: 'time' }; session.deadline = Date.now() + 60000;
    session.standings = () => [{ d: true }, { d: false }];
    let ended = 0;
    session.hostEnd = () => { ended++; };
    session.checkEnd();
    assert.equal(ended, 0, 'the host finishing does not immediately prevent other players from reaching the summit');
    assert.ok(session.firstDone > 0, 'the finish grace period starts once');
    session.firstDone = Date.now() - 21000;
    session.checkEnd();
    assert.equal(ended, 1, 'the race ends after its existing twenty-second finish grace period');

    let settled = 0, updated = 0;
    session.game = { settleAfterFinish: () => settled++, update: () => updated++ };
    session.over = true; session.paused = false; session.lastFrame = 0;
    session.remotes = new Map(); session.justPressed = new Set(); session.mouse = {};
    session.mode = 'chess'; session.preview = false; session.updateMeter = () => {};
    sandbox.requestAnimationFrame = () => 1;
    session.frame(16);
    assert.equal(settled, 1, 'post-match frames continue landing physics');
    assert.equal(updated, 0, 'post-match settling does not resume gameplay or scoring');
    session.paused = true;
    session.frame(32);
    assert.equal(settled, 1, 'an explicitly paused match stays paused');
}
const sql = fs.readFileSync(path.join(__dirname, '..', 'supabase-setup.sql'), 'utf8');
const noticeDefinition = sql.match(/create table if not exists public\.studbud_site_notice \(([\s\S]*?)\n\);/)[1];
assert.match(noticeDefinition, /message text not null check/);
assert.doesNotMatch(noticeDefinition, /constraint studbud_site_notice_message_check\b/,
    'explicit active-message constraint must not collide with the auto-named length check');
assert.match(noticeDefinition, /constraint studbud_site_notice_active_message_check\b/);
assert.match(sql, /notify pgrst, 'reload schema';\s*$/);
for (const table of ['studbud_site_notice_history', 'studbud_site_notice_dismissals']) {
    assert.match(sql, new RegExp(`alter table public\\.${table} enable row level security;`));
    assert.match(sql, new RegExp(`revoke all on public\\.${table} from public, anon, authenticated;`));
}
assert.match(sql, /primary key \(user_id, publication_id\)/, 'dismissals belong to an account and publication, not a volatile timestamp');
assert.match(sql, /where publication_id is null and char_length\(btrim\(message\)\) > 0/,
    'upgrade archives only an existing announcement without an archive ID');
assert.match(sql, /values \(auth.uid\(\), p_publication_id\) on conflict do nothing/,
    'repeat dismissal is idempotent and cannot impersonate another account');
assert.match(sql, /where d.user_id = auth.uid\(\) and d.publication_id = n.publication_id/);
assert.match(sql, /order by h.published_at desc, h.id desc/, 'archive is chronologically newest first with a stable tie-breaker');
assert.match(sql, /n.message, n.updated_at, n.updated_by, nullif\(account.raw_user_meta_data ->> 'username', ''\)/,
    'upgrade preserves the original announcement timestamp and publisher');
assert.match(sql, /'author_name', coalesce\(h.published_username, 'Site administrator'\)/);
const publishNoticeFunction = sql.match(/create or replace function public\.studbud_admin_set_site_notice[\s\S]*?\$\$;/)[0];
assert.match(publishNoticeFunction, /perform public.studbud_require_admin\(\)/);
assert.match(publishNoticeFunction, /if p_active then\s+select[\s\S]*?insert into public.studbud_site_notice_history[\s\S]*?returning id into v_publication_id;\s+end if;/);
assert.match(publishNoticeFunction, /else studbud_site_notice.publication_id end/,
    'unpublishing preserves the publication identity and dismissal records');
assert.match(publishNoticeFunction, /insert into public.studbud_site_notice_history\(message, published_by, published_username\)/,
    'future publications snapshot the publisher username');
assert.match(publishNoticeFunction, /if v_author_username is null then raise exception/,
    'new announcements cannot publish without a recorded author username');
assert.match(publishNoticeFunction, /values \(btrim\(p_message\), auth.uid\(\), v_author_username\)/,
    'author is taken from the authenticated administrator, not browser input');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
assert.doesNotMatch(html, /id="settings-(?:first-name|last-name|grade|bio)"|id="public-show-real-name"/,
    'personal profile controls are not exposed in settings');
assert.match(html, /id="game-graphics"/, 'game performance is configured in Settings');
assert.doesNotMatch(html, /ui-compact-mode|Compact spacing/, 'the compact-spacing preference is removed');
assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8'), /compact-ui|compactUi|ui-compact-mode/,
    'appearance behavior no longer applies or stores compact spacing');
assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8'), /compact-ui/,
    'the interface has a single spacing layout');
assert.doesNotMatch(html, /campus-helper-view|campus-auto-import/, 'the automatic campus helper remains removed');
assert.match(html, /id="open-campus-paste-modal-btn"[^>]*data-action="open-campus-paste-modal"/,
    'school data import opens from a dedicated button');
assert.match(html, /id="campus-paste-modal"[^>]*class="[^"]*modal-content/,
    'the paste-and-review flow is contained in its own modal');
assert.doesNotMatch(html, /id="campus-paste-import"/, 'the paste flow no longer occupies the grades page');
assert.match(html, /href="https:\/\/parkwaymo\.infinitecampus\.org\/campus\/portal\/students\/parkway\.jsp\?status=login"/,
    'the paste flow links to the Parkway student portal');
assert.match(html, /Paste a whole grades, assignment or schedule page, or several tables together/,
    'one workflow accepts mixed school records');
assert.match(html, /review free-text titles/,
    'privacy guidance does not promise perfect free-text identification');
assert.match(html, /do not paste rosters or other students' names, IDs or grades/,
    'the importer warns against importing data about other students');
assert.match(html, /Closing this dialog clears the paste and preview/,
    'the importer explains that its temporary data is cleared on close');
assert.match(html, /Never paste passwords/);
assert.match(html, /id="campus-paste-data"/);
assert.doesNotMatch(html, /id="campus-paste-(?:assignments|courses)"/, 'separate textareas are replaced by one importer');
assert.match(html, /campusPasteImport\.js/);
assert.match(html, /<details class="settings-help"><summary>Privacy details<\/summary>/,
    'long public-profile privacy guidance is collapsed until requested');
assert.doesNotMatch(html, /public-share-courses|public-show-classmates/,
    'retired course-sharing and course-discovery controls are absent');
assert.match(html, /Your personal courses and grades stay private/,
    'profile privacy guidance describes private academic data');
assert.match(html, /<body class="dark-theme" data-color-scheme="studbud">/,
    'the initial page paint uses the StudBud default before app startup');
{
    const sunflower = html.match(/<button[^>]*data-color-scheme="sunflower"[\s\S]*?<\/button>/)?.[0];
    assert.ok(sunflower, 'Sunflower is available in the appearance picker');
    assert.match(sunflower, /data-shop-item="palette_sunflower"/, 'Sunflower requires its shop unlock');
    const schemeButtons = [...html.matchAll(/<button[^>]*class="scheme-option"[^>]*>/g)].map(match => match[0]);
    const free = schemeButtons.filter(button => !button.includes('data-shop-item')).map(button => button.match(/data-color-scheme="([^"]+)"/)[1]);
    assert.deepEqual(free, ['studbud', 'monochrome'], 'only default and Black & White are free');
    const css = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
    assert.match(css, /\.settings-hint \{ margin: 6px 0; line-height: 1\.4; font-size: \.84rem; \}/,
        'helper copy stays visually compact beneath controls');
    assert.match(css, /\.settings-help > summary \{[^}]*cursor: pointer/);
    const luminance = hex => {
        const rgb = hex.match(/[a-f\d]{2}/gi).map(value => {
            const channel = parseInt(value, 16) / 255;
            return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
        });
        return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
    };
    const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
    for (const theme of ['dark', 'light']) {
        const block = css.match(new RegExp(`body\\[data-color-scheme="sunflower"\\]\\.${theme}-theme \\{([^}]+)\\}`))[1];
        const colors = Object.fromEntries([...block.matchAll(/--([\w-]+): (#[a-f\d]{6});/gi)].map(match => [match[1], match[2]]));
        for (const background of ['bg-base', 'bg-surface', 'bg-glass', 'bg-glass-hover']) {
            for (const text of ['text-primary', 'text-secondary', 'text-muted', 'accent-primary', 'accent-secondary']) {
                assert.ok(contrast(colors[text], colors[background]) >= 4.5, `${theme} ${text} on ${background} meets normal-text contrast`);
            }
        }
        assert.ok(contrast(colors['accent-on-primary'], colors['accent-primary']) >= 4.5, `${theme} selected controls have readable labels`);
    }
    const action = css.match(/body\[data-color-scheme="sunflower"\]\.light-theme \.primary-btn \{([^}]+)\}/)[1];
    const fill = action.match(/background: (#[a-f\d]{6});/i)[1], text = action.match(/color: (#[a-f\d]{6});/i)[1];
    assert.ok(contrast(fill, text) >= 4.5, 'bright yellow light-mode buttons use dark readable labels');
    assert.match(sql, /\('palette_sunflower', 150\)/, 'the server includes the yellow theme base price before the standard multiplier');
    assert.match(sql, /\('palette_forest', 120\)/, 'Forest is a server-priced unlock too');
}
assert.match(html, /<span>Hypothetical Grades<\/span>/);
assert.match(html, /<span>Practice<\/span>/);
assert.match(html, /data-action="open-singleplayer"/, 'flashcard games link to the full Singleplayer setup');
assert.match(html, /id="solo-game-settings"/);
assert.match(html, /id="solo-game-bots"/);
assert.match(html, /data-scenario-score-preset="100"/);
const about = html.match(/<section id="about-view"[\s\S]*?<\/section>/)[0];
assert.ok(about.indexOf('id="announcement-history-card"') > about.indexOf('Questions or suggestions?'),
    'announcement history belongs at the bottom of About');
for (const signature of ['studbud_get_site_notice_history\\(\\)', 'studbud_dismiss_site_notice\\(bigint\\)']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${signature} from public, anon;`));
    assert.match(sql, new RegExp(`grant execute on function public\\.${signature} to authenticated;`));
}

const originalMatchMedia = sandbox.window.matchMedia;
for (const { width, height, coarse, expected } of [
    { width: 1440, height: 900, coarse: false, expected: false },
    { width: 1024, height: 480, coarse: false, expected: false },
    { width: 390, height: 844, coarse: true, expected: true },
    { width: 844, height: 390, coarse: true, expected: true },
    { width: 768, height: 1024, coarse: true, expected: false }
]) {
    sandbox.window.matchMedia = query => {
        assert.equal(query, '(max-width: 680px), (pointer: coarse) and (max-height: 520px)');
        return { matches: width <= 680 || (coarse && height <= 520) };
    };
    assert.equal(A.Session.prototype.defaultHudCollapsed(), expected, `HUD default at ${width}x${height}`);
}
sandbox.window.matchMedia = originalMatchMedia;
function controlsFor(mode) {
    const session = Object.create(A.Session.prototype);
    session.keys = new Set();
    session.justPressed = new Set();
    session.mouse = {};
    session.mode = mode;
    session.layoutHud = () => {};
    session.resize = () => {};
    session.game = Object.create(A.games[mode].prototype);
    session.game.s = session;
    session.game.res = { label: 'Energy' };
    const overlay = new Element();
    const pad = new Element();
    const stick = new Element();
    const knob = new Element();
    const zone = new Element();
    const buttons = new Element();
    const status = new Element();
    const details = new Element();
    const hint = new Element();
    const board = new Element();
    const toggle = new Element();
    const elements = { '.mpg-touch': pad, '.mpg-stick-zone': zone, '.mpg-status': status,
        '.mpg-match-details': details, '.mpg-hint': hint, '.mpg-board': board, '.mpg-hud-toggle': toggle };
    overlay.querySelector = selector => selector === '.mpg-qbtn'
        ? pad.children.find(el => el.className?.includes('mpg-qbtn'))
        : elements[selector];
    overlay.querySelectorAll = () => [];
    pad.querySelector = selector => selector === '.mpg-stick' ? stick : buttons;
    stick.querySelector = () => knob;
    session.overlay = overlay;
    session.bindTouch(overlay);
    session.applyTouchLayout();
    return { session, stick, knob, zone, buttons, status, pad, details, hint, board, toggle };
}

{
    let finePointer = false;
    const listeners = new Set();
    sandbox.window.matchMedia = query => ({
        get matches() { return query === '(any-pointer: fine)' ? finePointer : true; },
        addEventListener: (type, listener) => listeners.add(listener),
        removeEventListener: (type, listener) => listeners.delete(listener)
    });
    const { session } = controlsFor('market');
    assert.equal(session.overlay.classList.contains('has-touch'), true, 'touch-only sessions show phone controls');
    session.keys.add('KeyD');
    finePointer = true;
    for (const listener of listeners) listener();
    assert.equal(session.overlay.classList.contains('has-touch'), false, 'connecting a mouse removes phone controls');
    assert.equal(session.keys.size, 0, 'switching input modes releases held movement');
    session.overlay.emit('pointerdown', 0, 0, { pointerType: 'touch' });
    assert.equal(session.overlay.classList.contains('has-touch'), false, 'a touchscreen tap does not override keyboard/mouse detection');
    session.touchMediaCleanup();
    assert.equal(listeners.size, 0, 'input-device observers are removed with the session');
    sandbox.window.matchMedia = originalMatchMedia;
}

{
    const { session, stick } = controlsFor('market');
    stick.setPointerCapture = () => { throw new Error('Pointer capture unavailable'); };
    stick.emit('pointerdown', 50, 50);
    assert.ok(windowHandlers.get('pointermove').has(session.stickHandlers.move));
    session.stickHandlers.move({ pointerId: 1, clientX: 150, clientY: 50, preventDefault() {} });
    assert.ok(session.keys.has('KeyD'), 'window movement survives unavailable capture and leaving the joystick');
    session.stickHandlers.end({ pointerId: 2 });
    assert.ok(session.keys.has('KeyD'), 'another finger cannot release the movement pointer');
    session.stickHandlers.end({ pointerId: 1 });
    assert.equal(session.keys.size, 0, 'global release cannot leave movement stuck');
}

for (const mode of ['skyline', 'duel']) {
    const { session, stick, knob, zone, buttons } = controlsFor(mode);
    assert.equal(session.stickPlatform, true, `${mode} has guarded platformer input`);
    assert.match(stick.attributes['aria-label'], /steeply up/);
    for (const surface of [stick, zone]) {
        surface.emit('pointerdown', 50, 50);
        surface.emit('pointermove', 50, -100);
        assert.equal(session.keys.size, 0, 'joystick jumping must not generate keyboard jump edges');
        assert.equal(session.stickJumpHeld, true, 'a firm upward push requests grounded jumping');
        assert.ok(Number(knob.style.transform.match(/, (-?[\d.]+)px/)[1]) < -40, 'normal joystick retains vertical motion');
        surface.emit('pointermove', 50, 25);
        assert.equal(session.stickJumpHeld, false, 'less than 60% deflection cannot jump');
        surface.emit('pointermove', 100, 20);
        assert.equal(session.stickJumpHeld, false, 'shallow upward diagonals cannot jump');
        surface.emit('pointermove', 70, 10);
        assert.equal(session.stickJumpHeld, true, 'a steep diagonal requests grounded jumping');
        for (const [angle, magnitude, expected] of [[54.9, 1, false], [55.1, 1, true], [70, .599, false], [70, .601, true], [45, 1, false]]) {
            const radians = angle * Math.PI / 180;
            const origin = surface === zone ? { x: 58, y: 50 } : { x: 50, y: 50 };
            surface.emit('pointermove', origin.x + Math.cos(radians) * 50 * magnitude, origin.y - Math.sin(radians) * 50 * magnitude);
            assert.equal(session.stickJumpHeld, expected, `${mode}: ${angle} degrees at ${magnitude * 100}% deflection`);
        }
        surface.emit('pointermove', 100, -100);
        assert.equal(session.keys.has('KeyD'), true);
        assert.equal(session.keys.has('KeyW'), false);
        assert.equal(session.keys.has('KeyS'), false);
        assert.equal(session.keys.has('Space'), false);
        surface.emit('pointermove', -100, 100);
        assert.equal(session.keys.has('KeyA'), true);
        assert.equal(session.keys.has('KeyD'), false);
        surface.emit('pointercancel');
        assert.equal(session.keys.size, 0, 'cancel releases joystick movement');
        assert.equal(session.stickJumpHeld, false, 'cancel releases automatic grounded jumping');
        session.justPressed.clear();
    }
    const jump = buttons.children.find(button => button.dataset.k === 'Space');
    jump.emit('pointerdown');
    assert.equal(session.keys.has('Space'), true, 'Jump button holds jump');
    assert.equal(session.justPressed.has('Space'), true, 'Jump button triggers jump');
    stick.emit('pointerdown', 100, 50);
    assert.equal(session.keys.has('Space'), true, 'joystick must not release the Jump button');
    stick.emit('pointerup');
    jump.emit('pointerup');
    assert.equal(session.keys.size, 0);
    jump.emit('pointerdown', 0, 0, { button: 2 });
    assert.equal(session.keys.size, 0, 'right-click cannot trigger touch actions');
    session.paused = true;
    jump.emit('pointerdown');
    stick.emit('pointerdown', 50, 0);
    assert.equal(session.keys.size, 0, 'paused controls cannot trigger movement or actions');
    assert.equal(session.stickJumpHeld, false);
    session.paused = false;
    jump.setPointerCapture = () => { throw new Error('Capture unavailable'); };
    jump.emit('pointerdown', 0, 0, { pointerId: 7 });
    jump.emit('pointerup', 0, 0, { pointerId: 8 });
    assert.equal(session.keys.has('Space'), true, 'another finger cannot release the action button');
    for (const handler of windowHandlers.get('pointercancel')) handler({ type: 'pointercancel', pointerId: 7 });
    assert.equal(session.keys.has('Space'), false, 'global cancel releases actions even without pointer capture');
    assert.equal(session.justPressed.has('Space'), false, 'cancel discards unconsumed action edges');
    jump.emit('pointerdown', 0, 0, { pointerId: 9 });
    session.resetTouchButtons();
    assert.equal(session.keys.has('Space'), false);
    assert.equal(session.justPressed.has('Space'), false, 'focus loss discards pending touch actions');
    jump.emit('pointerdown', 0, 0, { pointerId: 10 });
    assert.equal(session.keys.has('Space'), true, 'touch buttons accept fresh presses after focus loss');
    jump.emit('pointerup', 0, 0, { pointerId: 10 });
}

for (const mode of ['miner', 'shooter', 'market', 'river']) {
    const { session, stick } = controlsFor(mode);
    assert.equal(session.stickGroundJump, false, `${mode} retains vertical movement`);
    stick.emit('pointerdown', 50, 0);
    assert.equal(session.keys.has('KeyW'), true, `${mode} retains up input`);
    stick.emit('pointermove', 50, 100);
    assert.equal(session.keys.has('KeyS'), true, `${mode} retains down input`);
    stick.emit('lostpointercapture');
    assert.equal(session.keys.size, 0);
}

const { session, details, hint, board, toggle, pad } = controlsFor('skyline');
for (const collapsed of [true, false, true]) {
    session.setHudCollapsed(collapsed);
    assert.equal(session.overlay.classList.contains('hud-collapsed'), collapsed);
    assert.equal(details.hidden, collapsed);
    assert.equal(hint.hidden, undefined, 'Controls help is independently opened, not tied to the HUD toggle');
    assert.equal(board.hidden, collapsed, 'HUD also controls standings');
    assert.equal(toggle.attributes['aria-expanded'], String(!collapsed));
    assert.equal(toggle.attributes['aria-label'], collapsed ? 'Show match details and standings' : 'Hide match details and standings');
    assert.equal(pad.children.find(el => el.className?.includes('mpg-qbtn')).hidden, undefined, 'refill button stays in the touch thumb zone');
}
const engineSource = fs.readFileSync(path.join(__dirname, '..', 'multiplayerEngine.js'), 'utf8');
assert.doesNotMatch(engineSource, /mpg-menu-toggle|mpg-menu-panel|mpg-board-toggle|board-open/);
assert.match(engineSource, /aria-controls="mpg-match-details mpg-match-standings"/);
assert.match(engineSource, /mpg-controls-help/);
assert.match(engineSource, /content\.hidden = !panel\.open/);
assert.match(engineSource, /panels\.appendChild\(content\)/, 'help and tools occupy their own HUD row');
const styleSource = fs.readFileSync(path.join(__dirname, '..', 'styles.css'), 'utf8');
assert.match(styleSource, /\.sidebar-collapsed #sidebar \.logo-text\s*\{\s*display:\s*none/);
assert.match(styleSource, /\.sidebar-collapsed #sidebar \.logo-container\s*\{[^}]*display:\s*flex/);
assert.doesNotMatch(styleSource, /\.sidebar-collapsed \.logo-container\s*\{\s*display:\s*none/,
    'sidebar collapse must not hide the icon or branding outside the sidebar');
assert.match(styleSource, /\.sidebar-collapse-btn:not\(:disabled\):active\s*\{\s*transform:\s*translateY\(-50%\)/,
    'pressing the sidebar arrow preserves its hit target instead of overriding its centered position');
assert.match(styleSource, /\.workspace-tabs \{[^}]*padding: 12px var\(--spacing-xl\)/, 'all workspace tab rows use the same desktop gutter as page content');
assert.match(styleSource, /\.workspace-tabs \{[^}]*padding-left: max\(var\(--spacing-sm\), env\(safe-area-inset-left\)\); padding-right: max\(var\(--spacing-sm\), env\(safe-area-inset-right\)\)/, 'mobile tabs match content gutters and device safe areas');
const duelButtons = controlsFor('duel').buttons.children;
assert.equal(duelButtons.find(button => button.textContent === 'Guard').dataset.k, 'KeyS');
assert.equal(duelButtons.find(button => button.textContent === 'Special').dataset.k, 'KeyR');
assert.equal(duelButtons.find(button => button.textContent === 'Dodge').dataset.k, 'ShiftLeft');
assert.equal(A.games.sports, undefined, 'Soccer has been retired');

{
    const session = Object.create(A.Session.prototype);
    const canvas = new Element();
    const overlay = new Element();
    const summary = new Element();
    summary.tagName = 'SUMMARY';
    const exit = new Element();
    overlay.querySelectorAll = () => [summary, exit];
    session.canvas = canvas;
    session.overlay = overlay;
    session.keys = new Set();
    session.justPressed = new Set();
    session.mouse = {};
    session.over = true;
    session.mode = 'shooter';
    session.scale = 2;
    let refills = 0;
    session.recharge = () => refills++;
    session.bind();
    overlay.emit('pointermove', 70, 36, { pointerType: 'mouse' });
    assert.equal(session.mouse.x, 35, 'shooter HUD overlays keep tracking canvas-relative aim');
    assert.equal(session.mouse.y, 18);
    assert.equal(session.mouse.active, true);
    assert.equal(canvas.handlers.pointermove, undefined, 'the shooter has one overlay-wide aim listener');
    overlay.emit('pointerleave', 70, 36, { pointerType: 'pen' });
    assert.equal(session.mouse.active, false);
    assert.equal(sandbox.document.activeElement, canvas, 'launching a game moves focus away from setup fields into the game');
    const tab = { code: 'Tab', preventDefault() {}, target: canvas };
    canvas.focus();
    session.handlers.keydown(tab);
    assert.equal(sandbox.document.activeElement, summary, 'results summary is reachable from the game with Tab');
    session.handlers.keydown(tab);
    assert.equal(sandbox.document.activeElement, exit);
    session.handlers.keydown(tab);
    assert.equal(sandbox.document.activeElement, summary, 'results focus wraps without entering hidden gameplay controls');
    session.handlers.keydown({ code: 'KeyQ', target: canvas });
    assert.equal(refills, 0, 'finished games never open refill questions');
    assert.equal(session.keys.size, 0, 'finished games ignore movement input');
    session.over = false; session.game = {};
    for (const [tagName, type] of [['BUTTON', ''], ['INPUT', 'checkbox'], ['INPUT', 'range'], ['SELECT', '']]) {
        const control = new Element(); control.tagName = tagName; control.type = type;
        control.closest = () => null;
        control.focus(); session.keys.clear();
        session.handlers.keydown({ code: 'KeyW', target: control });
        assert.ok(session.keys.has('KeyW'), `${type || tagName} focus does not swallow WASD`);
        assert.equal(sandbox.document.activeElement, canvas, 'movement reclaims gameplay focus');
    }
    const text = new Element(); text.tagName = 'INPUT'; text.type = 'number';
    session.keys.clear();
    session.handlers.keydown({ code: 'KeyW', target: text });
    assert.equal(session.keys.size, 0, 'intentional text and numeric input editing remains isolated');
    canvas.emit('pointerdown', 30, 40, { button: 0 });
    canvas.emit('pointercancel', 30, 40, { button: -1 });
    assert.equal(session.mouse.pressed, false, 'cancel before the next game tick discards pending canvas clicks');
    canvas.emit('pointerdown', 30, 40, { button: 2 });
    canvas.emit('lostpointercapture', 30, 40, { button: -1 });
    assert.equal(session.mouse.rdown, false);
    assert.equal(session.mouse.rpressed, false, 'lost capture releases secondary aim actions');
    canvas.emit('pointerdown', 30, 40, { button: 0, buttons: 1 });
    canvas.emit('pointerdown', 30, 40, { button: 2, buttons: 3 });
    canvas.emit('pointerup', 30, 40, { button: 2, buttons: 1 });
    assert.equal(session.mouse.down, true, 'releasing secondary aim does not release a still-held primary button');
    canvas.emit('pointerdown', 30, 40, { button: 2, buttons: 3 });
    canvas.emit('pointerup', 30, 40, { button: 2, buttons: 0 });
    assert.equal(session.mouse.down, false, 'the final pointer release clears primary aim after chorded mouse buttons');
    assert.equal(session.mouse.rdown, false);
    canvas.emit('pointerdown', 30, 40, { button: 2, buttons: 2 });
    canvas.emit('pointerup', 30, 40, { button: 0, buttons: 0 });
    assert.equal(session.mouse.rdown, false, 'a final primary release also clears previously held secondary aim');
    session.justPressed.add('Space'); session.mouse.pressed = true;
    session.handlers.blur();
    assert.equal(session.justPressed.size, 0);
    assert.equal(session.mouse.pressed, false, 'returning to the game cannot consume an action queued before focus loss');
}

for (const reward of [5, 40, 65, 100]) {
    const session = Object.create(A.Session.prototype);
    session.reward = reward;
    session.game = { res: new A.Resource('Energy', '#fff', 100, 0) };
    session.sfx = session.toast = () => {};
    assert.equal(session.refill(), reward);
    assert.equal(session.game.res.value, reward, 'a correct answer adds exactly the configured energy');
}

const appSource = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
vm.runInContext(appSource.slice(appSource.indexOf('    class AppOrchestrator {'), appSource.indexOf('    window.NexusApp =')) + '\nwindow.TestApp = AppOrchestrator;', sandbox);
{
    const app = Object.create(sandbox.window.TestApp.prototype), canvas = new Element();
    app.waitingRunner = { running: true };
    const hops = [];
    app.waitingHop = (...direction) => hops.push(direction);
    const event = (type, pointerId, x, extra = {}) => ({ type, pointerId, clientX: x, clientY: 20, currentTarget: canvas, preventDefault() {}, ...extra });
    app.beginWaitingHop(event('pointerdown', 1, 20));
    app.beginWaitingHop(event('pointerdown', 2, 90, { isPrimary: false }));
    app.finishWaitingHop(event('pointerup', 2, 90));
    assert.equal(hops.length, 0, 'a second finger cannot complete the active warm-up gesture');
    app.finishWaitingHop(event('pointerup', 1, 80));
    assert.equal(hops[0][0], 1, 'the owning finger still performs its intended swipe');
    app.beginWaitingHop(event('pointerdown', 3, 20));
    app.finishWaitingHop(event('lostpointercapture', 3, 20));
    assert.equal(hops.length, 1, 'lost capture cannot trigger an unintended hop');
    assert.equal(app.waitingRunner.pointer, null);
}
async function checkPracticeGrading() {
    const app = Object.create(sandbox.window.TestApp.prototype);
    const content = new Element();
    const find = (element, id) => element.id === id ? element : element.children.map(child => find(child, id)).find(Boolean);
    sandbox.document.getElementById = id => id === 'arcade-game-content' ? content : find(content, id);
    sandbox.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } };
    app.practiceTestCards = [{ front: 'One minus three?', back: '-2' }];
    app.practiceTestDeckCards = [...app.practiceTestCards, { front: 'Duplicate', back: '-2' }];
    app.practiceTestQuestionTypes = ['multiple-choice'];
    app.practiceTestAnswers = [];
    app.arcadeQuestionIndex = app.arcadeScore = 0;
    app.renderPracticeTestQuestion();
    assert.equal(app.practiceTestQuestionTypes[0], 'written', 'identical answers fall back to written questions');
    const form = find(content, 'practice-test-answer-form');
    assert.ok(find(content, 'practice-test-written-answer'), 'written questions actually render a labeled answer field');
    form.values = { answer: '2' };
    await app.submitPracticeTestAnswer(form);
    assert.equal(app.arcadeScore, 0, 'a positive answer cannot match a negative one');
    app.renderPracticeTestQuestion();
    const retry = find(content, 'practice-test-answer-form');
    retry.values = { answer: ' -2 ' };
    await app.submitPracticeTestAnswer(retry);
    assert.equal(app.arcadeScore, 1);
    app.practiceTestGroups = [[{ front: 'A', back: 'one' }, { front: 'B', back: 'two' }]];
    await assert.rejects(app.submitPracticeTestAnswer({ dataset: { questionType: 'matching', defOrder: '[0,1]' }, values: { match0: '', match1: '1' } }), /every term/);
}
{
    let saved = 0, left = 0;
    sandbox.window.NexusApp = { saveGameSummary: async () => { saved++; } };
    for (const testing of [false, true]) {
        const session = Object.create(A.Session.prototype);
        session.canvas = new Element();
        session.overlay = new Element();
        session.keys = new Set(); session.justPressed = new Set(); session.mouse = {};
        session.practice = true; session.testing = testing; session.over = false;
        session.user = { id: 'me' }; session.roster = new Map();
        session.standings = () => [{ id: 'me', n: 'Me', s: 4, g: 0 }];
        session.reportScore = session.closeQuestion = session.renderResults = session.sfx = () => {};
        session.onLeave = () => left++;
        session.bind();
        session.mode = 'skyline';
        session.game = { cp: { id: 2 }, testTeleport: index => { session.destination = index; } };
        let returns = 0;
        session.game.returnToCheckpoint = () => returns++;
        const checkpoint = new Element(); checkpoint.classList.add('mpg-checkpoint');
        const returnClick = () => session.overlay.handlers.click[0]({ target: { closest: () => checkpoint } });
        session.countdown = -.013;
        returnClick();
        assert.equal(returns, 1, 'checkpoint button works after countdown overshoots zero');
        for (const [flag, blocked] of [['countdown', 1], ['question', {}], ['paused', true], ['over', true]]) {
            const previous = session[flag];
            session[flag] = blocked; returnClick(); session[flag] = previous;
            assert.equal(returns, 1, `${flag} still blocks checkpoint actions`);
        }
        const select = { dataset: { testBiome: '' }, value: '0' };
        session.overlay.querySelector = selector => selector === '[data-test-biome]' ? select : null;
        const teleport = new Element(); teleport.dataset.testAction = 'checkpoint';
        session.overlay.handlers.click[0]({ target: { closest: () => teleport } });
        assert.equal(session.destination, testing ? 2 : undefined, 'checkpoint tools are gated to staff sessions');
        session.destination = undefined;
        select.value = '1';
        session.overlay.handlers.change[0]({ target: select });
        assert.equal(session.destination, testing ? 1 : undefined, 'selecting a biome immediately teleports only in staff tests');
        const leave = new Element();
        leave.classList.add('mpg-leave');
        session.overlay.handlers.click[0]({ target: { closest: () => leave } });
        if (testing) assert.equal(session.over, false, 'Close test exits without finishing or saving');
        else {
            assert.equal(session.over, true, 'End game finishes a solo session');
            session.finish();
            assert.equal(saved, 1, 'results save exactly once');
        }
    }
    assert.equal(left, 1, 'only testing leaves directly');
    assert.equal(saved, 1, 'testing never saves a solo result');
    delete sandbox.window.NexusApp;
}
{
    const app = Object.create(sandbox.window.TestApp.prototype);
    const body = new Element();
    const overlay = new Element();
    const modal = new Element();
    const background = new Element();
    background.inert = false;
    const alreadyInert = new Element();
    alreadyInert.inert = true;
    overlay.parentElement = { children: [background, alreadyInert, overlay] };
    overlay.classList.add('hidden');
    modal.id = 'audit-modal';
    const heading = new Element();
    const input = new Element();
    input.tagName = 'INPUT';
    const close = new Element();
    const save = new Element();
    const launcher = new Element();
    modal.querySelector = selector => selector === 'h2' ? heading : input;
    modal.querySelectorAll = () => [close, input, save];
    overlay.querySelector = () => modal;
    const study = new Element();
    const elements = { 'modal-container': overlay, 'audit-modal': modal, 'active-study-area': study };
    sandbox.document.body = body;
    sandbox.document.getElementById = id => elements[id];
    sandbox.document.querySelectorAll = () => [modal];
    sandbox.Router = { activeRoute: 'flashcard' };
    launcher.focus();
    app.openModal('audit-modal');
    assert.equal(sandbox.document.activeElement, input);
    assert.equal(modal.attributes.role, 'dialog');
    assert.equal(modal.attributes['aria-labelledby'], 'audit-modal-title');
    assert.equal(background.inert, true, 'dialogs make background content unfocusable');
    save.focus();
    app.handleKeydown({ key: 'Tab', target: input, preventDefault() {} });
    assert.equal(sandbox.document.activeElement, close);
    app.handleKeydown({ key: 'Tab', shiftKey: true, target: input, preventDefault() {} });
    assert.equal(sandbox.document.activeElement, save);
    const nativeClassSelect = new Element();
    nativeClassSelect.tagName = 'SELECT';
    nativeClassSelect.tabIndex = -1;
    modal.querySelectorAll = () => [close, nativeClassSelect, input, save];
    input.focus();
    app.handleKeydown({ key: 'Tab', shiftKey: true, target: input, preventDefault() {} });
    assert.equal(sandbox.document.activeElement, close, 'Shift+Tab skips the native backing select of a searchable class dropdown');
    app.handleKeydown({ key: 'Escape', target: input, preventDefault() {} });
    assert.equal(sandbox.document.activeElement, launcher, 'closing a dialog restores its launcher');
    assert.equal(background.inert, false);
    assert.equal(alreadyInert.inert, true, 'closing a dialog preserves earlier inert state');
    let reveals = 0;
    app.revealCard = () => reveals++;
    const target = { tagName: 'CANVAS', closest: () => null };
    body.classList.add('mpg-active');
    app.handleKeydown({ key: ' ', code: 'Space', target, preventDefault() {} });
    body.classList.remove('mpg-active');
    sandbox.Router.activeRoute = 'gpa';
    app.handleKeydown({ key: ' ', code: 'Space', target, preventDefault() {} });
    assert.equal(reveals, 0, 'hidden study sessions cannot react to game or other-page shortcuts');
}
const history = A.util.questionHistoryMarkup([{ prompt: '<img>', answer: '<script>', chosen: 'wrong', correct: false }, { prompt: 'Q', answer: 'A', correct: null }]);
assert.ok(history.includes('&lt;img&gt;') && history.includes('&lt;script&gt;') && history.includes('Skipped'));
assert.ok(!history.includes('<script>'));
console.log('SQL constraint naming, HUD defaults, 55-degree/60% joystick thresholds, guarded multi-touch actions, Jump buttons, and HUD disclosure passed.');
console.log('Modal/game-result focus, background input isolation and escaped shared question summaries passed.');

(async () => {
    await checkPracticeGrading();
    const app = Object.create(sandbox.window.TestApp.prototype);
    const card = new Element();
    const handlers = {};
    const message = {};
    sandbox.document.getElementById = id => id === 'current-flashcard' ? card : id === 'hosted-game-message' ? message : null;
    sandbox.document.addEventListener = (type, handler) => { handlers[type] = handler; };
    app.hideCourseSuggestions = () => {};
    let flips = 0;
    app.revealCard = () => flips++;
    app.bindFlashcardInteraction();
    const event = { target: { closest: selector => selector === '#current-flashcard' ? card : null }, detail: 1 };
    card.emit('pointerdown', 20, 20, { button: 0 });
    handlers.pointermove({ pointerId: 1, clientX: 35, clientY: 20 });
    await app.handleClick(event);
    assert.equal(flips, 0, 'scroll/drag gestures cannot flip cards');
    card.emit('pointerdown', 20, 20, { button: 0 });
    handlers.pointerup({ pointerId: 1, clientX: 25, clientY: 20 });
    await app.handleClick(event);
    assert.equal(flips, 1, 'deliberate taps still flip');
    await app.handleClick({ ...event, detail: 2 });
    assert.equal(flips, 1, 'second click of a double click cannot undo the first flip');
    card.emit('pointerdown', 20, 20, { button: 0 });
    handlers.pointercancel({ pointerId: 1 });
    await app.handleClick(event);
    assert.equal(flips, 1, 'cancelled touches cannot flip');
    card.emit('pointerdown', 20, 20, { button: 0 });
    card.emit('pointerdown', 20, 20, { button: 0, pointerId: 2, isPrimary: false });
    await app.handleClick(event);
    assert.equal(flips, 1, 'multi-finger gestures cannot flip');
    await app.handleClick({ ...event, detail: 0 });
    assert.equal(flips, 2, 'keyboard activation remains available');

    for (const id of ['host-game-form', 'join-game-form']) {
        const button = { disabled: false };
        const form = { id, dataset: {}, querySelector: () => button };
        let calls = 0, finish;
        app.hostGame = app.joinGame = () => { calls++; return new Promise(resolve => { finish = resolve; }); };
        const event = { target: form, preventDefault() {} };
        const first = app.handleSubmit(event);
        await app.handleSubmit(event);
        assert.equal(calls, 1, 'repeated taps cannot create/join multiple rooms');
        assert.equal(button.disabled, true);
        finish();
        await first;
        assert.equal(button.disabled, false);
        assert.equal(form.dataset.connecting, undefined);
        const next = app.handleSubmit(event);
        assert.equal(calls, 2, 'controls recover after the request completes');
        finish();
        await next;
    }
    console.log('Intentional flashcard taps, drag/cancel/multi-touch guards and duplicate room-submit protection passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
