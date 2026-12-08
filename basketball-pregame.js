(() => {
 const el=id=>document.getElementById(id);
 const game=new URLSearchParams(location.search).get('game');
 let user, assigned;
 const scorer=()=>location.replace('basketball.html?game='+encodeURIComponent(game));
 async function load(){
  if(!/^[A-Z0-9]{6}$/.test(game||''))throw Error('Invalid game code.');
  const {data,error}=await Live.client.auth.getUser();
  if(error||!data.user)throw Error('Sign in to Larson Live Stats and reopen this game.');
  user=data.user;
  const row=await Live.read(Live.client,'live_games',game);
  if(!row)throw Error('This account does not have scorer access to this game.');
  const s=row.state;
  if((s.sport||'basketball')!=='basketball'||s.finished||['completed','trash'].includes(s.libraryStatus))throw Error('This game is unavailable for scoring.');
  if(s.libraryStatus!=='scheduled'){scorer();return;}
  assigned=row.owner_id!==user.id;
  el('match').textContent=s.away+' at '+s.home;
  el('tip').textContent=[s.programs?.home,s.levels?.home,s.scheduledAt&&new Date(s.scheduledAt).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}),s.venue].filter(Boolean).join(' · ');
  el('mode').value=s.scoringMode==='full'&&s.shotChartEnabled?'fullchart':s.scoringMode||'streamlined';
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