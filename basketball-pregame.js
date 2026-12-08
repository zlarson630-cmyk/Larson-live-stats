(() => {
 const el=id=>document.getElementById(id);
 const game=new URLSearchParams(location.search).get('game');
 let user, assigned;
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
  el('message').textContent='Scheduled';
  el('setup').hidden=false;
 }
 el('setup').onsubmit=async event=>{
  event.preventDefault();
  if(el('go').disabled)return;
  el('go').disabled=true;
  try{await Pregame.start(Live.client,user.id,game,assigned,el('mode').value);scorer();}
  catch(error){el('message').textContent=error.message;el('go').disabled=false;}
 };
 load().catch(error=>{el('message').textContent=error.message;});
})();