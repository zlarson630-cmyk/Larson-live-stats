(()=>{
 const el=id=>document.getElementById(id);
 const node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const requested=new URLSearchParams(location.search).get('date');
 el('day').value=requested||today;if(!el('day').value)el('day').value=today;
 let games=[],generation=0;
 async function rows(table,fields,date,order){
  const all=[];
  for(let i=0;;i+=100){
   const {data,error}=await Live.viewer.from(table).select(fields).eq('game_day',date).order(order,{ascending:false}).order('id').range(i,i+99);
   if(error)throw error;
   all.push(...data);if(data.length<100)return all;
  }
 }
 function boxLink(game){
  const page={basketball:'view.html?game=',soccer:'soccer-broadcast.html?game=',volleyball:'./?match='}[game.sport];
  const a=node('a',game.status==='upcoming'?'View matchup':'View game and stats');
  a.href=page+encodeURIComponent(game.id);return a;
 }
 function teamLine(name,logo){
  const line=node('span','');line.className='scoreboard-team';
  if(typeof logo==='string' && /^(https:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(logo)){
   const image=document.createElement('img');
   image.alt='';image.width=24;image.height=24;image.loading='lazy';
   image.referrerPolicy='no-referrer';image.onerror=()=>image.remove();
   image.src=logo;line.append(image);
  }
  line.append(node('span',name));return line;
 }
 const programs={boys:'Boys',girls:'Girls',coed:'Coed'};
 function card(away,home,score,label,game,program=game?.program){

  const c=node('article','');c.className='game-card';
  if(Object.hasOwn(programs,program)){
   const chip=node('span',programs[program]);chip.className='program-chip';c.append(chip);
  }
  const teams=node('h3','');
  teams.setAttribute('aria-label',away+' at '+home);
  teams.append(teamLine(away,game?.logos?.away),teamLine(home,game?.logos?.home));
  c.append(teams,node('p',score),node('small',label));
  if(game)c.append(boxLink(game));
  return c;
 }
 function section(title,cards){
  const section=node('section','');section.append(node('h2',title));
  section.append(...(cards.length?cards:[node('p','None for this date.')]));
  return section;
 }
 function render(reports){
  const official=[],fan=[];
  for(const g of games){
   const result=g.status==='upcoming'?(basketballPregameLabel(g.scheduled_at,g.status,g.sport)||'Scheduled'):(g.status==='final'?'Final':'Live')+' · '+g.away_score+' – '+g.home_score;
   (g.media_source==='Official scorekeeper'?official:fan).push(card(g.teams.away.name,g.teams.home.name,result,[g.sport,g.media_source,g.source_school].filter(Boolean).join(' · '),g));
  }
  // Newest report for each matchup and source wins within that section.
  const seen=new Set();
  for(const r of reports){
   const key=JSON.stringify([r.source,r.game_id||[r.sport,r.program,r.away.toLowerCase(),r.home.toLowerCase()]]);
   if(seen.has(key))continue;seen.add(key);
   const g=games.find(x=>x.id===r.game_id);
   if(r.source==='Official scorekeeper'&&g?.status==='final'&&g.media_source==='Official scorekeeper')continue;
   (r.source==='Official scorekeeper'?official:fan).push(card(r.away,r.home,'Reported final · '+r.away_score+' – '+r.home_score,[r.sport,r.source,r.source_school].filter(Boolean).join(' · '),g,g?.program||r.program));
  }
  el('results').replaceChildren(section('Official scores',official),section('Fan-reported scores',fan));
 }
 function selectGame(){
  const g=games.find(g=>g.id===el('match').value);el('manual').hidden=!!g;
  const manualBasketball=!g && el('sport').value.toLowerCase()==='basketball';
  el('programLabel').hidden=!manualBasketball;el('program').required=manualBasketball;
  for(const side of ['home','away'])el(side).required=!g;
  el('visitorLabel').textContent=(g?.teams.away.name||'Visitor')+' score';
  el('homeLabel').textContent=(g?.teams.home.name||'Home')+' score';
 }
 async function load(reset=false){
  const date=el('day').value;if(!date)return;
  const token=++generation;
  if(reset){games=[];el('entry').reset();el('match').replaceChildren();el('results').replaceChildren();el('feedback').textContent='';el('report').open=false;}
  el('notice').textContent='Loading scores…';
  try{
   const [list,reports]=await Promise.all([rows('media_daily_games','*',date,'scheduled_at'),rows('media_score_reports','id,game_id,sport,away,home,away_score,home_score,source,source_school,program,reported_at',date,'reported_at')]);
   if(token!==generation)return;
   const prior=el('match').value;games=list;render(reports);
   el('match').replaceChildren(new Option('Enter a matchup',''),...games.map(g=>new Option(g.teams.away.name+' at '+g.teams.home.name+(programs[g.program]?' · '+programs[g.program]:''),g.id)));
   if(games.some(g=>g.id===prior))el('match').value=prior;selectGame();el('notice').textContent='';
  }catch{if(token===generation)el('notice').textContent='Scores could not load. Please refresh.';}
 }
 function changeDay(){if(!el('day').value)return;history.replaceState({},'','?date='+el('day').value);load(true);}
 for(const [id,offset] of [['prev',-1],['next',1]])el(id).onclick=()=>{el('day').stepUp(offset);changeDay();};
 el('day').onchange=changeDay;el('match').onchange=selectGame;el('sport').onchange=selectGame;
 el('entry').onsubmit=async event=>{
  event.preventDefault();const button=el('entry').querySelector('button');button.disabled=true;
  const payload={game_id:el('match').value||null,game_day:el('day').value,sport:el('sport').value.toLowerCase(),away:el('away').value.trim(),home:el('home').value.trim(),away_score:Number(el('visitorScore').value),home_score:Number(el('homeScore').value)};
  if(!payload.game_id && payload.sport==='basketball')payload.program=el('program').value;
  try{
   const {data}=await Live.client.auth.getSession();if(!data.session)throw Error('Sign in to report a final score.');
   const {error}=await Live.client.from('media_score_reports').insert(payload);if(error)throw error;
   el('feedback').textContent='Final score reported.';el('entry').reset();await load();
  }catch(error){el('feedback').textContent=error.message;}finally{button.disabled=false;}
 };
 load(true);setInterval(()=>{if(!document.hidden&&!el('report').open)load();},30000);
})();
