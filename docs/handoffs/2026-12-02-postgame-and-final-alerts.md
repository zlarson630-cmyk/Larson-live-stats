# December 2 basketball feature log

## Coach and fan description

Planned for Larson Live Stats: Coaches will be able to correct player credits after film review and enter box scores from earlier games and seasons to build accurate season and career totals. Fans and families will be able to follow a team and choose text, email, or both for the final score and a link to the full box score.

## Postgame review and historical entry

- Keep a finished game marked Final while an authorized coach or scorer reviews flagged plays and corrects individual credits. Carry the correction through to the public box score and season and career totals.
- For an earlier game, select the season, level, opponent, and date. Enter or paste one box-score row per player. Preserve unknown stats as blank.
- When only season totals survive, enter a dated season summary. Link players across rosters and jersey changes. Track games covered so adding individual games later cannot double-count them.

## Final-score subscriptions

- Add Follow team to the public game page. Let subscribers choose the specific team and level, confirm an email address or phone number, and manage each channel independently.
- Send the matchup, final score, and public box-score link when the scorer marks the game Final. A clock reaching zero can lead to overtime.
- Deliver once per game, subscriber, and channel. Handle retries and postgame edits without duplicate alerts. Keep contact details private and provide an unsubscribe option.
- Delivery providers and sender setup are still open.

## MaxPreps research

Coaches can enter individual game stats in Team Admin. MaxPreps supports file imports from stat partners and says it does not offer a partner API. Pursue stat supplier registration and confirm the basketball file specification before building a download. Season-to-date entries on MaxPreps override game-by-game stats and affect leaderboard eligibility.

[MaxPreps stat management](https://support.maxpreps.com/hc/en-us/articles/202103644-Stat-Management) · [Stat import partners](https://support.maxpreps.com/hc/en-us/articles/202266384-Stat-Import-Partners)

## Friday, December 4: game story and postgame media package

- Use the official final box score and credited play-by-play to draft an AI game story: final score, key runs and verified player lines. Skip information the scorer didn’t track; never fabricate quotes. Use MaxPreps and GameChanger as workflow benchmarks, not as assumed integrations.
- Generate a branded box-score PDF and a social-ready JPG from the same marked-final revision. Design the JPG for phone readability instead of posting a shrunken PDF screenshot.
- Let authorized team staff configure an opted-in media email list. The distribution goal is an automatic recap email with the PDF attached, and optional automatic social posting with the JPG to a connected, authorized team account. Start with preview and approval during the pilot; make unattended distribution an explicit opt-in per channel.
- Trigger only when the scorer marks the game Final, not at 0:00. Pilot with a test mailing list, avoid duplicate sends on retries, and do not repost automatically after stat corrections. Keep the media list separate from fan-score subscriptions.
- Friday priority: test the end-to-end draft with one Jefferson varsity game (story, PDF, JPG), then decide how much of the send/publish flow to enable. No code, account setup or distribution authorized by this ideas entry.

## Broadcast graphics backlog: Apple Motion scorebug reveal

- Prototype a one-second matchup reveal in Apple Motion: team logos slide into place, then the scorebug settles into a static, readable layout.
- Keep the live score and clock in the existing Larson Live Stats OBS Browser Source. Treat the reveal as a separate graphic, not an animation on every basket.
- Test on the actual broadcast laptop before using it live. If the animation causes stutter, use the current static scorebug.
- Inspiration: [animated scorebug from r/Scorebug](https://www.reddit.com/r/Scorebug/s/qJcNzsXoRo). Backlog only; no implementation or purchase planned.
