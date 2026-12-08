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
    const action = document.createElement(scheduled ? 'button' : 'a');
    if (scheduled) {
      action.type = 'button';
      action.className = 'primary';
      action.textContent = 'Start scoring';
      action.onclick = async () => {
        const owner = user?.id;
        if (!owner || action.disabled) return;
        action.disabled = true;
        try {
          await Pregame.start(client, owner, game.id, game.owner_id !== owner);
          if (user?.id === owner) location.assign(href);
        } catch (error) {
          if (user?.id === owner) status.textContent = error.message;
          action.disabled = false;
        }
      };
    } else {
      action.href = href;
      action.textContent = 'Resume scoring →';
    }
    item.append(title, meta, action);
    return item;
  }

  function renderSearch() {
    const query = el('resumeSearch').value.trim().toLowerCase();
    const matches = games.filter(g => [team(g.state.home), team(g.state.away), g.id]
      .join(' ').toLowerCase().includes(query));
    el('resumeStatus').textContent = matches.length ? '' : 'No matching games.';
    el('resumeGames').replaceChildren(...matches.map(g => card(g, el('resumeStatus'))));
  }

  async function readGames(column, value) {
    const rows = [];
    for (let offset = 0; ; offset += 100) {
      const {data, error} = await client.from('live_games')
        .select('id,state,owner_id,updated_at').eq(column, value)
        .order('updated_at', {ascending:false}).order('id').range(offset, offset + 99);
      if (error) throw error;
      rows.push(...data);
      if (data.length < 100) return rows;
    }
  }

  async function load(account) {
    const token = ++generation;
    user = account;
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
      const owned = readGames('owner_id', account.id);
      const assigned = account.email ? readGames('scorer_email', account.email.toLowerCase()) : [];
      const rows = (await Promise.all([owned, assigned])).flat();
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
