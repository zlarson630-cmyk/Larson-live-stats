(() => {
  const el = id => document.getElementById(id);
  const client = window.Live?.client;
  let user = null;
  let games = [];
  let generation = 0;

  function team(value) {
    return typeof value === 'string' ? value : value?.name;
  }

  function gameDate(game) {
    return new Date(game.state.scheduledAt || game.updated_at);
  }

  function card(game, status) {
    const scheduled = game.state.libraryStatus === 'scheduled';
    const item = document.createElement('div');
    item.className = 'gameItem';
    const title = document.createElement('strong');
    title.textContent = (team(game.state.away) || 'Visitor') + ' at ' + (team(game.state.home) || 'Home');
    const meta = document.createElement('p');
    const date = gameDate(game);
    meta.textContent = [
      game.owner_id !== user.id ? 'Assigned to you' : '',
      game.state.homeLevel || game.state.level,
      scheduled ? 'Scheduled' : 'Active',
      Number.isFinite(date.getTime()) ? date.toLocaleString([], {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'}) : ''
    ].filter(Boolean).join(' · ');
    const href = 'basketball.html?game=' + encodeURIComponent(game.id);
    const action = document.createElement('a');
    action.href = scheduled ? Pregame.portal(game.id) : href;
    action.className = 'primary';
    action.textContent = scheduled ? 'Start scoring' : 'Resume scoring →';
    item.append(title, meta, action);
    return item;
  }

  function showScheduleRecovery(show) {
    el('resumeRecovery').hidden = !show;
    el('resumeSchedule').hidden = !show;
  }

  function renderSearch() {
    const query = el('resumeSearch').value.trim().toLowerCase();
    const matches = games.filter(g => [team(g.state.home), team(g.state.away), g.id]
      .join(' ').toLowerCase().includes(query));
    showScheduleRecovery(matches.length === 0);
    el('resumeStatus').textContent = matches.length ? '' : 'No matching games.';
    el('resumeGames').replaceChildren(...matches.map(g => card(g, el('resumeStatus'))));
  }

  async function readGames() {
    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const {data, error} = await client.from('live_games')
        .select('id,owner_id,updated_at,home:state->home,away:state->away,scheduledAt:state->scheduledAt,libraryStatus:state->libraryStatus,finished:state->finished,levels:state->levels').eq('state->>sport','basketball')
        .order('updated_at', {ascending:false}).order('id').range(offset, offset + 99);
      if (error) throw error;
      rows.push(...data.map(row => ({...row, state: {...row, homeLevel: row.levels?.home}})));
      if (data.length < 100) return rows;
    }
  }

  async function load(account) {
    const token = ++generation;
    user = account;
    showScheduleRecovery(!account);
    games = [];
    for (const [list, status] of [['todayGames','todayStatus'], ['resumeGames','resumeStatus']]) {
      el(list).replaceChildren();
      el(status).textContent = 'Loading your games…';
      if (!account) {
        el(status).textContent = client ? '' : 'Game list unavailable. ';
        const link = document.createElement('a');
        link.href = 'profile.html?view=games&sport=basketball#games';
        link.textContent = client ? 'Sign in to see your games →' : 'Open My Games →';
        el(status).append(link);
      }
    }
    if (!account) return;
    try {
      const rows = await readGames();
      if (token !== generation) return;
      games = [...new Map(rows.map(g => [g.id, g])).values()].filter(({state}) =>
        state && (state.sport || 'basketball') === 'basketball' && !state.finished &&
        !['trash','completed'].includes(state.libraryStatus));
      const today = new Date().toDateString();
      const todays = games.filter(g => gameDate(g).toDateString() === today)
        .sort((a,b) => gameDate(a) - gameDate(b));
      el('todayStatus').textContent = todays.length ? '' : 'No games scheduled or in progress today.';
      el('todayGames').replaceChildren(...todays.map(g => card(g, el('todayStatus'))));
      renderSearch();
    } catch (error) {
      if (token !== generation) return;
      showScheduleRecovery(true);
      for (const id of ['todayStatus','resumeStatus']) {
        el(id).textContent = 'Couldn’t load your games. ';
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = 'Try again';
        retry.onclick = () => load(user);
        el(id).append(retry);
      }
    }
  }

  el('resumeSearch').addEventListener('input', () => { if (games.length) renderSearch(); });
  if (client) {
    let lastAccount;
    client.auth.onAuthStateChange((event, session) => {
      const account = session?.user || null;
      const key = JSON.stringify([account?.id, account?.email]);
      if (key === lastAccount) return;
      lastAccount = key;
      setTimeout(() => { if (lastAccount === key) load(account); }, 0);
    });
  } else {
    load(null);
  }
})();
