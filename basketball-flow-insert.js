const insertForm = document.getElementById('flowInsertForm');
let insertGameId;
for(const points of [2,3]) insertForm.elements.play.add(new Option('Blocked '+points+'-point attempt','blocked'+points));
const blockerLabel=document.createElement('label');
blockerLabel.textContent='Block credited to';
const blocker=document.createElement('select');
blockerLabel.append(blocker);
insertForm.elements.player.closest('label').after(blockerLabel);
function insertPlayers() {
 const {team, player, play, reboundType} = insertForm.elements;
 const teamRebound=play.value==='team-rebound';
 el('flowInsertReboundType').hidden=!teamRebound;
 reboundType.disabled=!teamRebound;
 reboundType.required=teamRebound;
 if(!teamRebound)reboundType.value='';
 player.replaceChildren(new Option('Unassigned', ''), ...(state.rosters?.[team.value] || []).map(p =>
  new Option('#' + basketballJerseyLabel(p.number) + ' ' + (p.name || ''), p.number)));
 blockerLabel.hidden=!play.value.startsWith('blocked');
 if(!blockerLabel.hidden) blocker.replaceChildren(new Option('Unassigned',''),...(state.rosters?.[team.value==='away'?'home':'away']||[]).map(p=>new Option('#'+basketballJerseyLabel(p.number)+' '+(p.name||''),p.number)));
 player.disabled = play.value === 'timeout' || teamRebound;
}
function openFlowInsert() {
 if (!state || !canWrite() || gameLocked(state)) return;
 insertGameId = id;
 insertForm.reset();
 const {period,clock,team} = insertForm.elements;
 period.max = period.value = state.period;
 clock.value = stamp(state);
 team.replaceChildren(...['away','home'].map(t => new Option(SoccerBrand.name(state,t),t)));
 insertPlayers();
 el('flowInsertStatus').textContent = '';
 el('flowInsert').showModal();
}
insertForm.elements.team.onchange = insertPlayers;
insertForm.elements.play.onchange = insertPlayers;
insertForm.addEventListener('keydown', e => e.stopPropagation());
insertForm.onsubmit = async event => {
 event.preventDefault();
 const save = insertForm.querySelector('[type=submit]');
 if (save.disabled || insertGameId !== id || !canWrite() || gameLocked(state)) return;
 const fields = insertForm.elements;
 const period = Number(fields.period.value), time = fields.clock.value;
 const [minutes,secs] = time.split(':').map(Number);
 const seconds = minutes * 60 + secs, team = fields.team.value;
 const shot = /^(score|miss|blocked)([123])$/.exec(fields.play.value);
 const action = fields.play.value;
 const rebound = /^(offensive|defensive|team)-rebound$/.exec(action);
 const reboundType = rebound?.[1] === 'team' ? fields.reboundType.value : rebound?.[1];
 if (rebound && !['offensive','defensive'].includes(reboundType)) {
  el('flowInsertStatus').textContent = 'Choose offensive or defensive for the team rebound.'; return;
 }
 const kind = rebound ? 'rebound' : shot ? (shot[1]==='blocked'?'miss':shot[1]) : action;
 const play = {id: makeId()+Date.now(), team, period, time, seconds, kind};
 if (shot) Object.assign(play,{points:Number(shot[2]),scorer:fields.player.value || null});
 else if (rebound) Object.assign(play,{reboundType,player:rebound[1]==='team'?'team':fields.player.value||null});
 else if (kind !== 'timeout') play.player = fields.player.value || 'team';
 if (shot?.[1]==='blocked') play.block={team:team==='home'?'away':'home',player:blocker.value||null};
 if (seconds > basketballPeriodSeconds(state,period)) {
  el('flowInsertStatus').textContent = 'Enter a clock time within the selected period.'; return;
 }
 save.disabled = true;
 try {
  const ok = await write(s => {
   if (gameLocked(s) || period > s.period) throw Error('Check the game period before inserting.');
   if (s.events.some(e=>e.id===play.id)) return;
   if (kind==='timeout' && s.timeouts[team]<=0) throw Error('This team has no timeouts remaining.');
   const index = s.events.findIndex(e => {
    const [m,t] = String(e.time).split(':').map(Number);
    return Number(e.period)<period || (Number(e.period)===period && m*60+t>=seconds);
   });
   s.events.splice(index<0?s.events.length:index,0,{...play});
   if (kind==='score') s.scores[team]+=play.points;
   if (kind==='foul') s.fouls[team]++;
   if (kind==='timeout') s.timeouts[team]--;
  });
  if (!ok) throw Error('Play could not be saved. Check the game and try again.');
  el('flowInsert').close(); scorerToast('Play inserted');
 } catch(error) {el('flowInsertStatus').textContent=error.message;}
 finally {save.disabled=false;}
};
