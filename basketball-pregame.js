(() => {
 const el=id=>document.getElementById(id);
 const game=new URLSearchParams(location.search).get('game');
 let user, assigned,scheduled;
 const scorer=()=>location.replace('basketball.html?game='+encodeURIComponent(game));
 async function load(){
  if(!/^[A-Z0-9]{6}$/.test(game||''))throw Error('Invalid game code.');
  const {data,error}=await Live.client.auth.getSession();
  if(error)throw error;
  if(!data.session){
   const login=matchMedia('(max-width:700px), (max-height:520px) and (pointer:coarse)').matches?'phone-login.html':'profile.html';
   location.replace(login+'?next=score&game='+encodeURIComponent(game));
   return;
  }
  user=data.session.user;
  const row=await Live.read(Live.client,'live_games',game);
  if(!row){
   const listing=await Live.read(Live.viewer,'game_center_games',game);
   if(!listing || listing.sport!=='basketball')throw Error('This game is unavailable.');
   el('match').textContent=listing.teams.away.name+' at '+listing.teams.home.name;
   el('message').textContent='An assigned scorer runs this game. You can follow it on the public scoreboard.';
   el('follow').href=(listing.status==='upcoming'?'./?match=':'view.html?game=')+encodeURIComponent(game);
   el('follow').hidden=false;
   return;
  }
  const s=row.state;
  if((s.sport||'basketball')!=='basketball'||s.finished||['completed','trash'].includes(s.libraryStatus))throw Error('This game is unavailable for scoring.');
  if(s.libraryStatus!=='scheduled'){scorer();return;}
  assigned=row.owner_id!==user.id;
  el('match').textContent=s.away+' at '+s.home;
  el('tip').textContent=[s.programs?.home,s.levels?.home,s.scheduledAt&&new Date(s.scheduledAt).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}),s.venue].filter(Boolean).join(' · ');
  el('mode').value=BasketballDefault.modeFor(await BasketballDefault.currentUser(user),s);
  el('mode').disabled=!!s.tagTeam?.mode||!!s.events?.length;
  scheduled=s;
  const phase=()=>{el('message').textContent=basketballPregameLabel(s.scheduledAt)||'Scheduled';};
  phase();setInterval(phase,15000);
  el('setup').hidden=false;
 }
 el('editPlayers').onclick=()=>GamePlayers.open(scheduled,'home',undefined,async change=>{
  for(let attempt=0;attempt<3;attempt++){
   const row=await Live.read(Live.client,'live_games',game);
   if(row?.state.libraryStatus!=='scheduled')throw Error('This game has changed. Reopen it to edit.');
   const next=structuredClone(row.state);
   change(next);
   const version=row.state.version;
   next.version=Math.max(Date.now(),Math.floor(Number(version)||0)+1);
   let result;
   if(assigned)result=await Live.client.rpc('save_assigned_basketball',{game_code:game,previous_version:version??null,next_state:next});
   else{
    const q=Live.client.from('live_games').update({state:next}).eq('id',game).eq('owner_id',user.id);
    result=await (version==null?q.is('state->>version',null):q.eq('state->version',JSON.stringify(version))).select('id');
   }
   if(result.error)throw result.error;
   if(result.data?.length){scheduled=next;return next;}
  }
  throw Error('The roster changed. Reopen the game and try again.');
 });
 el('setup').onsubmit=async event=>{
  event.preventDefault();
  if(el('go').disabled)return;
  el('go').disabled=true;
  try{await Pregame.start(Live.client,user.id,game,assigned,el('mode').value);scorer();}
  catch(error){el('message').textContent=error.message;el('go').disabled=false;}
 };
 load().catch(error=>{el('message').textContent=error.message;});
})();