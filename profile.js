/* Shared account indicator and private profile dashboard. No private cloud data is cached here. */
window.ProfileData=(()=>{
 function game(id,state,source,updated){return {id:String(id),state,source,sport:['soccer','volleyball'].includes(state.sport)?state.sport:'basketball',updated:updated||null}}
 function href(g){if(g.sport==='volleyball')return './?match='+encodeURIComponent(g.id);return (g.sport==='soccer'?'soccer.html':'basketball.html')+'?game='+encodeURIComponent(g.id)}
 function rosterText(value){if(typeof value==='string')return value;return (Array.isArray(value)?value:[]).map(p=>typeof p==='string'?p:[p.number,p.name,p.height,p.year].filter(v=>v!==undefined&&v!=='').join(', ')).join('\n')}
 function rosters(games,library){
  const out=[];
  for(const [key,value] of Object.entries(library)){
   const text=rosterText(value);
   if(!text.trim())continue;
   const parts=key.split('|'),soccer=parts[0]==='soccer';
   out.push({sport:soccer?'soccer':'basketball',program:parts[soccer?2:1],season:parts[soccer?3:2],level:parts[soccer?4:3]||(soccer?'':'varsity'),team:parts[soccer?1:0],kind:'Season roster',detail:[soccer?'Soccer':'Basketball',...parts.slice(soccer?2:1)].join(' · '),text});
  }
  for(const g of games)for(const side of ['home','away']){
   const text=rosterText(g.state.rosters?.[side]);
   if(text.trim())out.push({gameId:g.id,side,team:g.state[side],kind:'Game roster',detail:g.sport[0].toUpperCase()+g.sport.slice(1)+' · '+g.id,text});
  }
  return out;
 }
 function teams(brands,games,rosters,saved=[]){
  const groups=new Map(),gameSides=new Map();
  const normalizeYear=value=>{
   const text=String(value||'').trim(),match=/^(\d{4})\s*[-–—/]\s*(\d{2}|\d{4})$/.exec(text);
   return match?match[1]+'–'+(match[2].length===2?String(Number(match[1])+1).slice(0,2)+match[2]:match[2]):text;
  };
  function group(name,sport,meta,brandId,snapshot={},explicit=false){
   if(typeof name!=='string'||!name.trim())return;
   const school=name.trim().toLowerCase();
   const brand=brands.find(b=>brandId&&b.id===brandId)||(!explicit&&brands.find(b=>b.name.trim().toLowerCase()===school));
   const season=normalizeYear(meta.season),program=(meta.program||'').toLowerCase(),level=(meta.level||'').toLowerCase();
   const key=JSON.stringify([school,sport,season,program,level]);
   if(!groups.has(key)){
    const fallback=window.Affiliations?.defaults(name)||{};
    const association=snapshot.association||brand?.association||fallback.association;
    const title=[season||'Year unspecified',program,sport,level==='jv'?'JV':level,name.trim()].filter(Boolean).join(' · ');
    groups.set(key,{key,name:name.trim(),school,title,season,program,sport,level,brand,
     league:snapshot.conference||brand?.conference||fallback.conference||'',
     state:snapshot.state||brand?.state||(association==='IHSA'?'IL':''),games:[],rosters:[]});
   }
   return groups.get(key);
  }
  for(const row of saved)group(row.name,row.sport,row,row.brand_id,{},true);
  for(const g of games)for(const side of ['home','away']){
   const s=g.state,metadata=s.teamSeasons?.[side]||{},sport=g.sport||s.sport||'basketball';
   const played=/^(\d{4})-(\d{2})-/.exec(s.scheduledAt||s.finalAt||'');
   const firstYear=played?Number(played[1])-(Number(played[2])<7?1:0):0;
   const gameYear=firstYear?firstYear+'–'+(firstYear+1):'';
   const team=group(s[side],sport,{season:metadata.season||s.seasons?.[side]||gameYear,program:metadata.program||s.programs?.[side],level:metadata.level||s.levels?.[side]},metadata.brandId,s.teamBrands?.[side]);
   if(!team)continue;
   if(!team.games.includes(g))team.games.push(g);
   gameSides.set(g.id+'|'+side,team);
  }
  for(const r of rosters){
   const team=r.gameId?gameSides.get(r.gameId+'|'+r.side):group(r.team,r.sport,r);
   if(team)team.rosters.push(r);
  }
  return [...groups.values()].sort((a,b)=>a.name.localeCompare(b.name)||b.season.localeCompare(a.season)||a.title.localeCompare(b.title));
 }
 function score(g){const s=g.state;if(s.scores)return `${s.scores.away??0} – ${s.scores.home??0}`;const goals=t=>(s.events||[]).filter(e=>e.team===t&&['Goal','Own goal'].includes(e.kind)).length;return `${goals('away')} – ${goals('home')}`}
 async function cloud(client,userId){
  const games=[];
  for(let page=0;;page++){
   const {data,error}=await client.from('live_games').select('id,owner_id,scorer_email,state,updated_at')
    .order('updated_at',{ascending:false}).order('id').range(page*100,page*100+99);
   if(error)throw error;
   for(const row of data||[]){
    const assigned=row.owner_id!==userId;
    games.push({...game(row.id,row.state,assigned?'assigned':'account',row.updated_at),assigned,scorerEmail:row.scorer_email});
   }
   if(!data||data.length<100)return games;
  }
 }
 function status(game){return game.state.libraryStatus==='trash'?(game.sport==='volleyball'?'unpublished':'trash'):game.state.finished||game.state.libraryStatus==='completed'?'completed':game.state.libraryStatus==='scheduled'?'scheduled':'active'}
 async function setGameTrash(client,userId,gameId,trash,stillCurrent){
  for(let attempt=0;attempt<5;attempt++){
   if(!stillCurrent())throw Error('Account changed.');
   const table=client.from('live_games');
   const {data:row,error:readError}=await table.select('state').eq('id',gameId).eq('owner_id',userId).maybeSingle();
   if(readError)throw readError;
   if(!stillCurrent())throw Error('Account changed.');
   if(!row?.state||!['basketball','soccer'].includes(row.state.sport||'basketball'))throw Error('Game is no longer available.');
   const old=row.state,isTrashed=old.libraryStatus==='trash';
   if(isTrashed===trash)return old;
   const next={...old,version:Math.max(Date.now(),Math.floor(Number(old.version)||0)+1)};
   if(trash){
    next.statusBeforeTrash=status({state:old});
    next.libraryStatus='trash';
    if(next.running&&next.startedAt){
     const elapsed=Math.max(0,Math.floor((Date.now()-next.startedAt)/1000));
     const countsUp=next.sport==='soccer'&&next.clockMode!=='down';
     next.seconds=Math.max(0,next.seconds+(countsUp?elapsed:-elapsed));
    }
    next.running=false;
    next.startedAt=null;
   }else{
    next.libraryStatus=old.statusBeforeTrash==='completed'||old.finalAt||old.finished?'completed':old.statusBeforeTrash==='scheduled'?'scheduled':'active';
    delete next.statusBeforeTrash;
   }
   const query=table.update({state:next}).eq('id',gameId).eq('owner_id',userId);
   const guarded=old.version==null?query.is('state->>version',null):query.eq('state->version',JSON.stringify(old.version));
   const {data,error}=await guarded.select('state');
   if(error)throw error;
   if(data?.length)return data[0].state;
  }
  throw Error('Game is being updated. Try again.');
 }
 return {href,rosterText,rosters,teams,score,cloud,status,setGameTrash};
})();
(()=>{
 const $=id=>document.getElementById(id),dashboard=document.body.hasAttribute('data-profile-page');
 const chip=document.createElement('a');chip.className='profileChip';chip.href='profile.html';chip.setAttribute('aria-label','My profile and sign-in status');const dot=document.createElement('span'),chipText=document.createElement('span');dot.className='profileDot';dot.setAttribute('aria-hidden','true');chipText.textContent='Checking account…';chip.append(dot,chipText);document.querySelector('header')?.append(chip);
 let previewOwner=null;
 let user=null,generation=0,cloudGames=[],seasonRosters={},cloudError='';
 const rosterFilters=['season','program','level','league','state'];
 const changingGames=new Set();
 const changingTeams=new Set(), openTeams=new Set();
 let removedTeams=new Set(), removalsReady=false, savedTeams=[];
 if(dashboard){
  const params=new URLSearchParams(window.location?.search),view=params.get('view'),sport=params.get('sport');
  if(params.get('status')==='scheduled')$('profileGameStatus').value='scheduled';
  if(['games','teams'].includes(view)){
   document.body.dataset.management=view;
   $('profileHeading').textContent=view==='games'?'My Games':'My Rosters';
  }
  if(['basketball','soccer','volleyball'].includes(sport))$('profileSport').value=sport;
 }
 const node=(tag,text,className)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(className)e.className=className;return e};
 function badge(host,source){host.append(node('span',source==='assigned'?'Assigned to score':source==='account'?'Account':'This device','profileBadge '+source))}
 function card(host,title){const e=node('article',undefined,'profileCard');e.append(node('h3',title));host.append(e);return e}
 function link(host,text,href){const a=node('a',text);a.href=href;host.append(a)}
 function empty(host,text){host.append(node('p',text,'profileHint'))}
 function identity(next,error){
  if(dashboard){
   const params=new URLSearchParams(window.location?.search);
   const game=params.get('game');
   if(params.get('next')==='checkpoint' && /^[A-Z0-9]{6}$/.test(game||'') && next){
    location.replace('fan-checkpoint.html?game='+encodeURIComponent(game));
    return;
   }
   if(params.get('next')==='score' && /^[A-Z0-9]{6}$/.test(game||'')){
    $('profileSignup').href='start.html?next=score&game='+encodeURIComponent(game);
    if(next){
     location.replace('basketball-pregame.html?game='+encodeURIComponent(game));
     return;
    }
   }
  }
  if(dashboard && next && new URLSearchParams(window.location?.search).get('next')==='seasons'){location.replace('seasons.html');return;}
  if(dashboard && next && new URLSearchParams(window.location?.search).get('next')==='dashboard'){
   location.replace('dashboard.html');
   return;
  }
  if(user?.id!==next?.id){
   previewOwner=null;
   removedTeams=new Set();savedTeams=[];openTeams.clear();removalsReady=false;
   if(dashboard){$('teamActionStatus').textContent='';$('teamListView').value='active';for(const field of rosterFilters)$('teamFilter-'+field).value='';}
  }
  user=next;chip.dataset.state=error?'unknown':user?'signed-in':'signed-out';chipText.textContent=error?'Account unavailable':user?'Profile · '+(user.email||'Signed in'):'Sign in · My profile';chip.title=user?.email||chipText.textContent;
  if(!dashboard)return;
  $('seasonPreviewLink').hidden=!user||previewOwner!==user.id;
  document.body.dataset.auth = user ? 'signed-in' : 'signed-out';
  document.title=(user ? $('profileHeading').textContent : 'Sign in')+' · Larson Live Stats';
  $('profileIdentity').textContent=error?'Unable to verify sign-in. Reconnect and refresh.':user?'Signed in as '+(user.email||'your scorer account'):'Signed out · Sign in to view your cloud library';$('profileAvatar').textContent=user?.email?.slice(0,2).toUpperCase()||'?';$('profileLogin').hidden=!!user;$('profileSignOut').hidden=!user;
 }
 function render(){if(!dashboard)return;const all=cloudGames,q=$('profileSearch').value.trim().toLowerCase(),matches=(...parts)=>parts.join(' ').toLowerCase().includes(q);let brands=[];try{brands=window.TeamBrands?.list()||[]}catch(e){$('profileBrandStatus').textContent=e.message}
 const current=window.TeamBrands?.state?.();if(current?.owner&&current.owner!==user?.id)brands=[];if(current)$('profileBrandStatus').textContent=current.message;else $('profileBrandStatus').textContent='Sign in to view your cloud brands.';
 const keptGames=all.filter(g=>!g.assigned&&g.state.libraryStatus!=='trash');
 const rosters=ProfileData.rosters(keptGames,user&&window.CloudLibrary?.state().owner===user.id?seasonRosters:{});
 const allTeams=ProfileData.teams(brands,keptGames,rosters,savedTeams);
 const formBrand=$('newTeamBrand'),previous=formBrand.value;
 brandOptions(formBrand,brands,previous);
 $('newTeamSave').disabled=!removalsReady;
 const showRemoved=$('teamListView').value==='removed';
 const removed=t=>removedTeams.has(t.key)||removedTeams.has(t.school);
 const activeCount=allTeams.filter(t=>!removed(t)).length;
 let teams=allTeams.filter(t=>removed(t)===showRemoved);
 for(const field of rosterFilters){
  const select=$('teamFilter-'+field),selected=select.value;
  const values=[...new Set([...teams.map(t=>t[field]||'Unspecified'),...(selected?[selected]:[])])].sort();
  const signature=JSON.stringify(values);
  if(select.dataset.options!==signature){
   select.dataset.options=signature;select.textContent='';
   const any=node('option','All');any.value='';select.append(any);
   for(const value of values){const option=node('option',field==='program'?value.charAt(0).toUpperCase()+value.slice(1):value==='jv'?'JV':value);option.value=value;select.append(option);}
   select.value=values.includes(selected)?selected:'';
  }
 }
 teams=teams.filter(t=>rosterFilters.every(f=>!$('teamFilter-'+f).value||$('teamFilter-'+f).value===(t[f]||'Unspecified')));
 const yearList=$('seasonGames');
 yearList.hidden=!$('teamFilter-season').value||showRemoved;
 const gameList=$('seasonGameLinks');gameList.textContent='';
 if(!yearList.hidden){
  const gameIds=new Set(teams.flatMap(t=>t.games.map(g=>g.id)));
  for(const g of keptGames.filter(g=>gameIds.has(g.id)&&matches(g.state.home,g.state.away,g.id,g.sport))){
   link(gameList,g.state.away+' at '+g.state.home+' · '+ProfileData.score(g)+' · '+g.id,ProfileData.href(g));
  }
  if(!gameList.children.length)empty(gameList,'No matching games for this school year.');
 }
 for(const [name,count] of [['teams',activeCount],['brands',brands.length],['games',all.length]])$(name+'Count').textContent=count;
 for(const name of ['Teams','Brands','Games'])$('profile'+name).textContent='';
 for(const team of teams){
  const teamMatches=matches(team.title,team.brand?.nickname||'',...team.games.map(g=>g.state.away+' '+g.state.home+' '+g.id));
  const visibleRosters=teamMatches?team.rosters:team.rosters.filter(r=>matches(r.kind,r.detail,r.text));
  if(!teamMatches&&!visibleRosters.length)continue;
  const key=team.key,e=node('details',undefined,'profileCard');
  e.open=openTeams.has(key);
  e.ontoggle=()=>{if(e.isConnected){if(e.open)openTeams.add(key);else openTeams.delete(key);}};
  const summary=node('summary',team.title);
  if(team.brand){
   const line=node('span',undefined,'team-brand-line'),logo=window.TeamBrands?.logo(team.brand.logo);
   if(logo){const img=node('img');img.src=logo;img.alt='';line.append(img);}
   line.append(node('span',team.brand.name));summary.append(line);
  }
  e.append(summary);
  $('profileTeams').append(e);
  e.append(node('p',team.games.length+' saved game'+(team.games.length===1?'':'s')));
  if(!team.rosters.length)empty(e,'No saved player roster.');
  for(const r of visibleRosters){
   const details=node('details');
   const count=r.text.split('\n').filter(line=>line.trim()).length;
   details.append(node('summary',[r.kind,r.detail,count+' players'].join(' · ')),node('pre',r.text));
   e.append(details);
  }
  for(const g of team.games)link(e,g.state.away+' at '+g.state.home+' · '+ProfileData.score(g)+' · '+g.id,ProfileData.href(g));
  if(!showRemoved){
   const label=node('label','Assigned brand '),select=node('select');
   brandOptions(select,brands,team.brand?.id||'');
   select.disabled=!removalsReady;
   select.onchange=async()=>{select.disabled=true;await saveTeam(team,select.value,false);};
   label.append(select);e.append(label);
  }
  if(previewOwner&&previewOwner===user?.id&&!showRemoved&&team.sport==='basketball'&&team.program&&team.level&&/^\d{4}–\d{4}$/.test(team.season)){
   const season=[team.school,team.program,team.season.slice(0,5)+team.season.slice(-2),team.level].join('|');
   link(e,'Season stats','season-stats.html?owner='+encodeURIComponent(user.id)+'&season='+encodeURIComponent(season));
  }
  if(team.brand)link(e,'View team brand','brands.html?team='+encodeURIComponent(team.brand.id));
  const button=node('button',showRemoved?'Restore to My Rosters':'Remove from My Rosters');
  button.type='button';
  button.disabled=!removalsReady||changingTeams.has(key);
  button.onclick=()=>changeTeam(team.title,showRemoved,removedTeams.has(team.school)?team.school:key);
  e.append(button);
 }
 for(const b of brands.filter(b=>matches(b.name,b.nickname,b.shortName))){const e=card($('profileBrands'),b.name);badge(e,'account');const safeLogo=window.TeamBrands?.logo(b.logo);if(safeLogo){const img=node('img');img.className='profileLogo';img.src=safeLogo;img.alt=b.name+' logo';e.append(img)}e.append(node('p',[b.nickname,b.shortName].filter(Boolean).join(' · ')));for(const [name,kit] of Object.entries(b.kits||{})){if(!kit)continue;const row=node('div',undefined,'profileSwatches');for(const color of Object.values(kit)){if(!/^#[0-9a-f]{6}$/i.test(color))continue;const swatch=node('span');swatch.style.background=color;swatch.title=name+' '+color;row.append(swatch)}e.append(node('p',name),row)}link(e,'Edit brand','brands.html?team='+encodeURIComponent(b.id))}
 const sport=$('profileSport').value,status=$('profileGameStatus').value||'saved';
 const descending=$('profileGameSort').value!=='oldest';
 const games=all.filter(g=>{
  const gameStatus=ProfileData.status(g);
  return (sport==='all'||sport===g.sport)&&(status==='saved'?gameStatus!=='trash':status===gameStatus)&&
   matches(g.state.home,g.state.away,g.id,g.sport);
 }).sort((a,b)=>status==='scheduled'?String(a.state.scheduledAt).localeCompare(String(b.state.scheduledAt)):(descending?-1:1)*String(a.updated||a.id).localeCompare(String(b.updated||b.id)));
 for(const g of games){
  const e=card($('profileGames'),g.state.away+' at '+g.state.home),status=ProfileData.status(g);
  badge(e,g.source);
  e.append(node('p',g.sport[0].toUpperCase()+g.sport.slice(1)),
   node('p',ProfileData.score(g)+' · '+(status==='unpublished'?'Unpublished':status==='trash'?'In Trash':status==='scheduled'?'Scheduled':status==='completed'?'Final':'Active')),
   node('p','Game '+g.id));
  if(g.state.scheduledAt)e.append(node('p',new Date(g.state.scheduledAt).toLocaleString()+(g.state.venue?' · '+g.state.venue:'')));
  if(g.updated){const date=new Date(g.updated);if(!isNaN(date))e.append(node('p','Updated '+date.toLocaleString()));}
  const actions=node('div',undefined,'gameActions');
  if(status==='scheduled'){
   const start=node('button','Start scoring');
   start.type='button';start.onclick=async()=>{
    const owner=user?.id;if(!owner)return;
    if(g.sport==='basketball'){location.assign('basketball-pregame.html?game='+encodeURIComponent(g.id));return;}
    start.disabled=true;
    try{await Pregame.start(Live.client,owner,g.id,g.assigned);if(user?.id===owner)location.assign(ProfileData.href(g));}
    catch(error){$('profileGameActionStatus').textContent=error.message;start.disabled=false;}
   };
   if(['basketball','soccer'].includes(g.sport))link(actions,'Test mode',g.sport+'.html?practice='+encodeURIComponent(g.id));
   actions.append(start);
  }else if(!['trash','unpublished'].includes(status))link(actions,status==='completed'?'Review game':'Open game',ProfileData.href(g));
  if(!g.assigned&&g.sport==='basketball'&&['scheduled','active'].includes(status)){
   const details=node('details'),summary=node('summary',g.scorerEmail?'Scorer · '+g.scorerEmail:'Assign scorer');
   const form=node('form'),label=node('label','Scorer’s account email '),input=node('input');
   input.type='email';input.value=g.scorerEmail||'';label.append(input);
   const save=node('button','Save scorer');save.type='submit';
   form.append(label,save);details.append(summary,form);actions.append(details);
   form.onsubmit=async event=>{
    event.preventDefault();const account=user?.id;if(!account)return;
    save.disabled=true;
    try{
     const email=input.value.trim().toLowerCase()||null;
     const {data,error}=await Live.client.from('live_games').update({scorer_email:email}).eq('id',g.id).eq('owner_id',account).select('id').single();
     if(error||!data)throw error||Error('Assignment could not be saved.');
     if(user?.id!==account)return;
     g.scorerEmail=email;render();$('profileGameActionStatus').textContent=email?'Scorer assigned to '+email+'.':'Scorer assignment removed.';
    }catch(error){if(user?.id===account)$('profileGameActionStatus').textContent=error.message;}
    finally{save.disabled=false;}
   };
  }
  if(!g.assigned&&(g.sport==='basketball'||g.sport==='soccer')){
   const button=node('button',status==='trash'?'Restore':'Move to Trash');
   button.type='button';
   button.disabled=changingGames.has(g.id);
   button.onclick=()=>changeGameTrash(g,status!=='trash',button);
   actions.append(button);
  }
  e.append(actions);
 }
 for(const name of ['Teams','Brands','Games']){const host=$('profile'+name);if(!host.children.length)empty(host,q?'No matching '+name.toLowerCase()+'.':name==='Games'?(!user?'Sign in to see your saved games.':all.length?'No games match these filters.':'No saved games here yet. Create a game in Basketball or Soccer.'):name==='Teams'?(showRemoved?'No removed teams.':'No teams to show.'):'No team brands here yet.')}
 }
 function brandOptions(select,brands,selected){
  select.textContent='';
  const none=node('option','No brand');none.value='';select.append(none);
  for(const b of brands){const option=node('option',b.name);option.value=b.id;select.append(option);}
  select.value=selected||'';
 }
 async function saveTeam(team,brandId,create){
  const owner=user?.id;
  if(!owner||!removalsReady)return;
  try{
   if(removedTeams.has(team.key)||removedTeams.has(team.school))throw Error('This team is in Removed teams. Restore it there.');
   const row={owner_id:owner,team_key:team.key,name:team.name,sport:team.sport,season:team.season,program:team.program,level:team.level,brand_id:brandId||null};
   const table=Live.client.from('account_season_teams');
   const {error}=create?await table.insert(row):await table.upsert(row,{onConflict:'owner_id,team_key'});
   if(error)throw error.code==='23505'?Error('This team already exists. Open its card to change the brand.'):error;
   if(user?.id!==owner)return;
   if(create){
    $('createTeamPanel').open=false;$('newTeamName').value='';$('newTeamBrand').value='';
    $('teamListView').value='active';$('profileSearch').value='';
    for(const field of rosterFilters)$('teamFilter-'+field).value='';
   }
   openTeams.add(team.key);$('teamActionStatus').textContent=create?'Team saved.':'Brand assignment saved.';
   await refresh();
  }catch(e){if(user?.id===owner)$('teamActionStatus').textContent=e.message;}
  finally{render();}
 }
 async function changeTeam(name,restore,key){
  const owner=user?.id;
  if(!owner||!removalsReady||changingTeams.has(key))return;
  changingTeams.add(key);render();
  try{
   const table=Live.client.from('removed_profile_teams');
   const {error}=restore
    ?await table.delete().eq('owner_id',owner).eq('team_key',key)
    :await table.upsert({owner_id:owner,team_key:key},{ignoreDuplicates:true});
   if(error)throw error;
   if(user?.id!==owner)return;
   if(restore)removedTeams.delete(key);else removedTeams.add(key);
   openTeams.delete(key);
   $('teamActionStatus').textContent=restore?name+' restored.':name+' removed. Find it under Removed teams to restore it.';
   await refresh();
  }catch(e){if(user?.id===owner)$('teamActionStatus').textContent=e.message;}
  finally{changingTeams.delete(key);render();}
 }
 async function readTeamRows(owner,table,fields){
  const rows=[];
  for(let offset=0;;offset+=500){
   const {data,error}=await Live.client.from(table).select(fields).eq('owner_id',owner).order('team_key').range(offset,offset+499);
   if(error)throw error;
   rows.push(...data);
   if(data.length<500)return rows;
  }
 }
 async function changeGameTrash(game,trash,button){
  const owner=user?.id,message=$('profileGameActionStatus');
  if(!owner||changingGames.has(game.id))return;
  changingGames.add(game.id);
  button.disabled=true;
  message.textContent=trash?'Moving game to Trash…':'Restoring game…';
  try{
   const state=await ProfileData.setGameTrash(Live.client,owner,game.id,trash,()=>user?.id===owner);
   if(user?.id!==owner)return;
   cloudGames=cloudGames.map(g=>g.id===game.id?{...g,state}:g);
   message.textContent=trash?'Moved to Trash. Switch the Status filter to Trash to restore it.':'Game restored. Switch the Status filter to Active + completed to see it.';
  }catch(e){if(user?.id===owner)message.textContent=e.message;}
  finally{changingGames.delete(game.id);render();}
 }
 async function refresh(){const token=++generation;cloudGames=[];cloudError='';if(dashboard){seasonRosters=window.CloudLibrary?.rosters()||{};$('profileStatus').textContent='Checking account and loading saved items…';render()}
  try{if(!window.Live?.client)throw Error('Account service unavailable');const {data,error}=await Live.client.auth.getSession();if(error)throw error;if(token!==generation)return;identity(data?.session?.user||null);if(dashboard&&user){const accountId=user.id;const [loaded,removed,saved,preview]=await Promise.all([ProfileData.cloud(Live.client,accountId),readTeamRows(accountId,'removed_profile_teams','team_key'),readTeamRows(accountId,'account_season_teams','team_key,name,sport,season,program,level,brand_id'),Live.client.rpc('has_season_preview')]);
  if(token!==generation)return;previewOwner=preview.data===true?accountId:null;$('seasonPreviewLink').hidden=!previewOwner;cloudGames=loaded;removedTeams=new Set(removed.map(r=>r.team_key));savedTeams=saved;removalsReady=true;await window.CloudLibrary?.ready?.();if(token!==generation)return;seasonRosters=window.CloudLibrary?.rosters()||{}}}
  catch(e){if(token!==generation)return;cloudGames=[];cloudError=e.message;if(!user)identity(null,true)}
  if(token!==generation)return;if(dashboard){render();$('profileStatus').textContent=cloudError?'Account games could not be loaded: '+cloudError+' · Use Refresh to retry.':(user&&window.CloudLibrary?.state().phase==='offline'?window.CloudLibrary.state().message:'Your library is saved in the cloud and available on every device where you sign in.')}
 }
 window.CloudLibrary?.connect?.(window.Live?.client);window.CloudLibrary?.subscribe?.(()=>{seasonRosters=window.CloudLibrary.rosters();render()});window.TeamBrands?.connect?.(window.Live?.client);window.TeamBrands?.subscribe?.(()=>render());
 window.Live?.client?.auth.onAuthStateChange((event,session)=>{generation++;cloudGames=[];identity(session?.user||null);render();setTimeout(refresh,0)});
 if(dashboard){
  const now=new Date(),year=now.getFullYear()-(now.getMonth()<6?1:0);
  $('newTeamYear').value=year+'–'+(year+1);
  $('newTeamBrand').onchange=()=>{
   const brand=window.TeamBrands?.list().find(b=>b.id===$('newTeamBrand').value);
   if(brand&&!$('newTeamName').value.trim())$('newTeamName').value=brand.name;
  };
  $('createSeasonTeam').onsubmit=async event=>{
   event.preventDefault();
   const name=$('newTeamName').value.trim(),season=$('newTeamYear').value.trim();
   const [first,last]=season.split(/[-–/]/).map(v=>v.trim());
   if(!name||!last||!(String(Number(first)+1)===last||String(Number(first)+1).slice(-2)===last)){
    $('teamActionStatus').textContent='Enter a team name and consecutive school years.';return;
   }
   const [team]=ProfileData.teams([],[],[],[{name,season,sport:$('newTeamSport').value,program:$('newTeamProgram').value,level:$('newTeamLevel').value}]);
   $('newTeamSave').disabled=true;
   await saveTeam(team,$('newTeamBrand').value,true);
  };
 }
 if(dashboard){for(const field of rosterFilters)$('teamFilter-'+field).addEventListener('change',render);$('teamListView').addEventListener('change',render);$('profileSearch').addEventListener('input',render);$('profileSport').addEventListener('change',render);$('profileGameStatus').addEventListener('change',render);$('profileGameSort').addEventListener('change',render);$('profileRefresh').onclick=async()=>{await Promise.allSettled([refresh(),window.TeamBrands?.refresh?.(),window.CloudLibrary?.refresh?.()])};$('profileSignIn').onsubmit=async e=>{e.preventDefault();const button=e.submitter||e.target.querySelector('button');button.disabled=true;const password=$('profilePassword').value;$('profilePassword').value='';try{if(!window.Live?.client)throw Error('Account service unavailable. Refresh and retry.');const {error}=await Live.client.auth.signInWithPassword({email:$('profileEmail').value.trim(),password});if(error)throw error;$('profileAuthMessage').textContent='';await refresh()}catch(e){$('profileAuthMessage').textContent='Sign-in failed: '+e.message}finally{button.disabled=false}};
 $('profileSignOut').onclick=async()=>{const button=$('profileSignOut');button.disabled=true;try{const {error}=await Live.client.auth.signOut();if(error)throw error;generation++;cloudGames=[];identity(null);render();await refresh()}catch(e){$('profileStatus').textContent='Sign-out failed: '+e.message}finally{button.disabled=false}};
 window.addEventListener('focus',refresh);window.addEventListener('online',refresh);
 }
 if(window.CloudLibrary&&dashboard){const old=$('legacyImportStatus'),button=$('legacyImportButton');try{const data=CloudLibrary.legacy();const count=data.brands.length+Object.keys(data.rosters).length+data.games.length;$('legacyImport').hidden=!count&&location.hash!=='#legacyImport';old.textContent=count?`${data.brands.length} older brands, ${Object.keys(data.rosters).length} rosters, ${data.games.length} games found in this browser.`:'No older device records found in this browser.';button.hidden=!count}catch(e){$('legacyImport').hidden=false;old.textContent=e.message;button.hidden=true}button.onclick=async()=>{button.disabled=true;try{await CloudLibrary.ready();const result=await CloudLibrary.importLegacy();old.textContent=`Saved to cloud: ${result.brands} brands, ${result.rosters} rosters, ${result.games} games. Existing account records were kept.`;await refresh()}catch(e){old.textContent='Import did not finish: '+e.message+' You can retry; already imported records will not duplicate.'}finally{button.disabled=false}}}
 // Update saved roster previews while preserving game-day drafts.
 if(window.CloudLibrary&&document.body.dataset.sport==='basketball'){
  let lastOwner=null;
  CloudLibrary.subscribe(current=>{
   if(lastOwner!==current.owner){
    if(lastOwner!==null){resetGameRosterDrafts();resetManagedRoster();$('seasonTeam').value=''}
    lastOwner=current.owner;
   }
   for(const side of ['home','away'])loadSeason(side);
   listSeasonTeams();
  });
  window.TeamBrands?.subscribe(listSeasonTeams);
 }
 refresh();
})();
