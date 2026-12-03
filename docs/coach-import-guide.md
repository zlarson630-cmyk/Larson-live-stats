# Coach stats checklist and initial import guide

**Status:** This build is **not deployed to production**. It remains an owner-only preview; public and coach account access require a deliberate later release. Follow these steps once the reviewed preview is enabled.

## What to ask coach for

Start with last year's season summary. Individual box scores can follow later.

- [ ] Player's full name and jersey number for that year; note spelling differences.
- [ ] Season, school, program, and level. Confirm which level counts toward the school's 1,000-point milestone.
- [ ] **Season points total** per player. Rebounds and assists are optional.
- [ ] **Team game count**, including games the player missed. Keep athlete games played separate.
- [ ] Source of the totals and whether coach has checked them.
- [ ] Four Thanksgiving box scores: dates, opponents, final scores, and each player's points, rebounds, and assists.
- [ ] School records: holder, statistic, value, game/season/career category, years, and source.

### A short request to say or print

> Could I get last year's season totals for the players we're tracking, especially Malakhi Robinson's points? Rebounds and assists would help too. Please include the season, team level, jersey numbers, number of team games, and where the totals came from. I'd also like the four Thanksgiving box scores. We can use the season summary now and fill in older individual games later without counting them twice.

## Enter last year's totals

1. **Open the season book from My Rosters.** Check school, program, season, and level. Grade is separate: a freshman who played varsity belongs in the varsity book.
2. **Create one permanent profile per player** under **Career & record book → Add player**. Choose the roster player and first season to include. Reuse that profile every year, even when the jersey changes.
3. **Choose the player → Import season totals.** Select last year's season. Enter points, plus other known totals. This is manual form entry for one player and season; file/CSV ingestion is not included.
4. **Add the source and expected team game count.** Leave the count blank if unknown. Check **“I checked these totals against the source”** only after checking them.
5. **Save and review Season contributions.** Repeat for other years or players. In an older season's game book, **Edit season roster link** confirms that year's name and jersey for the same profile.

**Blank means unknown. Zero means a confirmed zero.** Unverified imports count toward recorded totals but remain labeled unverified. Missing years remain visible rather than being treated as zero.

## Add the four Thanksgiving games

Open **Game log → Add game** in the current season. Enter the date, opponent, and final score, then tab through **PTS, REB, AST**. **More stats** preserves values while showing additional fields. Mark **DNP** only for a confirmed absence.

Use **Save & next game** for the first three: it keeps the roster and clears game details and statistics. Save the fourth normally. These games combine with completed live games; career points update from the current season and prior-season contributions.

For an existing live final, use **Add missing stats**. Recorded live values, including zeros, stay locked. A retained matching manual entry needs **Review and link** so the game counts once.

## How the season total stays correct

Each imported statistic supplies that season's career contribution while games are reconstructed; entering older games does not add those points again. Statistics omitted from the import can use recorded game values, with incomplete coverage identified.

Switch a statistic to **Use verified game logs** only after all of these are true:

- All team games are entered and match the confirmed expected count.
- Every game has a complete player value for that statistic, or explicit DNP.
- Player links and duplicates are resolved.
- The sum equals the checked imported total.
- The owner explicitly confirms all games are entered.

Approval is separate for each statistic. Equality alone does not switch sources. Later edits require review again; the saved import remains authoritative for an affected statistic until approval is current.

## Milestones and school records

The career panel shows recorded points and distance to **1,000**, with verification notes. Check the season breakdown before announcing a milestone.

Enter benchmarks under **School record book**. They stay within the school, program, and level, and never add to player statistics.

For implementation and release details, see [Private season and career books](private-season-books.md).
