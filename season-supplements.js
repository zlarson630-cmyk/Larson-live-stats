// Pure helpers for owner-only season supplements. Live values always win.
(function(root){
 const fields=['pts','pf','fgm','fga','tm','ftm','reb','ast','stl','blk','to'];
 const valid=v=>Number.isInteger(v)&&v>=0&&v<=999;
 const normalize=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase();
 const matchup=g=>g.game_day+'|'+normalize(g.opponent);
 function merge(live,supplement=[]){
  const counts=new Map();
  for(const p of live)counts.set(String(p.number),(counts.get(String(p.number))||0)+1);
  return live.map(p=>{
   const stats={...p.stats},number=String(p.number);
   const matches=supplement.filter(s=>String(s.number)===number);
   if(/^\d{1,2}$/.test(number)&&counts.get(number)===1&&matches.length===1){
    for(const k of fields)if(!Number.isFinite(stats[k])&&valid(matches[0].stats?.[k]))stats[k]=matches[0].stats[k];
   }
   return {...p,stats};
  });
 }
 function entries(finals,manual){
  const keys=new Set(finals.map(matchup));
  const seen=new Set();
  return [...finals.filter(g=>{if(seen.has(g.id))return false;seen.add(g.id);return true;}),
   ...manual.filter(g=>!g.live_game_id&&!keys.has(matchup(g)))];
 }
 const api={merge,entries,valid,fields};
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.SeasonSupplements=api;
})(typeof window==='object'?window:globalThis);
