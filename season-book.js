/* Owner-only player identities, historical imports, reconciliation and record watch. */
(() => {
 'use strict';
 const labels={pts:'Points',reb:'Rebounds',ast:'Assists',pf:'Fouls',fgm:'Field goals made',fga:'Field goals attempted',tm:'Three-pointers made',ftm:'Free throws made',stl:'Steals',blk:'Blocks',to:'Turnovers'};
 let context=null,selectedId='',activeForm=null,busy=false,notice='',epoch=0;
 const el=(tag,text,props={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);Object.assign(n,props);return n;};
 const core=()=>window.SeasonBookCore;
 const fields=()=>core().fields;
 const scope=key=>String(key).split('|');
 const year=key=>Number(scope(key)[2]?.slice(0,4));
 const seasonLabel=y=>`${y}–${String(y+1).slice(-2)}`;
 const seasonKey=y=>{const p=scope(context.seasonKey);p[2]=seasonLabel(Number(y));return p.join('|');};
 const number=value=>Number.isFinite(value)?value.toLocaleString('en-US'):'—';
 const eligiblePlayers=()=>context.book.players.filter(p=>Number.isInteger(p.first_season)&&p.first_season<=year(context.seasonKey));
 const player=()=>eligiblePlayers().find(p=>p.id===selectedId);
 const sameSeason=(row,key)=>row.season_key===key&&row.player_id===selectedId;
 const members=key=>context.book.memberships.filter(m=>m.season_key===key);
 const imported=key=>context.book.imports.find(r=>sameSeason(r,key));
 const seasons=()=>context.book.seasons||[];
 const activeYear=()=>{const y=context.book.active_season_year;return Math.max(year(context.seasonKey),Number.isInteger(y)&&y>=1900&&y<=2200?y:year(context.seasonKey));};
 function seasonResult(key,metric){
  const season=seasons().find(s=>s.season_key===key)||{season_key:key,finals:[],manual:[]};
  const canonical=core().canonicalGames((season.finals||[]).map(g=>({...g,season_key:key})),(season.manual||[]).map(g=>({...g,season_key:key})),members(key));
  const result=core().seasonMetric({player_id:selectedId,season_key:key,metric,games:canonical.games,
   imported:imported(key),reconciliation:context.book.reconciliations.find(r=>sameSeason(r,key)&&r.metric===metric),game_revision:season.game_revision});
  const historicalUnconfirmed=year(key)<activeYear()&&result.source==='games'&&!result.reconciled;
  return {...result,...(historicalUnconfirmed?{complete:false,verified:false}:{}),historicalUnconfirmed,season,canonical};
 }
 function button(text,handler,primary=false){const b=el('button',text,{type:'button',className:primary?'primary':''});b.onclick=handler;return b;}
 function input(form,key,label,type='text',value='',options={}){
  const wrap=el('label',label),n=el('input',null,{name:key,type,value:value??'',...options});
  n.id='career-'+key;wrap.htmlFor=n.id;wrap.append(n);form.append(wrap);return n;
 }
 function select(form,key,label,options,value){
  const wrap=el('label',label),n=el('select',null,{name:key,id:'career-'+key});
  for(const [v,t] of options)n.append(el('option',t,{value:v}));
  if(value!=null)n.value=value;wrap.htmlFor=n.id;wrap.append(n);form.append(wrap);return n;
 }
 function checkbox(form,key,label,checked=false){const wrap=el('label',null,{className:'book-check'}),n=el('input',null,{type:'checkbox',name:key,checked});wrap.append(n,document.createTextNode(label));form.append(wrap);return n;}
 function openForm(kind){if(busy)return;activeForm=kind;notice='';paint();document.querySelector('#careerBook .book-form input, #careerBook .book-form select')?.focus();}
 function formPanel(title){
  const host=el('div',null,{className:'book-form'}),form=el('form');host.append(el('h3',title),form);
  const message=el('p',null,{className:'book-error'});message.setAttribute('role','alert');
  form.append(message);form._message=message;return {host,form};
 }
 function formActions(form,label){
  const actions=el('div',null,{className:'book-actions'}),submit=el('button',label,{type:'submit',className:'primary'});
  actions.append(submit,button('Cancel',()=>{if(busy)return;activeForm=null;paint();}));form.append(actions);
 }
 async function rpc(name,args){const current=epoch,client=context.client;const result=await client.rpc(name,args);if(current!==epoch||!context)throw new Error('Account changed. Reload before continuing.');if(result.error)throw new Error(result.error.message||'Could not save. Please try again.');return result.data;}
 async function save(form,work,message){
  if(busy)return;const current=epoch;busy=true;form._message.textContent='Saving…';
  const controls=[...form.querySelectorAll('button,input,select')];for(const c of controls)c.disabled=true;
  try{
   await work();if(current!==epoch||!context)return;activeForm=null;notice=message;busy=false;
   await context.refresh();
  }catch(error){
   if(current!==epoch||!context)return;
   if(!activeForm){notice='Saved, but the refreshed book could not be loaded. Refresh to see your changes.';paint();}
   else form._message.textContent=error.message||'Not saved. Please try again.';
  }finally{if(current===epoch)busy=false;for(const c of controls)c.disabled=false;}
 }
 function rosterOptions(key){
  const season=seasons().find(s=>s.season_key===key);
  return window.BasketballRosterEditor?.parse(season?.roster||'')||[];
 }
 function playerForm(existing=null){
  const {host,form}=formPanel(existing?'Edit career player':'Add a career player');
  form.append(el('p','Create one player profile, then connect the same player to each season. A jersey change will not split their career.'));
  const grid=el('div',null,{className:'fields'});form.append(grid);
  const roster=rosterOptions(context.seasonKey);
  const fromRoster=select(grid,'roster','Start with this season’s roster',[['','Choose a player'],...roster.map((p,i)=>[String(i),`#${p.number} ${p.name}`])]);
  const name=input(grid,'name','Player name','text',existing?.name||'',{required:true,maxLength:100});
  const jersey=input(grid,'number','Number this season (optional)','text','',{inputMode:'numeric',pattern:'[0-9]{1,2}',maxLength:2});
  const first=input(grid,'firstSeason','First season included (starting year)','number',existing?.first_season??year(context.seasonKey),{min:1900,max:year(context.seasonKey),step:1,required:true});
  const graduation=input(grid,'graduation','Graduation year (optional)','number',existing?.graduation_year??'',{min:1900,max:2200,step:1});
  if(existing){fromRoster.parentElement.hidden=true;jersey.parentElement.hidden=true;}
  fromRoster.onchange=()=>{const row=roster[Number(fromRoster.value)];if(fromRoster.value!==''&&row){name.value=row.name;jersey.value=row.number;}};
  form.append(el('small','Use the year the first included basketball season started. “Freshman year” can still be a varsity season.'));
  let created=null;
  form.onsubmit=e=>{e.preventDefault();const values={name:name.value.trim(),number:jersey.value.trim(),first_season:Number(first.value),graduation_year:graduation.value===''?null:Number(graduation.value)};
   save(form,async()=>{
    const [school,program]=scope(context.seasonKey);
    const profile={school,program,name:values.name,first_season:values.first_season,graduation_year:values.graduation_year};
    if(!created||Object.keys(profile).some(k=>created[k]!==profile[k]))created=await rpc('save_basketball_player',{player_data:{...profile,...(created||existing?{id:(created||existing).id}:{})},expected_version:created?.version??existing?.version??null});
    selectedId=created.id;
    if(!existing)await rpc('save_basketball_player_season',{link_data:{season_key:context.seasonKey,player_id:created.id,name:values.name,number:values.number||null},expected_version:null});
   },existing?'Player profile saved.':'Player created and linked to this season.');
  };
  formActions(form,existing?'Save player':'Create player');return host;
 }
 function memberForm(){
  const p=player(),existing=context.book.memberships.find(m=>sameSeason(m,context.seasonKey));
  const {host,form}=formPanel(`Link ${p.name} to ${scope(context.seasonKey)[2]}`);
  form.append(el('p','Confirm the roster identity used in this season. Career totals use the permanent player profile; names and numbers here link existing game lines.'));
  const grid=el('div',null,{className:'fields'});form.append(grid);
  const roster=rosterOptions(context.seasonKey);
  const pick=select(grid,'linkRoster','Roster player',[['','Enter below'],...roster.map((r,i)=>[String(i),`#${r.number} ${r.name}`])]);
  const name=input(grid,'linkName','Name on this season’s box scores','text',existing?.name||p.name,{maxLength:100,required:true});
  const jersey=input(grid,'linkNumber','Number this season (optional)','text',existing?.number||'',{inputMode:'numeric',pattern:'[0-9]{1,2}',maxLength:2});
  pick.onchange=()=>{const r=roster[Number(pick.value)];if(pick.value!==''&&r){name.value=r.name;jersey.value=r.number;}};
  form.onsubmit=e=>{e.preventDefault();const data={season_key:context.seasonKey,player_id:p.id,name:name.value.trim(),number:jersey.value.trim()||null};save(form,()=>rpc('save_basketball_player_season',{link_data:data,expected_version:existing?.version??null}),'Season roster link saved.');};
  formActions(form,'Save roster link');return host;
 }
 function importForm(initialYear){
  const p=player(),{host,form}=formPanel('Import a season total');
  form.append(el('p','Enter the season summary from the coach or school records. These totals count once toward the career while individual game logs are being entered.'));
  const grid=el('div',null,{className:'fields'});form.append(grid);
  const opts=[];for(let y=year(context.seasonKey);y>=Number(p.first_season);y--)opts.push([String(y),seasonLabel(y)]);
  const choice=select(grid,'importSeason','Season',opts,String(initialYear??Math.max(Number(p.first_season),year(context.seasonKey)-1)));
  const expected=input(grid,'expectedGames','Team game logs expected (optional)','number','',{min:0,max:200,step:1});
  const source=input(form,'importSource','Where did these totals come from?','text','',{required:true,maxLength:500,placeholder:'Coach’s season summary / school record book'});
  const totals=el('div',null,{className:'fields'}),extra=el('details'),extraGrid=el('div',null,{className:'fields'});
  extra.append(el('summary','More season totals'),extraGrid);form.append(totals,extra);
  const controls={};for(const k of fields())controls[k]=input(['pts','reb','ast'].includes(k)?totals:extraGrid,'import-'+k,labels[k],'number','',{min:0,max:1000000,step:1});
  form.append(el('small','A blank means unknown. Enter 0 only when the season total is a confirmed zero. Expected games means team game logs, including games the player missed.'));
  const verified=checkbox(form,'importVerified','I checked these totals against the source.');
  const preview=el('p',null,{className:'book-note'});form.append(preview);
  let row=null;
  const linkedSeasons=new Set(context.book.memberships.filter(m=>m.player_id===p.id).map(m=>m.season_key));
  function fill(){
   row=imported(seasonKey(choice.value));expected.value=row?.expected_games??'';source.value=row?.source||'';verified.checked=row?.verified===true;
   for(const k of fields())controls[k].value=row?.totals?.[k]??'';
   preview.textContent=row?'Editing this saved import replaces its totals and requires any previous game-log reconciliation to be reviewed again. The prior import is retained in the audit history.':'This import will not add to game totals from the same season. It supplies the season total until you verify the completed game logs.';
  }
  choice.onchange=fill;fill();
  form.onsubmit=e=>{
   e.preventDefault();const values={};
   for(const k of fields())if(controls[k].value!=='')values[k]=Number(controls[k].value);
   if(!Object.keys(values).length){form._message.textContent='Enter at least one season total.';return;}
   if(Object.values(values).some(v=>!Number.isSafeInteger(v)||v<0||v>1000000)){form._message.textContent='Use whole numbers from 0 to 1,000,000.';return;}
   const data={...(row?{id:row.id}:{}),season_key:seasonKey(choice.value),player_id:p.id,totals:values,expected_games:expected.value===''?null:Number(expected.value),source:source.value.trim(),verified:verified.checked};
   save(form,async()=>{
    // The permanent player is chosen explicitly. This link never guesses another player across years.
    if(!linkedSeasons.has(data.season_key)){
     await rpc('save_basketball_player_season',{link_data:{season_key:data.season_key,player_id:p.id,name:p.name,number:null},expected_version:null});
     linkedSeasons.add(data.season_key);
    }
    await rpc('save_basketball_season_import',{import_data:data,expected_version:row?.version??null});
   },'Season totals imported. Career totals now use one contribution from each season.');
  };
  formActions(form,'Save season totals');return host;
 }
 function reconcileForm(key,metric){
  const r=seasonResult(key,metric),p=player(),imp=imported(key);
  const {host,form}=formPanel(`Verify ${scope(key)[2]} ${labels[metric].toLowerCase()}`);
  form.append(el('p',`${p.name}: imported total ${number(imp?.totals?.[metric])}; game-log total ${number(r.gameTotal)}. This changes the source for ${labels[metric].toLowerCase()} only.`));
  const confirm=checkbox(form,'allGames','All team games are entered, player identity links are correct, and this statistic is complete for every game (including explicit DNPs).');confirm.required=true;
  form.append(el('small','The server checks the current game data again before saving. Any later game or identity change requires a new review; the saved import remains available.'));
  form.onsubmit=e=>{e.preventDefault();save(form,()=>rpc('reconcile_basketball_season_metric',{team_season:key,athlete_id:p.id,stat_key:metric,expected_import_version:imp.version,expected_game_revision:r.season.game_revision,all_games_confirmed:confirm.checked}),'Game logs verified for this statistic. Career points were not counted twice.');};
  formActions(form,'Use verified game logs');return host;
 }
 function recordForm(existing){
  const {host,form}=formPanel(existing?'Edit school record':'Add a school record');
  form.append(el('p','Historical records are comparison targets. They never add points or other statistics to a player’s career.'));
  const grid=el('div',null,{className:'fields'});form.append(grid);
  const category=select(grid,'recordScope','Record category',[['career','Career'],['season','Single season'],['game','Single game']],existing?.scope||'career');
  const metric=select(grid,'recordMetric','Statistic',Object.entries(labels).filter(([k])=>['pts','reb','ast','tm','stl','blk'].includes(k)),existing?.metric||'pts');
  const holder=input(grid,'holder','Record holder','text',existing?.holder||'',{required:true,maxLength:100});
  const period=input(grid,'period','Year or seasons','text',existing?.period||'',{required:true,maxLength:100,placeholder:'2022–25'});
  const value=input(grid,'recordValue','Record total','number',existing?.value??'',{required:true,min:0,max:1000000,step:1});
  const source=input(form,'recordSource','Verification source','text',existing?.source||'',{required:true,maxLength:500});
  const verified=checkbox(form,'recordVerified','I checked this record against the source.',existing?.verified===true);
  form.onsubmit=e=>{e.preventDefault();const [school,program,,level]=scope(context.seasonKey);const data={...(existing?{id:existing.id}:{}),school,program,level,scope:category.value,metric:metric.value,holder:holder.value.trim(),period:period.value.trim(),value:Number(value.value),source:source.value.trim(),verified:verified.checked};save(form,()=>rpc('save_basketball_school_record',{record_data:data,expected_version:existing?.version??null}),'School record saved for comparison.');};
  formActions(form,'Save school record');return host;
 }
 function sourceLabel(r){
  if(r.stale)return r.source==='import'?'Import · game logs need review':'Game logs · verification needs review';
  if(r.historicalUnconfirmed)return 'Game logs · season coverage unverified';
  if(r.source==='import'||r.source==='imported')return r.verified?'Verified import':'Import · unverified';
  if(r.reconciled||r.source==='reconciled')return 'Verified game logs';
  return r.value==null?'Not entered':r.complete?'Game logs':'Game logs · incomplete';
 }
 function renderMilestone(host){
  const p=player(),c=core().career(context.book,p.id,'pts',context.seasonKey);
  const card=el('div',null,{className:'career-milestone'}),top=el('div',null,{className:'bar'});
  top.append(el('h3',p.name),el('span','Career points',{className:'book-tag'}));card.append(top);
  const value=el('strong',number(c.total),{className:'career-number'});card.append(value,el('span',' / 1,000 points'));
  const progress=el('progress',null,{max:1000,value:Math.min(c.total||0,1000)});progress.setAttribute('aria-label','Progress toward 1,000 career points');card.append(progress);
  const remaining=Math.max(0,1000-(c.total||0));
  card.append(el('p',c.total==null?'Add a season total or game statistics to start.':remaining===0?'1,000 points reached in the recorded totals.':`${number(remaining)} points to 1,000.`));
  const [school,program,,level]=scope(context.seasonKey);
  card.append(el('small',`${school} · ${program} · ${level} · ${seasonLabel(Number(p.first_season))} through ${scope(context.seasonKey)[2]}`));
  if(!c.complete||!c.verified)card.append(el('p','Recorded career total — some seasons or statistics still need verification. Review the season breakdown below.',{className:'book-note'}));
  else card.append(el('small','Prior-season contributions are verified; the active season includes the completed game logs currently recorded.'));
  host.append(card);
 }
 function renderSeasonBreakdown(host){
  const p=player(),section=el('div',null,{className:'book-breakdown'});
  section.append(el('h3','Season contributions'),el('small','Each statistic uses its imported total until you explicitly verify the complete game logs. Reconstruction does not increase the career total.'));
  for(let y=year(context.seasonKey);y>=Number(p.first_season);y--){
   const key=seasonKey(y),r=seasonResult(key,'pts'),imp=imported(key),item=el('details',null,{className:'book-season'});
   const summary=el('summary');summary.append(el('strong',seasonLabel(y)),el('span',`${number(r.value)} PTS · ${sourceLabel(r)}`));item.append(summary);
   const scroller=el('div',null,{className:'scroll'}),table=el('table'),head=el('thead'),hr=el('tr');
   for(const t of ['Statistic','Imported','Game logs','Counts toward career','Source'])hr.append(el('th',t));head.append(hr);table.append(head);
   const body=el('tbody');
   for(const metric of fields()){
    const result=seasonResult(key,metric);
    if(!['pts','reb','ast'].includes(metric)&&imp?.totals?.[metric]==null&&result.value==null)continue;
    const tr=el('tr');
    for(const t of [labels[metric],number(imp?.totals?.[metric]),number(result.gameTotal),number(result.value),sourceLabel(result)])tr.append(el('td',t));
    body.append(tr);
    if(result.canReconcile){const action=el('tr'),cell=el('td',null,{colSpan:5});cell.append(button(`Verify ${labels[metric].toLowerCase()} game logs`,()=>openForm({kind:'reconcile',key,metric})));action.append(cell);body.append(action);}
    else if(imp?.totals?.[metric]!=null&&result.difference!==0&&result.difference!=null){const note=el('tr'),cell=el('td',`Game logs differ from the imported ${labels[metric].toLowerCase()} total by ${number(Math.abs(result.difference))}. The import still counts.`,{colSpan:5,className:'book-note'});note.append(cell);body.append(note);}
   }
   table.append(body);scroller.append(table);item.append(scroller);
   item.append(el('p',`${r.canonical.games.length} team game logs entered${imp?.expected_games!=null?` / ${imp.expected_games} expected`:''}. ${r.missingGames||0} game(s) have unknown or incomplete points for this player.`));
   if(r.historicalUnconfirmed)item.append(el('p','The complete season has not been verified. Add a season summary and the expected team game count before certifying these game totals.',{className:'book-note'}));
   if(r.canonical.warnings.length)item.append(el('p','Some game or player matches need review before this season can be reconciled.',{className:'book-note'}));
   if(imp)item.append(el('small',`Source: ${imp.source}${imp.verified?' · Checked':' · Not yet checked'}`));
   const actions=el('div',null,{className:'book-actions'});actions.append(button(imp?'Edit imported totals':'Import totals for this season',()=>openForm({kind:'import',year:y})));
   const link=el('a','Open season game book',{href:'season-stats.html?'+new URLSearchParams({owner:context.owner,season:key})});actions.append(link);item.append(actions);section.append(item);
  }
  host.append(section);
 }
 function candidateFor(record){
  const p=player(),base={school:record.school,program:record.program,level:record.level,scope:record.scope,metric:record.metric};
  if(record.scope==='career'){const c=core().career(context.book,p.id,record.metric,context.seasonKey);return {...base,value:c.total,complete:c.complete,verified:c.verified};}
  if(record.scope==='season'){const r=seasonResult(context.seasonKey,record.metric);return {...base,value:r.value,complete:r.complete,verified:r.verified};}
  const values=[];let unresolved=false;
  for(const season of seasons()){
   const [school,program,,level]=scope(season.season_key),selected=scope(context.seasonKey),start=year(season.season_key);
   if(school!==selected[0]||program!==selected[1]||level!==selected[3]||start<Number(p.first_season)||start>year(context.seasonKey))continue;
   const result=core().canonicalGames((season.finals||[]).map(g=>({...g,season_key:season.season_key})),(season.manual||[]).map(g=>({...g,season_key:season.season_key})),members(season.season_key));
   unresolved ||= result.warnings.length>0;
   for(const game of result.games){const lines=game.players.filter(x=>x.player_id===p.id);if(lines.length!==1)continue;const line=lines[0];if(!line.dnp&&!line.conflict&&line.coverage?.[record.metric]===true&&Number.isFinite(line.stats?.[record.metric]))values.push(line.stats[record.metric]);}
  }
  return {...base,value:values.length?Math.max(...values):null,complete:values.length>0&&!unresolved,verified:values.length>0&&!unresolved};
 }
 function renderRecords(host){
  const section=el('details',null,{className:'school-records'});section.append(el('summary','School record book'));
  section.append(el('p','Records stay within this school, program and team level. A historical benchmark is never added to season or career statistics.'));
  section.append(button('Add school record',()=>openForm({kind:'record'})));
  if(!context.book.records.length)section.append(el('p','No school records entered yet. Add a verified record holder, value and source.'));
  for(const record of context.book.records){
   const card=el('div',null,{className:'book-record'});
   card.append(el('h4',`${record.scope==='game'?'Single game':record.scope==='season'?'Single season':'Career'} ${labels[record.metric]?.toLowerCase()||record.metric}`));
   card.append(el('p',`${record.holder} · ${number(Number(record.value))} · ${record.period}`));
   card.append(el('small',`${record.source} · ${record.verified?'Verified':'Unverified'}`));
   if(player()){
    try{
     const result=window.SchoolRecords.compare({...record,value:Number(record.value)},candidateFor(record));
     const unit=labels[record.metric]?.toLowerCase()||record.metric;
     card.append(el('p',result.status==='unverified'?`${player().name}: totals need verification before a record comparison.`:result.status==='approaching'?`${player().name}: ${number(result.toTie)} ${unit} to tie; ${number(result.toBreak)} to break.`:result.status==='tied'?`${player().name} has tied this record. ${number(result.toBreak)} more to break it.`:`${player().name} has surpassed this benchmark in the verified totals.`));
    }catch{card.append(el('p','This record’s category needs review before comparison.'));}
   }
   card.append(button('Edit record',()=>openForm({kind:'record',record})));section.append(card);
  }
  host.append(section);
 }
 function paint(){
  const host=document.getElementById('careerBook');if(!host||!context)return;
  host.replaceChildren();
  const heading=el('div',null,{className:'bar'});heading.append(el('h2','Career & record book'),el('span','Owner preview',{className:'book-tag'}));host.append(heading);
  if(notice){const status=el('p',notice,{className:'book-note'});status.setAttribute('role','status');host.append(status);}
  const controls=el('div',null,{className:'book-actions'});
  const choice=select(controls,'player','Player',[['','Choose a career player'],...eligiblePlayers().map(p=>[p.id,p.name+(p.graduation_year?` · Class of ${p.graduation_year}`:'')])],selectedId);
  choice.onchange=()=>{if(busy)return;selectedId=choice.value;activeForm=null;paint();};
  controls.append(button('Add player',()=>openForm({kind:'player'})));host.append(controls);
  if(activeForm){
   const kind=activeForm.kind;
   host.append(kind==='player'?playerForm(activeForm.existing):kind==='member'?memberForm():kind==='import'?importForm(activeForm.year):kind==='reconcile'?reconcileForm(activeForm.key,activeForm.metric):recordForm(activeForm.record));
   return;
  }
  if(player()){
   const member=context.book.memberships.find(m=>sameSeason(m,context.seasonKey));
   const actions=el('div',null,{className:'book-actions'});
   actions.append(button('Import season totals',()=>openForm({kind:'import'}),true),button(member?'Edit season roster link':'Link to this season',()=>openForm({kind:'member'})),button('Edit player',()=>openForm({kind:'player',existing:player()})));
   host.append(actions);
   if(member)host.append(el('small',`This season: ${member.number!=null?'#'+member.number+' ':''}${member.name}`));
   else host.append(el('p','Link this player to the current season’s roster to include their game lines in career totals.',{className:'book-note'}));
   renderMilestone(host);renderSeasonBreakdown(host);
  }else host.append(el('p',context.book.players.length&&!eligiblePlayers().length?'No career profiles start by this season. Open a later season or add a player whose first season is included here.':'Start by choosing a player from your roster. Then import prior-season totals or enter individual games. The same player profile carries the career across seasons.'));
  renderRecords(host);
 }
 window.SeasonBookUI={
  render(next){
   const changed=context&&(next.owner!==context.owner||next.seasonKey!==context.seasonKey);
   if(changed){epoch++;selectedId='';activeForm=null;notice='';busy=false;}
   context=next;
   for(const key of ['players','memberships','imports','reconciliations','records','seasons'])if(!Array.isArray(context.book[key]))context.book[key]=[];
   if(selectedId&&!player())selectedId='';
   if(!selectedId&&eligiblePlayers().length===1)selectedId=eligiblePlayers()[0].id;
   if(!busy)paint();
  },
  isEditing:()=>!!activeForm||busy,
  clear(){epoch++;context=null;selectedId='';activeForm=null;busy=false;notice='';document.getElementById('careerBook')?.replaceChildren();}
 };
})();
