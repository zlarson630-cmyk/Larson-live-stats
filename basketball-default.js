// Account defaults apply only while choosing how to start a basketball game.
window.BasketballDefault = (() => {
 const key='basketball_scoring_mode';
 const modes=['basic','streamlined','full','fullchart'];
 function preference(user){
  const value=user?.user_metadata?.[key];
  return modes.includes(value)?value:'';
 }
 function modeFor(user,state){
  const saved=state.scoringMode==='full'&&state.shotChartEnabled?'fullchart':state.scoringMode||'streamlined';
  return state.tagTeam?.mode||state.events?.length?saved:preference(user)||saved;
 }
 async function currentUser(fallback){
  try{return (await window.Live.client.auth.getUser()).data?.user||fallback;}
  catch{return fallback;}
 }
 function bind(){
  const form=document.getElementById('scorerDefaults');
  const create=document.getElementById('wfCreateMode');
  if(!form&&!create || window.ScoreTrial || new URLSearchParams(location.search).has('demo'))return;
  const auth=window.Live?.client?.auth;
  if(!auth)return;
  const select=form?form.elements.mode:create;
  const initial=select.value;
  const status=document.getElementById('preferenceStatus');
  let account, generation=0, touched=false;
  select.addEventListener('change',()=>{touched=true;if(status)status.textContent='';});
  auth.onAuthStateChange((_event,session)=>{
   const user=session?.user;
   if(account===user?.id)return;
   const switching=account!==undefined;
   account=user?.id;
   const token=++generation;
   if(switching){touched=false;select.value=initial;}
   if(form){form.elements.save.disabled=!user;if(status)status.textContent='';}
   if(user)setTimeout(async()=>{
    const fresh=await currentUser(user);
    if(token===generation && fresh.id===account && !touched)select.value=preference(fresh)||initial;
   },0);
  });
  if(form)form.onsubmit=async event=>{
   event.preventDefault();
   const token=generation, button=form.elements.save;
   if(!account||button.disabled)return;
   button.disabled=true;
   try{
    const {error}=await auth.updateUser({data:{[key]:select.value||null}});
    if(error)throw error;
    if(token===generation)status.textContent='Basketball default saved.';
   }catch(error){if(token===generation)status.textContent='Could not save. '+error.message;}
   finally{if(token===generation)button.disabled=false;}
  };
 }
 document.addEventListener('DOMContentLoaded',bind);
 return {preference,modeFor,currentUser};
})();
