(() => {
 const $=id=>document.getElementById(id);
 const params=new URLSearchParams(location.search);
 const key=params.get('season'),owner=params.get('owner'),client=window.Live?.client;
 const columns={pts:'PTS',pf:'PF',fgm:'FGM',fga:'FGA',tm:'3PM',ftm:'FTM',reb:'REB',ast:'AST',stl:'STL',blk:'BLK',to:'TO'};
 const normalize=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
 const matchup=g=>g.game_day+'|'+normalize(g.opponent);
 let roster=[],finals=[],manual=[],editing=null,sessionId=null;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
 function heading(table,labels){
  table.replaceChildren();
  const tr=table.createTHead().insertRow();
  for(const label of labels)tr.append(el('th',label));
  return table.createTBody();
 }
 function seasonLink(account,season){
  const a=el('a',season.split('|').join(' · '));a.href='season-stats.html?'+new URLSearchParams({owner:account,season});return a;
 }
 function linesFor(game){
  if(game.manual)return game.players;
  if(game.mode==='basic'&&!game.phone)return [];
  const full=['full','fullchart'].includes(game.mode);
  return game.players.map(p=>{
   const stats={};
   for(const field of Object.keys(columns)){
    const tracked=['pts','pf','fgm','tm','ftm'].includes(field) || (field==='fga'?(game.attempts||full):full);
    if((field==='fga' && (game.partial||!tracked))||(!tracked&&!p.stats[field]))continue;
    stats[field]=p.stats[field]||0;
   }
   return {name:p.name||(['team','Unassigned'].includes(p.number)?p.number:'#'+p.number),stats};
  });
 }
 function render(){
  const liveKeys=new Set(finals.map(matchup));
  const entries=[...finals,...manual.filter(g=>!liveKeys.has(matchup(g)))].sort((a,b)=>b.game_day.localeCompare(a.game_day));
  let wins=0,losses=0,points=0,against=0;
  const players=new Map();
  $('history').replaceChildren();
  for(const g of entries){
   points+=g.points;against+=g.opponent_points;wins+=Number(g.points>g.opponent_points);losses+=Number(g.points<g.opponent_points);
   const li=el('li',g.game_day+' · '+g.opponent+' · '+g.points+'–'+g.opponent_points+' · '+(g.manual?'Manual':'Larson Live Stats')+' ');
   if(g.manual){const edit=el('button','Edit');edit.onclick=()=>editGame(g);li.append(edit);}
   $('history').append(li);
   for(const p of linesFor(g)){
    const id=normalize(p.name);let row=players.get(id);
    if(!row){row={name:p.name,stats:{},made:0,tried:0};players.set(id,row);}
    for(const field of Object.keys(columns))if(Number.isFinite(p.stats[field]))row.stats[field]=(row.stats[field]||0)+p.stats[field];
    if(Number.isFinite(p.stats.fga)&&Number.isFinite(p.stats.fgm)){row.made+=p.stats.fgm;row.tried+=p.stats.fga;}
   }
  }
  $('record').textContent=entries.length+' games · '+wins+'–'+losses+' record · '+points+' points for · '+against+' against';
  const body=heading($('totals'),['Player',...Object.values(columns),'FG%']);
  for(const p of [...players.values()].sort((a,b)=>(b.stats.pts||0)-(a.stats.pts||0)||a.name.localeCompare(b.name))){
   const tr=body.insertRow();
   for(const v of [p.name,...Object.keys(columns).map(k=>p.stats[k]??'—'),p.tried?(100*p.made/p.tried).toFixed(1)+'%':'—'])tr.append(el('td',v));
  }
  if(entries.length){
   const teamRow=$('totals').createTFoot().insertRow();
   teamRow.append(el('th','Team'));
   const rows=[...players.values()];
   for(const k of Object.keys(columns)){
    const recorded=rows.map(p=>p.stats[k]).filter(Number.isFinite);
    teamRow.append(el('td',k==='pts'?points:recorded.length?recorded.reduce((a,b)=>a+b,0):'—'));
   }
   const makes=rows.reduce((sum,p)=>sum+p.made,0),attempts=rows.reduce((sum,p)=>sum+p.tried,0);
   teamRow.append(el('td',attempts?(100*makes/attempts).toFixed(1)+'%':'—'));
  }
  if(!entries.length)$('history').append(el('li','No completed games yet.'));
 }
 function addRow(name='',stats={}){
  const tr=$('lines').tBodies[0].insertRow();
  for(const field of ['name',...Object.keys(columns)]){
   const input=el('input');input.dataset.field=field;input.setAttribute('aria-label',field==='name'?'Player name':columns[field]);
   if(field==='name'){input.maxLength=100;input.value=name;}
   else{input.type='number';input.min=0;input.max=999;input.value=stats[field]??'';}
   tr.insertCell().append(input);
  }
 }
 function editGame(g=null){
  editing=g;$('entry').reset();$('entryMessage').textContent='';
  $('date').value=g?.game_day||'';$('opponent').value=g?.opponent||'';
  $('points').value=g?.points??'';$('against').value=g?.opponent_points??'';
  heading($('lines'),['Player',...Object.values(columns)]);
  const rows=g?.players??roster;
  for(const p of rows)addRow(p.name,p.stats);
  if(!rows.length)addRow();
  $('editor').querySelector('summary').textContent=g?'Edit manual box score':'Add a manual box score';
  $('editor').open=!!g;
 }
 async function load(){
  const [book,entries]=await Promise.all([client.rpc('read_basketball_season',{account_id:owner,team_season:key}),
   client.from('basketball_season_entries').select('*').eq('owner_id',owner).eq('season_key',key).order('game_day')]);
  if(book.error||entries.error)throw book.error||entries.error;
  roster=BasketballRosterEditor.parse(book.data.roster);finals=book.data.games;
  manual=entries.data.map(g=>({...g,manual:true}));
  $('book').hidden=false;$('title').textContent=key.split('|').join(' · ');$('access').hidden=sessionId!==owner;
  editGame();render();
 }
 $('add').onclick=()=>addRow();$('cancel').onclick=()=>editGame();
 $('entry').onsubmit=async e=>{
  e.preventDefault();const button=e.submitter;button.disabled=true;
  try{
   const data={game_day:$('date').value,opponent:$('opponent').value.trim(),points:Number($('points').value),opponent_points:Number($('against').value),players:[]};
   if(finals.some(g=>matchup(g)===matchup(data)))throw Error('A Larson Live Stats final already counts for this matchup.');
   const names=new Set();
   for(const tr of $('lines').tBodies[0].rows){
    const [nameInput,...inputs]=tr.querySelectorAll('input');
    const stats=Object.fromEntries(inputs.filter(i=>i.value!=='').map(i=>[i.dataset.field,Number(i.value)]));
    if(!Object.keys(stats).length)continue;
    const name=nameInput.value.trim();
    if(!name||names.has(normalize(name)))throw Error('Give each player with stats a unique name.');
    if(stats.fgm>stats.fga||stats.tm>stats.fgm)throw Error('Check the shooting totals for '+name+'.');
    names.add(normalize(name));data.players.push({name,stats});
   }
   if(data.players.reduce((n,p)=>n+(p.stats.pts||0),0)>data.points)throw Error('Player points exceed the team score.');
   const table=client.from('basketball_season_entries');
   const query=editing?table.update({...data,version:editing.version+1}).eq('id',editing.id).eq('version',editing.version):
    table.insert({...data,owner_id:owner,season_key:key});
   const result=await query.select('id');
   if(result.error)throw Error(result.error.code==='23505'?'This matchup already has a manual box score. Open it under Games to edit.':result.error.message);
   if(!result.data.length)throw Error('This entry changed. Reload before editing.');
   await load();$('status').textContent='Box score saved.';
  }catch(err){$('entryMessage').textContent=err.message;}finally{button.disabled=false;}
 };
 $('coachForm').onsubmit=async e=>{
  e.preventDefault();const grant=$('permission').value==='grant';
  const {error}=await client.rpc('set_season_coach',{team_season:key,coach_email:$('email').value.trim(),allow_access:grant});
  $('coachStatus').textContent=error?.message||(grant?'Access granted. Coach can open Season stats from My Rosters.':'Access removed.');
 };
 async function start(){
  const {data,error}=await client.auth.getSession();if(error)throw error;
  sessionId=data.session?.user.id;
  if(!sessionId){$('status').textContent='Sign in to view your team’s season stats.';$('signin').hidden=false;return;}
  client.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==sessionId)location.reload();});
  if(owner&&key){await load();return;}
  const result=await client.from('basketball_season_coaches').select('owner_id,season_key').eq('coach_id',sessionId);if(result.error)throw result.error;
  $('seasons').append(el('p','Choose a basketball team under My Rosters to open its season stats.'));
  const a=el('a','My Rosters');a.href='profile.html?view=teams#teams';$('seasons').append(a);
  for(const grant of result.data){const p=el('p');p.append(seasonLink(grant.owner_id,grant.season_key));$('seasons').append(p);}
 }
 start().catch(err=>{$('status').textContent=err.message||'Could not load season stats.';});
})();
