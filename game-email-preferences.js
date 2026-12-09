(()=>{
 const game=new URLSearchParams(location.search).get('game'),client=window.Live?.client;
 if(!client||!/^[A-Z0-9]{6}$/.test(game||''))return;
 const panel=document.getElementById('email-updates'),form=document.getElementById('statEmailChoices');
 const status=document.getElementById('emailUpdateStatus'),signIn=document.getElementById('emailUpdateLogin');
 let revision=0;
 async function load(session){
  const token=++revision;
  form.hidden=true;signIn.hidden=true;
  try{
   const {data,error}=await client.rpc('game_email_preferences',{game_code:game});
   if(token!==revision||error||!data)return;
   panel.hidden=!data.ready&&!data.selected||data.ended&&!data.selected;
   if(panel.hidden)return;
   if(!session){signIn.hidden=false;return;}
   form.hidden=false;status.textContent='Updates go to '+session.user.email+'.';
   for(const key of ['quarters','halftime','final'])form.elements[key].checked=!!data.selected?.[key];
  }catch{if(token===revision)panel.hidden=true;}
 }
 client.auth.onAuthStateChange((_,session)=>setTimeout(()=>load(session),0));
 signIn.onsubmit=async event=>{
  event.preventDefault();const button=signIn.querySelector('button');button.disabled=true;
  try{
   const link=new URL('view.html',location.href);link.searchParams.set('game',game);link.hash='email-updates';
   const {error}=await client.auth.signInWithOtp({email:signIn.elements.address.value.trim(),options:{emailRedirectTo:link.href}});
   if(error)throw error;
   status.textContent='Check your email for the sign-in link, then choose your updates here.';
  }catch(error){status.textContent=error.message||'Could not request the sign-in link.';}
  finally{button.disabled=false;}
 };
 form.onsubmit=async event=>{
  event.preventDefault();const button=form.querySelector('button');button.disabled=true;
  const preferences=Object.fromEntries(['quarters','halftime','final'].map(k=>[k,form.elements[k].checked]));
  try{
   const {error}=await client.rpc('game_email_preferences',{game_code:game,preferences});if(error)throw error;
   status.textContent=Object.values(preferences).some(Boolean)?'Email preferences saved for this game.':'Unsubscribed from this game.';
  }catch(error){status.textContent=error.message||'Could not save preferences.';}
  finally{button.disabled=false;}
 };
})();
