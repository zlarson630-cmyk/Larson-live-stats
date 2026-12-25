(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const game = new URLSearchParams(location.search).get('game');
  let broadcaster = new URLSearchParams(location.search).get('view') === 'broadcast';
  const sides = ['away', 'home'];
  let branding = null;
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
      if (headers[0] === 'Player' && !['Player','PTS','PF','REB','AST'].includes(label)) cell.classList.add('detail-stat');
      cell.scope = 'col'; head.append(cell);
    }
    function appendRow(section, values) {
      const row = section.insertRow();
      values.forEach((value, index) => {
        const cell = node(index ? 'td' : 'th', value);
        if (!index) cell.scope = 'row';
        if (headers[0] === 'Player' && index && !['PTS','PF','REB','AST'].includes(headers[index])) cell.classList.add('detail-stat');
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

  function playerLabel(player) {
    if (player.number === 'team') return 'Team';
    if (player.number === 'Unassigned') return 'Unassigned';
    return '#' + player.number + (player.name ? ' ' + player.name : '');
  }

  function runSpan(run) {
    const moment = (p, t) => p ? [phase(p), t].filter(Boolean).join(' ') : '';
    const start = moment(run.startPeriod, run.startClock), end = moment(run.endPeriod, run.endClock);
    if (!start || !end || start === end) return start || end;
    return start + ' to ' + (run.startPeriod === run.endPeriod && run.endClock ? run.endClock : end);
  }

  let factLines = [];
  function renderFacts() {
    el('facts').hidden = !box;
    el('factTeams').replaceChildren();
    factLines = [];
    if (!box) return;
    const played = board.away_score > 0 || board.home_score > 0;
    const notes = [];
    if (!played) notes.push('Game facts will appear after the first score.');
    else if (!box.trends) notes.push('Runs and leads are unavailable while the scoring log and scoreboard differ.');
    const playerBook = !box.teamOnly && (box.mode !== 'basic' || box.phoneBook);
    for (const side of sides) {
      const team = box.teams[side];
      const card = node('section', '');
      card.className = 'fact-team';
      card.style.setProperty('--team-color', el(side + 'Panel').style.getPropertyValue('--team-color'));
      card.append(node('h3', team.name));
      const lines = [];
      if (playerBook) {
        const scorers = team.players.filter(p => /^\d{1,2}$/.test(p.number) && p.stats.pts > 0)
          .sort((a, b) => b.stats.pts - a.stats.pts || Number(a.number) - Number(b.number));
        const cutoff = scorers[2]?.stats.pts || 1;
        const leaders = scorers.filter(p => p.stats.pts >= cutoff);
        if (leaders.length) {
          const list = node('ul', '');
          const labels = leaders.map(p => playerLabel(p) + ' · ' + p.stats.pts + ' pts');
          labels.forEach(label => list.append(node('li', label)));
          card.append(node('h4', 'Top scorers'), list);
          lines.push('Top scorers: ' + labels.join(', '));
        }
        const assigned = scorers.reduce((sum, p) => sum + p.stats.pts, 0);
        if (assigned !== board[side + '_score']) notes.push(team.name + ' player totals cover only credited points.');
      }
      if (box.trends && played) {
        const { run, largestLead } = box.trends[side];
        const span = run && runSpan(run);
        if (run) {
          const label = run.points + '–0' + (span ? ' (' + span + ')' : '');
          card.append(node('h4', 'Longest run'), node('p', label));
          lines.push('Longest run: ' + label);
        }
        const lead = largestLead ? largestLead + (largestLead === 1 ? ' point' : ' points') : 'Has not led';
        card.append(node('h4', 'Largest lead'), node('p', lead));
        lines.push('Largest lead: ' + lead);
      }
      if (lines.length) {
        el('factTeams').append(card);
        factLines.push(team.name, ...lines, '');
      }
    }
    if (box.partial && playerBook) notes.push('Player tracking changed during the game.');
    el('factsNote').textContent = notes.join(' ');
    el('factsNote').hidden = !notes.length;
    factLines.push(...notes);
    el('copyFacts').disabled = !played;
  }

  function renderBox() {
    el('publicTotals').hidden = !box;
    el('box').hidden = !box;
    el('lineScore').replaceChildren();
    el('teamBoxes').replaceChildren();
    if (!box) return;
    const full = ['full', 'fullchart'].includes(box.mode);
    const book = (!full && !box.phoneAttempts) || box.partial;
    el('boxTitle').textContent = box.teamOnly ? 'Scoring by period' : 'Player totals';
    const playerBook = !box.teamOnly && (box.mode !== 'basic' || box.phoneBook);
    const coverage = el('coverage');
    coverage.textContent = !playerBook ? 'Team totals only for this game.' :
      box.partial ? 'Tracking changed during this game. Some statistics cover only part of the game.' :
      box.phoneAttempts ? 'Shooting shows makes and attempts.' : full ? '' : '2PM, 3PM and FTM count made shots. PF counts personal fouls.';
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
    const labels = ['Points', ...(book ? ['2PT made','3PT made','FT made'] : ['Field goals','3-pointers','Free throws']), 'Personal fouls',
      ...(full ? ['Rebounds','Assists','Steals','Blocks','Turnovers'] : [])];
    const columns = sides.map(side => {
      const team = box.teams[side];
      return cells({...team.totals, pts: board[side + '_score']});
    });
    const rows = labels.map((label, i) => [label, ...columns.map(column => column[i])]);
    el('totalsTable').replaceChildren(table('Team totals', ['Stat', ...sides.map(side => box.teams[side].name)], rows));
    el('playerDetail').hidden = !playerBook;
    if (!playerBook) return;
    for (const side of sides) {
      const team = box.teams[side];
      const rows = [];
      for (const player of team.players) {
        if (playerBook) {
          rows.push([playerLabel(player), ...cells(player.stats)]);
        }
      }
      const totals = {...team.totals, pts: board[side + '_score']};
      const headers = [playerBook ? 'Player' : 'Team', 'PTS', ...(book ? ['2PM','3PM','FTM'] : ['FG','3PT','FT']), 'PF', ...(full ? ['REB','AST','STL','BLK','TO'] : [])];
      const card = document.createElement('div');
      const heading = node('h3', branding?.[side]?.name || team.name);
      heading.className = 'school-heading';
      renderSituation(side);
      const panel = el(side + 'Panel');
      heading.style.backgroundColor = panel.style.getPropertyValue('--jersey');
      heading.style.color = panel.style.getPropertyValue('--jersey-text');
      heading.style.borderColor = panel.style.getPropertyValue('--stripe');
      const mark = el(side + 'Logo').cloneNode(true);
      mark.removeAttribute('id');
      const image = mark.querySelector('img');
      if (image) image.onerror = () => image.remove();
      heading.prepend(mark);
      card.append(heading, table(team.name + ' box score', headers, rows, ['Total', ...cells(totals)]));
      el('teamBoxes').append(card);
    }
  }

  const descriptions = {score:'Made',miss:'Missed',foul:'Foul',timeout:'Timeout',rebound:'Rebound',steal:'Steal',block:'Block',turnover:'Turnover',sub:'Substitution',substitution:'Substitution','jump-ball':'Jump ball','injury-timeout':'Injury timeout'};
  function describePlay(play) {
    const shot = {1:'free throw',2:'two-pointer',3:'three-pointer'}[play.points];
    const action = descriptions[play.kind] + (shot && ['miss','score'].includes(play.kind) ? ' ' + shot : '');
    const jersey = play.jersey?.replace(/^0([1-9])$/, '$1');
    const player = jersey && box.teams[play.side].players.find(row => row.number === jersey);
    return [action, player ? playerLabel(player) : jersey && '#' + jersey].filter(Boolean).join(' · ');
  }

  function renderGameLog() {
    const entries = box?.gameLog;
    el('gameLog').hidden = !Array.isArray(entries);
    if (!Array.isArray(entries)) return;
    const rows = entries.map(p => {
      const when = [p.period && phase(p.period), p.clock].filter(Boolean).join(' ');
      const score = p.awayScore == null ? '—' : p.awayScore + '–' + p.homeScore;
      return [when || '—', box.teams[p.side].name, describePlay(p), score];
    });
    const headers = ['Time','Team','Play','Score (away–home)'];
    el('gameLogRows').replaceChildren(rows.length ? table('Latest plays',headers,rows.slice(0,5)) : node('p','No plays recorded yet.'));
    el('earlierPlays').hidden = rows.length <= 5;
    el('olderLogRows').replaceChildren(...(rows.length > 5 ? [table('Earlier plays',headers,rows.slice(5))] : []));
  }

  function renderBroadcast() {
    const active = Boolean(box && broadcaster);
    el('viewSwitch').hidden = !box;
    el('broadcastContext').hidden = !active;
    document.body.classList.toggle('broadcast-layout', active);
    el('standardView').setAttribute('aria-pressed', String(!active));
    el('broadcastView').setAttribute('aria-pressed', String(active));
    if (!active) return;
    const context = box.broadcast || {};
    const plays = el('broadcastPlays');
    plays.replaceChildren();
    for (const p of context.plays || []) {
      plays.append(node('li', [p.period && phase(p.period), p.clock, box.teams[p.side].name, describePlay(p)].filter(Boolean).join(' · ')));
    }
    if (!plays.children.length) plays.append(node('li','No recent plays available.'));
    const rows = [['Points', ...sides.map(side => board[side+'_score'])]];
    for (const [label,key] of [['3PT made','tm'],['FT made','ftm'],['Personal fouls','pf'],['Rebounds','reb'],['Assists','ast']]) {
      if (['reb','ast'].includes(key) && !['full','fullchart'].includes(box.mode)) continue;
      if (box.mode !== 'basic' || box.phoneBook) rows.push([label,...sides.map(side => box.teams[side].totals[key] || 0)]);
    }
    el('broadcastCompare').replaceChildren(table('Team comparison',['Stat',...sides.map(side=>box.teams[side].name)],rows));
    el('broadcastRun').textContent = context.run ? 'Current run · '+box.teams[context.run.side].name+' '+context.run.points+'–0' : '';
  }

  function chooseView(value) {
    broadcaster = value;
    const url = new URL(location.href);
    if (value) url.searchParams.set('view','broadcast');
    else url.searchParams.delete('view');
    history.replaceState(null,'',url);
    renderBroadcast();
  }
  el('standardView').addEventListener('click',()=>chooseView(false));
  el('broadcastView').addEventListener('click',()=>chooseView(true));

  function renderSituation(side) {
    const target = el(side + 'Situation');
    const situation = box?.scoreSituation?.[side];
    const foulCount = situation?.periodFouls;
    const timeoutCount = situation?.timeoutsLeft;
    const valid = value => Number.isSafeInteger(value) && value >= 0;
    target.replaceChildren();
    target.hidden = !board || box?.final || (!valid(foulCount) && !valid(timeoutCount));
    if (target.hidden) return;
    if (valid(foulCount)) target.append(node('span', phase(board.period) + (box.partial ? ' fouls logged: ' : ' fouls: ') + foulCount));
    if (valid(timeoutCount)) target.append(node('span', 'Timeouts left: ' + timeoutCount));
  }

  function render() {
    clock();
    const signature = JSON.stringify([board, box, Boolean(branding)]);
    if (signature === lastRender) return;
    lastRender = signature;
    for (const side of sides) {
      const brand = branding?.[side] || {};
      const name = brand.name || box?.teams[side].name || board?.[side] || (side === 'away' ? 'Visitor' : 'Home');
      el(side).textContent = name;
      el(side + 'Score').textContent = board?.[side + '_score'] ?? '—';
      const panel = el(side + 'Panel');
      SoccerBrand.logo(side + 'Logo', name, brand.logo);
      const valid = value => /^#[0-9a-f]{6}$/i.test(value);
      const color = valid(brand.jersey) ? brand.jersey : board?.[side + '_color'];
      const jersey = valid(color) ? color : '#ffffff';
      const rgb = jersey.slice(1).match(/../g).map(v => {
        const c = parseInt(v,16)/255;
        return c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
      });
      const lum = rgb[0]*.2126 + rgb[1]*.7152 + rgb[2]*.0722;
      panel.style.setProperty('--jersey', jersey);
      panel.style.setProperty('--jersey-text', lum > .179 ? '#000' : '#fff');
      panel.style.setProperty('--stripe', valid(brand.accent) ? brand.accent : '#94a3b8');
      el(side + 'Panel').style.setProperty('--team-color', /^#[0-9a-f]{6}$/i.test(color) ? color : '#536071');
    }
    document.title = board ? el('away').textContent + ' at ' + el('home').textContent + ' · Larson Live Stats' : 'Live scoreboard · Larson Live Stats';
    el('period').textContent = !board ? 'Scoreboard' : box?.final ? 'Final' : box ? phase(board.period) : 'Period ' + board.period;
    renderGameLog();
    renderBox();
    renderFacts();
    renderBroadcast();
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

  el('copyFacts').addEventListener('click', async () => {
    if (!box) return;
    const score = sides.map(side => box.teams[side].name + ' ' + board[side + '_score']).join(', ');
    const when = box.final ? 'Final' : [phase(board.period), el('clock').textContent].filter(Boolean).join(' ');
    const copy = [score + ' · ' + when, '', ...factLines].join('\n').trim();
    try { await navigator.clipboard.writeText(copy); el('copyStatus').textContent = 'Fast facts copied.'; }
    catch { el('copyStatus').textContent = 'Select the facts above to copy them.'; }
  });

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
  window.Live?.viewer?.rpc('basketball_game_branding', {game_code: game}).then(({data}) => {
    if (data) { branding = data; if (board) render(); }
  }).catch(() => {});
  refresh();
})();
