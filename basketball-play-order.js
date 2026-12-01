// The play log is newest first. Keep the original event objects and their clock stamps.
function basketballMoveRecentPlay(game, ids, from, to) {
 const current=game.events.slice(0,5);
 if(current.length!==ids.length||current.some((play,i)=>play.id!==ids[i])){
  throw Error('Last Five Plays changed. Check the new order and try again.');
 }
 if(from===to||!current[from]||!current[to])return;
 const [play]=game.events.splice(from,1);
 game.events.splice(to,0,play);
}

(()=>{
 const list=el('wfMiniPlays');
 let drag=null;
 const rows=()=>Array.from(list.children);
 const ids=()=>rows().map(row=>row.dataset.playId);
 const editable=()=>state&&canWrite()&&!gameLocked(state)&&!wfBusy&&!wfDraft&&!wfChipEdit;
 const handle=target=>target.closest?.('.wf-move-play');

 function focusGrip(playId){
  rows().find(row=>row.dataset.playId===playId)?.querySelector('.wf-move-play')?.focus({preventScroll:true});
 }
 function pick(playId){
  if(!editable())return;
  const order=ids(),to=order.indexOf(playId),picked=wfPickedOrder;
  if(to<0)return;
  wfPickedOrder=null;
  if(picked&&picked.play!==playId){
   save(picked.ids,picked.ids.indexOf(picked.play),picked.ids.indexOf(playId),picked.game);
   return;
  }
  if(!picked)wfPickedOrder={game:id,ids:order,play:playId};
  wfRenderMiniFlow();
  focusGrip(playId);
 }
 async function save(order,from,to,game){
  if(game!==id||!editable()||from===to||to<0||to>=order.length)return;
  wfPickedOrder=null;
  let message='';
  const saved=await wfSave(s=>{
   try{basketballMoveRecentPlay(s,order,from,to);}
   catch(error){message=error.message;throw error;}
  });
  if(id!==game)return;
  scorerToast(saved?'Play moved to position '+(to+1)+' of '+order.length+'.':message||'Play order could not be saved.',!saved);
  focusGrip(order[from]);
 }

 function clear(){
  if(!drag)return;
  const pointer=drag.pointer;
  drag=null;
  if(list.hasPointerCapture(pointer))list.releasePointerCapture(pointer);
  rows().forEach(row=>row.classList.remove('wf-moving','wf-drop-above','wf-drop-below'));
 }
 function targetIndex(event){
  const row=document.elementFromPoint(event.clientX,event.clientY)?.closest('#wfMiniPlays > li');
  return row?drag.order.indexOf(row.dataset.playId):-1;
 }
 list.addEventListener('pointerdown',event=>{
  const grip=handle(event.target);
  if(!grip||!event.isPrimary||event.button!==0||drag||!editable())return;
  const order=ids(),from=order.indexOf(grip.closest('li').dataset.playId);
  if(from<0)return;
  event.preventDefault();
  grip.focus({preventScroll:true});
  drag={game:id,pointer:event.pointerId,order,from,x:event.clientX,y:event.clientY,started:false};
  list.setPointerCapture(event.pointerId);
 });
 list.addEventListener('pointermove',event=>{
  if(!drag||event.pointerId!==drag.pointer)return;
  if(!drag.started&&Math.hypot(event.clientX-drag.x,event.clientY-drag.y)<4)return;
  drag.started=true;
  const index=targetIndex(event);
  for(const row of rows()){
   const pos=drag.order.indexOf(row.dataset.playId);
   row.classList.toggle('wf-moving',pos===drag.from);
   row.classList.toggle('wf-drop-above',pos===index&&index>=0&&index<drag.from);
   row.classList.toggle('wf-drop-below',pos===index&&index>drag.from);
  }
 });
 list.addEventListener('pointerup',event=>{
  if(!drag||event.pointerId!==drag.pointer)return;
  const {game,order,from,started}=drag,to=targetIndex(event);
  clear();
  if(started&&to>=0)save(order,from,to,game);
  else if(!started&&game===id&&to===from)pick(order[from]);
 });
 for(const type of ['pointercancel','lostpointercapture']){
  list.addEventListener(type,event=>{if(drag?.pointer===event.pointerId)clear();});
 }
 list.addEventListener('click',event=>{
  const grip=handle(event.target);
  if(grip&&event.detail===0&&!event.pointerType)pick(grip.closest('li').dataset.playId);
 });
 list.addEventListener('keydown',event=>{
  const grip=handle(event.target);
  if(!grip)return;
  if(event.key==='Escape'&&(drag||wfPickedOrder)){
   event.preventDefault();event.stopPropagation();clear();wfPickedOrder=null;
   const playId=grip.closest('li').dataset.playId;
   wfRenderMiniFlow();focusGrip(playId);return;
  }
  if(!['ArrowUp','ArrowDown',' ','Enter'].includes(event.key))return;
  event.stopPropagation();
  if(!event.key.startsWith('Arrow'))return;
  event.preventDefault();
  if(!editable()||event.repeat)return;
  const order=ids(),from=order.indexOf(grip.closest('li').dataset.playId);
  if(from>=0)save(order,from,from+(event.key==='ArrowUp'?-1:1),id);
 });
})();
