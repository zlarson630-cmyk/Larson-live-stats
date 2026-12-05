# Private season and career books

Implementation and review notes for the owner preview. Builds on the access restrictions from [PR #64](https://github.com/zlarson630-cmyk/Larson-live-stats/pull/64). This branch has not been deployed to production. For initial data collection, use the [coach import guide](coach-import-guide.md).

## What is implemented

The coach-style game table accepts PTS/REB/AST, with optional additional statistics and Save & next game. The career panel connects each player across seasons, accepts one player's season summary at a time, compares imports with reconstructed game logs, and tracks progress toward 1,000 points. School records are separate sourced benchmarks for single-game, single-season and career comparisons.

| Season data available | Contribution for each statistic |
| --- | --- |
| Historical import plus incomplete games | Imported total; games remain visible for reconstruction |
| Checked import plus complete, equal logs | Import until the owner explicitly verifies that statistic |
| Explicit verification against the current data revision | Game-log total; original import remains saved |
| A later game, roster-link or import change | Verification becomes stale; retained imported statistic takes authority again |
| Current season without an import | Manual games plus live finals, each counted once |
| Unknown statistic or missing prior season | Unknown or provisional, never silently converted to zero |

## Sources and identity

- A permanent `basketball_players.id` follows a player across seasons. School and program are fixed profile scope. Level belongs to the season, never to grade/year in school.
- `basketball_player_seasons` explicitly links the permanent ID to a season roster name and jersey. Never match across years automatically. Within a linked season, explicit `player_id` wins; otherwise unique number AND compatible normalized name for live lines, or unique normalized name for legacy manual lines. Ambiguity remains unresolved.
- `basketball_season_entries.live_game_id` is nullable text. Null is a historical game; non-null is a supplement to that exact live game. A supplement never counts independently. Original live state/events are never written.
- A live game's recorded values, including zero, win over supplements. Untracked fields may be supplied. A partial observed count is retained and marked incomplete, not overwritten or certified complete.
- Historical entries matching a live date/opponent remain retained but excluded pending explicit review/linking. No destructive automatic merge. Two distinct live IDs on the same date remain distinct games. New manual entries cannot repeat the same normalized date/opponent; unresolved legacy duplicates remain retained and block reconciliation.

## Storage and APIs

All new tables use RLS, revoke anonymous/PUBLIC access, and require `has_season_preview()` and owner equality. New writes use checked RPCs, not broad direct grants. Editable rows use optimistic `version` checks; reconciliations check both the import version and game revision. `basketball_private.season_book_audit` retains before/after snapshots and the caller. Audit access is administrative in this build; there is no owner-facing history screen.

Tables:

- `basketball_players`: id, owner_id, school, program, name, first_season (starting year integer), graduation_year nullable, version.
- `basketball_player_seasons`: owner_id, season_key, player_id, name (season roster name), number (nullable jersey), version.
- `basketball_season_imports`: id, owner_id, season_key, player_id, totals JSON of known count metrics, expected_games nullable (team game logs expected, NOT athlete GP), source, verified, version.
- `basketball_season_reconciliations`: owner_id, season_key, player_id, metric, import_version, game_revision, verified_at.
- `basketball_school_records`: id, owner_id, school, program, level, scope (`game`, `season`, `career`), metric, holder, period, source, verified, value, version.

RPC shapes (all owner scoped):

- `read_basketball_career_book(account_id, team_season)` returns `{active_season_year, players, memberships, imports, reconciliations, records, seasons}`. `seasons` contains `{season_key, roster, finals, manual, game_revision}` for the selected season and every registered/imported/manual season in the same school/program/level. The revision is a server generated token covering games, coverage, supplements, and player links. `active_season_year` follows the July school-year boundary in America/Chicago, so opening an old season does not certify its incomplete game logs as current-season coverage.
- `save_basketball_player(player_data jsonb, expected_version integer default null)` creates/updates using `player_data.id` when present. Server supplies owner/id/version. Returns row.
- `save_basketball_player_season(link_data jsonb, expected_version integer default null)` uses `{season_key,player_id,name,number}`. Returns row.
- `save_basketball_season_import(import_data jsonb, expected_version integer default null)` uses `{id?,season_key,player_id,totals,expected_games,source,verified}`. Returns row. Invalidate affected reconciliations on edit, preserve original via audit.
- `reconcile_basketball_season_metric(team_season, athlete_id uuid, stat_key text, expected_import_version integer, expected_game_revision text, all_games_confirmed boolean)` rechecks authoritative current inputs, exact expected game count, known/completely recorded stat in every counted game, no unresolved duplicate/player conflicts, verified imported value and equality. Returns reconciliation row. Never auto-reconcile on equal sums.
- `save_basketball_season_entry(entry_data jsonb, expected_version integer default null)` creates/updates historical games and supplements. Payload existing entry shape plus `id?`, `season_key`, `live_game_id?`; player rows can include `player_id`, `number`, `name`, `stats`, `dnp`. Validate numeric fields, player ownership/membership, shooting totals, final/season ownership, non-overlap, and merged player points <= team score. For supplement derive game metadata server-side and preserve live values. An existing historical record may explicitly be linked to a final by its ID and reviewed player mappings; retain pre-link record in audit.
- `save_basketball_school_record(record_data jsonb, expected_version integer default null)` creates/updates benchmark only. Returns row.

## Pure core API (`window.SeasonBookCore`, CommonJS)

- `liveLines(game)` normalizes raw RPC final rows with `{number,name,stats,coverage}`. Tracked complete fields have explicit zero; untracked missing fields absent. `partial` means no synthetic completeness for optional full-mode fields; explicit observed counts are retained with false coverage. Field goal percentages use only complete make/attempt pairs.
- `canonicalGames(finals, manual, memberships=[])` returns `{games, excluded, warnings}`. Each game has original metadata, `manual` flag, normalized players (including `player_id` when resolved), and `supplement` when linked. ID space distinguishes manual vs live. `excluded` preserves matching historical and inactive supplement rows for review. No mutation.
- `seasonMetric({player_id,season_key,metric,games,imported,reconciliation,game_revision})` returns `{value,source,gameTotal,recordedGames,missingGames,expectedGames,complete,verified,canReconcile,stale,difference}`. Imported metric is authoritative unless its recorded reconciliation revision and import version are current AND completeness/equality still hold. Imports can be present but unverified; label them accordingly. Reconciliation switches only that metric.
- `career(book, player_id, metric, selected_season_key)` returns `{total,seasons,complete,verified,missingSeasons,remaining,reached}`; sums exactly one selected contribution per season, filters school/program/level, and includes selected year and prior years from first_season. `remaining` targets 1000 for pts. It never infers unentered years or stats as zero. Historical game-only contributions remain provisional without verification; imported and reconciled contributions retain their source confidence.
- `reconciliation` needs expected log count > 0, exactly that many canonical games and a recorded complete metric in every player game. Explicit DNP contributes zero but does not establish athlete GP. Unknown participation stays unknown.

## UI integration

- `season-stats.js` retains the hidden owner gate and reads through `read_basketball_career_book`. There is no permissive fallback on denied access or a missing migration. Quick game entry supports tab-through PTS/REB/AST, all-stat toggle without losing data, Save & next and supplements.
- `<section id="careerBook"></section>` is rendered by `season-book.js` through `window.SeasonBookUI.render({client,owner,seasonKey,book,refresh})`. It handles permanent players/season links, imports, reconciliation, career milestones and record entry/watch.
- Current season player totals use resolved per-season metrics, not raw reconstructed sums when imports exist.
- Existing raw legacy records are retained and exposed for review. No actual school stats are fabricated or imported from illustrative test fixtures.
- Saved supplements remain attached to the original live ID. Deleted, trashed or reopened live finals make their supplements inactive; they never turn into standalone manual games.
- The page refreshes completed live games every 20 seconds while both editors are idle. Sign-out or a different account immediately clears private state. Failed writes retain drafts; a successful save followed by a failed reload is reported as saved, preventing a duplicate retry.
- Imports use manual form entry. File/CSV ingestion, bulk roster import, arbitrary career starting balances, coach access and public milestone announcements are outside this build.

## Validation

Run `npm ci --ignore-scripts`, `npm test`, and `npm run check:assets` on a supported Node version from `package.json`.

- `tests/season-book-core.test.cjs`: per-stat source selection, conservative coverage, permanent identity, duplicates, DNP, stale reconciliation, scope and milestone arithmetic.
- `tests/season-book-ui.test.cjs` and `tests/season-stats.test.cjs`: actual UI modules, quick entry, hidden-field preservation, failed-save retries, concurrent reads/saves, account changes, import authority and record displays.
- `tests/season-database.test.cjs`: real migrations in disposable PostgreSQL, RLS/ACLs, owner/coach/anonymous denial, checked writes, audit, revisions, supplements and preserved populated legacy rows during upgrade.
- `tests/season-roundtrip.test.cjs`: the actual page sends its RPC payloads to PostgreSQL. It creates a permanent player, enters four tournament games, imports two seasons, adds missing live stats, reconstructs and verifies a past season, detects a later edit, saves a school benchmark, and incorporates the next live final.

The narrative fixtures are fictional: prior totals 286 and 472 plus current-season 116 produce 874 career points. A later 20-point live final produces 894; reconstructed historical games do not add to imported points. These are test values, not Malakhi Robinson's actual statistics.

Local Chromium checks at desktop 1365×1000 and mobile 390×844 covered the book, import form and game entry. They reported no page errors or page-level horizontal overflow. The stat table scrolls within its container on phones. No production credentials or real school data were used.

## Release boundary

The review branch is `season-supplements-preview`. No production merge, database deployment, public navigation or coach permission expansion was performed. Before enabling the reviewed build, take the normal database backup, apply `supabase/20261203093840_private_career_season_books.sql` after the existing season/preview migrations, and release the matching frontend together. The migration revokes the old direct-write path, so an older frontend must not remain the active season editor after migration.

The deployment smoke test still needs a real allowlisted owner session: create a small private test profile, verify an import and a game, reload on another device, test sign-out, and verify a non-owner cannot open the book. Local SQL/browser tests do not substitute for this deployed Supabase/PostgREST check. Keep the existing allowlist unchanged. Public or coach access requires a separate deliberate release.
