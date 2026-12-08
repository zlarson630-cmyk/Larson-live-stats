(() => {
 const form=document.getElementById('phoneSignIn');
 const status=document.getElementById('loginStatus');
 const button=form.querySelector('button');
 const auth=window.Live?.client?.auth;
 if(ScorerReturn.game){
  button.textContent='Sign in to score';
  document.getElementById('phoneIntro').textContent='Sign in to continue to the selected game.';
  document.getElementById('phoneSignup').href='start.html'+ScorerReturn.query;
  document.getElementById('phoneReset').href='profile.html'+ScorerReturn.query+'#profileLogin';
 }
 if(!auth){
  button.disabled=true;
  status.textContent='Sign-in is unavailable. Check your connection and reload.';
  return;
 }
 function openGames(){location.replace(ScorerReturn.pregame || 'profile.html?view=games#games');}
 auth.onAuthStateChange((event,session)=>{
  if(session&&(event==='INITIAL_SESSION'||event==='SIGNED_IN'))openGames();
 });
 form.onsubmit=async event=>{
  event.preventDefault();
  if(button.disabled)return;
  button.disabled=true;status.textContent='Signing in…';
  try{
   const {data,error}=await auth.signInWithPassword({email:form.elements.email.value.trim(),password:form.elements.password.value});
   if(error)throw error;
   if(data.session)openGames();
  }catch(error){status.textContent=error.message||'Could not sign in. Try again.';}
  finally{button.disabled=false;}
 };
})();
