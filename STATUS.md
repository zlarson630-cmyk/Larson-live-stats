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
