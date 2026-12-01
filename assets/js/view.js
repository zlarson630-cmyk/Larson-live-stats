(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const game = new URLSearchParams(location.search).get('game');
  const sides = ['away', 'home'];
  let board = null, box = null, busy = false, lastRender = '';
  const node = (tag, text) => {
    const element = document.createElement(tag);
    element.textContent = text;
    return element;
  };

  function phase(period) {
    const regulation = box?.format === 'halves' ? 2 : 4;
    if (period > regulation) return period === regulation + 1 ? 'OT' : (period - regulation) + 'OT';
    return (box?.format === 'halves' ? 'H' : 'Q') + period;
  }

  function clock() {
    if (!board || box?.final) { el('clock').textContent = ''; return; }
    let seconds = Number(board.seconds);
    if (box && board.running && board.started_at != null) {
      seconds -= Math.max(0, Math.floor((Date.now() - Number(board.started_at)) / 1000));
    }
    seconds = Math.max(0, Math.floor(seconds));
    el('clock').textContent = Number.isFinite(seconds) ? Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') : '';
  }

  function table(title, headers, rows, totals) {
    const wrap = document.createElement('div');
    wrap.className = 'table-scroll';
    const grid = document.createElement('table');
    grid.setAttribute('aria-label', title);
    const head = grid.createTHead().insertRow();
    for (const label of headers) {
      const cell = node('th', label);
      cell.scope = 'col'; head.append(cell);
    }
    function appendRow(section, values) {
      const row = section.insertRow();
      values.forEach((value, index) => {
        const cell = node(index ? 'td' : 'th', value);
        if (!index) cell.scope = 'row';
        if (headers[index] === 'PTS') cell.className = 'points';
        row.append(cell);
      });
    }
    const body = grid.createTBody();
    rows.forEach(row => appendRow(body, row));
    if (totals) appendRow(grid.createTFoot(), totals);
    wrap.append(grid);
    return wrap;
  }

  function renderBox() {
    el('box').hidden = !box;
    el('lineScore').replaceChildren();
    el('teamBoxes').replaceChildren();
    if (!box) return;
    const full = ['full', 'fullchart'].includes(box.mode);
    const book = !full || box.partial;
    el('boxTitle').textContent = box.mode === 'streamlined' ? 'Streamlined scorebook' : 'Box score';
    const playerBook = box.mode !== 'basic' || box.phoneBook;
    const coverage = el('coverage');
    coverage.textContent = !playerBook ? 'Team totals only for this game.' :
      box.partial ? 'Tracking changed during this game. Some statistics cover only part of the game.' :
      full ? '' : '2PM, 3PM and FTM count made shots. PF counts personal fouls.';
    coverage.hidden = !coverage.textContent;
    const periodCount = Math.min(99, Math.max(1, Number(board.period) || 1));
    const periods = Array.from({length: periodCount}, (_, i) => i + 1);
    el('lineScore').append(table('Scoring by period', ['Team', ...periods.map(phase), 'Total'], sides.map(side => {
      const team = box.teams[side];
      const score = board[side + '_score'];
      const complete = Object.values(team.periods).reduce((sum, pts) => sum + pts, 0) === score;
      return [team.name, ...periods.map(p => team.periods[p] ?? (complete ? 0 : '—')), score];
    })));
    const shooting = stats => book ? [(stats.fgm || 0) - (stats.tm || 0), stats.tm || 0, stats.ftm || 0] :
      [['fgm','fga'], ['tm','ta'], ['ftm','fta']].map(([made, attempted]) => (stats[made] || 0) + '–' + (stats[attempted] || 0));
    const cells = stats => [stats.pts || 0, ...shooting(stats), stats.pf || 0,
      ...(full ? ['reb','ast','stl','blk','to'].map(key => stats[key] || 0) : [])];
    for (const side of sides) {
      const team = box.teams[side];
      const rows = [];
      for (const player of team.players) {
        if (playerBook) {
          const label = player.number === 'team' ? 'Team' : player.number === 'Unassigned' ? 'Unassigned' :
            '#' + player.number + (player.name ? ' ' + player.name : '');
          rows.push([label, ...cells(player.stats)]);
        }
      }
      const totals = {...team.totals, pts: board[side + '_score']};
      const headers = [playerBook ? 'Player' : 'Team', 'PTS', ...(book ? ['2PM','3PM','FTM'] : ['FG','3PT','FT']), 'PF', ...(full ? ['REB','AST','STL','BLK','TO'] : [])];
      el('teamBoxes').append(node('h3', team.name), table(team.name + ' box score', headers, rows, ['Total', ...cells(totals)]));
    }
  }

  function render() {
    clock();
    const signature = JSON.stringify([board, box]);
    if (signature === lastRender) return;
    lastRender = signature;
    for (const side of sides) {
      const name = box?.teams[side].name || board?.[side] || (side === 'away' ? 'Visitor' : 'Home');
      el(side).textContent = name;
      el(side + 'Score').textContent = board?.[side + '_score'] ?? '—';
      const color = board?.[side + '_color'];
      el(side + 'Panel').style.setProperty('--team-color', /^#[0-9a-f]{6}$/i.test(color) ? color : '#536071');
    }
    document.title = board ? el('away').textContent + ' at ' + el('home').textContent + ' · Larson Live Stats' : 'Live scoreboard · Larson Live Stats';
    el('period').textContent = !board ? 'Scoreboard' : box?.final ? 'Final' : box ? phase(board.period) : 'Period ' + board.period;
    renderBox();
  }

  async function refresh() {
    if (busy || document.hidden) return;
    busy = true;
    try {
      const viewer = window.Live?.viewer;
      if (!viewer) throw Error('Public scores unavailable');
      const media = await viewer.rpc('basketball_media_box', {game_code: game});
      if (media.data && !media.error) {
        box = media.data; board = box.scoreboard;
      } else {
        const result = await viewer.from('live_scoreboards').select('home,away,home_score,away_score,period,seconds,updated_at,home_color,away_color').eq('id',game).maybeSingle();
        if (result.error) throw result.error;
        board = result.data; box = null;
      }
      render();
      el('status').textContent = !board ? 'Game unavailable.' : media.error ? 'Scoreboard available. Retrying box score…' :
        'Updated ' + new Date(board.updated_at).toLocaleTimeString();
    } catch {
      el('status').textContent = board ? 'Connection interrupted. Showing the last update.' : 'Could not load this game. Retrying…';
    } finally { busy = false; }
  }

  el('share').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(location.href); el('status').textContent = 'Link copied.'; }
    catch { el('status').textContent = 'Copy the link from your address bar.'; }
  });
  if (!game || !/^[a-zA-Z0-9_-]{1,80}$/.test(game)) {
    el('status').textContent = game ? 'Invalid game ID.' : 'No game ID supplied.';
    el('refresh').disabled = true;
    return;
  }
  el('refresh').addEventListener('click', refresh);
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('online', refresh);
  setInterval(refresh, 5000);
  setInterval(() => { if (!document.hidden) clock(); }, 250);
  refresh();
})();
