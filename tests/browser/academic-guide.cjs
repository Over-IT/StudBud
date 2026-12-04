const assert = require('node:assert/strict');

module.exports = async function runAcademicGuideChecks(page) {
    const saved = await page.evaluate(() => structuredClone(window.NexusApp.AppState.state));
    const leaderboard = await page.evaluate(() => ({
        studyLeaderboardSnapshot: window.NexusApp.studyLeaderboardSnapshot,
        studyLeaderboardScope: window.NexusApp.studyLeaderboardScope,
        studyLeaderboardPeriod: window.NexusApp.studyLeaderboardPeriod
    }));
    try {
        await page.evaluate(() => {
            const app = window.NexusApp;
            app.AppState.saveStateChanges({
                profile: { ...app.AppState.get('profile'), school: 'other', currentTerm: 'S1', academicYearStart: 2026 },
                courses: [
                    { code: 'final-math', title: '<Math & science>', term: 'FY', credits: 1, targetPct: 90,
                        categories: [{ id: 'test', weight: 80 }, { id: 'hw', weight: 20 }] },
                    { code: 'final-empty', title: 'No grades yet', term: 'S1', credits: .5 },
                    { code: 'final-extra', title: 'Extra credit', term: 'S1', credits: .5, targetPct: 100 },
                    { code: 'final-s2', title: 'Semester 2 class', term: 'S2', credits: .5 }
                ],
                assignments: [
                    { id: 'final-test', courseCode: 'final-math', categoryId: 'test', title: 'Test',
                        graded: true, pointsEarned: 80, maxPoints: 100, dueDate: '2026-10-01' },
                    { id: 'final-hw', courseCode: 'final-math', categoryId: 'hw', title: 'Homework',
                        graded: true, pointsEarned: 100, maxPoints: 100, dueDate: '2026-10-01' },
                    { id: 'final-next-semester', courseCode: 'final-math', categoryId: 'test', title: 'Next semester',
                        graded: true, pointsEarned: 0, maxPoints: 100, dueDate: '2027-03-01' },
                    { id: 'extra-credit', courseCode: 'final-extra', title: 'Extra credit',
                        graded: true, pointsEarned: 103, maxPoints: 100, dueDate: '2026-10-01' }
                ]
            });
            app.semesterView = 'S1';
            app.Router.navigate('gpa');
            app.renderUI();
        });
        const academicData = () => page.evaluate(() => JSON.stringify({
            courses: window.NexusApp.AppState.get('courses'),
            assignments: window.NexusApp.AppState.get('assignments')
        }));
        const before = await academicData();
        const course = page.locator('#finals-course');
        await course.selectOption('final-math');
        assert.equal(await course.locator('option:checked').innerText(), '<Math & science>');
        assert.equal(await course.locator('option[value="final-s2"]').count(), 0);
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '84');
        assert.equal(await page.locator('#finals-target-grade').inputValue(), '90');
        assert.equal(await page.locator('#finals-current-grade').evaluate(field => field.readOnly), true);
        await page.locator('#finals-exam-weight').fill('40');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /99.00%/);
        assert.match(await page.locator('#finals-calculator-range').innerText(), /50.40% to 90.40%/);
        await page.locator('#finals-current-source').selectOption('manual');
        await page.locator('#finals-current-grade').fill('93.12345');
        await page.evaluate(() => window.NexusApp.renderUI());
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '93.12345');
        await page.locator('#finals-current-source').selectOption('auto');
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '84');
        await page.locator('#finals-target-source').selectOption('manual');
        await page.locator('#finals-target-grade').fill('85');
        await page.locator('#finals-exam-weight').fill('30');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /87.34%/,
            'required scores round upward, not below the requested goal');
        assert.equal(await academicData(), before, 'all calculator changes are hypothetical');
        await course.selectOption('final-extra');
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '103', 'saved extra-credit grades are not capped');
        await page.locator('#finals-exam-weight').fill('20');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /88.00%/);
        assert.match(await page.locator('#finals-calculator-range').innerText(), /82.40% to 102.40%/);
        await page.locator('#finals-current-source').selectOption('manual');
        await page.locator('#finals-current-grade').fill('110');
        await page.locator('#finals-target-source').selectOption('manual');
        await page.locator('#finals-target-grade').fill('102');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /70.00%/,
            'manual current and desired grades can both exceed 100%');
        await course.selectOption('final-math');
        await page.evaluate(() => window.NexusApp.AppState.updateCourse('final-math', { targetPct: 88 }));
        await page.locator('#finals-target-source').selectOption('auto');
        await page.waitForFunction(() => document.getElementById('finals-target-grade').value === '88');
        await page.locator('#school-semester-select').selectOption('S2');
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '0', 'automatic grades follow the semester switch');
        assert.equal(await course.locator('option[value="final-empty"]').count(), 0);
        await page.locator('#school-semester-select').selectOption('S1');
        await course.selectOption('final-empty');
        assert.equal(await page.locator('#finals-current-grade').inputValue(), '');
        assert.equal(await page.locator('#finals-target-grade').inputValue(), '');
        assert.match(await page.locator('#finals-current-hint').innerText(), /No graded work/);
        assert.match(await page.locator('#finals-target-hint').innerText(), /No saved class target/);
        await course.selectOption('');
        await page.locator('#finals-current-grade').fill('90');
        await page.locator('#finals-target-grade').fill('80');
        await page.locator('#finals-exam-weight').fill('0');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /already secured/);
        await page.locator('#finals-target-grade').fill('95');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /no weight/);
        await page.locator('#finals-exam-weight').fill('101');
        assert.match(await page.locator('#finals-calculator-result').innerText(), /0 to 100/);
        await page.locator('#finals-exam-weight').fill('');
        assert.equal(await page.locator('#finals-calculator-range').innerText(), '');
        assert.equal(await page.locator('.finals-calculator').evaluate(root => root.scrollWidth > root.clientWidth + 1), false,
            'calculator controls fit on small screens');
        for (const field of await page.locator('.finals-field').all()) {
            assert.equal(await field.evaluate(root => root.scrollWidth > root.clientWidth + 1), false,
                'each calculator input card fits without horizontal overflow');
        }

        await page.evaluate(() => {
            const app = window.NexusApp;
            app.Router.navigate('leaderboard');
            app.studyLeaderboardPeriod = 'alltime';
            app.studyLeaderboardSnapshot = { sharing_enabled: false, leaderboard: [
                { user_id: 'visual-owner', username: 'andy', rank: 1, seconds: 1234 * 3600, tags: [] },
                { user_id: 'visual-buddy', username: '<Buddy & "cards">', rank: 2, seconds: 29, tags: ['teacher'] }
            ] };
            app.renderStudyLeaderboard();
        });
        const rows = page.locator('#study-leaderboard-list .study-leaderboard-row');
        assert.equal(await rows.count(), 2);
        assert.equal(await rows.first().locator('.account-tag').innerText(), 'Co-owner', 'badges remain visible in the name');
        const profile = rows.first().locator('.study-leaderboard-profile');
        assert.equal((await profile.textContent()).trim(), 'Profile', 'account tag HTML never leaks into the Profile button');
        assert.equal(await profile.getAttribute('aria-label'), "View andy's profile");
        assert.equal(await rows.nth(1).locator('.study-leaderboard-profile').getAttribute('aria-label'),
            'View <Buddy & "cards">\'s profile', 'profile labels use escaped plain text rather than markup');
        for (const row of await rows.all()) {
            const layout = await row.evaluate(element => {
                const main = element.querySelector('.study-leaderboard-main').getBoundingClientRect();
                const row = element.getBoundingClientRect();
                return { overflow: element.scrollWidth > element.clientWidth + 1, nameWidth: main.width,
                    right: row.right, viewportWidth: document.documentElement.clientWidth };
            });
            assert.equal(layout.overflow, false, 'leaderboard names, times and actions fit within each row');
            assert.ok(layout.nameWidth >= 60, 'long all-time totals do not squeeze the username offscreen');
            assert.ok(layout.right <= layout.viewportWidth + 1, 'leaderboard rows fit the viewport');
        }

        await page.evaluate(() => window.NexusApp.startTutorial());
        const jump = page.getByRole('combobox', { name: 'Jump to tutorial topic' });
        const steps = await page.evaluate(() => window.NexusApp.tutorialSteps().map(({ title, route, sel }) => ({ title, route, sel })));
        const goalsIndex = steps.findIndex(step => step.title === 'Set class and GPA goals');
        await jump.selectOption(String(goalsIndex));
        await page.locator('#tutorial-root [data-tour="try"]').click();
        await page.locator('#target-gpa-modal').waitFor({ state: 'visible' });
        await page.locator('#tutorial-root [data-tour="collapse"]').click();
        await jump.selectOption(String(steps.length - 1));
        assert.equal(await jump.inputValue(), String(goalsIndex), 'jumping away from an open form keeps the current topic');
        assert.match(await page.locator('#tutorial-root .tutorial-task-status').innerText(), /Finish or close the open window first/);
        await page.evaluate(() => window.NexusApp.closeModal());
        for (let index = 0; index < steps.length; index++) {
            await jump.selectOption(String(index));
            const step = steps[index];
            assert.equal(await page.locator('#tutorial-title').innerText(), step.title);
            if (step.route) {
                await page.waitForFunction(route => window.NexusApp.Router.activeRoute === route, step.route);
            }
            if (step.sel) {
                assert.equal(await page.locator(step.sel).first().isVisible(), true, `${step.title}: target exists on its active page`);
            }
            await page.evaluate(() => window.NexusApp.positionTutorialSpot());
            await page.waitForFunction(() => {
                const bounds = document.querySelector('#tutorial-root .tutorial-card').getBoundingClientRect();
                return bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth + 1;
            });
            const layout = await page.locator('#tutorial-root .tutorial-card').evaluate(card => {
                const bounds = card.getBoundingClientRect();
                return { overflow: card.scrollWidth > card.clientWidth + 1, left: bounds.left, right: bounds.right,
                    width: document.documentElement.clientWidth };
            });
            assert.equal(layout.overflow, false, `${step.title}: guide content does not overflow horizontally`);
            assert.ok(layout.left >= 0 && layout.right <= layout.width + 1, `${step.title}: guide stays within viewport`);
        }
        await page.locator('#tutorial-root [data-tour="back"]').click();
        assert.equal(await jump.inputValue(), String(steps.length - 2), 'Back keeps topic selection in sync');
        await page.locator('#tutorial-root [data-tour="next"]').click();
        await page.locator('#tutorial-root [data-tour="next"]').click();
        assert.equal(await page.locator('#tutorial-root').count(), 0, 'Finish closes the guide');
        assert.equal(await page.evaluate(() => window.NexusApp.AppState.get('settings').tutorialVersion), 4);
    } finally {
        await page.evaluate(({ saved, leaderboard }) => {
            const app = window.NexusApp;
            app.endTutorialUI();
            app.closeModal();
            app.semesterView = null;
            app.AppState.state = saved;
            Object.assign(app, leaderboard);
            app.AppState.saveToLocalStorage();
            document.getElementById('finals-course').value = '';
            for (const kind of ['current', 'target']) {
                document.getElementById(`finals-${kind}-source`).value = 'manual';
                document.getElementById(`finals-${kind}-grade`).value = '';
            }
            document.getElementById('finals-exam-weight').value = '';
            app.Router.navigate('dashboard');
            app.renderUI();
        }, { saved, leaderboard });
    }
};
