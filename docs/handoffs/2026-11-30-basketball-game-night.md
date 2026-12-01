# Basketball game-night log · November 30, 2026

Six basketball releases reached the live site, ending with [ca01658](https://github.com/zlarson630-cmyk/Larson-live-stats/commit/ca016582ea1b278a850c25be6df6394237d36519).

## Shipped that night

| Area | What changed | Release |
| --- | --- | --- |
| Streamlined possession | Saving a made two or three gives the opponent the next offensive possession. Free throws keep manual possession control. The alternating-possession arrow stays independent. | [#27](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/27) |
| Media page and clock | **Copy media link** opens one branded, read-only page for reporters and opponents, live through final. It includes the scoreboard, score by period and both teams’ stats. Streamlined shows points, made twos, made threes, made free throws and fouls. In the scorer, ↑ and ↓ adjust the clock one second while running or stopped. | [#28](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/28) |
| Fast facts and jerseys | Reporters can copy the score, scoring leaders for each team (including ties at third), longest unanswered runs with quarter and clock, and largest leads. Run and lead figures require the play log to match the scoreboard. Padded single digits display as single digits and combine in media totals. Jerseys 0 and 00 stay distinct. | [#29](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/29) |
| Timeout corrections | Click a charged timeout’s team chip in Last Five Plays or Game Flow, including older entries. One save returns the timeout to the original team and charges the selected team. Undo supports the correction. | [#30](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/30) |
| Play order | Reorder Last Five Plays by dragging, tapping two grips or using the arrow keys on a grip. Each play keeps its clock and stats. Game Flow and media runs use the saved order. A stale reorder cannot overwrite a newer play. | [#31](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/31) |
| Desktop running score | On the computer Score tab at widths of 1280 pixels and up, the right side shows the current unanswered run and the last six makes with quarter, clock and both running totals. Corrections, reorders and undo update the panel. Phone layouts keep their scoring space. | [#32](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/32) |

## Verification

All 161 repository tests passed at the final release. GitHub reported successful scoring tests and a successful Pages deployment. The linked pull requests record practice-game and database checks for clock edits, timeout transfers, play ordering, run calculations and desktop layout.

A signed-out Chromium check at a 390-pixel viewport verified the Streamlined scorebook and reporter controls. The media database changes are in the [box score migration](../../supabase/20261201010000_basketball_media_box.sql) and the [fast facts migration](../../supabase/20261201020000_basketball_media_fast_facts.sql).

## Postgame update · Game Center

Assigned administrators can move an empty first-period basketball start to Trash from its Game Center card and restore it from the same page. A stale card, a recorded play or a final blocks removal. Desktop and phone-layout practice checks covered cancellation, a stale card, removal, restoration and signed-out controls. A PostgreSQL fixture checked scorer permissions, the public scoreboard and the final. [Database migration](../../supabase/20261201025948_basketball_false_start_trash.sql) · [Regression checks](../../tests/sql/basketball-false-starts.sql)
