function basketballPaPlayers(game,side,totals){
 const players=new Map();
 for(const player of game.rosters?.[side]||[]){
  const number=basketballJerseyLabel(player.number);
  if(/^\d{1,2}$/.test(number))players.set(number,{...player,number,pts:0,pf:0});
 }
 for(const [jersey,line] of Object.entries(totals[side])){
  const number=basketballJerseyLabel(jersey);
  if(!/^\d{1,2}$/.test(number)||(!line.pts&&!line.pf))continue;
  const player=players.get(number)||{number,pts:0,pf:0};
  player.pts+=line.pts;
  player.pf+=line.pf;
  players.set(number,player);
 }
 return [...players.values()].sort((a,b)=>Number(a.number)-Number(b.number)||a.number.length-b.number.length);
}

(()=>{
 const el=id=>document.getElementById(id);
 const params=new URLSearchParams(location.search),gameCode=params.get('game'),demo=gameCode?null:params.get('demo');
 let lastSheet='';
 function element(tag,text,className){
  const node=document.createElement(tag);
  if(text!=null)node.textContent=text;
  if(className)node.className=className;
  return node;
 }
 function renderTeam(game,side,totals,tracked){
  const name=game.teamBrands?.[side]?.displayName||game[side]||(side==='away'?'Visitor':'Home');
  const card=element('section',null,'pa-team'),heading=element('div',null,'pa-heading');
  const accent=game.teamBrands?.[side]?.scheme?.accent||game.colors?.[side];
  if(/^#[0-9a-f]{6}$/i.test(accent))heading.style.setProperty('--pa-accent',accent);
  const title=element('div');
  title.append(element('small',side==='away'?'Visitor':'Home'),element('h2',name));
  const score=element('span',game.scores?.[side]??0,'pa-score');
  score.setAttribute('aria-label',name+' team score '+score.textContent);
  heading.append(title,score);card.append(heading);
  const table=element('table'),header=table.createTHead().insertRow();
  table.setAttribute('aria-label',name+' roster');
  for(const label of ['#','Player','PTS','PF']){
   const th=element('th',label);th.scope='col';header.append(th);
  }
  const body=table.createTBody();
  for(const player of basketballPaPlayers(game,side,totals)){
   const row=body.insertRow(),number=element('th',player.number,'pa-jersey');number.scope='row';
   const identity=element('td'),name=element('strong',player.name||'Name unavailable','pa-player');
   identity.append(name);
   if(player.pronunciation)identity.append(element('span',player.pronunciation,'pa-guide'));
   row.append(number,identity,element('td',tracked?player.pts:'—','pa-stat'),element('td',tracked?player.pf:'—','pa-stat'));
  }
  if(!body.rows.length){const cell=body.insertRow().insertCell();cell.colSpan=4;cell.textContent='No players entered';}
  const staff=element('div',null,'pa-staff');
  staff.append(element('h3','Coaches'),element('p',game.coaches?.[side]||'Not entered'));
  card.append(table,staff);return card;
 }
 function draw(game){
  const signature=JSON.stringify(game);
  if(signature!==lastSheet){
   const {totals}=basketballBoxScore(game),tracked=game.scoringMode!=='basic'||game.phoneBookStats;
   el('paTeams').replaceChildren(...['away','home'].map(side=>renderTeam(game,side,totals,tracked)));
   el('paOfficials').textContent=game.officials||'Not entered';
   const coverage=!tracked?'Basic scoring tracks team totals only.':game.statCoveragePartial?'Player totals cover the plays tracked individually.':'';
   el('paCoverage').hidden=!coverage;el('paCoverage').textContent=coverage;
   lastSheet=signature;
  }
  el('paSheet').hidden=false;
  el('paStatus').textContent=(game.finished||game.libraryStatus==='completed')?'Final':demo?'Practice game':'Live updates';
 }
 function clear(message){
  lastSheet='';
  el('paTeams').replaceChildren();el('paOfficials').textContent='';
  el('paSheet').hidden=true;el('paStatus').textContent=message;
 }
 if(demo){
  el('paSource').textContent='Data source · Practice scorebook';
  const storageKey='lls-basketball-demo-'+demo+'-game';
  function refreshPractice(){
   let game;
   try{game=demo==='sample'?createBasketballDemo():JSON.parse(localStorage.getItem(storageKey));}catch{}
   if(game?.demo)draw(game);
   else clear('Open Public Address from the practice scorer.');
  }
  window.addEventListener('storage',event=>{if(event.key===storageKey||event.key===null)refreshPractice();});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshPractice();});
  refreshPractice();return;
 }
 if(!/^[A-Z0-9]{6}$/.test(gameCode||'')){clear('Open Public Address from a basketball game.');return;}
 el('paSource').textContent='Data source · Game '+gameCode;
 let stopWatch,epoch=0,account;
 function watchAccount(user){
  if(account===user)return;
  account=user;const request=++epoch;
  stopWatch?.();clear(user?'Connecting…':'Open this game in the browser signed in as its scorer.');
  if(!user)return;
  let updatedAt=null,loading=false;
  // The existing scoreboard notification fires on every game write, including roster edits.
  // Fetch private state only when that revision changes. The existing owner policy checks each read.
  stopWatch=Live.watch(gameCode,async board=>{
   if(request!==epoch)return;
   if(!board){updatedAt=null;clear('Game unavailable.');return;}
   if(loading||(updatedAt&&updatedAt===board.updated_at)){
    if(!loading&&!el('paSheet').hidden)el('paStatus').textContent=lastStatus;
    return;
   }
   loading=true;
   try{
    const row=await Live.read(Live.client,'live_games',gameCode);
    if(request!==epoch)return;
    const game=row?.state;
    if(row?.owner_id!==user||!game||(game.sport&&game.sport!=='basketball')||game.libraryStatus==='trash'){
     clear('This game is unavailable to the signed-in account.');return;
    }
    draw(game);lastStatus=el('paStatus').textContent;updatedAt=board.updated_at;
   }catch{if(request===epoch)disconnected();}
   finally{loading=false;}
  },message=>{if(request===epoch&&/Disconnected|Reconnecting/i.test(message))disconnected();});
 }
 let lastStatus='';
 function disconnected(){el('paStatus').textContent=lastSheet?'Connection lost · showing last update':'Connection unavailable · retrying…';}
 if(!Live.client){disconnected();return;}
 Live.client.auth.onAuthStateChange((_event,session)=>watchAccount(session?.user?.id||null));
})();
