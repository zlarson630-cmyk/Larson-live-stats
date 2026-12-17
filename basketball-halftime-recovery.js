// The unlogged portion of the official score lives in scores, not in fake baskets.
// Backfill fills that exact gap atomically and never increments the scoreboard.
const BasketballHalftimeRecovery=(()=>{
 const teams=['away','home'];
 const half=g=>g.clockFormat==='halves'?1:2;
 function points(g,filter=()=>true){
  const sums={away:0,home:0};
  for(const e of g.events||[]) if(e.kind==='score'&&teams.includes(e.team)&&filter(e))sums[e.team]+=Number(e.points);
  return sums;
 }
 function gap(g){
  const recorded=points(g);
  return Object.fromEntries(teams.map(side=>[side,g.scores?.[side]-recorded[side]]));
 }
 function check(g,version){
  if(!g||g.demo||['scheduled','completed','trash'].includes(g.libraryStatus))throw Error('Open the active scorer game.');
  if(g.version!==version)throw Error('The game changed. Close and reopen this tool.');
  if(g.running)throw Error('Stop the clock at a stoppage before saving.');
  if((g.events||[]).some(e=>e.kind==='score'&&(!teams.includes(e.team)||!Number.isInteger(e.period)||e.period<1||e.period>g.period||![1,2,3].includes(Number(e.points)))))throw Error('Review the existing scoring log first.');
 }
 function seed(g,target,version,periodSeconds){
  check(g,version);
  const before=half(g), first=points(g,e=>e.period<=before), later=points(g,e=>e.period>before);
  for(const side of teams){
   if(!Number.isSafeInteger(target[side])||target[side]<first[side]||target[side]>999)throw Error('Enter the official halftime scores, at least as high as the first-half points already logged.');
   const oldGap=gap(g)[side];
   if(!Number.isSafeInteger(oldGap)||oldGap<0)throw Error('Review the existing scoreboard and play log before using Quick Score.');
   if(oldGap&&g.statCoveragePartial!==true)throw Error('The score already differs from the log. Review it before using Quick Score.');
  }
  for(const side of teams)g.scores[side]=target[side]+later[side];
  if(g.period<=before){
   g.period=before+1;
   g.seconds=periodSeconds(g,g.period);
   g.running=false;
   g.startedAt=null;
  }
  g.statCoveragePartial=true;
 }
 function parse(g,text,periodSeconds,makeId){
  const lines=text.trim()?text.trim().split(/\r?\n/):[];
  if(!lines.length||lines.length>500)throw Error('Paste 1 to 500 replay rows.');
  return lines.map((line,i)=>{
   const fail=msg=>{throw Error('Row '+(i+1)+': '+msg);};
   const cols=line.trim().split(/[\t, ]+/);
   const [periodRaw,time,team,action,jersey,extra]=cols,period=Number(periodRaw);
   if(cols.length<4||cols.length>6)fail('use period, clock, team, play, and optional jerseys.');
   if(!/^\d+$/.test(periodRaw)||period<1||period>half(g))fail('use a first-half period.');
   if(!/^\d{1,2}:[0-5]\d$/.test(time||''))fail('use a clock like 5:42.');
   const [m,s]=time.split(':').map(Number), seconds=m*60+s;
   if(seconds>periodSeconds(g,period))fail('clock exceeds this period length.');
   if(!teams.includes(team))fail('team must be away or home.');
   function number(side,value){
    if(!value||value==='-')return null;
    if(!/^\d{1,2}$/.test(value))fail('enter the jersey as listed on the roster or use -.');
    const roster=g.rosters?.[side]||[];
    const exact=roster.find(p=>String(p.number)===value);
    const candidates=roster.filter(p=>Number(p.number)===Number(value));
    if(exact)return String(exact.number);
    if(candidates.length===1)return String(candidates[0].number);
    fail('jersey '+value+' is not on that team’s roster.');
   }
   const player=number(team,jersey);
   const e={id:makeId(),period,time,seconds,team,source:'first-half-replay'};
   const shot=/^(make|miss)([123])$/.exec(action);
   if(shot){
    const made=shot[1]==='make', pts=Number(shot[2]);
    if(extra&&(!made||pts===1))fail('assists are only allowed on made field goals.');
    if(extra&&number(team,extra)===player&&player!==null)fail('the shooter cannot assist their own basket.');
    return {...e,kind:made?'score':'miss',points:pts,scorer:player,...(made?{assist:pts===1?'na':number(team,extra)}:{})};
   }
   const other=team==='home'?'away':'home';
   if(action==='turnover')return {...e,kind:action,player:player??'team',...(extra&&extra!=='-'?{steal:{team:other,player:number(other,extra)}}:{})};
   if(extra)fail('an extra jersey is only for an assist or steal.');
   if(action==='oreb'||action==='dreb')return {...e,kind:'rebound',reboundType:action==='oreb'?'offensive':'defensive',player:player??'team'};
   if(action==='foul'||action==='technical')return {...e,kind:'foul',foulType:action==='technical'?'technical':'personal',player:player??'team'};
   if(action==='steal'||action==='block')return {...e,kind:action,player:player??'team'};
   return fail('unknown play type.');
  });
 }
 function backfill(g,events,version){
  check(g,version);
  if(g.period<=half(g)||!g.statCoveragePartial)throw Error('Save Quick Score before entering replay stats.');
  const missing=gap(g), added=points({events});
  if(teams.some(side=>!Number.isSafeInteger(missing[side])||missing[side]<0)||!teams.some(side=>missing[side]>0))throw Error('There is no outstanding halftime scoring gap.');
  if(events.some(e=>e.source!=='first-half-replay'||e.period>half(g)))throw Error('Replay rows must be from the first half.');
  for(const side of teams)if(added[side]!==missing[side])throw Error('Replay makes must add up to exactly '+missing.away+' away and '+missing.home+' home missing points.');
  // Do not reorder existing events. Insert replay rows by period and clock only.
  for(const e of events){
   const at=g.events.findIndex(old=>{
    const [m,s]=String(old.time||'').split(':').map(Number);
    return old.period<e.period||(old.period===e.period&&(old.seconds??(m*60+s))>=e.seconds);
   });
   g.events.splice(at<0?g.events.length:at,0,{...e});
  }
  // Replay coverage is not necessarily complete (e.g. subs/minutes or missed shots).
  // First-half fouls in the log must not increment the current-period counter.
 }
 return {half,points,gap,seed,parse,backfill};
})();
if(typeof module!=='undefined')module.exports=BasketballHalftimeRecovery;

if(typeof document!=='undefined'){
 const recovery=BasketballHalftimeRecovery;
 const dialog=el('halftimeRecovery'),form=el('halftimeRecoveryForm'),status=el('halftimeRecoveryStatus');
 let choice=null;
 function ready(){
  return state&&canWrite()&&!state.demo&&!gameLocked(state)&&!pendingWrites&&!basketballConflict&&!wfDraft&&!wfBusy&&!wfSubmitting;
 }
 function hasGap(game){return game.statCoveragePartial&&Object.values(recovery.gap(game)).some(n=>n>0);}
 window.renderHalftimeRecovery=()=>{
  const offered=!!state&&canWrite()&&!state.demo&&!gameLocked(state);
  el('quickHalftimeButton').hidden=!offered;
  el('backfillHalftimeButton').hidden=!offered||!hasGap(state);
  el('backfillHalftimeNotice').hidden=!state||!hasGap(state);
 };
 function open(replay){
  if(!ready())return scorerToast('Finish the current play and wait for Saved.',true);
  if(state.running)return scorerToast('Stop the clock at a stoppage first.',true);
  if(replay&&!hasGap(state))return;
  form.reset();
  status.textContent='';
  choice={game:id,version:state.version,replay};
  el('halftimeRecoveryTitle').textContent=replay?'Backfill first-half stats':'Quick Score · halftime';
  el('halftimeSeedFields').hidden=replay;
  el('halftimeReplayFields').hidden=!replay;
  el('halftimeReplayRows').disabled=!replay;
  for(const side of ['away','home']){
   const team=SoccerBrand.name(state,side);
   el('halftimeLabel-'+side).textContent=team+' at halftime';
   const input=el('halftimeScore-'+side);
   input.disabled=replay;
   const later=recovery.points(state,e=>e.period>recovery.half(state));
   input.value=replay?'':(state.scores[side]-later[side]||'');
  }
  const missing=recovery.gap(state);
  el('halftimeReplayGap').textContent=replay?'Missing points: '+SoccerBrand.name(state,'away')+' '+missing.away+' · '+SoccerBrand.name(state,'home')+' '+missing.home:'';
  el('halftimeSave').textContent=replay?'Review replay rows':'Save halftime score';
  dialog.showModal();
 }
 el('quickHalftimeButton').onclick=()=>open(false);
 el('backfillHalftimeButton').onclick=()=>open(true);
 el('halftimeCancel').onclick=()=>dialog.close();
 form.addEventListener('keydown',event=>event.stopPropagation());
 form.onsubmit=async event=>{
  event.preventDefault();
  const save=el('halftimeSave');
  if(save.disabled)return;
  if(!choice||choice.game!==id||!ready()||state.version!==choice.version){
   status.textContent='The game changed or has a pending save. Close and reopen this tool.';return;
  }
  const {replay,version}=choice;
  save.disabled=true;
  try{
   let change;
   if(replay){
    let i=0;
    const batch=crypto.randomUUID();
    const plays=recovery.parse(state,el('halftimeReplayRows').value,basketballPeriodSeconds,()=>batch+':'+(++i));
    change=g=>recovery.backfill(g,plays,version);
    change(structuredClone(state));
    if(!confirm('Add '+plays.length+' first-half events from replay? The score and clock will not change.'))return;
   }else{
    const target=Object.fromEntries(['away','home'].map(side=>[side,el('halftimeScore-'+side).valueAsNumber]));
    change=g=>recovery.seed(g,target,version,basketballPeriodSeconds);
    change(structuredClone(state));
    if(!confirm('Use this as the official halftime score? Any recorded second-half points will be kept.'))return;
   }
   const ok=await write(change);
   if(!ok)throw Error('Not saved. Check the save status before retrying.');
   dialog.close();
   scorerToast(replay?'First-half replay saved. Score unchanged.':'Halftime score saved.');
  }catch(error){status.textContent=error.message;}
  finally{save.disabled=false;}
 };
}
