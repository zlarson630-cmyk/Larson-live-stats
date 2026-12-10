(() => {
 const el = id => document.getElementById(id);
 const status = el('checkpointStatus'), form = el('checkpointForm'), button = el('checkpointSave');
 const game = new URLSearchParams(location.search).get('game') || '';
 const gameParam = encodeURIComponent(game);
 let ready = false, busy = false;
 async function load() {
  if (!/^[A-Z0-9]{6}$/.test(game)) throw Error('Open a listed basketball game from Basketball Scores to report an update.');
  const row = await Live.read(Live.viewer, 'game_center_games', game);
  if (!row || row.sport !== 'basketball') throw Error('This basketball game could not be found.');
  const away = row.teams?.away?.name || 'Visitor', home = row.teams?.home?.name || 'Home';
  el('checkpointGame').textContent = away+' at '+home;
  el('checkpointAway').textContent = away;
  el('checkpointHome').textContent = home;
  if (row.status === 'final') throw Error('This game is final. Checkpoints are only for games in progress.');
  const now = Date.now();
  const scheduled = Date.parse(row.scheduled_at);
  const hour = 3600000;
  const eligible = (row.status === 'live' && Date.parse(row.updated_at) >= now - 12*hour) ||
   (row.status === 'upcoming' && scheduled >= now - 12*hour && scheduled <= now + 45*60000);
  if (!eligible) throw Error('Checkpoints are available near tip-off and during the game.');
  const day = Number.isFinite(scheduled) ? new Intl.DateTimeFormat('en-CA',
   {timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(scheduled) : '';
  if (day) el('checkpointBack').href = './?date='+encodeURIComponent(day);
  const {data,error} = await Live.client.auth.getSession();
  if (error) throw error;
  status.textContent = '';
  if (!data.session) {
   el('checkpointLogin').href = 'profile.html?next=checkpoint&game='+gameParam;
   el('checkpointSignIn').hidden = false;
   return;
  }
  ready = true;
  form.hidden = false;
 }
 form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!ready || busy || !form.reportValidity()) return;
  const stage = el('checkpointStage').value;
  const scores = ['checkpointAwayScore','checkpointHomeScore'].map(id=>el(id).valueAsNumber);
  if (!['Q1','Q2','Half','Q3','Q4','OT'].includes(stage) ||
      !scores.every(n=>Number.isInteger(n)&&n>=0&&n<=299)) return;
  busy = true; button.disabled = true; status.textContent = 'Posting…';
  try {
   const {error} = await Live.client.from('fan_score_checkpoints').insert({
    game_id:game, stage, away_score:scores[0], home_score:scores[1]
   });
   if (error) throw error;
   ready = false;
   form.hidden = true;
   status.textContent = 'Fan checkpoint posted. The official score was not changed.';
  } catch(error) {
   status.textContent = error?.code === '23505' ? 'Please wait a few seconds before posting another update.' :
    error?.code === '42501' ? 'Could not post. Check that you’re signed in and the game hasn’t ended.' :
    'Could not confirm your update. Check Basketball Scores before retrying.';
  } finally {busy = false; button.disabled = false;}
 });
 load().catch(e=>{status.textContent = e?.message || 'Unable to load the game. Try again.';});
})();
