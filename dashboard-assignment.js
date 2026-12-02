(() => {
 const box=document.getElementById('nextAssignment');
 let owner;
 async function load(user){
  if(owner===user?.id)return;
  owner=user?.id;box.hidden=true;box.replaceChildren();
  if(!user?.email)return;
  const {data,error}=await Live.client.from('live_games').select('id,state->>away,state->>home,state->>scheduledAt')
   .eq('scorer_email',user.email.toLowerCase()).eq('state->>libraryStatus','scheduled').order('state->>scheduledAt').limit(1);
  if(error||owner!==user.id||!data?.length)return;
  const g=data[0],label=document.createElement('strong'),button=document.createElement('button'),status=document.createElement('span');
  label.textContent='Assigned game · '+g.away+' at '+g.home+' ';
  button.textContent='Start scoring';button.onclick=async()=>{
   button.disabled=true;
   try{await Pregame.start(Live.client,user.id,g.id,true);if(owner===user.id)location.assign('basketball.html?game='+encodeURIComponent(g.id));}
   catch(error){status.textContent=error.message;button.disabled=false;}
  };
  box.append(label,button,status);box.hidden=false;
 }
 window.Live?.client?.auth.onAuthStateChange((_event,session)=>setTimeout(()=>load(session?.user),0));
})();
