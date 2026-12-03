/* Pure season-book calculations. All source records remain immutable. */
(function(root){
 'use strict';
 const fields=Object.freeze(['pts','reb','ast','pf','fgm','fga','tm','ftm','stl','blk','to']);
 const normalize=value=>String(value??'').trim().replace(/\s+/g,' ').toLowerCase();
 const jersey=value=>{
  const raw=String(value??'').trim();
  return /^\d{1,2}$/.test(raw)?raw.replace(/^0([1-9])$/,'$1'):null;
 };
 const validCount=value=>Number.isSafeInteger(value)&&value>=0;
 const validDay=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&
  Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 function stableStringify(value){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  if(Array.isArray(value))return '['+value.map(stableStringify).join(',')+']';
  return '{'+Object.keys(value).sort().filter(key=>value[key]!==undefined)
   .map(key=>JSON.stringify(key)+':'+stableStringify(value[key])).join(',')+'}';
 }
 const has=(object,key)=>Object.prototype.hasOwnProperty.call(object||{},key);
 const gameMatch=game=>String(game.season_key||'')+'|'+game.game_day+'|'+normalize(game.opponent);
 function seasonParts(key){
  const parts=String(key||'').split('|'),year=/^(\d{4})[–-](\d{2}|\d{4})$/.exec(parts[2]||'');
  if(parts.length!==4||parts.some(part=>!part.trim())||!year)throw Error('Choose a valid basketball season.');
  const start=Number(year[1]),end=Number(year[2]);
  if((year[2].length===2?(start+1)%100:start+1)!==end)throw Error('Choose consecutive season years.');
  return {school:normalize(parts[0]),program:normalize(parts[1]),year:start,level:normalize(parts[3])};
 }
 const seasonLabel=year=>year+'–'+String((year+1)%100).padStart(2,'0');
 function seasonKey(scope,year){return [scope.school,scope.program,seasonLabel(year),scope.level].join('|');}
 function effectiveSeason(key,memberships){
  if(key)return key;
  const keys=[...new Set(memberships.map(member=>member.season_key).filter(Boolean))];
  return keys.length===1?keys[0]:null;
 }
 /** Only saved membership mappings may establish a career identity. */
 function resolvePlayer(line,memberships=[],key,{live=false}={}){
  const season=effectiveSeason(key,memberships);
  if(!season)return {player_id:null,reason:'Choose a season before matching this player.'};
  const members=memberships.filter(member=>member.season_key===season);
  let matches;
  if(line.player_id){
   matches=members.filter(member=>member.player_id===line.player_id);
  }else if(live){
   const number=jersey(line.number),name=normalize(line.name);
   if(number===null)return {player_id:null,reason:'Unassigned and team statistics are not athlete identities.'};
   matches=members.filter(member=>jersey(member.number)===number);
   if(matches.length===1&&name&&normalize(matches[0].name)!==name)
    return {player_id:null,reason:'The saved jersey and player name disagree. Review the roster link.'};
  }else{
   const name=normalize(line.name);
   if(!name)return {player_id:null,reason:'Link this player to a permanent profile.'};
   matches=members.filter(member=>normalize(member.name)===name);
  }
  return matches.length===1?{player_id:matches[0].player_id,reason:null}:
   {player_id:null,reason:matches.length?'Player identity is ambiguous. Review the season links.':'Link this player to a permanent profile.'};
 }
 /** A raw FGA count can be only a lower bound when misses were not tracked. */
 function liveLines(game){
  const basic=game.mode==='basic'&&!game.phone,full=['full','fullchart'].includes(game.mode);
  const primary=new Set(['pts','pf','fgm','tm','ftm']);
  return (game.players||[]).map(player=>{
   const stats={},coverage={};
   for(const field of fields){
    const tracked=!basic&&(primary.has(field)||(field==='fga'?
     !game.partial&&(full||game.attempts===true):full&&!game.partial));
    if(validCount(player.stats?.[field])){
     stats[field]=player.stats[field];coverage[field]=!!tracked;
    }else if(tracked){stats[field]=0;coverage[field]=true;}
   }
   return {...player,number:jersey(player.number)??player.number,
    name:player.name||(['team','Unassigned'].includes(player.number)?player.number:'#'+player.number),
    // Keep the original absent name for safe roster matching of unnamed live players.
    identity_name:player.name||'',stats,coverage,liveStats:{...stats}};
  });
 }
 function manualLine(player){
  const stats={},coverage={};
  const dnp=player.dnp===true,conflict=dnp&&fields.some(field=>validCount(player.stats?.[field])&&player.stats[field]>0);
  for(const field of fields){
   if(dnp&&!conflict){stats[field]=0;coverage[field]=true;}
   else if(validCount(player.stats?.[field])){stats[field]=player.stats[field];coverage[field]=true;}
  }
  return {...player,number:jersey(player.number)??player.number,stats,coverage,dnp,conflict};
 }
 function identify(lines,memberships,key,live){
  const numbered=new Map();
  if(live)for(const line of lines){const number=jersey(line.number);if(number!==null)numbered.set(number,(numbered.get(number)||0)+1);}
  const mapped=lines.map(line=>{
   const identity=resolvePlayer({...line,name:live?line.identity_name:line.name},memberships,key,{live});
   return {...line,player_id:identity.player_id,identity_warning:identity.reason,
    conflict:!!line.conflict||(live&&jersey(line.number)!==null&&numbered.get(jersey(line.number))>1)};
  });
  const counts=new Map();
  for(const line of mapped)if(line.player_id)counts.set(line.player_id,(counts.get(line.player_id)||0)+1);
  return mapped.map(line=>({...line,conflict:line.conflict||!!(line.player_id&&counts.get(line.player_id)>1)}));
 }
 function mergeSupplement(lines,entry,memberships,key,{allowAdditionalPlayers=false}={}){
  if(!entry)return lines;
  const supplemental=identify((entry.players||[]).map(manualLine),memberships,key,false);
  const used=new Set();
  const combined=lines.map(line=>{
   const matches=supplemental.filter(s=>line.player_id&&s.player_id===line.player_id);
   if(matches.length!==1||matches[0].conflict||line.conflict)return {...line,conflict:line.conflict||matches.length>1||!!matches[0]?.conflict};
   const addition=matches[0];used.add(addition);
   const stats={...line.stats},coverage={...line.coverage};
   // A DNP cannot replace any observed live activity.
   if(addition.dnp&&fields.some(field=>validCount(stats[field])&&stats[field]>0))return {...line,conflict:true};
   for(const field of fields)if(!has(stats,field)&&validCount(addition.stats[field])){
    stats[field]=addition.stats[field];coverage[field]=addition.coverage[field]===true;
   }
   return {...line,stats,coverage,dnp:addition.dnp||line.dnp,supplementalStats:{...addition.stats}};
  });
  // Basic live games can lack individual rows. Explicitly linked, nonconflicting
  // supplement players are still valid contributions to that one game.
  for(const line of supplemental)if(allowAdditionalPlayers&&!used.has(line)&&line.player_id&&!line.conflict&&
   !combined.some(existing=>existing.player_id===line.player_id))combined.push({...line,liveStats:{},supplementalStats:{...line.stats}});
  return combined;
 }
 function activeFinal(game){
  return game.libraryStatus!=='trash'&&game.library_status!=='trash'&&game.finished!==false&&
   !['scheduled','in-progress','live','trash'].includes(game.status);
 }
 /** Returns one immutable view per game; raw excluded rows remain reviewable. */
 function canonicalGames(finals=[],manual=[],memberships=[]){
  const games=[],excluded=[],warnings=[],seenLive=new Map(),seenManual=new Map(),conflictedSeasons=new Set();
  const warn=(code,message,details={})=>warnings.push({code,message,...details});
  const prepare=game=>({...game,season_key:effectiveSeason(game.season_key,memberships)||game.season_key||''});
  const liveRows=finals.map(prepare).filter(activeFinal),manualRows=manual.map(prepare);
  const uniqueLive=[];
  for(const game of liveRows){
   if(!game.id){warn('missing-game-id','A live final has no stable game identity.');conflictedSeasons.add(game.season_key);continue;}
   const id=game.season_key+'|'+game.id;
   if(seenLive.has(id)){
    if(stableStringify(seenLive.get(id))!==stableStringify(game)){
     conflictedSeasons.add(game.season_key);warn('conflicting-live-game','Conflicting copies of one live game need review.',{game_id:game.id});
    }
    continue;
   }
   seenLive.set(id,game);uniqueLive.push(game);
  }
  const uniqueManual=[];
  for(const entry of manualRows){
   if(!entry.id){excluded.push({entry,reason:'missing-game-id',live_ids:[]});conflictedSeasons.add(entry.season_key);continue;}
   const id=entry.season_key+'|'+entry.id;
   if(seenManual.has(id)){
    if(stableStringify(seenManual.get(id))!==stableStringify(entry)){
     conflictedSeasons.add(entry.season_key);warn('conflicting-manual-game','Conflicting copies of one manual entry need review.',{entry_id:entry.id});
    }
    continue;
   }
   seenManual.set(id,entry);uniqueManual.push(entry);
  }
  for(const game of uniqueLive){
   const supplements=uniqueManual.filter(entry=>entry.live_game_id===game.id&&entry.season_key===game.season_key);
   const supplement=supplements.length===1?supplements[0]:null;
   if(supplements.length>1){conflictedSeasons.add(game.season_key);warn('duplicate-supplement','Multiple supplements reference this live game. Review them before verification.',{game_id:game.id});}
   games.push({...game,id:'live:'+game.id,source_id:game.id,manual:false,supplement,
    players:mergeSupplement(identify(liveLines(game),memberships,game.season_key,true),supplement,memberships,game.season_key,
     {allowAdditionalPlayers:game.mode==='basic'&&!game.phone})});
  }
  for(const entry of uniqueManual){
   if(entry.live_game_id){
    const linked=uniqueLive.some(game=>game.id===entry.live_game_id&&game.season_key===entry.season_key);
    excluded.push({entry,reason:linked?'linked-supplement':'inactive-supplement',live_ids:linked?[entry.live_game_id]:[]});
    continue;
   }
   const matches=uniqueLive.filter(game=>gameMatch(game)===gameMatch(entry));
   if(matches.length){
    conflictedSeasons.add(entry.season_key);
    excluded.push({entry,reason:'live-match',live_ids:matches.map(game=>game.id)});
    warn('pending-game-link','A manual entry matches a live final. Review and link it before verifying the season.',{entry_id:entry.id});
    continue;
   }
   const duplicates=uniqueManual.filter(other=>!other.live_game_id&&gameMatch(other)===gameMatch(entry));
   if(duplicates.length>1){
    conflictedSeasons.add(entry.season_key);excluded.push({entry,reason:'duplicate-manual',live_ids:[]});
    warn('duplicate-manual','Multiple manual entries describe the same matchup. Review them before verification.',{entry_id:entry.id});
    continue;
   }
   games.push({...entry,id:'manual:'+entry.id,source_id:entry.id,manual:true,
    players:identify((entry.players||[]).map(manualLine),memberships,entry.season_key,false)});
  }
  for(const game of games){
   game.book_conflict=conflictedSeasons.has(game.season_key);
   for(const line of game.players)if(line.conflict)warn('conflicting-player','A player has conflicting lines in this game.',{game_id:game.source_id,player_id:line.player_id});
  }
  games.sort((a,b)=>String(a.game_day).localeCompare(String(b.game_day))||a.id.localeCompare(b.id));
  return {games,excluded,warnings};
 }
 function seasonMetric({player_id,season_key,metric,games=[],imported=null,reconciliation=null,game_revision=null}){
  if(!player_id||!season_key||!fields.includes(metric))throw Error('Choose a player, season and supported statistic.');
  const counted=games.filter(game=>game.season_key===season_key),ids=new Set();
  let gameTotal=0,recordedGames=0,observedGames=0,blocked=false;
  for(const game of counted){
   if(!game.id||ids.has(game.id)){blocked=true;continue;}
   ids.add(game.id);if(game.book_conflict)blocked=true;
   const matches=(game.players||[]).filter(line=>line.player_id===player_id);
   if(matches.length!==1||matches[0].conflict)continue;
   const line=matches[0];
   if(line.dnp===true){recordedGames++;observedGames++;continue;}
   if(validCount(line.stats?.[metric])){
    gameTotal+=line.stats[metric];observedGames++;
    if(line.coverage?.[metric]===true)recordedGames++;
   }
  }
  if(!Number.isSafeInteger(gameTotal))throw Error('Season total exceeds the supported range.');
  const matchesImport=imported&&imported.player_id===player_id&&imported.season_key===season_key;
  const importedValue=matchesImport&&validCount(imported.totals?.[metric])?imported.totals[metric]:null;
  const expectedGames=matchesImport&&validCount(imported.expected_games)?imported.expected_games:null;
  const missingGames=Math.max(counted.length,expectedGames??0)-recordedGames;
  const gameComplete=counted.length>0&&!blocked&&recordedGames===counted.length&&
   (expectedGames===null||expectedGames===counted.length);
  const difference=importedValue===null?null:importedValue-gameTotal;
  const eligible=importedValue!==null&&imported.verified===true&&expectedGames>0&&gameComplete&&
   difference===0&&typeof game_revision==='string'&&game_revision.length>0;
  const reviewMatches=reconciliation&&reconciliation.player_id===player_id&&reconciliation.season_key===season_key&&reconciliation.metric===metric;
  const reconciled=!!(reviewMatches&&eligible&&reconciliation.import_version===imported.version&&
   reconciliation.game_revision===game_revision);
  const stale=!!reviewMatches&&!reconciled;
  const useImport=importedValue!==null&&!reconciled;
  return {value:useImport?importedValue:observedGames?gameTotal:null,source:useImport?'import':'games',
   gameTotal,recordedGames,observedGames,missingGames,expectedGames,
   complete:useImport?true:gameComplete,verified:useImport?imported.verified===true:gameComplete,
   canReconcile:!!eligible&&!reconciled,stale,difference,reconciled,
   countedGames:counted.length,blocked,
   status:stale?'needs-review':reconciled?'reconciled':useImport?(imported.verified?'imported':'unverified-import'):'game-totals'};
 }
 function career(book,player_id,metric,selected_season_key){
  if(!fields.includes(metric))throw Error('Choose a supported statistic.');
  const player=(book.players||[]).find(row=>row.id===player_id),scope=seasonParts(selected_season_key);
  if(!player||normalize(player.school)!==scope.school||normalize(player.program)!==scope.program)
   throw Error('Player does not belong to this school and program.');
  if(!Number.isInteger(player.first_season)||player.first_season>scope.year||player.first_season<1900)
   throw Error('Choose the player’s first career season.');
  const activeYear=Number.isInteger(book.active_season_year)&&book.active_season_year>=1900&&book.active_season_year<=2200?
   Math.max(scope.year,book.active_season_year):scope.year;
  const available=new Map();
  for(const season of book.seasons||[]){
   const parts=seasonParts(season.season_key);
   if(parts.school!==scope.school||parts.program!==scope.program||parts.level!==scope.level||
    parts.year<player.first_season||parts.year>scope.year)continue;
   if(available.has(parts.year))throw Error('Duplicate season identity. Review the season books.');
   available.set(parts.year,season);
  }
  const seasons=[],missingSeasons=[];
  let total=0,known=false,complete=true,verified=true;
  for(let year=player.first_season;year<=scope.year;year++){
   const season=available.get(year),key=season?.season_key||seasonKey(scope,year);
   const members=(book.memberships||[]).filter(row=>row.season_key===key);
   const linked=members.some(row=>row.player_id===player_id);
   const imports=(book.imports||[]).filter(row=>row.season_key===key&&row.player_id===player_id);
   if(imports.length>1)throw Error('Duplicate season import. Review the imported totals.');
   const reviews=(book.reconciliations||[]).filter(row=>row.season_key===key&&row.player_id===player_id&&row.metric===metric);
   if(reviews.length>1)throw Error('Duplicate season verification. Review the season.');
   const result=seasonMetric({player_id,season_key:key,metric,
    games:season&&linked?canonicalGames((season.finals||[]).map(game=>({...game,season_key:key})),
     (season.manual||[]).map(game=>({...game,season_key:key})),members).games:[],
    imported:linked?imports[0]:null,reconciliation:reviews[0],game_revision:season?.game_revision});
   // A past year's loaded logs alone cannot establish that the entire year is present.
   const historicalUnconfirmed=year<activeYear&&result.source==='games'&&!result.reconciled;
   const row={...result,season_key:key,year,label:seasonLabel(year),historicalUnconfirmed};
   if(historicalUnconfirmed){row.complete=false;row.verified=false;}
   if(row.value===null){missingSeasons.push(key);complete=false;verified=false;}
   else{total+=row.value;known=true;}
   complete=complete&&row.complete;verified=verified&&row.verified;seasons.push(row);
  }
  if(!Number.isSafeInteger(total))throw Error('Career total exceeds the supported range.');
  const value=known?total:null;
  return {total:value,seasons,complete:known&&complete,verified:known&&complete&&verified,missingSeasons,
   remaining:metric==='pts'&&value!==null?Math.max(0,1000-value):null,
   reached:metric==='pts'&&value!==null&&value>=1000};
 }
 const api={fields,normalize,jersey,validCount,validDay,stableStringify,seasonParts,seasonLabel,
  resolvePlayer,liveLines,canonicalGames,seasonMetric,career};
 if(typeof module==='object'&&module.exports)module.exports=api;else root.SeasonBookCore=api;
})(typeof window==='object'?window:globalThis);
