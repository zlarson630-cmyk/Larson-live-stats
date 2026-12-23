(() => {
 const page=location.pathname.split('/').pop()||'index.html';
 const bar=document.createElement('div');
 bar.id='llsHeader';
 bar.innerHTML='<nav aria-label="Main navigation"><a class="llsMark" href="./" aria-label="Larson Live Stats home"><img src="assets/brand/larson-z-mark.svg" alt=""></a><a href="dashboard.html">Dashboard</a><a href="media.html">Scoreboard</a><a href="calendar.html">Schedule</a><details hidden><summary>My Stuff</summary><div><a href="seasons.html">Seasons</a><a href="profile.html?view=games#games">My Games</a><a href="profile.html?view=teams#teams">My Rosters</a><a href="brands.html">My Schools</a><a href="spotting-board.html">Spotting Boards</a><a href="profile.html">My Profile</a></div></details><a class="navLogin" href="profile.html#profileLogin">Log in</a></nav><a class="exitGame" href="dashboard.html">‹ Exit game view</a>';
 document.body.prepend(bar);
 const phoneScreen=window.matchMedia('(max-width:700px), (max-height:520px) and (pointer:coarse)');
 function loginDestination(){const query=typeof ScorerReturn==='undefined'?'':ScorerReturn.query;bar.querySelector('.navLogin').href=phoneScreen.matches?'phone-login.html'+query:'profile.html'+query+'#profileLogin';}
 loginDestination();
 phoneScreen.addEventListener('change',loginDestination);
 const menu=bar.querySelector('details');
 function auth(session){
  menu.hidden=!session;
  if(!session)menu.open=false;
  bar.querySelector('.navLogin').hidden=!!session;
  const board=document.getElementById('spottingBoardLink');
  if(board){
   const code=new URLSearchParams(location.search).get('game');
   board.hidden=!session||!(/^[A-Z0-9]{6}$/.test(code||''));
   if(!board.hidden)board.href='spotting-board.html?game='+code;
  }
 }
 const client=window.Live?.client;
 if(client)client.auth.onAuthStateChange((_event,session)=>auth(session));
 for(const a of bar.querySelectorAll('nav a:not(.llsMark)')){
  const target=new URL(a.href);
  if((target.pathname.split('/').pop()||'index.html')===page&&target.search===location.search)a.setAttribute('aria-current','page');
 }
 document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false;});
 bar.addEventListener('keydown',e=>{if(e.key==='Escape'&&menu.open){menu.open=false;menu.querySelector('summary').focus();}});
 const active={
  'basketball.html':'#app:not(.hide)','soccer.html':'#game:not(.hide)',
  'wrestling.html':'#scorer:not([hidden])','field-sports.html':'#game:not([hidden])',
  'volleyball.html':'body[data-volleyball-live]'
 }[page];
 const operator=['basketball-operator.html','basketball-tag-team.html','basketball-pa.html'].includes(page);
 function gameNav(){bar.classList.toggle('inGame',operator||!!(active&&document.querySelector(active)));}
 gameNav();
 if(active){
  const root=document.querySelector(active.split(/[:\[]/)[0]);
  if(root)new MutationObserver(gameNav).observe(root,{attributes:true,attributeFilter:['class','hidden','style','data-volleyball-live']});
 }
})();
