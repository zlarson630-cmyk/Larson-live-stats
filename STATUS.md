# Larson Live Stats status

Last reviewed: 2026-12-09. Start here when picking up development in a new chat.

## Live baseline

- [Larson Live Stats](https://larsonlivestats.com/) uses GitHub Pages for the interface and Supabase for sign-in and shared data. The [README](README.md) documents the hosting setup and test command.
- The core basketball workflow is scheduled game → pregame roster → scoring → public result. Keep the phone path simple without removing Full Suite or the existing public scoreboard. When changing the flow, verify the deployed site as well as the repository.
- Use the [basketball practice demo](https://larsonlivestats.com/basketball.html?demo=1) for practice or first-time feedback. Use a synthetic assignment for tests that need sign-in.

## In review

- [Scorer onboarding, issue #81](https://github.com/zlarson630-cmyk/Larson-live-stats/issues/81) is open: preserve the selected game through mobile sign-in and make it obvious how to recover if a game is missing.
- [Basketball stat emails, draft PR #90](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/90) is not merged. The draft prompts at halftime and final; the scorer chooses Send or Skip. Simply advancing the game sends nothing. Sender setup and a real inbox test are pending.

## Next

1. Ask a scorer to use a phone to open a synthetic assigned matchup, sign in if prompted, identify the scoring mode, enter a basket, correct it, and find Final. Watch where they pause without coaching them through it.
2. Record the result in #81. Fix the first obstacle before adding another screen, then check the public view and confirm that game data still survives a scorer-mode change.

Log what actually shipped and what was tested in the relevant issue or pull request. Keep private account and game data out of this public repository.

## 2026-12-09: Fast keyboard scoring trial

**Desktop keyboard scoring is on by default on new page loads.** The original opt-in launch and automated tests are recorded here: [Change log and test results (PR #91)](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/91). The published scorer assets were verified against the tested build on December 9. Desktop basketball scoring can accept and journal keyboard plays before the server replies. The existing ordered, version-checked save path sends them in the background; public scores still come from confirmed saves. This does not yet batch several plays into a single request. Phone/touch entry keeps its existing behavior.

- Open the assigned game normally and look for **Fast keys** in the desktop scoring header. To fall back to the previous confirmed-save keyboard flow, wait for **Saved**, then append `&fastScore=0` to the active scoring URL and reload. Never reload while pending saves need review.
- In Full Suite, `T T` logs a team turnover. `L G` logs a made layup without a jersey number. Start the next play with a shot or turnover shortcut when you need to leave optional details for Game Flow.
- If the connection drops, the trial retries in order and retains locally accepted plays. If another scorer changes the game or a save is rejected, review the pending records before continuing; do not clear the browser data.
- The first test is a turnover, layup, steal credit, and three before a delayed server response, followed by recovery and an ordered Final. Use a synthetic game first. Collect field feedback before extending the trial.

## 2026-12-09: Fan score checkpoints

Basketball Scores links to **Report score checkpoint** on eligible upcoming and live games. A signed-in fan can post both scores and a quarter, halftime, or overtime in one step. The latest snapshot is shown separately as a time-stamped **Fan update**. It never changes the official scoreboard, the play log, or a final, and no fan update is shown on a final card.

Release order: apply `supabase/20261210015500_fan_score_checkpoints.sql`, then publish the site changes. The existing board still loads if checkpoint reads fail. Verify with a synthetic upcoming or live basketball game, then mark the synthetic game final and verify the checkpoint disappears from the board. Don’t post a test score on a real matchup.

## 2026-12-09: Basketball report printing

The scorer's **PDF reports** opens the selected one-page, full, or custom PDF in a new browser tab rather than downloading by default. Use the PDF viewer to print. **Customize PDF → Download a copy instead** preserves the previous download workflow. If a new tab is blocked, the scorer shows links to open or download the same generated PDF. The PDF content and game state are unchanged.


## 2026-12-09: Basketball overtime clock

Quarter-format games use **4:00** by default when advancing to overtime. College halves still default to **5:00**. Before overtime, **Game controls → Period lengths → Overtime (min)** can set a different duration; **Set clock** can still correct the current clock. Older quarter games that still carry the original untouched five-minute default use the new default at the next overtime transition. Custom period settings, saved clocks, and completed games are not rewritten.

## 2026-12-09: Team technicals and final reports

On the phone, **More → Technical → Team / bench technical** records a technical to the team, without charging any player. The desktop technical picker shows the same choice and retains the **N** shortcut. This works in regulation and overtime; it does not decide whether technicals should be called.

After **Mark Final** is saved, **Final reports** is visible at the top of the scorer. Choose **Preview box score PDF**, **Download box score PDF**, or **More PDF reports** for full/custom options. A scorer with game-level access can find the same panel by reopening the final game. A school-wide scorer who loses editing access at Final can still export the confirmed report in the same signed-in tab; reopening later requires game-level access. Feedback is optional and does not cover the report. Export is manual; no automatic emails are sent. Existing games and database permissions are unchanged.

## 2026-12-09: NIC-10 varsity standings

Published `nic-10-standings.html`, linked from the basketball scoreboard. Both divisions have all ten schools, conference and overall records, streaks, points for/against and links to the original MaxPreps standings. The boys snapshot was updated by MaxPreps Dec. 8 at 4:49 p.m. CT; girls Dec. 9 at 9:46 a.m. CT. The Dec. 9 Jefferson–Guilford reported final is linked separately, not folded into the source records. This is a dated snapshot, not a live MaxPreps feed. No scorer data, authorization or league demo behavior changed.

## 2026-12-13: One-tap basketball score graphics

The scorer exposes **Export halftime graphic** when the first half ends and **Export final graphic** alongside the existing final reports after a confirmed final. Each creates a shareable PNG with the game score, available period totals, team comparisons and up to five recorded scoring leaders per team (ranked by points, with rebounds and assists when tracked). Mobile uses the file share sheet when supported; otherwise the browser downloads the file. Team logos use initials if unavailable. No scores are posted and no game data or permissions are changed. Scorebook mode omits untracked percentages; mismatched play logs do not produce invented detail. The graphics do not replace printable PDFs.


## 2026-12-16: Insert play rebound types

In **Game Flow → Insert play**, choose **Offensive rebound**, **Defensive rebound**, or **Team rebound**. A team rebound still needs offensive/defensive classification, but no jersey is credited. Existing plays are not reclassified. Inserting a rebound does not change the live clock, score, or possession.

**Insert play** also supports **Assist** (link a made field goal) and **Steal** (link an opponent turnover or record the steal alone). These credits do not add points or duplicate turnovers.

## 2026-12-17: Game Flow rebound correction and Block entry

- Edit an existing rebound in Game Flow to change its offensive/defensive classification without deleting the play. A rebound attached to a missed shot has its own Edit rebound control. Changing its side requires choosing the correct credit.
- Insert play has one Block option. It can credit an existing opponent miss or save only the block without inventing a shot. No changes to live data are needed to release these controls.

## 2026-12-19: Basketball broadcaster spotting boards

Prepared for review; not deployed from this branch. Signed-in users open **My Stuff → Spotting Boards** or the **Spotting board** link on a basketball game view. The board imports the public matchup and available named players from a shared basketball box score or a matching published school roster. Each team reports how many players were imported and from which source, with a reminder to confirm the active lineup. Season-only names never silently expand a shared game roster. Missing players can be entered manually. Print / PDF produces a landscape sheet with both rosters, large jersey numbers, pronunciation and on-air notes.

Boards save in the current browser, separated by signed-in account. They do not sync across devices or write to Supabase or the scored game. No permission or database migration is required. On shared computers, print and delete the board afterward.

Verified locally with 226 regression tests and a Chromium run using synthetic sign-in and public-game responses: import, missing-roster fallback, local save/reopen/delete, account switching, narrow-window layout, and one-page landscape PDF. Before using it on air, verify with a real signed-in broadcaster opening one forwarded link to a completed public game and checking both rosters against the active lineup.
