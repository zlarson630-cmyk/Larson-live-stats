// A verified baseline covers all games through its inclusive cutoff.
// Later game totals are added, never games already covered by the baseline.
(function(root){
 const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const count=v=>Number.isSafeInteger(v)&&v>=0;
 function milestone(baseline,games,target=1000){
  if(!day(baseline?.through)||!count(baseline?.points)||!count(target)||target===0)throw Error('Verified points and cutoff date required.');
  const seen=new Set();let added=0,recordedGames=0,missingGames=0;
  for(const g of games){
   if(!g.id||!day(g.game_day))throw Error('Game identity and date required.');
   if(g.game_day<=baseline.through)continue;
   if(seen.has(g.id))throw Error('Duplicate game identity.');
   seen.add(g.id);
   if(g.points==null){missingGames++;continue;}
   if(!count(g.points))throw Error('Invalid points.');
   added+=g.points;recordedGames++;
  }
  const total=baseline.points+added;
  if(!Number.isSafeInteger(total))throw Error('Invalid career total.');
  return {total,added,remaining:Math.max(0,target-total),recordedGames,missingGames,reached:total>=target};
 }
 const api={milestone};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.SeasonMilestones=api;
})(typeof window==='object'?window:globalThis);
