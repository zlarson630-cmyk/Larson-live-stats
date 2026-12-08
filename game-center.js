(() => {
  const host = document.getElementById('gameCenter');
  const filters = document.getElementById('gameFilters');
  const scope = document.getElementById('gameScope');
  const directorySearch = document.getElementById('directorySearch');
  const sport = document.getElementById('gameSport');
  const notice = document.getElementById('gameNotice');
  const sections = document.getElementById('gameSections');
  const ticker = document.getElementById('tickerGames');
  const requestedMatch = new URLSearchParams(location.search).get('match');
  const detail = !directorySearch && /^[A-Z0-9]{6}$/.test(requestedMatch || '') ? requestedMatch : '';
  const sports = {basketball:'Basketball', soccer:'Soccer', volleyball:'Volleyball'};
  const groups = [
    ['live', 'Live now', 'updated_at', false],
    ['upcoming', 'Upcoming', 'scheduled_at', true],
    ['final', 'Recent finals', 'final_at', false]
  ];
  const fields = 'id,sport,status,teams,home_score,away_score,period,scheduled_at,final_at,updated_at';
  const week = 7 * 86400000;
  const date = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeStyle:'short'});
  const day = new Intl.DateTimeFormat(undefined, {dateStyle:'short'});
  const time = new Intl.DateTimeFormat(undefined, {timeStyle:'short'});
  const defaults = {name:'Jefferson', conference:'NIC-10', association:'IHSA'};
  let rows = [];
  let account = '';
  let teams = [defaults];
  let loaded = false;
  let busy = false;
  let loadError = false;
  let lastRender = '';
  let adminActions = new Map();
  let adminRequest = 0;
  let feedGeneration = 0;
  let changingGame = '';
  const adminStatus = document.getElementById('gameAdminStatus');
  const trashPanel = document.getElementById('gameAdminTrash');

  function element(tag, label, className) {
    const node = document.createElement(tag);
    if (label) node.textContent = label;
    if (className) node.className = className;
    return node;
  }

  function preferences(kind) {
    return new Map(teams.filter(team => team[kind]).map(team => [Affiliations.key(team[kind]), team[kind]]));
  }

  function matches(game) {
    if (sport.value !== 'all' && game.sport !== sport.value) return false;
    if (directorySearch) {
      const query = directorySearch.value.trim().toLocaleLowerCase();
      return Object.values(game.teams).some(team => team.name.toLocaleLowerCase().includes(query));
    }
    if (!account || scope.value === 'all') return true;
    const sides = Object.values(game.teams);
    if (scope.value === 'mine') {
      const myTeams = new Set(teams.map(team => Affiliations.teamKey(team.name)));
      return sides.some(team => myTeams.has(Affiliations.teamKey(team.name)));
    }
    const values = preferences(scope.value);
    return sides.some(team => values.has(Affiliations.key(
      team[scope.value] ?? Affiliations.defaults(team.name)[scope.value]
    )));
  }

  function gameLink(game) {
    const path = game.status === 'upcoming' || game.sport === 'volleyball' ? './?match=' :
      game.sport === 'soccer' ? 'soccer-broadcast.html?game=' : account && !directorySearch ? 'basketball.html?game=' : 'view.html?game=';
    return path + encodeURIComponent(game.id);
  }

  function renderTicker(games) {
    const items = games.map(game => {
      const matchup = game.status === 'upcoming'
        ? game.teams.away.name + ' at ' + game.teams.home.name
        : game.teams.away.name + ' ' + game.away_score + ' · ' + game.teams.home.name + ' ' + game.home_score;
      const phase=basketballPregameLabel(game.scheduled_at,game.status,game.sport);
      const label = game.status === 'live' ? 'LIVE' : game.status === 'final' ? 'Final' : [phase,time.format(new Date(game.scheduled_at))].filter(Boolean).join(' · ');
      const link = element('a', '', 'ticker-game');
      link.href = gameLink(game);
      link.dataset.game = game.id;
      link.append(element('span', label, game.status === 'live' ? 'live-label' : ''),
        element('span', sports[game.sport]), element('strong', matchup));
      return link;
    });
    const offset = ticker.scrollLeft;
    const focused = ticker.contains(document.activeElement) ? document.activeElement.dataset.game : '';
    ticker.replaceChildren(...items);
    if (!items.length) {
      ticker.textContent = loadError && !loaded ? 'Scores temporarily unavailable' :
        !loaded ? 'Loading scores…' : 'No live games or scores today';
    }
    if (focused) {
      const next = items.find(item => item.dataset.game === focused);
      (next || ticker).focus({preventScroll:true});
    }
    ticker.scrollLeft = offset;
  }

  function card(game) {
    const article = element('article', '', 'game-card');
    const info = [sports[game.sport]];
    if (game.sport === 'volleyball' && game.status !== 'upcoming') info.push('Sets won');
    if (game.status === 'upcoming') info.push(...[basketballPregameLabel(game.scheduled_at,game.status,game.sport),date.format(new Date(game.scheduled_at))].filter(Boolean));
    if (game.status === 'final') info.push(date.format(new Date(game.final_at)));
    if (game.status === 'live') {
      const period = {basketball:'Period', soccer:'Half', volleyball:'Set'}[game.sport];
      info.push(period+' '+game.period);
    }
    article.append(element('p', info.join(' · '), 'game-meta'));
    for (const side of ['away', 'home']) {
      const line = element('div', '', 'game-team');
      line.append(element('span', game.teams[side].name));
      if (game.status !== 'upcoming') line.append(element('strong', String(game[side+'_score'])));
      article.append(line);
    }
    if (!detail) {
      const link = element('a', game.status === 'upcoming' ? 'Game details' : 'View scoreboard');
      link.href = gameLink(game);
      article.append(link);
    } else if (game.status !== 'upcoming' && game.sport !== 'volleyball') {
      const link = element('a', 'Open scoreboard');
      link.href = gameLink(game);
      article.append(link);
    }
    const action = adminActions.get(game.id);
    if (!detail && game.status === 'live' && action && !action.in_trash &&
        game.sport === 'basketball' && game.period === 1 && !game.home_score && !game.away_score) {
      article.append(adminButton(action, game.teams.away.name, game.teams.home.name));
    }
    return article;
  }

  function adminButton(action, away, home) {
    const button = element('button', action.in_trash ? 'Restore' : 'Move false start to Trash', 'game-admin-button');
    button.type = 'button';
    button.disabled = Boolean(changingGame);
    button.addEventListener('click', () => changeTrash(action, away, home));
    return button;
  }

  async function loadAdminActions() {
    const request = ++adminRequest;
    if (!account || detail) return;
    try {
      const {data, error} = await Live.client.rpc('basketball_false_start_actions');
      if (error) throw error;
      if (request === adminRequest) adminActions = new Map(data.map(action => [action.game_code, action]));
    } catch {
      if (request === adminRequest) adminActions.clear();
    }
    if (request === adminRequest) render();
  }

  async function changeTrash(action, away, home) {
    const actor = account;
    if (!actor || changingGame || adminActions.get(action.game_code)?.revision !== action.revision) return;
    if (!action.in_trash && !window.confirm(
      'Move ' + away + ' at ' + home + ' (0–0, game ' + action.game_code + ') to Trash? You can restore it in Game Center.'
    )) return;
    changingGame = action.game_code;
    adminStatus.textContent = action.in_trash ? 'Restoring game…' : 'Moving false start to Trash…';
    render();
    try {
      const {error} = await Live.client.rpc('set_basketball_false_start_trash', {
        game_code:action.game_code, revision:action.revision, restore:action.in_trash
      });
      if (error) throw error;
      if (actor !== account) return;
      ++feedGeneration;
      if (!action.in_trash) rows = rows.filter(game => game.id !== action.game_code);
      adminActions.delete(action.game_code);
      adminStatus.textContent = action.in_trash ? 'Game restored.' : 'Moved to Trash. You can restore it below.';
    } catch (error) {
      if (actor === account) adminStatus.textContent = error.message || 'Could not confirm the change. Check Game Center before retrying.';
    } finally {
      if (actor === account) {
        changingGame = '';
        await loadAdminActions();
        render();
        refresh();
      }
    }
  }

  function renderTrash() {
    const trashed = [...adminActions.values()].filter(action => action.in_trash);
    trashPanel.hidden = !trashed.length;
    const items = trashed.map(action => {
      const row = element('div', '', 'game-trash-row');
      row.append(element('span', action.away_name + ' at ' + action.home_name + ' · ' + action.game_code),
        adminButton(action, action.away_name, action.home_name));
      return row;
    });
    document.getElementById('gameAdminTrashList').replaceChildren(...items);
  }

  function render() {
    const visible = detail ? rows : rows.filter(matches);
    const today = day.format(new Date());
    const signature = JSON.stringify([account, visible, visible.map(g=>basketballPregameLabel(g.scheduled_at,g.status,g.sport)), loaded, loadError, scope?.value, sport.value, today, [...adminActions.values()], changingGame]);
    if (signature === lastRender) return;
    lastRender = signature;
    if (ticker && !detail) renderTicker(visible.filter(game => {
      if (game.status === 'live') return true;
      const timestamp = game.status === 'upcoming' ? game.scheduled_at : game.final_at;
      return timestamp && day.format(new Date(timestamp)) === today;
    }));
    notice.textContent = loadError ? (loaded ? 'Refresh failed. Last loaded scores are shown.' : 'Scores are temporarily unavailable. Retrying…') :
      !loaded ? 'Loading public games…' : !visible.length ?
      (detail ? 'This public game is unavailable.' : 'No public games match these filters.') : '';
    renderTrash();
    if (!loaded) return;
    sections.replaceChildren();
    for (const [status, title] of groups) {
      const games = visible.filter(game => game.status === status);
      if (!games.length && detail) continue;
      const section = element('section', '', 'game-group');
      section.append(element('h2', title));
      if (games.length) {
        const grid = element('div', '', 'game-grid');
        games.forEach(game => grid.append(card(game)));
        section.append(grid);
      } else {
        section.append(element('p', {
          live:'No games live right now.',
          upcoming:'No public games scheduled in the next 7 days.',
          final:'No public finals in the past 7 days.'
        }[status], 'game-meta'));
      }
      sections.append(section);
    }
  }

  async function readGroup(viewer, [status, , column, ascending], now) {
    const games = [];
    for (let offset = 0; ; offset += 100) {
      let query = viewer.from('game_center_games').select(fields).eq('status', status);
      if (status === 'upcoming') query = query.gte(column, new Date(now).toISOString()).lte(column, new Date(now+week).toISOString());
      else query = query.gte(column, new Date(now-(status === 'live' ? 12*3600000 : week)).toISOString());
      const {data, error} = await query.order(column, {ascending}).order('id').range(offset, offset+99);
      if (error) throw error;
      games.push(...data);
      if (data.length < 100) return games;
    }
  }

  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    const generation = feedGeneration;
    loadAdminActions();
    try {
      const viewer = Live.viewer;
      if (!viewer) throw Error('Public scores unavailable.');
      if (detail) {
        const game = await Live.read(viewer, 'game_center_games', detail);
        if (generation !== feedGeneration) return;
        rows = game ? [game] : [];
      } else {
        const now = Date.now();
        const games = (await Promise.all(groups.map(group => readGroup(viewer, group, now)))).flat();
        if (generation !== feedGeneration) return;
        rows = [...new Map(games.map(game => [game.id, game])).values()];
      }
      loaded = true;
      loadError = false;
    } catch {
      loadError = true;
    } finally {
      busy = false;
      render();
      if (generation !== feedGeneration) refresh();
    }
  }

  function storageKey() { return 'lls-game-center-scope-'+(account || 'guest'); }

  function applyBrands({owner, phase}) {
    const newAccount = owner || '';
    const changed = newAccount !== account;
    let choice = scope?.value;
    account = newAccount;
    document.body.classList.toggle('signed-in', Boolean(account));
    if (!directorySearch && !account) host.open = true;
    else if (!directorySearch && changed && location.hash !== '#gameCenter') host.open = false;
    if (changed) {
      adminActions.clear();
      changingGame = '';
      adminStatus.textContent = '';
      loadAdminActions();
    }
    if (directorySearch) { render(); return; }
    if (changed || phase === 'ready') {
      try { choice = localStorage.getItem(storageKey()) || 'mine'; } catch { choice = 'mine'; }
    }
    const brands = TeamBrands.list();
    teams = brands.length ? brands : [defaults];
    for (const kind of ['conference','association']) {
      const option = scope.querySelector('option[value="'+kind+'"]');
      const labels = [...preferences(kind).values()];
      option.textContent = labels.length === 1 ? labels[0] : kind === 'conference' ? 'My Conferences' : 'My Associations';
      option.disabled = !labels.length;
    }
    const selected = Array.from(scope.options).find(option => option.value === choice && !option.disabled);
    scope.value = account ? (selected?.value || 'mine') : 'all';
    render();
  }

  if (detail) {
    document.getElementById('publicIntro').hidden = true;
    document.getElementById('basketballPreview').hidden = true;
    filters.hidden = true;
    host.open = true;
    host.querySelector('summary').hidden = true;
    document.getElementById('scoreTicker').hidden = true;
    document.getElementById('destinations').hidden = true;
    document.getElementById('gameTitle').hidden = false;
    host.querySelector('.game-intro').textContent = 'Published by a Larson Live Stats scorer.';
    host.querySelector('.game-back').hidden = false;
  } else {
    if (location.hash === '#gameCenter') host.open = true;
    for (const link of document.querySelectorAll('a[href="#gameCenter"]')) {
      link.addEventListener('click', () => { host.open = true; });
    }
    if (scope) try { scope.value = localStorage.getItem(storageKey()) || 'mine'; } catch {}
    TeamBrands.subscribe(applyBrands);
    TeamBrands.connect(Live.client);
    directorySearch?.addEventListener('input', render);
    scope?.addEventListener('change', () => {
      try { localStorage.setItem(storageKey(), scope.value); } catch {}
      render();
    });
    sport.addEventListener('change', render);
  }
  render();
  refresh();
  setInterval(refresh, 5000);
  window.addEventListener('online', refresh);
  document.addEventListener('visibilitychange', refresh);
})();
