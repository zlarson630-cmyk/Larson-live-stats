// Keep only the fields changed by a pending action. Each tab writes unique keys.
const PendingSaves = (() => {
 function prefix(owner,game){return 'lls-save-v1:'+owner+':'+game+':';}
 function prepare(owner,game,base,next,operation=crypto.randomUUID(),field,priorVersion=0,optimistic=false){
  if(!owner||!game)throw Error('Sign in again before saving.');
  const changes={},removed=[],previous={};
  for(const key of new Set([...Object.keys(base),...Object.keys(next)])){
   if(key==='version'||key==='saveReceipts')continue;
   if(equal(base[key],next[key]))continue;
   if(base[key]!==undefined)previous[key]=structuredClone(base[key]);
   if(next[key]===undefined)removed.push(key);
   else changes[key]=structuredClone(next[key]);
  }
  const record={key:prefix(owner,game)+operation,operation,base:base.version??null,
   parent:base.saveReceipts?.at(-1)??null,version:Math.max(Date.now(),priorVersion+1,Math.floor(Number(base.version)||0)+1),previous,changes,removed,field,...(optimistic?{optimistic:true}:{})};
  try{localStorage.setItem(record.key,JSON.stringify(record));}
  catch{throw Error('Browser recovery storage is full or unavailable. This action was not accepted.');}
  return record;
 }
 function list(owner,game){
  const result=[];
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);
   if(key?.startsWith(prefix(owner,game))){
    const item=JSON.parse(localStorage.getItem(key));
    if(item&&item.key===key)result.push(item);
   }
  }
  return result.sort((a,b)=>a.version-b.version);
 }
 function equal(left,right){
  if(left===right)return true;
  if(!left||!right||typeof left!=='object'||typeof right!=='object'||Array.isArray(left)!==Array.isArray(right))return false;
  const keys=Object.keys(left);
  return keys.length===Object.keys(right).length&&keys.every(key=>Object.hasOwn(right,key)&&equal(left[key],right[key]));
 }
 function matches(record,state){return [...Object.keys(record.changes),...record.removed].every(key=>equal(record.previous[key],state[key]))&&record.base===(state.version??null)&&record.parent===(state.saveReceipts?.at(-1)??null);}
 function apply(record,state){
  const next={...state,...structuredClone(record.changes),version:record.version,saveReceipts:[...(state.saveReceipts||[]),record.operation]};
  for(const key of record.removed)delete next[key];
  return next;
 }
 function clear(record){localStorage.removeItem(record.key);}
 function review(records){
  if(!records.length)return false;
  if(!confirm('Another scorer changed this game. Download the pending changes for comparison with Game Flow?'))return false;
  const href=URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:'application/json'}));
  const link=document.createElement('a');link.href=href;link.download='pending-game-changes.json';link.click();
  setTimeout(()=>URL.revokeObjectURL(href),60000);
  if(!confirm('Once the download is saved, clear these pending changes from this browser and use the cloud score?'))return false;
  records.forEach(clear);return true;
 }
 return {prepare,list,matches,apply,clear,review};
})();
