// Scheduled games use the same private scorer record from setup through the final.
window.Pregame = (() => {
 const query=new URLSearchParams(location.search);
 const source=query.get('draft')||'';
 const validSource=/^[A-Za-z0-9-]{1,90}$/.test(source)?source:'';
 const existingKey=query.get('scheduleRequest');
 let requestKey=validSource||(/^[a-f0-9-]{36}$/i.test(existingKey)?existingKey:'');
 const list='profile.html?view=games&status=scheduled#games';

 function prepareForm(){
  if(query.get('plan')!=='1')return;
  const immediate=document.querySelector('[onclick="createGame()"],[onclick="createCloudMatch()"]');
  if(immediate)immediate.hidden=true;
  document.getElementById('publicStart').required=true;
  for(const side of ['home','away']){
   const field=document.getElementById(side);
   if(field&&query.get(side))field.value=query.get(side).slice(0,60);
   const level=document.getElementById(side+'Level')||document.getElementById('soccerLevel');
   if(level&&[...level.options].some(o=>o.value===query.get('level')))level.value=query.get('level');
  }
  const date=new Date(query.get('date')||'');
  if(Number.isFinite(date.getTime())){
   document.getElementById('publicStart').value=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }
 }
 async function save(client,owner,id,state){
  if(!state.scheduledAt)throw Error('Choose a scheduled date and time.');
  if(!state.home.trim()||!state.away.trim())throw Error('Enter both team names.');
  if(!requestKey){
   requestKey=crypto.randomUUID();
   query.set('scheduleRequest',requestKey);
   history.replaceState({},'',location.pathname+'?'+query.toString());
  }
  const key=(state.sport||'basketball')+'-'+requestKey;
  state.scheduleKey=key;
  state.libraryStatus='scheduled';
  state.running=false;
  state.liveStarted=false;
  state.startedAt=null;
  if(query.get('venue'))state.venue=query.get('venue').slice(0,100);
  const {error}=await client.from('live_games').insert({id,owner_id:owner,state});
  if(error){
   if(error.code!=='23505')throw error;
   const {data,error:lookup}=await client.from('live_games').select('id').eq('owner_id',owner).eq('state->>scheduleKey',key).maybeSingle();
   if(lookup||!data)throw lookup||error;
  }
  if(!validSource){
   query.delete('scheduleRequest');
   history.replaceState({},'',location.pathname+(query.size?'?'+query.toString():''));
  }
  location.assign(list);
 }
 function portal(id){return 'basketball-pregame.html?game='+encodeURIComponent(id);}
 async function start(client,owner,id,assigned=false,mode=null){
  for(let attempt=0;attempt<3;attempt++){
   let read=client.from('live_games').select('state').eq('id',id);
   if(!assigned)read=read.eq('owner_id',owner);
   const {data,error}=await read.single();
   if(error)throw error;
   if(!data)throw Error('Game not found in your account.');
   const state=data.state;
   if(state.finished||['trash','completed'].includes(state.libraryStatus))throw Error('This game is no longer scheduled.');
   if(state.libraryStatus!=='scheduled')return;
   const next={...state,libraryStatus:'active',liveStarted:true,version:Math.max(Date.now(),Math.floor(Number(state.version)||0)+1)};
   if(mode!==null){
    if(!['basic','streamlined','full','fullchart'].includes(mode))throw Error('Choose a scoring mode.');
    if(state.tagTeam?.mode || state.events?.length){
     if(mode!==(state.shotChartEnabled&&state.scoringMode==='full'?'fullchart':state.scoringMode||'streamlined'))throw Error('Resume in the saved scoring mode.');
    }
    next.scoringMode=mode==='fullchart'?'full':mode;
    next.shotChartEnabled=mode==='fullchart';
   }
   const result=assigned?await client.rpc('save_assigned_basketball',{game_code:id,previous_version:state.version??null,next_state:next}):await client.from('live_games').update({state:next}).eq('owner_id',owner).eq('id',id).eq('state->version',JSON.stringify(state.version)).select('id');
   if(result.error)throw result.error;
   if(result.data.length)return;
  }
  throw Error('The game changed. Refresh and try again.');
 }
 document.addEventListener('DOMContentLoaded',prepareForm);
 async function practice(sport){
  const code=query.get('practice');
  if(!/^[A-Z0-9]{6}$/.test(code)||query.has('game')||query.has('demo'))throw Error('Invalid practice link.');
  const row=await Live.read(Live.client,'live_games',code);
  if(!row||row.state.libraryStatus!=='scheduled'||(row.state.sport||'basketball')!==sport)
   throw Error('Open a scheduled game from My Games to practice.');
  const draft={...structuredClone(row.state),id:'DEMO01',demo:true,libraryStatus:'active',running:false,startedAt:null};
  if(sport==='basketball' && window.BasketballDefault){
   const mode=BasketballDefault.modeFor(await BasketballDefault.currentUser(null),row.state);
   draft.scoringMode=mode==='fullchart'?'full':mode;
   draft.shotChartEnabled=mode==='fullchart';
  }
  delete draft.tagTeam;
  return draft;
 }
 return {save,start,list,practice,portal};
})();
