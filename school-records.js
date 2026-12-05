// Record comparisons are deliberately separate from statistical aggregation.
// A historical benchmark is not a game or a career starting balance.
(function(root){
 const scopes=new Set(['game','season','career']);
 const metrics=new Set(['pts','reb','ast','tm','stl','blk','games','ppg']);
 const nonempty=s=>typeof s==='string'&&s.trim().length>0;
 const validValue=(metric,v)=>Number.isFinite(v)&&v>=0&&(metric==='ppg'||Number.isSafeInteger(v));
 function validate(record){
  if(!record||!scopes.has(record.scope)||!metrics.has(record.metric)||
    (record.metric==='ppg'&&record.scope!=='season')||
    (record.metric==='games'&&record.scope==='game')||
    !nonempty(record.school)||!nonempty(record.program)||!nonempty(record.level)||
    !nonempty(record.holder)||!nonempty(record.period)||!nonempty(record.source)||
    !validValue(record.metric,record.value))throw Error('Invalid record benchmark.');
  return record;
 }
 function compare(record,candidate){
  validate(record);
  if(!candidate||!['school','program','level','scope','metric'].every(k=>candidate[k]===record[k]))
    throw Error('Candidate does not match record category.');
  if(record.verified!==true||candidate.complete!==true||candidate.verified!==true||
    !validValue(record.metric,candidate.value))return {status:'unverified'};
  const difference=record.value-candidate.value;
  const status=difference>0?'approaching':difference===0?'tied':'surpassed';
  return {status,value:candidate.value,record:record.value,
   toTie:Math.max(0,difference),
   toBreak:record.metric==='ppg'?null:Math.max(0,difference+1)};
 }
 const api={validate,compare};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.SchoolRecords=api;
})(typeof window==='object'?window:globalThis);
