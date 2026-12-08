// Public scoring trials run in an opaque-origin frame with disposable storage.
(() => {
 const q = new URLSearchParams(location.search);
 if (!['1','late'].includes(q.get('demo')) || q.has('practice') || q.has('game') || q.has('local') || q.has('view')) return;
 const page = location.pathname.split('/').pop().split('.')[0];
 const sport = page === 'field-sports' ? q.get('sport') || 'football' : page;
 if (!q.has('trial') || self === top) {
  location.replace('demo.html?sport='+encodeURIComponent(sport));
  return;
 }
 function memoryStorage() {
  const entries = new Map();
  return {get length(){return entries.size},key:i=>Array.from(entries.keys())[i]??null,
   getItem:k=>entries.get(String(k))??null,setItem:(k,v)=>entries.set(String(k),String(v)),
   removeItem:k=>entries.delete(String(k)),clear:()=>entries.clear()};
 }
 for (const key of ['localStorage','sessionStorage']) Object.defineProperty(window,key,{value:memoryStorage()});
 const policy = document.createElement('meta');
 policy.httpEquiv='Content-Security-Policy'; policy.content="connect-src 'none'; form-action 'none'";
 document.head.append(policy);
 window.ScoreTrial = {complete:()=>parent.postMessage('trial-complete','*')};
 document.documentElement.dataset.trialSport=sport;
 document.addEventListener('DOMContentLoaded',()=>{
  const css=document.createElement('link');
  css.rel='stylesheet';css.href='demo-scorer.css';
  document.head.append(css);
  const byId=id=>document.getElementById(id);
  const root=document.documentElement;
  for(const [side,school] of Object.entries(DemoSchools)){
   root.style.setProperty('--'+side+'-primary',school.jersey);
   root.style.setProperty('--'+side+'-accent',school.accent);
   root.style.setProperty('--'+side+'-ink',school.ink);
  }
  // Keep existing scoring, undo and tab handlers attached as controls move.
  const reports=document.querySelector('.sport-game-actions')||byId('topActions');
  if(reports && byId('sport-stats'))byId('sport-stats').append(reports);
  if(sport==='volleyball'){
   const board=byId('scoreboard');
   board.after(document.querySelector('#sport-score .controls'));
   byId('sport-stats').prepend(byId('setHistory'));
  }else if(sport==='soccer'){
   const board=byId('soccerTeams').parentElement;
   const settings=document.createElement('details');
   const summary=document.createElement('summary');summary.textContent='Match settings';
   settings.append(summary);
   for(const item of [...board.children])if(item!==byId('soccerTeams'))settings.append(item);
   byId('sport-score').append(settings);
   const plays=byId('eventButtons');
   plays.parentElement.append(byId('lineupSettings'),byId('trackingSettings'));
  }else if(sport==='wrestling'){
   byId('scorer').prepend(byId('boutPanel'));
  }else if(sport==='baseball'||sport==='softball'){
   byId('diamondEntry').prepend(byId('pitchButtons'));
  }else if(sport==='football'){
   byId('footballEntry').after(byId('endDemoDrive'));
  }else if(sport==='basketball'){
   byId('score').after(byId('basketballRunningScore'));
  }
 });
 const css=document.createElement('style');
 css.textContent='#llsHeader,.brandHome,#sportDemoBanner,#basketballDemoBanner,#broadcastLink,#overlayLink,#basketballGraphicControls{display:none!important}';
 document.head.append(css);
 document.addEventListener('click',event=>{
  const a=event.target.closest('a[href]');
  if (!a || a.getAttribute('href').startsWith('#')) return;
  event.preventDefault();event.stopImmediatePropagation();
  parent.postMessage('trial-exit','*');
 },true);
})();
