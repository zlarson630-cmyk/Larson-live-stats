(() => {
  const el = id => document.getElementById(id);
  const zone = 'America/Chicago';
  const today = new Intl.DateTimeFormat('en-CA', {timeZone:zone, year:'numeric', month:'2-digit', day:'2-digit'}).format(new Date());
  const time = new Intl.DateTimeFormat('en-US', {timeZone:zone, hour:'numeric', minute:'2-digit'});
  const day = el('day');
  day.value = new URLSearchParams(location.search).get('date') || today;
  if (!day.value) day.value = today;
  let generation = 0;
  let lastDisplay = '';

  function node(tag, label, cls) {
    const e = document.createElement(tag);
    if (label != null) e.textContent = label;
    if (cls) e.className = cls;
    return e;
  }

  async function rows(table, fields, date, order) {
    const all = [];
    for (let offset = 0; ; offset += 100) {
      const {data,error} = await Live.viewer.from(table).select(fields)
        .eq('sport','basketball').eq('game_day',date).order(order,{ascending:false}).order('id').range(offset,offset+99);
      if (error) throw error;
      all.push(...data);
      if (data.length < 100) return all;
    }
  }

  function combine(games, reports) {
    const byId = new Map(games.map(g => [g.id,g]));
    const finals = new Map();
    for (const r of reports) {
      const game = byId.get(r.game_id);
      if (game?.status === 'final' && game.media_source === 'Official scorekeeper') continue;
      const key = r.game_id || JSON.stringify([r.program,r.away.toLowerCase(),r.home.toLowerCase()]);
      const prior = finals.get(key);
      if (prior && (prior.media_source === 'Official scorekeeper' || r.source !== 'Official scorekeeper')) continue;
      finals.set(key,{...game, id:game?.id, teams:game?.teams || {away:{name:r.away},home:{name:r.home}},
        program:game?.program || r.program, away_score:r.away_score,home_score:r.home_score,
        status:'final',media_source:r.source,reported:true});
    }
    return [...games.filter(g => !finals.has(g.id)), ...finals.values()];
  }

  async function checkpoints(games) {
    const ids=games.filter(g=>['upcoming','live'].includes(g.status)).map(g=>g.id);
    const result=[];
    for(let i=0;i<ids.length;i+=100){
      const {data,error}=await Live.viewer.from('latest_fan_score_checkpoints')
        .select('game_id,stage,away_score,home_score,reported_at').in('game_id',ids.slice(i,i+100));
      if(error) throw error;
      result.push(...data);
    }
    return new Map(result.map(row=>[row.game_id,row]));
  }

  function card(g, compact) {
    const item = node(g.id ? 'a' : 'article',null,compact ? 'card compact' : 'card');
    if (g.id) item.href = (g.status === 'upcoming' ? './?match=' : 'view.html?game=') + encodeURIComponent(g.id);
    const date = new Date(g.scheduled_at);
    const status = g.status === 'upcoming' ? (g.scheduled_at && Number.isFinite(+date) ? time.format(date)+' CT' : 'Scheduled')
      : g.status === 'live' ? 'Live' : g.reported ? 'Reported final' : 'Final';
    const meta = node('div',null,'game-meta');
    meta.append(node('span',status,g.status === 'live' ? 'status live' : 'status'));
    if (g.status === 'upcoming') {
      if (status !== 'Scheduled') meta.append(node('span',basketballPregameLabel(g.scheduled_at,g.status)||'Scheduled'));
    } else {
      meta.append(node('span',g.media_source === 'Official scorekeeper' ? 'Official' : 'Fan source'));
    }
    item.append(meta);
    if (g.game_conference) item.append(node('div',g.game_conference+' conference game','game-meta'));
    for (const side of ['away','home']) {
      const name = g.teams?.[side]?.name || (side === 'home' ? 'Home' : 'Visitor');
      const line = node('div',null,'team');
      const crest = node('span',null,'crest');
      crest.setAttribute('aria-hidden','true');
      crest.append(node('span',name.split(/\s+/).slice(0,2).map(w=>w[0]).join('').toUpperCase()));
      const logo = g.logos?.[side];
      if (typeof logo === 'string' && /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(logo)) {
        const img = node('img'); img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.remove(); img.src = logo; crest.append(img);
      }
      line.append(crest,node('span',name,'team-name'));
      if (g.status !== 'upcoming') line.append(node('b',g[side+'_score'] ?? '–','points'));
      item.append(line);
    }
    if (!g.id || !['upcoming','live'].includes(g.status)) return item;
    const group = node('article',null,'scoreable-game');
    const score = node('a','Score this game','score-game');
    score.href = 'basketball-pregame.html?game='+encodeURIComponent(g.id);
    score.setAttribute('aria-label','Score this game: '+g.teams.away.name+' at '+g.teams.home.name);
    group.append(item);
    if(g.checkpoint){
      const c=g.checkpoint,stage=c.stage==='Half'?'Halftime':c.stage;
      const reported=time.format(new Date(c.reported_at));
      const summary=node('p','Fan update · '+stage+' · '+reported+' CT','checkpoint-note');
      summary.append(node('strong',g.teams.away.name+' '+c.away_score+' · '+g.teams.home.name+' '+c.home_score));
      group.append(summary);
    }
    group.append(score);
    if(g.checkpointsEnabled && (g.status==='live' || (g.scheduled_at && +date>=Date.now()-12*3600000 && +date<=Date.now()+45*60000))){
      const fan=node('a','Report score checkpoint','score-game fan-checkpoint-link');
      fan.href='fan-checkpoint.html?game='+encodeURIComponent(g.id);
      fan.setAttribute('aria-label','Report score checkpoint: '+g.teams.away.name+' at '+g.teams.home.name);
      group.append(fan);
    }
    return group;
  }

  function render(games) {
    const rank = {live:0,upcoming:1,final:2};
    games.sort((a,b)=>rank[a.status]-rank[b.status] || String(a.scheduled_at||'').localeCompare(String(b.scheduled_at||'')));
    const varsity = node('div',null,'pair');
    const lower = node('div',null,'pair lower');
    for (const [program,label] of [['boys','Boys'],['girls','Girls']]) {
      const matches = games.filter(g => g.program === program);
      const top = node('section',null,'group');
      top.append(node('h2',label+' varsity'));
      const varsityGames = matches.filter(g => g.game_level === 'Varsity');
      const list = node('div',null,'cards');
      list.append(...varsityGames.map(g => card(g,false)));
      top.append(varsityGames.length ? list : node('p','No varsity games listed.','empty'));
      varsity.append(top);
      const other = matches.filter(g => g.game_level && g.game_level !== 'Varsity');
      const group = node('section',null,'group');
      group.append(node('h2',label+' lower levels'));
      for (const level of new Set(['JV','Freshman',...other.map(g=>g.game_level)])) {
        const subset = other.filter(g=>g.game_level === level);
        if (!subset.length) continue;
        const cards = node('div',null,'cards');
        cards.append(...subset.map(g => card(g,true)));
        group.append(node('h3',level || 'Level unlisted'), cards);
      }
      if (!other.length) group.append(node('p','No lower-level games listed.','empty'));
      lower.append(group);
    }
    const sections = [varsity,lower];
    const other = games.filter(g => !g.game_level || !['boys','girls'].includes(g.program));
    if (other.length) {
      const group = node('section',null,'group lower'); group.append(node('h2','Other basketball games'));
      for (const g of other) group.append(node('h3', [g.program || 'Program unlisted',g.game_level || 'Level unlisted'].join(' · ')),card(g,true));
      sections.push(group);
    }
    el('board').replaceChildren(...sections);
  }

  async function refresh(reset = false) {
    const token = ++generation, date = day.value;
    if (reset) { lastDisplay = ''; el('board').replaceChildren(); el('notice').textContent = 'Loading scores…'; }
    try {
      const [games,reports] = await Promise.all([
        rows('media_daily_games','id,program,game_level,status,teams,logos,scheduled_at,away_score,home_score,media_source,game_conference',date,'scheduled_at'),
        rows('media_score_reports','id,game_id,program,away,home,away_score,home_score,source',date,'reported_at')
      ]);
      const data = combine(games,reports);
      // The official board still loads on its own if the fan service is unavailable.
      const fan=await checkpoints(data).catch(()=>null);
      if (token !== generation) return;
      for (const game of data) {
        game.checkpoint=fan?.get(game.id)||null;
        game.checkpointsEnabled=!!fan;
      }
      const signature = JSON.stringify([data,data.map(g=>[
        basketballPregameLabel(g.scheduled_at,g.status),Date.parse(g.scheduled_at)<=Date.now()+45*60000
      ])]);
      if (signature !== lastDisplay) { render(data); lastDisplay = signature; }
      el('notice').textContent = '';
    } catch {
      if (token === generation) el('notice').textContent = lastDisplay ? 'Score updates paused. Retrying…' : 'Scores could not load. Retrying…';
    }
  }
  function changeDay() {
    if (!day.value) day.value = today;
    history.replaceState(null,'','?date='+day.value);
    refresh(true);
  }
  day.onchange = changeDay;
  for (const [id,offset] of [['prev',-1],['next',1]]) el(id).onclick = () => { day.stepUp(offset); changeDay(); };
  window.Live?.client?.auth.onAuthStateChange((_event,session) => {
    el('signup').hidden = Boolean(session);
    el('login').textContent = session ? 'Scorer dashboard' : 'Scorer login';
    el('login').href = session ? 'dashboard.html' : 'profile.html?next=dashboard';
  });
  refresh(true);
  setInterval(() => { if (!document.hidden) refresh(); },15000);
})();
