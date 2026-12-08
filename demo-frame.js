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
