// Two-digit keyboard entry pads 1–9. Preserve the distinct jerseys 0 and 00.
function basketballJerseyLabel(number) {
  return String(number).replace(/\b0([1-9])\b/g, '$1');
}

function wfRenumberPlayer(game,team,oldNumber,newNumber){
 const changes=[];
 const oldLabel=basketballJerseyLabel(oldNumber);
 function replace(value){
  if(value==null)return value;
  const label=basketballJerseyLabel(value);
  if(label===newNumber)throw Error('That jersey is already in use for this team.');
  return label===oldLabel?newNumber:value;
 }
 function field(record,key){
  if(record?.[key]==null)return;
  const before=record[key];
  const after=Array.isArray(before)?before.map(replace):
   key==='expected'?String(before).split(',').map(replace).sort().join(','):
   (key==='in'||key==='out')?String(before).replace(/\d+/g,replace):replace(before);
  if(JSON.stringify(before)!==JSON.stringify(after))changes.push(()=>{record[key]=after;});
 }
 for(const player of game.rosters?.[team]||[])field(player,'number');
 for(const key of ['startingLineups','minuteLineups'])field(game[key],team);
 for(const play of [...(game.events||[]),...(game.pendingSubs||[])]){
  if(play.team===team){
   for(const key of ['scorer','player','assist','in','out','lineup','expected'])field(play,key);
  }
  for(const key of ['block','steal','rebound']){
   if(play[key]?.team===team)field(play[key],'player');
  }
 }
 if(!changes.length)throw Error('That number has changed. Reopen the player to edit.');
 changes.forEach(apply=>apply());
}
