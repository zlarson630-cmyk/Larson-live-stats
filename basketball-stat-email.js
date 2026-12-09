// Only an explicit Send email action queues a report.
function emailBasketballStats(){
 if(!state||state.demo||!canWrite())return;
 const half=basketballRegulationPeriods(state.clockFormat)/2;
 const breakPeriod=state.libraryStatus!=='completed'&&state.period===half+1&&!state.running&&
  remaining(state)===basketballPeriodSeconds(state)&&!(state.events||[]).some(e=>e.period===state.period);
 promptStatEmail(breakPeriod?half:state.period);
}
function promptStatEmail(period){
 if(!state||state.demo||!canWrite()||document.getElementById('statEmailPrompt'))return;
 const game=id,final=state.libraryStatus==='completed',current=state.period,version=state.version;
 const phase=final?'Final':period===basketballRegulationPeriods(state.clockFormat)/2?'Halftime':'End '+basketballPeriodLabel(state,period);
 const dialog=document.createElement('dialog');dialog.id='statEmailPrompt';
 dialog.className='basketball-dialog';
 dialog.innerHTML='<h2></h2><p class="score"></p><label>Any special notes to include in the email? <textarea maxlength="1000" rows="3" placeholder="Optional game notes"></textarea></label><p role="status"></p><button type="button">Skip</button> <button type="button" class="primary">Send email</button>';
 dialog.querySelector('h2').textContent='Email '+phase.toLowerCase()+' stats?';
 dialog.querySelector('.score').textContent=state.away+' '+state.scores.away+' · '+state.home+' '+state.scores.home;
 const [skip,send]=dialog.querySelectorAll('button'),status=dialog.querySelector('[role=status]');
 const notes=dialog.querySelector('textarea');
 skip.onclick=()=>dialog.close();
 dialog.onclose=()=>dialog.remove();
 dialog.oncancel=e=>{if(send.disabled)e.preventDefault();};
 dialog.addEventListener('keydown',e=>e.stopPropagation());
 send.onclick=async()=>{
  if(send.disabled)return;
  if(id!==game||state.version!==version){status.textContent='The game changed. Reopen Email stats to review the score.';return;}
  send.disabled=skip.disabled=true;
  try{
   const {data,error}=await Live.client.rpc('email_basketball_stats',{game_code:game,expected_period:current,expected_final:final,report_period:period,notes:notes.value.trim(),expected_version:version==null?null:String(version)});
   if(error)throw error;
   el('statMailStatus').textContent=data<0?'This update was already processed.':data===0?'No subscribers for this update.':'Email queued for '+data+' subscriber'+(data===1?'':'s')+'.';
   scorerToast(el('statMailStatus').textContent);dialog.close();
  }catch(error){status.textContent=error.message||'Could not queue email.';}
  finally{send.disabled=skip.disabled=false;}
 };
 document.body.append(dialog);dialog.showModal();
}
