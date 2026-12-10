(() => {
'use strict';
const $=id=>document.getElementById(id);
const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text});
const key=name=>{const k=Affiliations.teamKey(name);return k==='rockvalleycollege'?'rvc':k};
const zone={timeZone:'America/Chicago'};
const day=d=>new Date(d).toLocaleDateString('sv-SE',zone);
const year=d=>Number(d.slice(0,4))-(Number(d.slice(5,7))<7?1:0);
const season=y=>y+'–'+String(Number(y)+1).slice(-2);
const today=day(Date.now()),current=year(today);
const programs=new Map([['boys','Boys'],['girls','Girls'],['men','Men’s'],['women','Women’s']]);
const sides=['away','home'],teams=new Map(),games=new Map(),years=new Set([current]);
const fields=['team','year','program','level'];
const selection=()=>Object.fromEntries(fields.map(id=>[id,$(id).value]));
const dialog=document.querySelector('dialog');
let user,preferred={},generation=0;
function register(name){
 if(name && key(name) && !teams.has(key(name)))teams.set(key(name),name);
}
function add(g){
 const y=year(g.day);
 if(!g.away||!g.home||!y)return;
 register(g.away);register(g.home);years.add(y);
 const program=String(g.program||'unknown').toLowerCase().replace(/^mens$/,'men').replace(/^womens$/,'women');
 if(!programs.has(program))programs.set(program,program==='unknown'?'Unspecified':program);
 games.set(g.id,{...g,year:String(y),program,level:(g.level||'Unspecified').toLowerCase()});
}
async function pages(query){
 const rows=[];
 for(let offset=0;;offset+=100){
  const {data,error}=await query().order('id').range(offset,offset+99);
  if(error)throw error;
  rows.push(...data);
  if(data.length<100)return rows;
 }
}
function choices(id,list,value){
 $(id).replaceChildren(...list.map(([v,label])=>new Option(label,v)));
 if(list.some(([v])=>v===String(value)))$(id).value=value;
}
function link(label,href){const a=node('a',label);a.href=href;return a}
function result(g){return g.away+' '+(g.a??'—')+'  ·  '+g.home+' '+(g.h??'—')}
function dateLabel(g){
 return new Date(g.tip||g.day+'T12:00:00Z').toLocaleString('en-US',{...zone,weekday:'short',month:'short',day:'numeric',
  ...(g.tip?{hour:'numeric',minute:'2-digit',timeZoneName:'short'}:{})});
}
function row(g,first){
 const item=node('article',''),links=node('div',''),final=g.status==='final';
 item.className=first?'row next':'row';links.className='links';
 const atHome=key(g.home)===$('team').value;
 item.append(node('time',dateLabel(g)+' · '+g.level.toUpperCase()),node('strong',final?result(g):(atHome?'vs. '+g.away:'at '+g.home)),links);
 if(final){
  for(const label of ['View stats','Print','Email']){
   const b=node('button',label);b.onclick=()=>report(g,label);links.append(b);
  }
 }else{
  const id=encodeURIComponent(g.id);
  if(g.day<today)links.append(node('span','Result pending'));
  if(g.mine){
   const a=link(g.status==='live'?'Resume scoring':'Open pregame','basketball-pregame.html?game='+id);
   a.className='primary';links.append(a);
  }else links.append(g.status==='live'?link('Follow game','view.html?game='+id):link('Game details','./?match='+id));
 }
 return item;
}
function render(){
 const s=selection(),list=$('games');
 $('title').textContent=teams.get(s.team)+' · '+programs.get(s.program)+' '+season(s.year);
 $('save').hidden=!user;
 $('save').disabled=fields.every(id=>s[id]===preferred[id]);
 $('save').textContent=$('save').disabled?'Default season':'Make default';
 const matches=[...games.values()].filter(g=>sides.some(t=>key(g[t])===s.team)&&g.year===s.year&&g.program===s.program&&(s.level==='all'||s.level===g.level))
 .sort((a,b)=>a.day.localeCompare(b.day)||Date.parse(a.tip)-Date.parse(b.tip));
 const upcoming=matches.filter(g=>g.status!=='final'&&g.day>=today);
 const past=matches.filter(g=>g.status==='final'||g.day<today).reverse();
 list.replaceChildren();
 if(!matches.length){list.append(node('p','No games listed for this selection. Try another program, season or level.'));return}
 const first=upcoming.shift();
 if(first)list.append(node('h3',first.status==='live'?'Live now':'Next game'),row(first,true));
 else list.append(node('p','No upcoming games scheduled.'));
 if(upcoming.length)list.append(node('h3','Upcoming'),...upcoming.map(g=>row(g,false)));
 if(past.length)list.append(node('h3','Past games'),...past.map(g=>row(g,false)));
}
async function load(){
 const client=window.Live?.client;
 if(!client)throw Error();
 const session=await client.auth.getSession();
 if(session.error)throw session.error;
 user=session.data.session?.user;
 client.auth.onAuthStateChange((event,s)=>{if(s?.user?.id!==user?.id)location.reload()});
 preferred=user?.user_metadata?.basketball_season||{};
 if(user){$('account').href='profile.html?view=games#games';$('account').textContent='My games'}
 const warnings=[];
 const safe=async (q,label)=>{try{const {data,error}=await q;if(error)throw error;return data}catch{warnings.push(label);return []}};
 const [shared,privateRows,official,saved]=await Promise.all([
  safe(pages(()=>Live.viewer.from('media_daily_games').select('id,program,game_level,status,teams,scheduled_at,game_day,away_score,home_score').eq('sport','basketball')).then(data=>({data})),'public schedule'),
  user?safe(pages(()=>client.from('live_games').select('id,updated_at,away:state->>away,home:state->>home,tip:state->>scheduledAt,endAt:state->>finalAt,programs:state->programs,levels:state->levels,status:state->>libraryStatus,finished:state->finished,scores:state->scores,demo:state->demo').eq('state->>sport','basketball')).then(data=>({data})),'my games'):[],
  user?safe(client.from('official_scorekeepers').select('school').eq('user_id',user.id),'school assignments'):[],
  user?safe(client.from('account_season_teams').select('name,program,season').eq('sport','basketball').eq('owner_id',user.id),'saved teams'):[]
 ]);
 for(const r of shared)add({id:r.id,away:r.teams?.away?.name,home:r.teams?.home?.name,tip:r.scheduled_at,day:r.game_day,level:r.game_level,program:r.program,status:r.status,a:r.away_score,h:r.home_score,shared:true});
 for(const r of privateRows){
  if(r.demo||r.status==='trash')continue;
  const existing=games.get(r.id);
  if(existing){existing.mine=true;continue}
  const final=r.finished||r.status==='completed';
  if(!r.tip&&!final)continue;
  add({...r,day:day(r.tip||r.endAt||r.updated_at),program:r.programs?.home||r.programs?.away,level:r.levels?.home||r.levels?.away,status:final?'final':r.status==='scheduled'?'upcoming':'live',a:r.scores?.away,h:r.scores?.home,mine:true});
 }
 for(const r of official)register(r.school);
 for(const r of saved){register(r.name);if(/^\d{4}/.test(r.season))years.add(Number(r.season.slice(0,4)))}
 $('status').textContent=warnings.length?'Could not load '+warnings.join(', ')+'. Refresh to retry.':'';
 if(!teams.size){$('status').textContent||='No basketball teams available yet.';return}
 const mine=[...games.values()].filter(g=>g.mine);
 const counts=new Map();
 for(const g of mine)for(const side of sides){
  const k=key(g[side]);counts.set(k,(counts.get(k)||0)+1);
 }
 const count=k=>counts.get(k)||0;
 const schools=official.map(r=>key(r.school));
 const ranked=[...(schools.length?schools:teams.keys())].sort((a,b)=>count(b)-count(a));
 const inferred=(count(ranked[0])||schools.length)?ranked[0]:key(saved[0]?.name)||ranked[0];
 const home=teams.has(preferred.team)?preferred.team:inferred;
 const next=[...games.values()].filter(g=>g.day>=today&&g.status!=='final'&&sides.some(t=>key(g[t])===home)).sort((a,b)=>a.day.localeCompare(b.day)||Number(!!b.mine)-Number(!!a.mine)||Date.parse(a.tip)-Date.parse(b.tip)||a.program.localeCompare(b.program))[0];
 choices('team',[...teams].sort((a,b)=>a[1].localeCompare(b[1])),home);
 choices('year',[...years].sort((a,b)=>b-a).map(y=>[String(y),season(y)]),preferred.year||current);
 choices('program',[...programs],preferred.program||next?.program||saved[0]?.program||[...games.values()].find(g=>sides.some(t=>key(g[t])===home))?.program);
 choices('level',[['all','All levels'],...[...new Set([...games.values()].map(g=>g.level))].map(v=>[v,v==='jv'?'JV':v[0].toUpperCase()+v.slice(1)])],preferred.level);
 for(const id of fields)$(id).onchange=render;
 $('hub').hidden=false;render();
}
$('save').onclick=async()=>{
 const choice=selection();
 $('save').disabled=true;
 try{
  const {error}=await Live.client.auth.updateUser({data:{basketball_season:choice}});
  if(error)throw error;
  preferred=choice;
 }catch{$('status').textContent='Could not save default. Please retry.'}
 render();
};
function privateBox(state){
 const totals=basketballBoxScore(state).totals,teams={};
 for(const side of sides){
  const roster=state.rosters?.[side]||[];
  teams[side]={players:Object.entries(totals[side]).map(([number,stats])=>({number,stats,name:roster.find(p=>String(p.number)===number)?.name}))};
 }
 return {teams};
}
function displayStats(g,box){
 const panel=$('stats'),lines=[];
 panel.replaceChildren();
 if(box?.partial)panel.append(node('p','Tracking changed during the game. Some stats are partial.'));
 const full=['full','fullchart'].includes(box?.mode);
 const cols={pts:'PTS',fgm:'FGM',tm:'3PM',ftm:'FTM',pf:'PF',...(full?{reb:'REB',ast:'AST',stl:'STL',blk:'BLK',to:'TO'}:{})};
 for(const side of sides){
  const team=box?.teams?.[side];
  if(!team)continue;
  const table=node('table','');
  const head=table.createTHead().insertRow();
  for(const name of [g[side],...Object.values(cols)])head.append(node('th',name));
  const body=table.createTBody();
  const append=(name,stats)=>{
   const row=body.insertRow();row.append(node('th',name));
   for(const k of Object.keys(cols))row.append(node('td',stats[k]??0));
  };
  const players=team.players||[];
  const label=p=>[/^\d+$/.test(p.number)?'#'+p.number:p.number,p.name].filter(Boolean).join(' ');
  if(!box.teamOnly&&(box.mode!=='basic'||box.phoneBook)){
   for(const p of players)append(label(p),p.stats);
   const scorers=players.filter(p=>p.stats.pts>0).sort((a,b)=>b.stats.pts-a.stats.pts);
   if(scorers.length)lines.push(g[side]+' scoring — '+scorers.map(p=>label(p)+' '+p.stats.pts).join(', '));
  }
  if(team.totals){
   append('Team',{...team.totals,pts:side==='away'?g.a:g.h});
   if(full)lines.push(g[side]+' — '+['reb','ast','stl','blk'].map(k=>(team.totals[k]??0)+' '+cols[k]).join(', '));
  }
  if(body.rows.length)panel.append(table);
 }
 if(!panel.querySelector('table'))panel.append(node('p','Only the final score is available.'));
 const url=new URL('view.html?game='+encodeURIComponent(g.id),location.href).href;
 if(g.shared&&box)panel.append(link('Full box score and game log',url));
 const subject='Final · '+result(g);
 function compose(){
  const body=[$('date').textContent,result(g),box?.partial?'Some statistics cover only part of this game.':'',...lines,$('notes').value.trim(),g.shared&&box?url:''].filter(Boolean).join('\r\n\r\n');
  $('email').href='mailto:?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);
 }
 $('notes').oninput=compose;compose();
 $('actions').hidden=false;
}
async function report(g,action){
 const token=++generation;
 $('date').textContent='Final · '+g.day+' · '+programs.get(g.program)+' basketball';
 $('score').textContent=result(g);$('stats').textContent='Loading stats…';
 $('actions').hidden=true;$('notes').value='';
 dialog.showModal();
 try{
  const response=g.shared?await Live.viewer.rpc('basketball_media_box',{game_code:g.id}):await Live.client.from('live_games').select('state').eq('id',g.id).single();
  if(token!==generation||!dialog.open)return;
  if(response.error)throw response.error;
  displayStats(g,g.shared?response.data:privateBox(response.data.state));
  if(action==='Print')window.print();
  if(action==='Email')$('notes').focus();
 }catch{$('stats').textContent='Could not load stats. Close and try again.'}
}
$('print').onclick=()=>window.print();
load().catch(()=>{$('status').textContent='Could not load seasons. Refresh to retry.'});
})();
