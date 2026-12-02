(() => {
 const date=document.querySelector('#from'),list=document.querySelector('#dates');
 const timeZone='America/Chicago';
 date.value=new Intl.DateTimeFormat('en-CA',{timeZone}).format(new Date());
 let generation=0;
 async function load(){
  if(!date.value)return;
  const token=++generation;
  list.textContent='Loading schedule…';
  try{
   const data=[];
   for(let offset=0;;offset+=100){
    const {data:rows,error}=await Live.viewer.from('media_daily_games').select('id,teams,sport,scheduled_at,game_day,game_level').eq('status','upcoming').gte('game_day',date.value).order('scheduled_at').order('id').range(offset,offset+99);
    if(error)throw error;
    if(token!==generation)return;
    data.push(...rows);if(rows.length<100)break;
   }
   if(token!==generation)return;
   list.replaceChildren();
   let previous;
   for(const g of data){
    const start=new Date(g.scheduled_at);
    if(g.game_day!==previous){
     const heading=document.createElement('h2');heading.textContent=start.toLocaleDateString('en-US',{timeZone,weekday:'long',month:'short',day:'numeric'});list.append(heading);previous=g.game_day;
    }
    const link=document.createElement('a');link.href='media.html?date='+g.game_day;
    link.textContent=start.toLocaleTimeString('en-US',{timeZone,hour:'numeric',minute:'2-digit'})+' CT · '+(g.game_level || 'Level TBD')+' · '+g.teams.away.name+' at '+g.teams.home.name+' · '+g.sport;
    const row=document.createElement('p');row.append(link);list.append(row);
   }
   if(!data.length)list.textContent='No upcoming public games from this date.';
  }catch{if(token===generation)list.textContent='Schedule unavailable. Please refresh.';}
 }
 date.addEventListener('change',load);load();
})();
