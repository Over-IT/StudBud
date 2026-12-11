# StudBud

A student home base for planning schoolwork, studying flashcards and playing study games with friends.

**[Open StudBud](https://mystudbud.org/)** · [Privacy](./privacy.html) · [Terms](./terms.html)

## What you can do

- **Plan:** manage classes, grades, assignments, schedules and a daily work plan; calculate the final-exam score needed for a course-grade goal.
- **Study:** create or discover flashcard sets, practice for tests and track study time.
- **Play:** use your cards in solo or multiplayer games and customize your character.
- **Share:** publish sets or send a snapshot to a Bud without publishing it.
- **Import:** paste school data, review matched records and changes, then import or undo the last batch.

Accounts are optional for local study. Sign in for cloud sync and social features.
In **Locker → Customize**, the default character has free feature and clothing options. Collected costumes keep their designed features; style them with shop hats, accessories, auras and colors. Switching costumes preserves your saved default look, and the preview keeps equipped items visible. The large character preview, editor and try-on controls are only in the Locker; the Shop keeps item thumbnails, and profile and game avatars are unchanged.
Guests can customize their default character locally; create an account to earn coins and collect items or open boxes.
General settings keeps app and account controls visible, with expandable Flashcard preferences and Study time preferences sections.
Choose **Other / prefer not to say** for school to use custom classes without selecting a school. Optional public profile details can be left blank.
Install from your browser's menu, or use **Share → Add to Home Screen** on iOS.
Open the app online once to cache offline assets; online features still require a connection.

### Finals and the app guide

In **School → My grades**, the finals calculator lists classes for the displayed semester. Select a class to use its category-weighted current grade and saved percentage target, or switch either value to **Manual**. With no class selected, all inputs are manual. Current and desired grades can exceed 100% for extra credit; the final's overall course weight must be 0–100%. Missing grades or targets stay blank rather than becoming zero. Enter the final's overall course weight yourself; a category's weight may not be the exam's weight. Results assume the final is not already included, no other remaining work, a 0–100% final score and no grade rounding. They never change real grades or targets. Use **What-if grades** for assignment/category scenarios.

The **StudBud guide** on Home and in **Settings → General** includes hands-on setup and a tour of every student workspace, with role-specific staff guidance when available. Use **Jump to topic**, Back or Next to explore grades and finals, planning, study and sharing, games, profiles, personalization, school history and data/privacy controls. Steps are optional; setup checkmarks still require real saved progress.

Fishing haul totals, bonuses and losses use **lbs**; the separate fish count still counts catches. During a game, open **Settings → Touchscreen controls** to show or hide on-screen controls immediately. This saves the same preference used by **Appearance → On-screen game controls**; choose **Auto** there to restore device detection.

Games are ordered approximately from more time answering questions to more time playing between questions. Brain Blitz doubles every fifth consecutive correct answer. Vault Raiders gives a choice of mystery chests after a correct answer: gain points, double your total, or choose a rival to raid for 25% of their points. In Signal Surge, correct answers let you upgrade your signal (up to level five), decode for guaranteed data, or attempt a 50/50 overload for four times the decode reward; failure resets the signal level but not earned data. In Brainwave Speedway, each correct answer advances your car; a wrong answer returns it to the start. Race to a chosen number of consecutive correct answers or compete for the longest current streak when time runs out. Play solo against simulated players or host with friends.

Brainstorm Battle shuffles the starting players into two teams. The first team to reach 20 correct answers wins, or the team with more correct answers wins when time runs out. Joining locks at the start; departing players' contributions are removed. Individual standings and coin rewards remain individual. For a competitive solo race, add at least one bot. Before Brainstorm Battle or Team Tower Defense starts, the host can shuffle teams or assign players individually; both teams need a player.

The room lobby displays the join code and player list before the game starts. Choose **Host screen (no playing)** before starting to show the code and live leaderboard while spectating; use the player selector, next-player button or auto camera to change the view. Hosts can remove players from the lobby or the in-game **Players** menu, including in question games.

Hosting Signal Surge or Brainwave Speedway, team assignment and updated player removal require applying the current `supabase-setup.sql` to the Supabase project. Until then, the new modes can only be played solo, while existing automatic team assignment and the previous removal behavior remain available.

From Buds, challenge a friend by choosing a game, flashcard set and available match settings. The recipient can accept or decline in Buds within 10 minutes; accepting joins both players and starts the private match without a code. Brain Blitz, Vault Raiders, Signal Surge, Brainwave Speedway and Arena Shooter can end on time or at a chosen score, answer or kill target. Team Tower Defense has no time limit. Challenges require signed-in accounts and the current `supabase-setup.sql`.

Arena Shooter ranks by kills, one per eliminated player or drone. Its final standings show kills, deaths and K/D; a player with no deaths uses their kill count as K/D.

### Logo variants

Use `icons/studbud.svg` for rounded-square marks, `icons/studbud-square.svg` for square marks, `icons/studbud-circle.svg` for circular marks, and `icons/studbud-squircle.svg` for the fuller rounded mark used on sign-in. Do not apply a CSS shape mask to logo images.

Run `npm run icons` after replacing any of the four `icons/*-source.png` artworks. It wraps each supplied variant without reshaping it and regenerates the install PNGs. The Android/PWA install PNGs and SVG use the supplied squircle to match the platform icon mask. The Apple icon uses the regular artwork with a small inset for its rounded-corner mask.

### Touch gameplay

The game goal appears above the playfield, with input instructions under **Controls**. In Tower Defense, open **Shop** to build towers or send enemies; selecting a tower collapses the shop so you can tap an open cell. **Hide panel** also works when inspecting a placed tower. In King of the Hill, use **Jump** and **Attack** with your right thumb and the joystick with your left. Holding **Attack** swings at nearby rivals; tapping the arena still lets you aim manually.

## Run locally

This is a static HTML/CSS/JavaScript app with no build step.

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Open **http://localhost:8000**. Use localhost or HTTPS for encryption and service-worker support.

## Supabase setup

1. Create a Supabase project and run the full [supabase-setup.sql](./supabase-setup.sql) in its SQL editor as the default `postgres` role. Apply updated SQL when deploying backend-dependent features; deploying the website alone does not update the database.
2. Set the project URL and public publishable/anon key in [supabase-config.js](./supabase-config.js). **Never include a service-role key in the client.**
3. Enable password authentication and new signups if desired. Keep the **Email provider enabled** with **Confirm email off**: username accounts use internal, non-deliverable addresses. No SMTP is needed.
4. Require at least 12 characters for new passwords. Keep TOTP verification enabled while existing accounts have enrolled authenticators.
5. For a new project, explicitly add intended administrator UUIDs to `public.studbud_admin_accounts` through the SQL editor.

The setup preserves existing administrator IDs. Resolve duplicate usernames before a failed username-claims backfill is retried; do not modify ownership of Supabase's managed Auth tables.

[beta-reset.sql](./beta-reset.sql) is a separate, one-time historical reset of rewards and study activity, **not routine setup**. Review its effects before running it on an existing project.

## Data and privacy

- New usernames, username changes and game nicknames reject email/domain-like names (including `parkwayschools.net` and common separated/flattened email domains) and runs of seven or more digits, including digit groups joined with spaces or punctuation. Short gaming numbers and years remain allowed. This is a conservative pattern filter, not proof that a name is anonymous: avoid real names and other identifying details too. Existing usernames can still sign in to change their name. Apply the updated SQL for server-side enforcement; website deployment alone only updates the client checks.
- Private cloud snapshots and saved sync baselines are encrypted in the browser. The service is **not strictly zero-knowledge**, and the working offline browser copy is **not encrypted at rest**.
- Optional **Remember this device for 30 days** saves non-extractable unlock keys, not your password. Session expiry or required MFA can still prompt sooner. Use only a private browser profile.
- Personal course lists are not uploaded as readable indexes or used for people discovery. Teacher classrooms use explicit code-based Join/Leave actions, never automatic enrollment from private courses. Applying the updated SQL purges old readable indexes and inferred memberships; students must explicitly rejoin.
- School discovery and public study statistics remain optional. Username Buds and explicitly shared flashcards remain available. Public/community content and Bud-shared cards are readable to their audience and the service; Bud sharing is **not end-to-end encrypted**.
- The school importer filters known identifying fields locally and clears the paste/preview when its dialog closes. Import only records you are authorized to handle; do not paste class rosters or another student's grades, identifiers or contact details. Review free text before saving. Device copies are readable at rest; raw pasted pages are not uploaded.
- **Settings → Data & account** offers encrypted backup download, verification without restoring, restore, device clearing and account deletion. Keep a verified backup and its separate passphrase safe: lost encryption passwords/passphrases cannot be recovered.
- Revoking a share cannot recall independent copies others saved. Clearing browser data can remove unsynced work; sign-out clears this device's account copy.

See the [privacy policy](./privacy.html) for audiences, storage and deletion details. Send private account/data requests through the app, never public issues containing student records or passwords.

## Game resource balance

The default reward setting targets about 10 seconds of representative active play per correct answer. Each game converts that common setting to its own energy, fuel, bait or ammo units; custom rewards scale proportionally. Movement, actions and skill affect actual duration. Cash-based strategy modes retain their spending-based rewards. Correct recharge answers open the next question automatically; use **Exit questions** to return to the game. Question-focused games also allow exiting and resuming questions without leaving the match. In Question Chess, choose a per-player clock to take alternating turns, or play without a clock and move freely. Clocks pause during capture questions. Captures trigger a race to answer; the stronger piece gets a one-second head start per material point of advantage (pawn 1, bishop and knight 3, rook 5, queen 9; king 4 for battles). The winner keeps their piece; kings cannot be removed.

## Tests and deployment

```sh
npm ci
npx playwright install chromium
npm test
npm run test:browser
```

Node regressions cover data, sync, imports and game behavior. Chromium checks cover five viewport sizes, key study/sharing flows and all arcade modes. Frame-time diagnostics do not replace physical-device, accessibility, audio or balance playtests.

The [Pages workflow](./.github/workflows/pages.yml) validates pull requests and gates deployment on both suites. It publishes only public application assets, writes the deployed commit SHA to `version.txt`, and checks that the live site serves that revision before reporting success. Supabase changes must be deployed separately. Bump the shell cache version in [service-worker.js](./service-worker.js) when shipping changed cached assets.

## Optional advertising

Ads are disabled until configured in [ads.js](./ads.js). Only manual footer banners are supported; keep AdSense Auto ads, anchor and vignette ads off. Configure the authorized seller entry in [ads.txt](./ads.txt) at the domain root. Obtain approval and provide required consent/privacy handling before enabling production ads; the app does not supply a consent-management platform.
