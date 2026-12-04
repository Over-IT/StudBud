const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const state = { courses: [], assignments: [], settings: {}, profile: {} };
const nodes = new Map();
const node = id => {
    if (!nodes.has(id)) nodes.set(id, {
        value: '', innerHTML: '', textContent: '', disabled: false,
        classList: { remove() {} }, setAttribute() {}
    });
    return nodes.get(id);
};
const sandbox = {
    console, Date, Math, Map, Set, window: {},
    document: { addEventListener() {}, querySelectorAll: () => [], getElementById: node },
    AppState: {
        get: key => state[key],
        saveGradeGoals(courses, settings) { state.courses = courses; state.settings = settings; }
    }
};
vm.createContext(sandbox);
for (const file of ['parkwayData.js', 'gpaCalculator.js']) vm.runInContext(read(file), sandbox);
const source = read('app.js');
vm.runInContext(source.slice(source.indexOf('    function localDateKey'), source.indexOf('    window.NexusApp ='))
    + '\nglobalThis.app = Object.create(AppOrchestrator.prototype);', sandbox);
const app = sandbox.app;
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-7, `${actual} != ${expected}`);
const course = { code: 'math', title: '<Math>', credits: 1, categories: [] };
assert.deepEqual({ ...app.calculateFinalExamScore(80, 84, 20) }, { status: 'attainable', requiredScore: 100 });
assert.deepEqual({ ...app.calculateFinalExamScore(80, 85, 20) }, { status: 'impossible', requiredScore: 105 });
assert.equal(app.calculateFinalExamScore(100, 80, 20).status, 'already-secured');
assert.equal(app.calculateFinalExamScore(80, 84, 0).status, 'impossible');
assert.equal(app.calculateFinalExamScore(85, 84, 0).status, 'already-secured');
assert.equal(app.calculateFinalExamScore(80, 84, 100).requiredScore, 84);
assert.equal(app.calculateFinalExamScore(80, 84, 101).status, 'invalid');
for (const value of [NaN, Infinity, -1]) {
    assert.equal(app.calculateFinalExamScore(value, 80, 20).status, 'invalid');
}
close(app.calculateFinalExamScore(103, 100, 20).requiredScore, 88);
assert.equal(app.calculateFinalExamScore(103, 80, 20).status, 'already-secured');
assert.equal(app.calculateFinalExamScore(103, 103, 20).status, 'impossible');
close(app.calculateFinalExamScore(110, 102, 20).requiredScore, 70);
assert.equal(app.calculateFinalExamScore(103, 101, 0).status, 'already-secured');
assert.equal(app.calculateFinalExamScore(103, 101, 100).status, 'impossible');
assert.equal(app.calculateFinalExamScore(103, -1, 20).status, 'invalid');
assert.equal(app.calculateFinalExamScore(103, 100, -1).status, 'invalid');
node('finals-current-grade').value = '80';
node('finals-target-grade').value = '84';
node('finals-exam-weight').value = '20';
app.updateFinalsCalculator();
assert.equal(node('finals-calculator-result').textContent, 'You need at least 100.00% on the final.');
node('finals-exam-weight').value = '101';
app.updateFinalsCalculator();
assert.match(node('finals-calculator-result').textContent, /non-negative grades.*0 to 100/);
node('finals-exam-weight').value = '';
app.updateFinalsCalculator();
assert.equal(node('finals-calculator-range').textContent, '', 'incomplete input clears stale projections');
const scored = (id, earned, maxPoints, extra = {}) => ({
    id, courseCode: 'math', title: id, graded: true, pointsEarned: earned, maxPoints, ...extra
});
const future = (id, maxPoints, extra = {}) => ({
    id, courseCode: 'math', title: id, kind: 'test', graded: false, status: 'pending', maxPoints, ...extra
});
const required = (items, target, assignments, c = course) => app.requiredCourseScore(c, items, target, assignments);

{
    state.profile = { school: 'other', currentTerm: 'S1', academicYearStart: 2026 };
    state.courses = [
        { ...course, term: 'FY', targetPct: 90, categories: [{ id: 'tests', weight: 80 }, { id: 'hw', weight: 20 }] },
        { code: 'empty', title: 'No grades or target', term: 'S1' },
        { code: 's2', title: 'Semester 2 only', term: 'S2' }
    ];
    state.assignments = [
        scored('first-tests', 80, 100, { categoryId: 'tests', dueDate: '2026-10-01' }),
        scored('first-hw', 100, 100, { categoryId: 'hw', dueDate: '2026-10-01' }),
        scored('second-tests', 0, 100, { categoryId: 'tests', dueDate: '2027-03-01' })
    ];
    const saved = JSON.stringify(state);
    app.renderFinalsCalculator();
    assert.match(node('finals-course').innerHTML, /&lt;Math&gt;/);
    assert.doesNotMatch(node('finals-course').innerHTML, /Semester 2 only/);
    node('finals-course').value = 'math';
    app.handleChange({ target: { id: 'finals-course', value: 'math' } });
    assert.equal(node('finals-current-grade').value, '84', 'uses semester-specific category-weighted grades');
    assert.equal(node('finals-target-grade').value, '90');
    assert.equal(node('finals-current-grade').readOnly, true);
    node('finals-exam-weight').value = '40';
    app.updateFinalsCalculator();
    assert.match(node('finals-calculator-result').textContent, /99.00%/);
    node('finals-current-source').value = 'manual';
    app.handleChange({ target: { id: 'finals-current-source' } });
    node('finals-current-grade').value = '93.12345';
    app.renderFinalsCalculator();
    assert.equal(node('finals-current-grade').value, '93.12345', 'refreshes preserve manual overrides');
    assert.equal(node('finals-target-grade').value, '90', 'manual current grade can be combined with an automatic target');
    assert.equal(node('finals-current-grade').readOnly, false);
    node('finals-current-source').value = 'auto';
    app.updateFinalsCalculator();
    assert.equal(node('finals-current-grade').value, '84', 'automatic mode restores the live value');
    assert.equal(JSON.stringify(state), saved, 'calculator never writes scores or targets');
    state.courses[0].targetPct = 0;
    state.assignments[0].pointsEarned = 50;
    app.renderFinalsCalculator();
    assert.equal(node('finals-current-grade').value, '60', 'automatic grades refresh after score changes');
    assert.equal(node('finals-target-grade').value, '0', 'a saved zero target remains valid');
    node('finals-course').value = 'empty';
    app.handleChange({ target: { id: 'finals-course', value: 'empty' } });
    assert.equal(node('finals-current-grade').value, '');
    assert.equal(node('finals-target-grade').value, '');
    assert.match(node('finals-current-hint').textContent, /No graded work/);
    assert.match(node('finals-target-hint').textContent, /No saved class target/);
    node('finals-course').value = 'math';
    app.handleChange({ target: { id: 'finals-course', value: 'math' } });
    state.courses = [];
    app.renderFinalsCalculator();
    assert.equal(node('finals-course').value, '');
    assert.equal(node('finals-current-grade').value, '', 'removed classes cannot leave stale automatic grades');
    assert.equal(node('finals-current-source').disabled, true);
    state.assignments = [];
    state.profile = {};
}

const exam = future('exam', 100);
let assignments = [scored('past', 80, 100), exam];
let result = required([exam], 90, assignments);
assert.equal(result.status, 'attainable');
close(result.requiredPct, 100);
close(result.maximum, 90);
assert.equal(required([exam], 91, assignments).status, 'impossible');
assert.equal(required([exam], 40, assignments).status, 'already-secured');
assert.equal(required([exam], NaN, assignments).status, 'no-target');
assert.equal(required([], 90, assignments).status, 'no-work');
assert.equal(required([future('unknown', '')], 90, assignments).status, 'unknown-points');
for (const points of [0, -10, null, undefined, Infinity, 'invalid']) {
    assert.equal(required([future('invalid', points)], 90, assignments).status, 'unknown-points');
}
assert.equal(required([exam], 90, assignments).maxPoints, 100, 'the same saved item is not counted twice');
assert.equal(required([exam], 75, [exam]).requiredPct, 75, 'no scored work uses the real first assessment');
assert.equal(required([future('other', 100, { courseCode: 'other' })], 90, assignments).status, 'no-work');
assert.equal(required([{ ...exam, dismissed: true }], 90, assignments).status, 'no-work');
assert.equal(required([scored('graded', 0, 100)], 90, assignments).status, 'no-work', 'a graded zero is not future points');
const waiting = future('waiting', 100, { status: 'completed' });
assert.equal(required([waiting], 90, [scored('past', 80, 100), waiting]).status, 'attainable', 'awaiting grades are included without a new work action');
const multi = [future('short', 10), future('long', 90)];
result = required(multi, 85, [scored('past', 80, 100), ...multi]);
close(result.requiredPct, 90);
close(result.maxPoints, 100);
const malformed = [scored('bad', 'invalid', 100), scored('negative', 999, -1), scored('valid', 8, 10)];
close(app.calculateCourseGrade(course, malformed), 80);
close(app.calculateCourseGrade(course, [scored('past', 80, 100), scored('bonus', 10, 0)]), 90);
close(required([exam], 90, [scored('past', 80, 100), scored('bonus', 10, 0), exam]).requiredPct, 90);

const weighted = {
    ...course,
    categories: [{ id: 'tests', weight: 80 }, { id: 'hw', weight: 20 }, { id: 'ignored', weight: 0, excluded: true }]
};
const test = future('test', 100, { categoryId: 'tests' });
assignments = [
    scored('old-test', 70, 100, { categoryId: 'tests' }),
    scored('homework', 100, 100, { categoryId: 'hw' }), test
];
close(app.calculateCourseGrade(weighted, assignments), 76);
result = required([test], 84, assignments, weighted);
assert.equal(result.status, 'attainable');
close(result.requiredPct, 90);
close(result.maximum, 88);
assert.equal(required([test], 89, assignments, weighted).status, 'impossible');
// Activating a previously ungraded category changes the normalization denominator.
result = required([test], 80, [scored('homework', 100, 100, { categoryId: 'hw' }), test], weighted);
close(result.requiredPct, 75);
const hw = future('next-hw', 20, { categoryId: 'hw' });
result = required([test, hw], 84, [...assignments, hw], weighted);
const pct = result.requiredPct;
const simulated = assignments.filter(item => item.id !== test.id).concat(
    { ...test, graded: true, pointsEarned: pct },
    { ...hw, graded: true, pointsEarned: pct / 100 * 20 }
);
close(app.calculateCourseGrade(weighted, simulated), 84);
for (const item of [
    future('excluded', 100, { categoryId: 'ignored' }),
    future('uncategorized', 100),
    future('stale-category', 100, { categoryId: 'deleted' })
]) assert.equal(required([item], 90, assignments, weighted).status, 'no-work');
assert.equal(app.calculateCourseGrade(weighted, [scored('uncategorized', 100, 100)]), null,
    'a fully weighted course must not fall back to a points grade for zero-weight work');
const partial = { ...course, categories: [{ id: 'tests', weight: 60 }] };
result = required([exam], 90, [scored('old-test', 80, 100, { categoryId: 'tests' }), exam], partial);
assert.equal(result.status, 'impossible');
close(result.requiredPct, 105);
close(result.maximum, 88);
const excluded = { ...course, categories: [{ id: 'ignore', weight: 0, excluded: true }] };
close(app.calculateCourseGrade(excluded, [scored('valid', 9, 10), scored('excluded', 0, 100, { categoryId: 'ignore' })]), 90);

// Render only real saved work and make each assumption explicit.
assignments = [
    scored('past', 80, 100),
    future('<exam>', 100, { title: '<Exam>', dueDate: '2026-10-22' }),
    future('unknown', null),
    future('dismissed', 9999, { dismissed: true }),
    waiting
];
const before = JSON.stringify(assignments);
let markup = app.courseTargetGuidance({ ...course, targetPct: 90 }, assignments);
assert.match(markup, /2 saved ungraded items/);
assert.match(markup, /completed item awaiting a grade/);
assert.match(markup, /no valid possible points/);
assert.match(markup, /&lt;Exam&gt;/);
assert.match(markup, /data-id="&lt;exam&gt;"/);
assert.match(markup, /only this item is added/);
assert.match(markup, /not a final-semester prediction/);
assert.doesNotMatch(markup, /data-id="waiting"|data-id="dismissed"/);
assert.equal(JSON.stringify(assignments), before, 'projections never mutate real scores');
markup = app.courseTargetGuidance({ ...course, targetPct: 75 }, [scored('past', 80, 100), exam]);
assert.match(markup, /Currently meeting/);
assert.match(markup, /Need at least 70.00%/);
markup = app.courseTargetGuidance({ ...course, targetPct: 91 }, [scored('past', 80, 100), exam]);
assert.match(markup, /Not reachable with this work alone/);
markup = app.courseTargetGuidance({ ...course, targetPct: 40 }, [scored('past', 80, 100), exam]);
assert.match(markup, /Even 0%/);
assert.match(app.courseTargetGuidance(course, assignments), /Choose a target/);

// GPA preview, locks, cancellation and atomic apply retain their original contract.
state.courses = [
    { ...course, targetPct: 87.5, targetLocked: true },
    { ...course, code: 'science', title: 'Science', isWeighted: true, targetPct: 90 }
];
state.assignments = [scored('past', 80, 100), exam];
state.settings = { gradeGoalSource: 'gpa', gradeGoalWeight: 'weighted', gradeGoalGpa: 3.5 };
const saved = JSON.stringify(state);
app.openGradeGoals();
assert.equal(JSON.stringify(state), saved, 'opening and previewing do not save targets');
assert.equal(app.gpaGoalPreview.courses[0].targetPct, 87.5, 'preview preserves exact locked targets');
assert.equal(app.gpaGoalPreview.reachable, true);
assert.match(node('solver-output-percentage').textContent, /Targets are a plan, not earned grades/);
assert.match(node('solver-course-breakdown').innerHTML, /How to reach this class target/);
app.closeModal = () => {};
app.renderUI = () => {};
app.closeModal(); // Cancel without Apply: only the draft exists.
assert.equal(JSON.stringify(state), saved);
const desired = node('desired-gpa');
desired.value = '5';
app.solveTargetGPA();
assert.equal(node('apply-grade-goals-btn').disabled, true);
assert.equal(app.gpaGoalPreview.courses[0].targetPct, 87.5);
assert.throws(() => app.applyGradeGoals(), /reachable GPA/);
assert.equal(JSON.stringify(state), saved);
desired.value = '3.5';
app.solveTargetGPA();
app.applyGradeGoals();
assert.equal(state.courses[0].targetPct, 87.5);
assert.equal(state.courses[0].targetLocked, true);
assert.equal(state.settings.gradeGoalGpa, 3.5);
assert.equal(app.gpaGoalDraft, null);
// Grade-first mode calculates GPA without overwriting manually set percentages.
state.settings = { gradeGoalSource: 'grades', gradeGoalWeight: 'unweighted' };
app.openGradeGoals();
app.gpaGoalDraft.get('science').targetPct = 91.25;
app.solveTargetGPA();
assert.equal(node('desired-gpa').readOnly, true);
assert.equal(app.gpaGoalPreview.courses[1].targetPct, 91.25);
app.applyGradeGoals();
assert.equal(state.courses[1].targetPct, 91.25);
assert.equal(state.settings.gradeGoalSource, 'grades');
assert.equal(state.settings.gradeGoalGpa, null);
state.settings = { gradeGoalSource: 'gpa', gradeGoalWeight: 'weighted', gradeGoalGpa: 3 };
app.openGradeGoals();
const edit = (dataset, value, checked = false) => app.handleChange({
    target: { dataset, value, checked, matches: () => true, checkValidity: () => true }
});
edit({ goalGrade: 'science' }, '92.25');
assert.equal(app.gpaGoalDraft.get('science').targetLocked, true, 'editing a GPA suggestion locks the exact target');
assert.equal(app.gpaGoalPreview.courses[1].targetPct, 92.25);
edit({ goalGrade: 'science' }, '');
assert.equal(app.gpaGoalDraft.get('science').targetLocked, false, 'clearing a GPA target returns it to automatic balancing');
assert.equal(app.gpaGoalPreview.reachable, true);
edit({ goalLock: 'math' }, '', false);
assert.equal(app.gpaGoalPreview.courses[0].targetLocked, false, 'unlocking rebalances instead of preserving a stale fixed target');
assert.equal(state.courses[0].targetLocked, true, 'lock toggles remain preview-only until Apply');
// A class-card goal shortcut edits only the goal, independently of class metadata.
sandbox.AppState.updateCourse = (code, changes) => {
    state.courses = state.courses.map(course => course.code === code ? { ...course, ...changes } : course);
};
state.settings = { gradeGoalSource: 'grades' };
state.courses = [{
    code: 'goal', title: '<Goal class>', credits: 1, term: 'FY', isWeighted: true,
    categories: [{ id: 'tests', weight: 100 }], targetPct: null, icSectionIDs: ['123']
}];
const metadata = () => JSON.stringify(state.courses.map(({ targetPct, targetGrade, targetLocked, ...rest }) => rest));
const originalMetadata = metadata();
let opened;
app.openModal = id => { opened = id; };
const beforeGoal = JSON.stringify(state);
app.openCourseGoal('goal');
assert.equal(opened, 'course-goal-modal');
assert.equal(node('course-goal-name').textContent, '<Goal class>', 'class names are rendered as text');
assert.equal(node('course-goal-percent').value, '');
node('course-goal-percent').value = '92.25';
app.closeModal();
assert.equal(JSON.stringify(state), beforeGoal, 'canceling a goal dialog never saves');
app.saveCourseTarget('goal', '92.25');
assert.equal(state.courses[0].targetPct, 92.25);
assert.equal(metadata(), originalMetadata, 'saving a goal preserves all class metadata and Campus identity');
app.openCourseGoal('goal');
assert.equal(node('course-goal-percent').value, '92.25');
for (const invalid of ['NaN', '-1', '101', 'Infinity']) {
    const beforeInvalid = JSON.stringify(state);
    assert.throws(() => app.saveCourseTarget('goal', invalid), /target between/);
    assert.equal(JSON.stringify(state), beforeInvalid);
}
assert.throws(() => app.openCourseGoal('missing'), /no longer exists/);
assert.throws(() => app.saveCourseTarget('missing', '90'), /no longer exists/);
app.saveCourseTarget('goal', '0');
assert.equal(state.courses[0].targetPct, 0, 'zero is a valid goal, not an empty target');
app.saveCourseTarget('goal', ' ');
assert.equal(state.courses[0].targetPct, null);
assert.equal(state.courses[0].targetGrade, null);
assert.equal(state.courses[0].targetLocked, false);
state.settings = { gradeGoalSource: 'gpa', gradeGoalWeight: 'weighted', gradeGoalGpa: 3 };
app.saveCourseTarget('goal', '93.25');
assert.equal(state.courses[0].targetPct, 93.25, 'GPA balancing preserves the explicitly entered percentage');
assert.equal(state.courses[0].targetLocked, true);
assert.equal(metadata(), originalMetadata);
const html = read('index.html');
const goalDialog = html.slice(html.indexOf('<div id="course-goal-modal"'), html.indexOf('<div id="target-gpa-modal"'));
assert.match(goalDialog, /form="course-goal-form"/);
assert.match(goalDialog, /id="course-goal-percent"/);
assert.doesNotMatch(goalDialog, /id="course-(?:name|credits|term|manual-weighted)"/);
assert.match(source, /data-action="edit-course-goal"[^>]*aria-label="Edit grade target/);
assert.match(source, /action === 'edit-course-goal'\) this\.openCourseGoal\(id\)/);
assert.match(source, /form\.id === 'course-goal-form'\) this\.saveCourseTarget/);
{
    const savedState = { ...state };
    const originals = new Map();
    const stub = (name, value) => { originals.set(name, app[name]); app[name] = value; };
    state.courses = [course];
    state.assignments = Array.from({ length: 12 }, (_, index) => future(`work-${index}`, 10));
    state.settings = {};
    sandbox.Router = { selectedClassCode: 'math' };
    stub('schoolSemesterCourses', courses => courses);
    stub('semesterAssignments', items => items);
    stub('courseTargetGuidance', () => '');
    stub('assignmentStatusControl', () => '');
    stub('assignmentTimeMarkup', () => '<div class="assignment-time-progress">Time remaining</div>');
    stub('assessmentStudyButton', () => '');
    stub('updateAutomaticStudyDisplay', () => {});
    stub('getStudyRecommendations', () => [{
        title: '<Quiz>', courseCode: 'math', sessionMinutes: 25, remainingStudyMinutes: 75, sessionCount: 3,
        reason: '7 days until due. 2.41 points below the class target. Review missed answers.',
        studyMethod: 'Practice <without notes>'
    }]);
    app.renderClassDetail();
    let markup = node('class-detail-content').innerHTML;
    assert.equal((markup.match(/<tr class="assignment-row">/g) || []).length, 5, 'long class lists initially render only five items');
    assert.match(markup, /Show all 12 items/);
    assert.match(markup, /aria-expanded="false"/);
    assert.match(markup, /study-guidance-card/);
    assert.match(markup, /&lt;Quiz&gt;/);
    assert.match(markup, /<li>2\.41 points below the class target\.<\/li>/, 'guidance separates sentences without breaking decimal values');
    assert.match(markup, /Practice &lt;without notes&gt;/);
    app.expandedAssignmentLists = new Set(['class:math']);
    app.renderClassDetail();
    markup = node('class-detail-content').innerHTML;
    assert.equal((markup.match(/<tr class="assignment-row">/g) || []).length, 12);
    assert.match(markup, /aria-expanded="true">Show fewer/);
    app.expandedAssignmentLists.delete('class:math');
    app.renderClassDetail();
    assert.equal((node('class-detail-content').innerHTML.match(/<tr class="assignment-row">/g) || []).length, 5);
    assert.equal(state.assignments.length, 12, 'collapsing never removes saved assignments');
    assert.equal(app.assignmentListToggle(state.assignments.slice(0, 5), 'short'), '', 'short lists need no expand control');
    for (const [name, value] of originals) app[name] = value;
    Object.assign(state, savedState);
}
{
    const backgroundApp = Object.create(Object.getPrototypeOf(app));
    const rendered = [];
    for (const name of ['syncSchoolCalendar', 'syncPreferences', 'renderCourses', 'renderCampusPasteCourseOptions',
        'renderAcademicHistory', 'renderFinalsCalculator', 'renderAssignments', 'renderDailyPlanner', 'renderDecks', 'renderHostedGameDecks',
        'renderProfile', 'renderDashboard', 'renderGradeScenarios', 'setCloudChartControls', 'renderGradeProgress',
        'renderStudyAnalytics', 'renderClassDetail', 'renderCalendar', 'renderSchedulePage']) {
        backgroundApp[name] = () => rendered.push(name);
    }
    sandbox.Router.activeRoute = 'flashcard';
    backgroundApp.renderUI(true);
    assert.ok(rendered.includes('renderDecks'));
    assert.ok(!rendered.includes('renderGradeProgress'), 'study checkpoint updates do not rebuild hidden charts');
    assert.ok(!rendered.includes('renderAssignments'), 'inactive task lists are not rendered in the background');
    rendered.length = 0;
    sandbox.Router.activeRoute = 'analytics';
    backgroundApp.renderUI(true);
    assert.ok(rendered.includes('renderGradeProgress'), 'visible analytics still refreshes');
    assert.ok(rendered.includes('renderStudyAnalytics'));
    assert.ok(!rendered.includes('renderDecks'));
}
console.log('Grade target scores: points, weights, partial categories, impossible/unknown work, guidance and GPA locks/preview/apply passed.');
