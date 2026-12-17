const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('basketball-flow-insert.js','utf8'),html=fs.readFileSync('basketball.html','utf8');
function fixture(){
 let banned=false,seq=0;
 function field(value=''){return {value,replaceChildren(...items){this.value=items[0].value;},add(){},closest:()=>({after(){}})};}
 const fields={team:field('home'),player:field('12'),play:field('score2'),clock:field('3:20'),period:field('2'),reboundType:field(),related:field()};
 const button={disabled:false};
 const form={elements:fields,querySelector:()=>button,addEventListener(){}};
 const reboundFields={type:field(),player:field()};
 const editForm={elements:reboundFields,querySelector:()=>button,addEventListener(){}};
 const reboundDialog={open:false,showModal(){this.open=true;},close(){this.open=false;}};
 const nodes={flowReboundForm:editForm,flowReboundStatus:{},flowReboundContext:{},flowReboundEdit:reboundDialog,flowReboundRemove:{},flowInsertForm:form,flowInsertReboundType:{},flowInsertRelated:{},flowInsertRelatedLabel:{},flowInsertStatus:{},flowInsert:{close(){}}};
 const state={period:4,scores:{home:55,away:50},running:false,seconds:20,possession:'away',events:[{id:'latest',period:4,time:'0:20'}],rosters:{home:[{number:'12'}],away:[{number:'3'}]}};
 const get=k=>nodes[k];
 const c=vm.createContext({SoccerBrand:{name:(s,t)=>t},basketballPeriodLabel:(s,p)=>'Q'+p,el:get,document:{getElementById:get,createElement(){return {...field(),append(){}};}},state,id:'FAKE01',canWrite:()=>!banned,gameLocked:()=>false,basketballJerseyLabel:x=>x,basketballPeriodSeconds:()=>480,makeId:()=>String(++seq),scorerToast(){},write:async f=>{f(state);return true;},Option:class{constructor(text,value){Object.assign(this,{text,value});}}});
 vm.runInContext(source,c);vm.runInContext("insertGameId=id;",c);
 const pick=(type,jersey,type2)=>{fields.play.value=type;fields.play.onchange();fields.player.value=jersey;fields.reboundType.value=type2;};
 return {state,nodes,fields,pick,reboundFields,openEdit:(eid)=>vm.runInContext('openFlowRebound('+JSON.stringify(eid)+')',c),saveEdit:()=>editForm.onsubmit({preventDefault(){}}),save:()=>form.onsubmit({preventDefault(){}}),block:()=>banned=true};
}
test('Insert play offers both player rebound types and Team rebound',()=>{
 for(const [value,label] of [['offensive-rebound','Offensive rebound'],['defensive-rebound','Defensive rebound'],['team-rebound','Team rebound']])
  assert.ok(html.includes('<option value="'+value+'">'+label+'</option>'));
});
test('player rebounds retain the selected classification without changing live state',async()=>{
 const f=fixture();f.pick('offensive-rebound','12');await f.save();
 f.pick('defensive-rebound','');await f.save();
 assert.equal(f.state.events[0].id,'latest');
 const plays=f.state.events.slice(1).map(e=>[e.kind,e.reboundType,e.player]);
 assert.deepEqual(plays,[['rebound','defensive',null],['rebound','offensive','12']]);
 assert.deepEqual(f.state.scores,{home:55,away:50});
 assert.equal(f.state.seconds,20);assert.equal(f.state.possession,'away');
});
test('team rebound requires type and never credits a jersey',async()=>{
 const f=fixture();f.pick('team-rebound','12','');await f.save();
 assert.match(f.nodes.flowInsertStatus.textContent,/Choose offensive or defensive/);
 assert.equal(f.state.events.length,1);assert.equal(f.fields.player.disabled,true);
 assert.equal(f.nodes.flowInsertReboundType.hidden,false);
 f.pick('team-rebound','12','defensive');await f.save();
 assert.equal(f.state.events[1].reboundType,'defensive');assert.equal(f.state.events[1].player,'team');
 f.pick('team-rebound','12','offensive');await f.save();
 assert.equal(f.state.events[1].reboundType,'offensive');assert.equal(f.state.events[1].player,'team');
 f.pick('defensive-rebound','12');assert.equal(f.nodes.flowInsertReboundType.hidden,true);
 f.block();await f.save();assert.equal(f.state.events.length,3);
});
test('box score credits team rebounds to the team row, not the selected player',async()=>{
 const f=fixture();f.pick('offensive-rebound','12');await f.save();
 f.pick('team-rebound','12','defensive');await f.save();
 const wf=fs.readFileSync('basketball-workflow.js','utf8');
 const vmContext=vm.createContext({state:f.state});
 vm.runInContext(fs.readFileSync('basketball-box-score.js','utf8'),vmContext);
 const box=vm.runInContext('const wfOriginalBox=basketballBoxScore;'+wf.slice(wf.indexOf('basketballBoxScore=function(game)'),wf.indexOf('function wfMinutes('))+';basketballBoxScore(state);',vmContext);
 assert.equal(box.teams.home.oreb,1);assert.equal(box.teams.home.dreb,1);
 assert.equal(box.teams.home.reb,2);assert.equal(box.totals.home.team.dreb,1);
 assert.equal(box.totals.home['12'].reb,1);assert.equal(box.totals.home['12'].dreb,0);
});
test('assist links to a made field goal once and cannot credit its shooter',async()=>{
 const f=fixture();
 f.state.events.push({id:'make',kind:'score',team:'home',points:2,period:2,time:'4:00',scorer:'24',pendingDetail:'assist'},
  {id:'free',kind:'score',team:'home',points:1,period:2,time:'2:00',scorer:'24'});
 f.pick('assist','12');f.fields.related.value='free';await f.save();
 assert.equal(f.state.events.at(-1).assist,undefined);
 f.fields.related.value='make';await f.save();
 assert.equal(f.state.events[1].assist,'12');assert.equal(f.state.events[1].pendingDetail,undefined);
 assert.equal(f.state.events.length,3);assert.equal(f.state.scores.home,55);
 await f.save();assert.equal(f.state.events.length,3);
 f.state.events.push({id:'self',kind:'score',team:'home',points:3,period:2,time:'1:00',scorer:'12'});
 f.pick('assist','12');f.fields.related.value='self';await f.save();
 assert.match(f.nodes.flowInsertStatus.textContent,/own basket/);
});
test('steal can link to an opposing turnover or be inserted alone without duplicating a turnover',async()=>{
 const f=fixture();
 f.state.events.push({id:'other',kind:'turnover',team:'away',period:2,time:'4:00',pendingDetail:'steal'},
  {id:'own',kind:'turnover',team:'home',period:2,time:'4:00'});
 f.pick('steal','12');f.fields.related.value='own';await f.save();
 assert.equal(f.state.events[2].steal,undefined);
 f.fields.related.value='other';await f.save();
 assert.equal(f.state.events[1].steal.team,'home');assert.equal(f.state.events[1].steal.player,'12');
 assert.equal(f.state.events.length,3);assert.equal(f.state.events[1].pendingDetail,undefined);
 f.pick('steal','12');f.fields.related.value='__standalone__';await f.save();
 assert.equal(f.state.events.filter(e=>e.kind==='turnover').length,2);
 assert.equal(f.state.events.filter(e=>e.kind==='steal').length,1);
 assert.equal(f.state.possession,'away');assert.equal(f.state.seconds,20);
});

test('Game Flow edits an earlier rebound in place with no change to game state',async()=>{
 const f=fixture();f.pick('offensive-rebound','12');await f.save();
 const e=f.state.events[1],eid=e.id;f.openEdit(eid);
 assert.equal(f.nodes.flowReboundEdit.open,true);
 assert.equal(f.reboundFields.type.value,'offensive');
 f.reboundFields.type.value='defensive';f.reboundFields.type.onchange();await f.saveEdit();
 assert.equal(f.state.events[0].id,'latest');
 assert.equal(f.state.events[1].id,eid);
 assert.equal(e.reboundType,'defensive');assert.equal(e.player,'12');
 assert.deepEqual(f.state.scores,{home:55,away:50});
 assert.equal(f.state.possession,'away');assert.equal(f.state.seconds,20);
});
test('changing a linked rebound requires choosing credit on the correct side',async()=>{
 const f=fixture();const e={id:'miss',kind:'miss',team:'away',points:2,period:1,time:'4:00',rebound:{team:'away',type:'offensive',player:'3'},block:{team:'home',player:'12'}};
 f.state.events.push(e);f.openEdit(e.id);
 f.reboundFields.type.value='defensive';f.reboundFields.type.onchange();
 assert.equal(f.reboundFields.player.value,'');
 await f.saveEdit();assert.equal(e.rebound.type,'offensive');
 f.reboundFields.player.value='3';await f.saveEdit();assert.match(f.nodes.flowReboundStatus.textContent,/Choose a player/);
 f.reboundFields.player.value='12';await f.saveEdit();
 assert.equal(e.rebound.type,'defensive');assert.equal(e.rebound.team,'home');assert.equal(e.rebound.player,'12');
 assert.equal(e.block.player,'12');assert.equal(e.kind,'miss');assert.equal(f.state.events.length,2);
});
test('a stale rebound editor does not overwrite another correction',async()=>{
 const f=fixture();f.pick('offensive-rebound','12');await f.save();const e=f.state.events[1];f.openEdit(e.id);
 e.player='team';f.reboundFields.type.value='defensive';await f.saveEdit();
 assert.match(f.nodes.flowReboundStatus.textContent,/rebound changed/);assert.equal(e.reboundType,'offensive');
});
test('one Block option can link to an opponent miss or credit just a block',async()=>{
 assert.ok(html.includes('<option value="block">Block</option>'));assert.doesNotMatch(source,/Blocked .*point attempt/);
 const f=fixture();const miss={id:'miss',kind:'miss',team:'away',points:3,period:2,time:'3:00'},ft={...miss,id:'ft',points:1};
 f.state.events.push(miss,ft);
 f.pick('block','12');f.fields.related.value='ft';await f.save();assert.equal(ft.block,undefined);
 f.fields.related.value='miss';await f.save();assert.equal(miss.block.player,'12');assert.equal(f.state.events.length,3);
 f.pick('block','12');await f.save();
 assert.equal(f.state.events.filter(e=>e.kind==='miss').length,2);
 const block=f.state.events.find(e=>e.kind==='block');
 assert.equal(block.player,'12');assert.equal(block.team,'home');assert.equal(block.points,undefined);
 assert.deepEqual(f.state.scores,{home:55,away:50});
});
