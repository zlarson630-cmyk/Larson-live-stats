const assert=require('node:assert/strict');
const {test}=require('node:test');
const vm=require('node:vm');
const fs=require('node:fs');

async function open({status='live',signedIn=true,code='ABC123',error=null}={}){
 const nodes=new Map(),posts=[];
 const el=id=>{
  if(!nodes.has(id))nodes.set(id,{hidden:true,textContent:'',addEventListener(_,cb){this.submit=cb},reportValidity(){return true}});
  return nodes.get(id);
 };
 const game={sport:'basketball',status,scheduled_at:new Date().toISOString(),updated_at:new Date().toISOString(),
  teams:{away:{name:'Visitors'},home:{name:'Hosts'}}};
 vm.runInNewContext(fs.readFileSync('fan-checkpoint.js','utf8'),{
  document:{getElementById:el},location:{search:'?game='+code},URLSearchParams,
  Live:{read:async()=>game,client:{
   auth:{getSession:async()=>({data:{session:signedIn?{}:null}})},
   from(table){return {async insert(row){posts.push({table,row:{...row}});return {error}}}}
  }}
 });
 await new Promise(setImmediate);
 const submit=async(away=31,home=29,stage='Half')=>{
  el('checkpointAwayScore').valueAsNumber=away;el('checkpointHomeScore').valueAsNumber=home;
  el('checkpointStage').value=stage;
  await el('checkpointForm').submit({preventDefault(){}});
 };
 return {el,posts,submit};
}

test('fan can post a scoreboard snapshot once without changing official scoring',async()=>{
 const a=await open();
 assert.equal(a.el('checkpointForm').hidden,false);
 await a.submit(0,29);
 await a.submit();
 assert.deepEqual(a.posts,[{table:'fan_score_checkpoints',row:{game_id:'ABC123',stage:'Half',away_score:0,home_score:29}}]);
 assert.match(a.el('checkpointStatus').textContent,/posted/);
 assert.equal(a.el('checkpointForm').hidden,true);
});
test('checkpoint rejects final, signed-out, and invalid paths without writing',async()=>{
 for(const options of [{status:'final'},{signedIn:false},{code:'invalid'}]){
  const a=await open(options);await a.submit();
  assert.equal(a.posts.length,0);
  if(options.signedIn===false)assert.match(a.el('checkpointLogin').href,/next=checkpoint&game=ABC123/);
 }
 const b=await open();await b.submit(-1,30);await b.submit(30,30,'Final');
 assert.equal(b.posts.length,0);
});
test('checkpoint failure retains entered score and allows retry',async()=>{
 const a=await open({error:{code:'23505'}});
 await a.submit();
 assert.match(a.el('checkpointStatus').textContent,/wait/);
 assert.equal(a.el('checkpointForm').hidden,false);
 assert.equal(a.el('checkpointAwayScore').valueAsNumber,31);
 assert.equal(a.el('checkpointSave').disabled,false);
});
