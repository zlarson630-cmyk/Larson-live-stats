async function emailBasketballStats(button){
 if(!state||state.demo||!canWrite())return;
 const final=state.libraryStatus==='completed';
 const phase=final?'Final':state.period===basketballRegulationPeriods(state.clockFormat)/2?'Halftime':'End '+basketballPeriodLabel(state);
 const message=el('statMailStatus');
 if(!final&&state.running){message.textContent='Stop the clock at the break before sending.';return;}
 if(!confirm('Email '+phase+' stats to subscribers for this game? Each update sends once.'))return;
 button.disabled=true;
 try{
  const {data,error}=await Live.client.rpc('email_basketball_stats',{game_code:id,expected_period:state.period,expected_final:final});
  if(error)throw error;
  message.textContent=data<0?'This update has already been processed.':data===0?'No subscribers for this update.':'Queued for '+data+' subscriber'+(data===1?'':'s')+'.';
 }catch(error){message.textContent=error.message||'Could not queue email.';}
 finally{button.disabled=false;}
}
