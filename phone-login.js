(() => {
 const form=document.getElementById('phoneSignIn');
 const status=document.getElementById('loginStatus');
 const button=form.querySelector('button');
 const auth=window.Live?.client?.auth;
 if(!auth){
  button.disabled=true;
  status.textContent='Sign-in is unavailable. Check your connection and reload.';
  return;
 }
 function openGames(){location.replace('profile.html?view=games#games');}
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
