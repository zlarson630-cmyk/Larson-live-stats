(() => {
 const box=document.getElementById('nextAssignment');
 const detail=new URLSearchParams(location.search).get('match');
 if(detail)document.getElementById('gameTitle').after(box);
 let generation=0;
 async function load(user){
  const token=++generation;
  box.hidden=true;
  box.replaceChildren();
  if(!user)return;
  let query=Live.client.from('live_games').select('id,away:state->>away,home:state->>home,tip:state->>scheduledAt,programs:state->programs,levels:state->levels').eq('state->>sport','basketball').eq('state->>libraryStatus','scheduled');
  if(detail)query=query.eq('id',detail);
  else {
   const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'}).format(new Date());
   if(!user.email)return;
   query=query.eq('scorer_email',user.email.toLowerCase()).gte('state->>scheduledAt',today+'T05:00:00').order('state->>scheduledAt').limit(12);
  }
  const {data,error}=await query;
  if(token!==generation)return;
  if(error){box.hidden=false;box.textContent='Couldn’t load scheduled games. ';const retry=document.createElement('button');retry.textContent='Try again';retry.onclick=()=>load(user);box.append(retry);return;}
  for(const game of data||[]){
   if(!detail && new Date(game.tip).toLocaleDateString('sv-SE',{timeZone:'America/Chicago'}) < new Date().toLocaleDateString('sv-SE',{timeZone:'America/Chicago'}))continue;
   const row=document.createElement('p'),label=document.createElement('strong'),link=document.createElement('a');
   label.textContent=[game.away+' at '+game.home,game.programs?.home,game.levels?.home,game.tip&&new Date(game.tip).toLocaleString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})].filter(Boolean).join(' · ')+' ';
   link.href=Pregame.portal(game.id);link.textContent='Start scoring';
   row.append(label,link);box.append(row);
  }
  box.hidden=!box.childElementCount;
 }
 window.Live?.client?.auth.onAuthStateChange((_event,session)=>setTimeout(()=>load(session?.user),0));
})();