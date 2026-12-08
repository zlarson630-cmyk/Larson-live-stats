function basketballBoxScore(s){
 const fresh=()=>({pts:0,fgm:0,fga:0,tm:0,ta:0,ftm:0,fta:0,ast:0,pf:0});
 const totals={home:Object.create(null),away:Object.create(null)},teams={home:fresh(),away:fresh()};
 const periods={home:{},away:{}},events=s.events||[];
 for(const e of events){
  if(e.team!=='home'&&e.team!=='away')continue;
  if(e.kind==='foul'){
   const key=e.player==null?'Unassigned':String(e.player);
   const player=totals[e.team][key]||(totals[e.team][key]=fresh());
   player.pf++;
   teams[e.team].pf++;
   continue;
  }
  if(!['score','miss'].includes(e.kind))continue;
  const made=e.kind==='score',points=Number(e.points)||0,key=e.scorer==null?'Unassigned':String(e.scorer);
  const p=totals[e.team][key]||(totals[e.team][key]=fresh());
  for(const v of [p,teams[e.team]]){if(points===1){v.fta++;if(made)v.ftm++;}else if(points===2||points===3){v.fga++;if(made)v.fgm++;if(points===3){v.ta++;if(made)v.tm++;}}if(made)v.pts+=points;}
  if(made&&Number.isInteger(e.period))periods[e.team][e.period]=(periods[e.team][e.period]||0)+points;
  if(made&&points>1&&/^\d{1,2}$/.test(String(e.assist))){const a=String(e.assist);(totals[e.team][a]||(totals[e.team][a]=fresh())).ast++;teams[e.team].ast++;}
 }
 return {fresh,totals,teams,periods};
}

function basketballBoxCoverage(game){
 const events=game.events||[];
 const partial=!!game.statCoveragePartial;
 const full=mode=>mode==='full'||mode==='fullchart';
 const advanced=full(game.scoringMode)||!!game.demo||partial&&(
  (game.modeHistory||[]).some(change=>change.underway!==false&&(full(change.mode)||full(change.previousMode)))||
  events.some(e=>e.rebound||e.block||e.steal||['rebound','block','steal','turnover','substitution'].includes(e.kind)||/^\d{1,2}$/.test(String(e.assist)))
 );
 const players=game.scoringMode!=='basic'||game.phoneBookStats||advanced||
  events.some(e=>e.individualTracking!==false&&(e.scorer!=null||e.player!=null));
 const makesOnly=basketballMakesOnly(game)&&!(partial&&(advanced||events.some(e=>e.kind==='miss')));
 return {players,advanced,makesOnly};
}
