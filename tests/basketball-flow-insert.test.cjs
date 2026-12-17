const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const source=fs.readFileSync('basketball-flow-insert.js','utf8'),html=fs.readFileSync('basketball.html','utf8');
function fixture(){
 let banned=false,seq=0;
 function field(value=''){return {value,replaceChildren(...items){this.value=items[0].value;},add(){},closest:()=>({after(){}})};}
 const fields={team:field('home'),player:field('12'),play:field('score2'),clock:field('3:20'),period:field('2'),reboundType:field()};
 const button={disabled:false};
 const form={elements:fields,querySelector:()=>button,addEventListener(){}};
 const nodes={flowInsertForm:form,flowInsertReboundType:{},flowInsertStatus:{},flowInsert:{close(){}}};
 const state={period:4,scores:{home:55,away:50},running:false,seconds:20,possession:'away',events:[{id:'latest',period:4,time:'0:20'}],rosters:{home:[{number:'12'}],away:[{number:'3'}]}};
 const get=k=>nodes[k];
 const c=vm.createContext({el:get,document:{getElementById:get,createElement(){return {...field(),append(){}};}},state,id:'FAKE01',canWrite:()=>!banned,gameLocked:()=>false,basketballJerseyLabel:x=>x,basketballPeriodSeconds:()=>480,makeId:()=>String(++seq),scorerToast(){},write:async f=>{f(state);return true;},Option:class{constructor(text,value){Object.assign(this,{text,value});}}});
 vm.runInContext(source,c);vm.runInContext("insertGameId=id;",c);
 const pick=(type,jersey,type2)=>{fields.play.value=type;fields.play.onchange();fields.player.value=jersey;fields.reboundType.value=type2;};
 return {state,nodes,fields,pick,save:()=>form.onsubmit({preventDefault(){}}),block:()=>banned=true};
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
