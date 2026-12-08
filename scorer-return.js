// Carry only a basketball game code through account screens.
const ScorerReturn = (() => {
 const params = new URLSearchParams(location.search);
 const code = params.get('game');
 const game = params.get('next') === 'score' && /^[A-Z0-9]{6}$/.test(code || '') ? code : null;
 const query = game ? '?next=score&game=' + game : '';
 const pregame = game ? 'basketball-pregame.html?game=' + game : null;
 document.addEventListener('DOMContentLoaded', async () => {
  const label = document.getElementById('selectedMatch');
  if (!game || !label) return;
  label.hidden = false;
  label.textContent = 'Selected game · ' + game;
  try {
   const row = await Live.read(Live.viewer, 'game_center_games', game);
   if (row?.sport === 'basketball' && row.teams?.away?.name && row.teams?.home?.name) {
    label.textContent = row.teams.away.name + ' at ' + row.teams.home.name;
   }
  } catch { /* The game code still identifies the selected matchup offline. */ }
 });
 return {game, query, pregame};
})();
