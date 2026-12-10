let cloudMode=false,owner=false,ownerId=null,stopWatch=null,sessionEpoch=0,writeQueue=Promise.resolve(),pendingWrites=0;
const localHome=goHome,baseRender=render;
let basketballFinalReportSnapshot=null;
function basketballPdfGame(){
 if(canWrite())return state&&state.libraryStatus!=='trash'?state:null;
 return basketballFinalReportSnapshot?.game===id&&ownerId&&basketballFinalReportSnapshot.viewer===ownerId?basketballFinalReportSnapshot.state:null;
}
let basketballFastWaiting=false,retryBasketballSave=null,basketballProjection=null,basketballVisibleProjection=null,basketballConflict=false;
// Default for desktop scoring keys; preserve a per-link confirmed-save fallback.
const basketballFastKeys=new URLSearchParams(location.search).get('fastScore')!=='0';
function basketballOptimisticPending(confirmed){return basketballVisibleProjection&&(basketballVisibleProjection.version??0)>(confirmed.version??0);}
function showBasketballAcknowledgment(confirmed){
 // A school-wide scorer can lose scorer access after Final. Only retain the
 // server-confirmed snapshot, for this game and authenticated tab session.
 if(confirmed.libraryStatus==='completed'&&ownerId)basketballFinalReportSnapshot={game:id,viewer:ownerId,state:structuredClone(confirmed)};
 const ahead=basketballOptimisticPending(confirmed);
 state=ahead?basketballVisibleProjection:confirmed;
 // Don't rebuild the entry UI (including focus) for an older background receipt.
 if(!ahead){basketballVisibleProjection=null;render();}
}
function waitForBasketballFastRetry(message){
 basketballFastWaiting=true;
 setBasketballSaveStatus(message+' · plays on this device');
 return new Promise(resolve=>setTimeout(resolve,850)).finally(()=>{basketballFastWaiting=false;});
}
function basketballRetainPending(current,message){
 basketballConflict=true;
 if(current)state=current;
 el('basketballReviewChanges').hidden=false;
 setBasketballSaveStatus('Pending plays need review');
 syncStatus(message);
 render();
}
window.addEventListener('beforeunload',event=>{
 if(!pendingWrites&&!basketballConflict)return;
 event.preventDefault();event.returnValue='';
});
function reviewBasketballChanges(){
 if(!owner||!basketballConflict||pendingWrites)return;
 if(PendingSaves.review(PendingSaves.list(ownerId,id)))location.reload();
}
function setBasketballSaveStatus(message){
 const node=el('basketballSaveStatus');
 node.textContent=message;
 node.hidden=!message;
}
function waitForBasketballSaveRetry(message='Couldn’t confirm save'){
 setBasketballSaveStatus(message);
 el('basketballSaveRecoveryTitle').textContent=message;
 const dialog=el('basketballSaveRecovery');
 return new Promise(resolve=>{
  retryBasketballSave=resolve;
  dialog.showModal();
 }).finally(()=>{
  retryBasketballSave=null;
  dialog.close();
 });
}
function retryBasketballSaveNow(){retryBasketballSave?.();}
async function readBasketballSaveState(game){
 let timer;
 try{
  const timeout=new Promise((_,reject)=>{
   timer=setTimeout(()=>reject(Error('Could not reach the game server')),8000);
  });
  return await Promise.race([Live.read(Live.client,'live_games',game),timeout]);
 }finally{clearTimeout(timer);}
}
function syncStatus(message){const node=el('sync');if(!node)return;const text=String(message||'');const routine=/^(Connecting…|Signed in|Signed out|View publicly|Scorer · saved|Scorer · Live|Read only · Live)/.test(text);const alert=!routine&&!!text&&!/^(Scorer · |Read only · )?(Live · |Reconnecting)/.test(text);node.textContent=alert?text:'';node.classList.toggle('hide',!alert);if(alert&&id&&typeof scorerToast==='function')scorerToast(text,true);}
function canWrite(){return cloudMode&&owner;}
function gameLocked(game){return game?.libraryStatus==='scheduled'||game?.libraryStatus==='completed'||game?.libraryStatus==='trash';}
function tickBasketballClock(){
 if(!state?.running)return;
 const value=stamp(state), broadcast=el('bc-clock');
 el('clock').textContent=value;
 if(broadcast)broadcast.textContent=value;
}
function openReturnToSchedule(){
 if(!canWrite()||state?.demo||gameLocked(state))return;
 const needsTip=!state.scheduledAt;
 el('returnTipLabel').hidden=!needsTip;
 el('returnTip').disabled=!needsTip;
 el('returnTip').required=needsTip;
 el('returnTip').value='';
 el('returnStatus').textContent='';
 el('returnScheduleDialog').showModal();
}
function submitReturnToSchedule(event){
 event.preventDefault();
 returnGameToSchedule();
 return false;
}
async function returnGameToSchedule(){
 const button=el('confirmReturnSchedule');
 if(button.disabled||!canWrite()||state?.demo||gameLocked(state))return;
 if(pendingWrites||basketballConflict){el('returnStatus').textContent='Finish pending saves first.';return;}
 const game=id,epoch=sessionEpoch;
 button.disabled=true;
 try{
  const tip=state.scheduledAt?null:new Date(el('returnTip').value).toISOString();
  const {error}=await Live.client.rpc('return_basketball_to_schedule',{game_code:game,seen_version:state.version??null,tip_time:tip});
  if(error)throw error;
  if(id===game&&epoch===sessionEpoch)location.assign(Pregame.list);
 }catch(error){el('returnStatus').textContent=error.message;}
 finally{button.disabled=false;}
}
function updateAccess(){
  el('returnToSchedule').hidden=!canWrite()||!!state?.demo||gameLocked(state);
  document.querySelectorAll('#score button,#events button,#clockButton,#bcClockButton,.gameTools button').forEach(b=>b.disabled=!canWrite()||gameLocked(state));
  if(!canWrite()||gameLocked(state))closePicker();
}
render=function(){baseRender();updateAccess();if(cloudMode)el('overlay').href='overlay.html?game='+id;else el('overlay').href='overlay.html?game='+id+'&local=1';};
function stopCloud(){basketballFinalReportSnapshot=null;el('basketballReviewChanges').hidden=true;basketballConflict=false;basketballProjection=null;basketballVisibleProjection=null;setBasketballSaveStatus('');sessionEpoch++;stopWatch?.();stopWatch=null;cloudMode=false;owner=false;ownerId=null;}
async function signIn(){
 try{if(!Live.client)throw Error('Cloud library unavailable');const {error}=await Live.client.auth.signInWithPassword({email:el('email').value.trim(),password:el('password').value});el('password').value='';if(error)throw error;syncStatus('Signed in');if(id&&cloudMode)await joinGame(id);}
 catch(e){syncStatus(e.message);}
}
async function signOut(){if(!Live.client)return;if(pendingWrites){alert('Wait for the current save to finish.');return;}await Live.client.auth.signOut();basketballFinalReportSnapshot=null;owner=false;closePicker();if(cloudMode&&id)await joinGame(id);syncStatus('Signed out · public viewing');}
joinGame=async function(code){
 if(pendingWrites){alert('Wait for the current save to finish.');return;}
 const next=String(code||'').trim().toUpperCase();
 if(!/^[A-Z0-9]{6}$/.test(next)){syncStatus('Enter a six-character game ID');return;}
 stopCloud();
 cloudMode=true; const epoch=sessionEpoch;syncStatus('Connecting…');
 try{
  let privateRow=null,scorerId=null;
  if(Live.client){const {data,error}=await Live.client.auth.getSession();if(error)throw error;if(data.session){scorerId=data.session.user.id;privateRow=await Live.read(Live.client,'live_games',next);}}
  if(epoch!==sessionEpoch)return;
  if(privateRow?.state.libraryStatus==='scheduled'){location.assign(Pregame.portal(next));return;}
  const row=await Live.read(Live.client,'live_scoreboards',next);
  if(epoch!==sessionEpoch)return;
  if(!row)throw Error('Game not found in your cloud account.');
  if(channel){channel.close();channel=null;}if(clockTimer)clearInterval(clockTimer);
  id=next;owner=!!privateRow;ownerId=privateRow?scorerId:null;state=privateRow?.state||Live.publicState(row);
  history.replaceState({},'',location.pathname+'?game='+id+(basketballFastKeys?'':'&fastScore=0'));
  el('lobby').classList.add('hide');el('app').classList.remove('hide');render();
  if(owner){
   for(const record of PendingSaves.list(ownerId,id))write(null,record.field,record);
  }
  clockTimer=setInterval(tickBasketballClock,250);
  stopWatch=Live.watch(id,async publicRow=>{
   if(epoch!==sessionEpoch||!publicRow||pendingWrites)return;
   if(owner){
    const before=state;
    try{
     const fresh=await Live.read(Live.client,'live_games',next);
     if(epoch!==sessionEpoch||pendingWrites||!owner||state!==before)return;
     if(fresh){
      if(fresh.state.version!=null&&fresh.state.version===state?.version)return;
      state=fresh.state;
      if(state.libraryStatus!=='completed')basketballFinalReportSnapshot=null;
      if(state.libraryStatus==='scheduled'){location.assign(Pregame.portal(next));return;}
     }else{owner=false;state=Live.publicState(publicRow);}
     render();
    }catch(e){if(epoch===sessionEpoch)syncStatus('Scorer refresh failed · retrying');}
   }
   else{state=Live.publicState(publicRow);render();}
  },message=>{if(epoch===sessionEpoch)syncStatus((owner?'Scorer · ':'Read only · ')+message);});
 }catch(e){if(epoch===sessionEpoch){owner=false;syncStatus(e.message);updateAccess();}}
};
goHome=function(event){if(pendingWrites){event?.preventDefault();alert('Wait for the current save to finish.');return false;}stopCloud();return localHome(event);};
reload=function(){};
write=function(fn,gameTextField,recovered,{optimistic=false}={}){
 if(!cloudMode){syncStatus('Open a cloud game before scoring.');return Promise.resolve(false);}
 if(!owner){syncStatus('Read only · sign in as the game owner to score');return Promise.resolve(false);}
 if(basketballConflict||retryBasketballSave||el('basketballSaveRecovery').open)return Promise.resolve(false);
 if(!recovered&&basketballWriteLocked(state,gameTextField)){syncStatus('Game is final or trashed · move it to Active to edit');return Promise.resolve(false);}
 const game=id,epoch=sessionEpoch,operation=recovered?.operation||crypto.randomUUID();
 let record=recovered;
 const background=basketballFastKeys&&(optimistic||!!recovered?.optimistic||!!basketballVisibleProjection);
 const retry=background?waitForBasketballFastRetry:waitForBasketballSaveRetry;
 function prepare(base){
  const draft=structuredClone(base);
  fn(draft);
  return PendingSaves.prepare(ownerId,game,base,draft,operation,gameTextField,record?.version,optimistic);
 }
 try{
  if(!record){
   const base=basketballProjection||state;
   record=prepare(base);
   basketballProjection=PendingSaves.apply(record,base);
  }
 }catch(error){syncStatus('Not saved: '+error.message);return Promise.resolve(false);}

 pendingWrites++;
 if(!basketballFastWaiting)setBasketballSaveStatus('Saving…');
 if(basketballFastKeys&&(optimistic||recovered?.optimistic)){
  // PendingSaves has journaled this operation before any local confirmation.
  if(recovered&&PendingSaves.matches(record,basketballProjection||state))
   basketballProjection=PendingSaves.apply(record,basketballProjection||state);
  if(basketballProjection){basketballVisibleProjection=state=basketballProjection;render();}
 }
 const task=writeQueue.then(async()=>{
  let uncertain=false;
  let conflicts=0;
  while(epoch===sessionEpoch&&owner&&!basketballConflict){
   try{
    let row;
    try{row=await readBasketballSaveState(game);}
    catch(error){
     if(epoch!==sessionEpoch||!owner)return false;
     await retry(uncertain?'Couldn’t confirm save':'Connection lost · save pending');
     if(epoch===sessionEpoch&&owner)setBasketballSaveStatus('Checking save…');
     continue;
    }
    if(!row)throw Error('Scorer access expired. Sign in again.');
    if(epoch!==sessionEpoch||!owner)return false;
    const current=row.state;
    const receipts=current.saveReceipts||[];
    if(receipts.includes(operation)){
     PendingSaves.clear(record);showBasketballAcknowledgment(current);
     setBasketballSaveStatus(pendingWrites>1?'Saving…':'Saved');
     return true;
    }
    if(basketballWriteLocked(current,gameTextField)){
     state=current;render();
     throw Error('Game is final or trashed · move it to Active to edit');
    }
    const previousVersion=current.version;
    if(!PendingSaves.matches(record,current)){
     if(uncertain||recovered||optimistic||background){
      basketballConflict=true;state=current;render();
      el('basketballReviewChanges').hidden=false;
      syncStatus('The game changed. Review pending changes before scoring.');
      setBasketballSaveStatus('Pending changes need review');
      return false;
     }
     record=prepare(current);
    }
    const next=PendingSaves.apply(record,current);
    let result;
    try{
     if(row.owner_id&&row.owner_id!==ownerId){
      const request=Live.client.rpc('save_assigned_basketball',{game_code:game,previous_version:previousVersion??null,next_state:next});
      result=await request.abortSignal(AbortSignal.timeout(8000));
     }else{
      const update=Live.client.from('live_games').update({state:next}).eq('id',game);
      const guarded=previousVersion==null?update.is('state->>version',null):update.eq('state->version',JSON.stringify(previousVersion));
      if(typeof guarded.abortSignal==='function')guarded.abortSignal(AbortSignal.timeout(8000));
      result=await guarded.select('state');
     }
    }catch(error){result={error};}
    if(epoch!==sessionEpoch||!owner)return false;
    if(result.error){
     if(result.status>=400&&result.status<500&&result.status!==408)throw Error(result.error.message);
     if(!uncertain){uncertain=true;continue;}
     await retry('Couldn’t confirm save');
     if(epoch===sessionEpoch&&owner)setBasketballSaveStatus('Checking save…');
     continue;
    }
    if(result.data?.length){
     PendingSaves.clear(record);showBasketballAcknowledgment(result.data[0].state);
     setBasketballSaveStatus(pendingWrites>1?'Saving…':'Saved');
     return true;
    }
    if(++conflicts>=5)throw Error('Another scorer is busy. Try the action again.');
   }catch(error){
    if(epoch!==sessionEpoch||!owner)return false;
    if(uncertain){
     await retry('Couldn’t confirm save');
     if(epoch===sessionEpoch&&owner)setBasketballSaveStatus('Checking save…');
     continue;
    }
    if(recovered){
     basketballConflict=true;el('basketballReviewChanges').hidden=false;
    }else if(background){
     let confirmed=null;
     try{confirmed=(await readBasketballSaveState(game))?.state;}catch{}
     if(epoch!==sessionEpoch||!owner)return false;
     basketballRetainPending(confirmed,'Save rejected. Review the plays kept on this device before scoring.');
     return false;
    }else PendingSaves.clear(record);
    setBasketballSaveStatus(pendingWrites>1?'Saving…':'Not saved');
    syncStatus('Not saved: '+error.message);
    return false;
   }
  }
  if(!basketballConflict)setBasketballSaveStatus('');
  return false;
 }).finally(()=>{if(--pendingWrites===0){basketballProjection=null;basketballVisibleProjection=null;}});
 writeQueue=task.catch(()=>{});
 return basketballFastKeys&&optimistic?Promise.resolve(true):task;
};
// Session changes immediately remove scorer controls; RLS remains authoritative.
Live.client?.auth.onAuthStateChange((event,session)=>{el('authStatus').textContent=session?'Signed in as '+session.user.email:'Sign in to score.';if(!session||(ownerId&&session.user.id!==ownerId)){basketballFinalReportSnapshot=null;owner=false;ownerId=null;retryBasketballSaveNow();basketballVisibleProjection=null;setBasketballSaveStatus('');if(cloudMode&&state){state={...state,events:[],rosters:{}};render();}updateAccess();}});
(async()=>{if(Live.client){const {data}=await Live.client.auth.getSession();el('authStatus').textContent=data.session?'Signed in as '+data.session.user.email:'Sign in to score.';}const params=new URLSearchParams(location.search);el('localMode').checked=false;if(params.get('local')==='1')syncStatus('Older device game: use My Profile to import it to your account.');else if(params.get('game'))joinGame(params.get('game'));})();
