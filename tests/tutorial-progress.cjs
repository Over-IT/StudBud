const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8');
const state = { courses: [], assignments: [], flashcards: [], settings: {} };
const saveEvents = [];
const sandbox = {
    window: {},
    AppState: {
        get: key => state[key],
        set: (key, value) => { state[key] = value; saveEvents.push(key); }
    },
    document: { getElementById: () => ({}) },
    Map,
    Set
};
vm.createContext(sandbox);
vm.runInContext(source.slice(source.indexOf('    class AppOrchestrator'), source.indexOf('    window.NexusApp ='))
    + '\nglobalThis.app = Object.create(AppOrchestrator.prototype);', sandbox);
const app = sandbox.app;
app.tutorialCompletedSteps = new Set();
app.tutorialInitialAnswers = new Map();
app.completeTutorialAction = index => app.tutorialCompletedSteps.add(index);
app.endTutorialUI = () => saveEvents.push('end-tour');
app.syncTutorialUI = () => saveEvents.push('sync-tour');
app.finishTutorial();
assert.deepEqual(saveEvents, ['settings', 'end-tour', 'sync-tour'], 'dismissal saves before closing the tour');
assert.equal(state.settings.tutorialSeen, true);
assert.equal(state.settings.tutorialVersion, 4);
saveEvents.length = 0;
const check = (index, expected) => {
    app.tutorialStep = index;
    app.checkTutorialProgress();
    assert.equal(app.tutorialCompletedSteps.has(index), expected, app.tutorialSteps()[index].title);
};
check(1, false);
state.courses.push({ code: 'math' });
check(1, true);
check(2, false);
state.assignments.push({ title: 'Homework', courseCode: 'math', dueDate: '2026-10-22' });
check(2, true);
check(3, false);
state.settings.plannerDailyMinutes = 5;
check(3, false);
state.settings.plannerDailyMinutes = 45;
check(3, true);
app.tutorialCompletedSteps.delete(3);
delete state.settings.plannerDailyMinutes;
state.settings.plannerAvailabilityConfigured = true;
check(3, true);
assert.equal(app.tutorialSteps()[3].change, '#planner-current-minutes');
assert.match(source, /if \(step.goal === 'budget'\) \{\s*this.openPlannerTime\(\);/,
    'Try it explicitly opens the today time control, rather than focusing a hidden field');
check(4, false);
app.dashboardSprintAssignmentId = 'homework';
check(4, true);
state.flashcards = [{ id: 'math-deck', cards: [{ id: 'first', front: 'One', back: '1' }] }];
check(5, false);
state.flashcards[0].cards.push({ id: 'second', front: 'Two', back: '2' }, { id: 'third', front: 'Three', back: '3' });
check(5, true);
app.tutorialInitialAnswers.set('math-deck/first', 7);
state.flashcards[0].cards[0].practiceStats = { attempts: 7 };
check(6, false);
state.flashcards[0].cards[0].practiceStats.attempts++;
check(6, true);
check(7, false);
state.settings.startPage = 'planner';
check(7, true);
assert.match(source, /\['state:changed', 'state:restored', 'courses:updated', 'assignments:updated', 'flashcards:updated'\]/);
const studentSteps = app.tutorialSteps();
for (const route of ['dashboard', 'gpa', 'grade-scenarios', 'analytics', 'planner', 'tasks', 'calendar', 'schedule',
    'study-manage', 'importer', 'flashcard', 'study-discover', 'exam-arcade', 'multiplayer', 'friends',
    'leaderboard', 'profile', 'inventory', 'shop', 'settings', 'settings-school', 'settings-data', 'appearance', 'sound', 'about']) {
    assert.ok(studentSteps.some(step => step.route === route), `the guide covers ${route}`);
}
assert.ok(studentSteps.some(step => step.sel === '.finals-calculator'));
assert.ok(!studentSteps.some(step => step.route === 'admin'), 'student tutorials never navigate to staff tools');
app.canAccessStaff = true;
app.classrooms = { available: () => true };
assert.ok(app.tutorialSteps().some(step => step.route === 'admin'));
assert.ok(app.tutorialSteps().some(step => step.route === 'classes'), 'available classrooms have a real route');
app.activeTutorialSteps = app.tutorialSteps();
app.classrooms.available = () => false;
app.canAccessStaff = false;
assert.ok(app.tutorialSteps().some(step => step.route === 'admin'), 'active tour topics stay stable if access or connectivity changes');
console.log('Tutorial checks saved setup, real deadlines, valid budgets, selected work, three usable cards and a new rated answer; opening controls is not completion.');
