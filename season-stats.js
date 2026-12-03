(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const params=new URLSearchParams(location.search),key=params.get('season'),owner=params.get('owner');
 const client=window.Live?.client,core=window.SeasonBookCore;
 const columns={pts:'PTS',reb:'REB',ast:'AST',pf:'PF',fgm:'FGM',fga:'FGA',tm:'3PM',ftm:'FTM',stl:'STL',blk:'BLK',to:'TO'};
 const fields=Object.keys(columns),normalize=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
 const matchup=g=>g.game_day+'|'+normalize(g.opponent);
 const el=(tag,text)=>{const node=document.createElement(tag);if(text!=null)node.textContent=text;return node;};
 const titleCase=value=>String(value||'').replace(/\b[a-z]/g,c=>c.toUpperCase());
 let roster=[],finals=[],manual=[],members=[],book=null,season=null,canonical={games:[],excluded:[],warnings:[]};
 let editing=null,supplementing=null,sessionId=null,authorized=false,saving=false,dirty=false,generation=0,loading=false;
 let timer=null,readTask=null;
 function heading(table,labels){
  table.replaceChildren();const row=table.createTHead().insertRow();
  for(const label of labels){const th=el('th',label);th.scope='col';row.append(th);}
  return table.createTBody();
 }
 function canWork(){return authorized&&!!sessionId&&sessionId===owner;}
 function clearPrivate(){
  authorized=false;generation++;sessionId=null;book=null;season=null;roster=[];finals=[];manual=[];members=[];editing=null;supplementing=null;dirty=false;saving=false;loading=false;readTask=null;
  canonical={games:[],excluded:[],warnings:[]};
  $('content').hidden=true;$('book').hidden=true;$('editor').hidden=true;$('entry').reset();
  $('title').textContent='Basketball season book';$('seasonLabel').textContent='';$('seasonLabel').hidden=true;$('status').textContent='';$('entryMessage').textContent='';
  for(const id of ['totals','record','history','lines','careerBook'])$(id).replaceChildren();
  window.SeasonBookUI?.clear?.();if(timer)clearInterval(timer);timer=null;
 }
 function selectedImport(playerId){return (book?.imports||[]).find(row=>row.season_key===key&&row.player_id===playerId);}
 function metric(playerId,field){
  return core.seasonMetric({player_id:playerId,season_key:key,metric:field,games:canonical.games,
   imported:selectedImport(playerId),reconciliation:(book?.reconciliations||[]).find(row=>row.season_key===key&&row.player_id===playerId&&row.metric===field),game_revision:season?.game_revision});
 }
 function render(){
  if(!canWork()||!book)return;
  canonical=core.canonicalGames(finals,manual,members);
  const entries=[...canonical.games].sort((a,b)=>b.game_day.localeCompare(a.game_day)||String(a.id).localeCompare(String(b.id)));
  let wins=0,losses=0,points=0,against=0;
  const players=new Map();$('history').replaceChildren();
  for(const game of entries){
   points+=game.points;against+=game.opponent_points;wins+=Number(game.points>game.opponent_points);losses+=Number(game.points<game.opponent_points);
   const li=el('li');li.className='gameLine';
   const opponent=el('strong',game.opponent),day=new Date(game.game_day+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
   opponent.append(el('small',day+' · '+(game.manual?'Coach entry':game.supplement?'Live Stats + manual stats':'Live Stats')));
   const result=el('span',(game.points>game.opponent_points?'W':game.points<game.opponent_points?'L':'T')+' '+game.points+'–'+game.opponent_points);result.className='result';
   const actions=el('div');actions.className='actions';const edit=el('button',game.manual?'Edit':game.supplement?'Edit added stats':'Add missing stats');edit.type='button';
   edit.onclick=()=>{
    if(!canWork()||saving)return;
    if(game.manual){const raw=manual.find(row=>row.id===(game.source_id||game.id));if(raw)editGame(raw);}
    else{const raw=finals.find(row=>row.id===(game.source_id||game.id));if(raw)editSupplement(raw,game.supplement||null);}
   };
   actions.append(edit);li.append(opponent,result,actions);$('history').append(li);
   for(const p of game.players||[]){
    const id=p.player_id||('unlinked:'+normalize(p.name)+'|'+String(p.number??''));let row=players.get(id);
    if(!row){row={player_id:p.player_id,name:p.name,number:p.number,stats:{},partial:{},recorded:{},games:new Set(),conflict:false,made:0,tried:0};players.set(id,row);}
    if(row.games.has(game.id)||p.conflict)row.conflict=true;row.games.add(game.id);
    for(const field of fields)if(Number.isFinite(p.stats?.[field])){
     row.stats[field]=(row.stats[field]||0)+p.stats[field];
     if(p.coverage?.[field]===true&&!p.conflict)(row.recorded[field]??=new Set()).add(game.id);
    }
    if(Number.isFinite(p.stats?.fga)&&Number.isFinite(p.stats?.fgm)&&p.coverage?.fga===true&&p.coverage?.fgm===true){row.made+=p.stats.fgm;row.tried+=p.stats.fga;}
   }
  }
  for(const member of members){
   if(!players.has(member.player_id))players.set(member.player_id,{player_id:member.player_id,name:member.name,number:member.number,stats:{},partial:{},made:0,tried:0});
  }
  for(const p of players.values()){
   for(const field of fields){
    if(p.player_id){const resolved=metric(p.player_id,field);if(resolved.value==null)delete p.stats[field];else p.stats[field]=resolved.value;p.partial[field]=resolved.source==='games'&&!resolved.complete;}
    else p.partial[field]=p.conflict||p.recorded[field]?.size!==entries.length;
   }
  }
  $('record').replaceChildren();
  for(const [label,value] of [['Record',wins+'–'+losses],['Game logs',entries.length],['Points for',points],['Against',against]]){
   const box=el('div');box.className='metric';box.append(el('strong',value),label);$('record').append(box);
  }
  const full=$('fullStats').checked,shown=full?fields:['pts','reb','ast','pf'];$('coverage').hidden=!full;
  const tbody=heading($('totals'),['Player',...shown.map(field=>columns[field]),...(full?['FG%']:[])]);
  for(const p of [...players.values()].sort((a,b)=>(b.stats.pts||0)-(a.stats.pts||0)||a.name.localeCompare(b.name))){
   const tr=tbody.insertRow(),name=el('td',p.name);
   if(p.player_id&&selectedImport(p.player_id))name.append(el('small','Imported totals / game logs'));
   else if(!p.player_id)name.append(el('small','Career profile not linked'));
   tr.append(name);
   for(const field of shown){
    const cell=el('td',p.stats[field]??'—');
    if(Number.isFinite(p.stats[field])&&p.partial[field]){
     const marker=el('sup','*');marker.className='partialStat';cell.append(marker);
     cell.title='Recorded stats only; some game values are unknown or need review.';cell.setAttribute('aria-describedby','partialCoverage');
    }
    tr.append(cell);
   }
   if(full){
    const imported=selectedImport(p.player_id),hasImportedShooting=imported&&['fgm','fga'].some(field=>Number.isFinite(imported.totals?.[field]));
    const value=hasImportedShooting?(Number.isFinite(imported.totals.fgm)&&Number.isFinite(imported.totals.fga)&&imported.totals.fga>0?(100*imported.totals.fgm/imported.totals.fga).toFixed(1)+'%':'—'):(p.tried?(100*p.made/p.tried).toFixed(1)+'%':'—');
    tr.append(el('td',value));
   }
  }
  if(!players.size){const tr=tbody.insertRow(),cell=el('td','Add a game or import season totals to begin.');cell.colSpan=shown.length+1+(full?1:0);tr.append(cell);}
  if(!entries.length)$('history').append(el('li','No completed game logs yet. Imported season totals can still count toward careers.'));
  renderExcluded();
  const warnings=canonical.warnings||[];
  $('gameNotice').hidden=!warnings.length;
  $('gameNotice').textContent=warnings.length?'Some game records need review. Their original statistics are retained below.':'';
 }
 function rawExcluded(item){return item.entry||item.game||item;}
 function renderExcluded(){
  for(const item of canonical.excluded||[]){
   if(item.reason==='linked-supplement')continue;
   const raw=rawExcluded(item),li=el('li');li.className='gameLine excludedGame';
   const title=el('strong',raw.opponent||'Saved entry');title.append(el('small',raw.game_day+' · '+(raw.live_game_id?'Supplement retained; live final unavailable':'Manual entry retained for review')));li.append(title);
   if(!raw.live_game_id){
    const matches=finals.filter(game=>matchup(game)===matchup(raw)),actions=el('div');actions.className='actions';
    if(matches.length){
     const select=el('select');select.setAttribute('aria-label','Live final for '+raw.opponent);
     const empty=el('option','Choose matching final');empty.value='';select.append(empty);
     for(const game of matches){const option=el('option',game.opponent+' '+game.points+'–'+game.opponent_points+' · '+game.id);option.value=game.id;select.append(option);}
     const link=el('button','Review and link');link.type='button';link.onclick=()=>{const target=matches.find(game=>game.id===select.value);if(target)editSupplement(target,raw);};actions.append(select,link);
    }
    const review=el('button','Review entry');review.type='button';review.onclick=()=>editGame(raw);actions.append(review);li.append(actions);
   }
   $('history').append(li);
  }
 }
 function setExtra(){ $('lines').classList.toggle('showAll',$('entryFullStats').checked); }
 function rosterRows(){
  const result=roster.map(p=>({...p,stats:{}}));
  for(const member of members){
   const matching=result.filter(p=>normalize(p.name)===normalize(member.name)&&(!member.number||core.jersey(p.number)===core.jersey(member.number)));
   if(matching.length===1)matching[0].player_id=member.player_id;
   else if(!matching.length)result.push({name:member.name,number:member.number,player_id:member.player_id,stats:{}});
  }
  return result;
 }
 function makeTable(){
  const tbody=heading($('lines'),['#','Player','PTS','REB','AST',...fields.slice(3).map(field=>columns[field]),'DNP']);
  const ths=$('lines').querySelectorAll('th');
  ths.forEach((th,i)=>{if(i>=5)th.className='extraStat';});setExtra();return tbody;
 }
 function addRow(player={},locked={}){
  const row=$('lines').tBodies[0].insertRow();row._player={...player,stats:{...(player.stats||{})}};row._locked={...locked};
  if(player.player_id)row.dataset.playerId=player.player_id;
  for(const field of ['number','name',...fields]){
   const td=el('td');td.className=field==='number'?'numberCell':field==='name'?'playerCell':'statCell'+(!['pts','reb','ast'].includes(field)?' extraStat':'');
   const input=el('input');input.dataset.field=field;input.setAttribute('aria-label',(player.name||'New player')+' '+(columns[field]||field));input.autocomplete='off';
   if(field==='name'||field==='number'){
    input.value=player[field]??'';input.maxLength=field==='name'?100:2;if(field==='number')input.inputMode='numeric';
    input.readOnly=!!supplementing||!!player.player_id;if(input.readOnly)input.tabIndex=-1;
   }else{
    input.type='number';input.min=0;input.max=999;input.step=1;input.inputMode='numeric';input.value=player.stats?.[field]??'';
    if(supplementing&&!player.player_id&&!Number.isFinite(locked[field])){input.disabled=true;input.title='Link this player to a career profile above before adding stats.';}
    if(Number.isFinite(locked[field])){input.value=locked[field];input.readOnly=true;input.tabIndex=-1;input.dataset.locked='true';input.title=player.coverage?.[field]===false?'Partial count recorded live':'Recorded live';const note=el('small',player.coverage?.[field]===false?'Partial live':'Live');note.className='lockedHint';td.append(note);}
   }
   td.append(input);if(field==='name'&&supplementing&&!player.player_id){const note=el('small','Link profile above');note.className='lockedHint';td.append(note);}row.append(td);
  }
  const dnpCell=el('td');dnpCell.className='extraStat dnpCell';const dnp=el('input');dnp.type='checkbox';dnp.dataset.field='dnp';dnp.checked=player.dnp===true;dnp.disabled=!!supplementing;dnp.setAttribute('aria-label',(player.name||'New player')+' did not play');
  dnp.onchange=()=>{for(const input of row.querySelectorAll('input[type=number]'))input.disabled=dnp.checked;dirty=true;updateEntryTotals();};
  dnpCell.append(dnp);row.append(dnpCell);
  if(dnp.checked)for(const input of row.querySelectorAll('input[type=number]'))input.disabled=true;
  row.addEventListener('input',()=>{dirty=true;updateEntryTotals();});
  row.addEventListener('keydown',event=>{
   if(event.key!=='Enter'||event.isComposing||event.target.type==='checkbox')return;
   event.preventDefault();const next=row.nextElementSibling;
   next?.querySelector('[data-field='+event.target.dataset.field+']')?.focus();
  });
  return row;
 }
 function updateEntryTotals(){
  let points=0,recorded=0;
  for(const row of $('lines').tBodies[0]?.rows||[]){const input=row.querySelector('[data-field=pts]');if(input.value!==''&&Number.isFinite(Number(input.value))){points+=Number(input.value);recorded++;}}
  $('entryTotals').textContent=points+' player points entered'+(recorded?' · '+recorded+' scoring lines':'');
 }
 function resetEditor(){
  $('entry').reset();$('entryMessage').textContent='';$('entryFullStats').checked=false;delete $('editor').dataset.unmatched;
  for(const field of ['date','opponent','points','against'])$(field).readOnly=false;
  $('add').hidden=false;$('saveNext').hidden=false;$('entryKind').textContent='Coach entry';
  $('entryHelp').textContent='Tab across points, rebounds and assists. Leave untracked stats blank; enter 0 for a recorded zero. DNP is under More stats.';
 }
 function editGame(game=null,keepRoster=null){
  if(!canWork()||saving)return;
  if(dirty){$('status').textContent='Save or cancel the open box score before opening another.';return;}
  editing=game;supplementing=null;resetEditor();
  $('date').value=game?.game_day||'';$('opponent').value=game?.opponent||'';$('points').value=game?.points??'';$('against').value=game?.opponent_points??'';
  makeTable();const rows=game?.players||keepRoster||rosterRows();for(const p of rows)addRow(p);
  if(!rows.length)addRow();$('entryTitle').textContent=game?'Edit box score':'Add game';$('editor').hidden=!game;$('saveNext').hidden=!!game;$('saveGame').textContent='Save box score';dirty=false;updateEntryTotals();
  if(game)$('opponent').focus();
 }
 function matchSupplementLine(line,rows){
  const identity=p=>p.player_id||core.resolvePlayer(p,members,key).player_id;
  let matches=line.player_id?rows.filter(p=>identity(p)===line.player_id):[];
  // A reused jersey must never move another player's saved statistics.
  const unlinked=rows.filter(p=>!identity(p));
  if(!matches.length&&core.jersey(line.number)!==null)matches=unlinked.filter(p=>core.jersey(p.number)===core.jersey(line.number)&&(!p.name||normalize(p.name)===normalize(line.name)));
  if(!matches.length&&line.name)matches=unlinked.filter(p=>normalize(p.name)===normalize(line.name));
  return matches.length===1?matches[0]:null;
 }
 function editSupplement(game,stored=null){
  if(!canWork()||saving)return;
  if(dirty){$('status').textContent='Save or cancel the open box score before opening another.';return;}
  editing=stored;supplementing=game;resetEditor();
  for(const [field,value] of [['date',game.game_day],['opponent',game.opponent],['points',game.points],['against',game.opponent_points]]){$(field).value=value;$(field).readOnly=true;}
  $('add').hidden=true;$('saveNext').hidden=true;$('entryKind').textContent='Live final';$('entryTitle').textContent=stored?'Edit added statistics':'Add missing statistics';$('saveGame').textContent='Save added stats';
  $('entryHelp').textContent='Live values are locked, including recorded zeros. Enter full-game totals only for blank statistics. The final score and original live record stay in place.';
  const liveGame=core.canonicalGames([game],[],members).games[0],live=[...(liveGame?.players||core.liveLines(game))];
  if(game.mode==='basic'&&!game.phone){for(const member of members)if(!live.some(p=>p.player_id===member.player_id||core.jersey(p.number)===core.jersey(member.number)))live.push({...member,stats:{},coverage:{}});}
  const used=new Set(),conflicts=[];makeTable();
  for(const line of live){
   const found=matchSupplementLine(line,stored?.players||[]);if(found)used.add(found);
   if(found)for(const field of fields)if(Number.isFinite(line.stats[field])&&Number.isFinite(found.stats?.[field])&&line.stats[field]!==found.stats[field])conflicts.push(line.name+' '+columns[field]+': saved '+found.stats[field]+', live '+line.stats[field]);
   const stats={...(found?.stats||{}),...line.stats};addRow({...line,stats},line.stats);
  }
  const unmatched=(stored?.players||[]).filter(p=>!used.has(p)&&Object.keys(p.stats||{}).length);
  $('editor').hidden=false;dirty=false;updateEntryTotals();
  $('entryMessage').textContent=unmatched.length?'Some saved players could not be matched. Review their roster identities before linking this entry.':conflicts.length?'Recorded live values will remain authoritative. '+conflicts.join('; ')+'. The original saved entry is retained in the audit history.':'';
  $('editor').dataset.unmatched=unmatched.length?'true':'false';
  $('lines').querySelector('input:not([readonly])')?.focus();
 }
 function getRows(){
  const rows=[],seen=new Set();
  for(const tr of $('lines').tBodies[0]?.rows||[]){
   const name=tr.querySelector('[data-field=name]').value.trim(),number=tr.querySelector('[data-field=number]').value.trim(),dnp=tr.querySelector('[data-field=dnp]').checked;
   const stats={},base=tr._player||{};
   for(const field of fields){const input=tr.querySelector('[data-field='+field+']');if(input.value===''||dnp)continue;
    const n=Number(input.value);if(!Number.isInteger(n)||n<0||n>999)throw Error('Enter whole numbers from 0 to 999 for '+(name||'each player')+'.');
    if(!supplementing||!Number.isFinite(tr._locked[field]))stats[field]=n;
   }
   if(!Object.keys(stats).length&&!dnp)continue;
   if(!name)throw Error('Give each player with statistics a name.');
   if(number!==''&&core.jersey(number)===null)throw Error('Use a jersey number from 0 to 99.');
   const linked=base.player_id||core.resolvePlayer({name,number},members,key,{live:!!supplementing}).player_id;
   const id=linked||(!supplementing?normalize(name)+'|'+core.jersey(number):core.jersey(number));
   if(supplementing&&!linked)throw Error('Link '+name+' to a career profile above before adding statistics.');
   if(seen.has(id))throw Error('Each player can appear only once in a box score.');seen.add(id);
   const combined={...stats,...tr._locked};
   if(combined.fgm>combined.fga||combined.tm>combined.fgm)throw Error('Check the shooting totals for '+name+'.');
   const row={name,stats};if(number!=='')row.number=core.jersey(number);if(linked)row.player_id=linked;if(dnp)row.dnp=true;rows.push(row);
  }
  return rows;
 }
 function draftRoster(){
  return [...($('lines').tBodies[0]?.rows||[])].map(row=>({name:row.querySelector('[data-field=name]').value.trim(),number:row.querySelector('[data-field=number]').value.trim(),...(row._player?.player_id?{player_id:row._player.player_id}:{}),stats:{}})).filter(p=>p.name);
 }
 function load(options){
  const previous=readTask;
  const task=(async()=>{
   // An explicit refresh after a write must read again after any older poll.
   if(previous){try{await previous;}catch{}}
   if(!canWork())return;
   return readBook(options);
  })();
  readTask=task;
  return task.finally(()=>{if(readTask===task)readTask=null;});
 }
 async function readBook({preserveEditor=dirty}={}){
  if(!canWork())return;
  const token=generation;loading=true;$('refreshBook').disabled=true;
  try{
   const result=await client.rpc('read_basketball_career_book',{account_id:owner,team_season:key});
   if(token!==generation||!canWork())return;
   if(result.error)throw result.error;
   const next=result.data,selected=(next?.seasons||[]).find(row=>row.season_key===key);
   if(!selected)throw Error('This season could not be loaded.');
   book=next;season=selected;roster=BasketballRosterEditor.parse(selected.roster||'');
   finals=(selected.finals||[]).map(game=>({...game,season_key:key}));manual=(selected.manual||[]).map(game=>({...game,season_key:key,manual:!game.live_game_id}));
   members=(book.memberships||[]).filter(member=>member.season_key===key);
   const [school,program,year,level]=key.split('|');$('title').textContent=titleCase(school)+' season book';$('seasonLabel').hidden=false;$('seasonLabel').textContent=[year,titleCase(program),titleCase(level),'Basketball'].join(' · ');
   $('book').hidden=false;if(!preserveEditor&&!dirty&&!saving)editGame();render();
   if(!window.SeasonBookUI?.isEditing?.())window.SeasonBookUI?.render({client,owner,seasonKey:key,book,refresh:load});
   return true;
  }catch(error){
   if(token!==generation||!canWork())return;
   const message=['PGRST202','42883'].includes(error.code)?'The private season-book upgrade is not installed yet. Your existing game data is unchanged.':(error.message||'Could not load the season book.');
   $('status').textContent=message;throw error;
  }finally{if(token===generation){loading=false;$('refreshBook').disabled=false;}}
 }
 $('fullStats').onchange=render;
 $('entryFullStats').onchange=()=>{setExtra();};
 $('newGame').onclick=()=>{if(!canWork()||saving)return;if(dirty){$('status').textContent='Save or cancel the open box score before opening another.';return;}editGame();$('editor').hidden=false;$('date').focus();};
 $('add').onclick=()=>{if(!canWork()||saving||supplementing)return;const row=addRow();dirty=true;row.querySelector('[data-field=name]').focus();};
 $('cancel').onclick=()=>{if(saving)return;dirty=false;editGame();$('newGame').focus();};
 $('entry').addEventListener('input',()=>{dirty=true;});
 $('refreshBook').onclick=async()=>{if(saving)return;if(dirty||window.SeasonBookUI?.isEditing?.()){$('status').textContent='Save or cancel the open form before refreshing.';return;}try{await load();$('status').textContent='Season book refreshed.';}catch{}};
 $('entry').onsubmit=async event=>{
  event.preventDefault();if(!canWork()||saving)return;
  if(supplementing&&$('editor').dataset.unmatched==='true'){ $('entryMessage').textContent='Resolve the unmatched saved players before linking this entry.';return; }
  let saved=false;saving=true;$('entryFields').disabled=true;$('newGame').disabled=true;$('refreshBook').disabled=true;
  const token=generation,oldEditing=editing,oldSupplement=supplementing,next=!editing&&!supplementing&&event.submitter?.id==='saveNext',keepRoster=next?draftRoster():null;
  try{
   const data={season_key:key,game_day:$('date').value,opponent:$('opponent').value.trim(),points:Number($('points').value),opponent_points:Number($('against').value),players:getRows()};
   if(supplementing&&!editing&&!data.players.length)throw Error('Enter at least one missing statistic. Link the player to a career profile first if their fields are unavailable.');
   if(!core.validDay(data.game_day)||!data.opponent||['points','opponent_points'].some(field=>$(field==='points'?'points':'against').value===''||!Number.isInteger(data[field])||data[field]<0||data[field]>999))throw Error('Enter a valid date, opponent and final score.');
   if(!supplementing&&finals.some(game=>matchup(game)===matchup(data)))throw Error('A live final already counts for this matchup. Use Add missing stats in the game log, or Review and link the retained manual entry.');
   if(!supplementing&&manual.some(game=>!game.live_game_id&&game.id!==editing?.id&&matchup(game)===matchup(data)))throw Error('This matchup already has a manual box score. Open it in the game log to edit.');
   if(supplementing)data.live_game_id=supplementing.id;
   if(editing)data.id=editing.id;
   const playerPoints=data.players.reduce((sum,p)=>sum+(p.stats.pts||0),0);
   if(!supplementing&&playerPoints>data.points)throw Error('Player points exceed the team score.');
   const result=await client.rpc('save_basketball_season_entry',{entry_data:data,expected_version:editing?.version??null});
   if(token!==generation||!canWork())return;
   if(result.error)throw result.error;
   saved=true;dirty=false;
   // A confirmed write is never replayed when the subsequent refresh fails.
   editing=result.data||editing;
   try{
    await load({preserveEditor:true});
    if(!canWork())return;
    saving=false;editGame(null,keepRoster);
    $('status').textContent=oldSupplement?'Added statistics saved. The game still counts once.':'Box score saved.';
    if(next){$('editor').hidden=false;$('date').focus();}
   }catch{
    $('editor').hidden=true;$('status').textContent='Saved successfully, but the refreshed totals could not be loaded. Use Refresh; do not enter this game again.';
   }
  }catch(error){
   if(token!==generation||!canWork())return;
   editing=oldEditing;supplementing=oldSupplement;
   $('entryMessage').textContent=error.code==='23505'?'This game already has an entry. Refresh and edit the saved entry.':error.message||'Not saved. Check your connection and try again.';
  }finally{
   saving=false;$('entryFields').disabled=false;$('newGame').disabled=false;$('refreshBook').disabled=false;
   if(saved)dirty=false;
  }
 };
 window.SeasonStatsPage={refresh:load,getState:()=>({book,season,roster,finals,manual,members,canonical,editing,supplementing,saving,dirty,authorized}),editGame,editSupplement};
 async function start(){
  if(!client||!core)throw Error('Account service unavailable.');
  const {data,error}=await client.auth.getSession();if(error)throw error;
  sessionId=data.session?.user.id;
  if(!sessionId){location.replace('profile.html');return;}
  client.auth.onAuthStateChange((_event,session)=>{if(session?.user.id!==sessionId){clearPrivate();location.replace('profile.html?view=teams#teams');}});
  const token=generation,preview=await client.rpc('has_season_preview');if(token!==generation)return;if(preview.error)throw preview.error;
  if(preview.data!==true||(owner&&owner!==sessionId)){clearPrivate();location.replace('profile.html?view=teams#teams');return;}
  authorized=true;$('content').hidden=false;
  if(owner&&key){
   await load();
   timer=setInterval(refreshWhenIdle,20000);
   return;
  }
  $('seasons').append(el('p','Choose a basketball team under My Rosters to open its season book.'));const link=el('a','My Rosters');link.href='profile.html?view=teams#teams';$('seasons').append(link);
 }
 function refreshWhenIdle(){if(canWork()&&!dirty&&!saving&&!loading&&!window.SeasonBookUI?.isEditing?.()&&document.visibilityState!=='hidden')load({preserveEditor:true}).catch(()=>{});}
 window.addEventListener('focus',refreshWhenIdle);document.addEventListener('visibilitychange',refreshWhenIdle);
 window.addEventListener('beforeunload',event=>{if((dirty||window.SeasonBookUI?.isEditing?.())&&!saving){event.preventDefault();event.returnValue='';}});
 start().catch(error=>{if($('content').hidden){location.replace('profile.html');return;}$('status').textContent=$('status').textContent||error.message||'Could not load the season book.';});
})();
