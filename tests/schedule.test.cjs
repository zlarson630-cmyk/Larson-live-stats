const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('schedule links basketball to the scorer and ignores a cloud read after sign-out',async()=>{
 const nodes=new Map(),listeners={},filters=[];
 const node=id=>{
  if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',children:[],
   append(...children){this.children.push(...children)},replaceChildren(...children){this.children=children},
   addEventListener(event,handler){this[event]=handler}});
  return nodes.get(id);
 };
 let completeRead;
 const read=new Promise(resolve=>{completeRead=resolve});
 const query={select(){return this},eq(...filter){filters.push(filter);return this},order(){return this},limit(){return read}};
 const client={auth:{
  getUser:async()=>({data:{user:{id:'owner',email:'owner@example.com'}}}),
  onAuthStateChange(handler){listeners.auth=handler}
 },from(){return query}};
 const draft=[{id:'draft',sport:'basketball',home:'Home',away:'Visitor',date:'2026-11-09T19:00:00Z'}];
 const context=vm.createContext({
  window:{Live:{client}},document:{getElementById:node,createElement:()=>node(Symbol())},
  localStorage:{getItem:()=>JSON.stringify(draft)},URLSearchParams,setTimeout,location:{}
 });
 vm.runInContext(fs.readFileSync('assets/js/schedule.js','utf8'),context);
 await new Promise(setImmediate);
 assert.deepEqual(filters,[['owner_id','owner']]);
 const actions=node('games').children[0].children.at(-1);
 actions.children[0].click();
 const link=new URL(context.location.href,'https://example.org/');
 assert.equal(link.pathname,'/basketball.html');
 assert.equal(link.searchParams.get('home'),'Home');
 assert.equal(link.searchParams.get('away'),'Visitor');
 assert.equal(link.searchParams.get('date'),draft[0].date);
 assert.equal(link.searchParams.get('draft'),'draft');
 listeners.auth('SIGNED_OUT',null);
 completeRead({data:[{id:'private',sport:'basketball',home:'Private',away:'Hidden'}]});
 await new Promise(setImmediate);
 assert.equal(node('cloudGames').children.length,0);
 assert.match(node('cloudStatus').textContent,/Not signed in/);
});

test('prepare basketball and soccer games ahead and start each saved record once',async()=>{
 const {fixtureApp}=require('./helpers/fixture-app.cjs');
 for(const sport of ['basketball','soccer']){
  const a=fixtureApp({sport});
  a.ctx.location.assign=href=>{a.ctx.location.href=href};
  a.file('pregame.js');a.file('soccer-brand.js');a.file('soccer-clock.js');
  if(sport==='basketball'){a.file('basketball-jersey.js');a.file('basketball-box-score.js');}
  a.html(sport+'.html');
  if(sport==='basketball')a.file('cloud.js');
  await a.ready();
  a.node('home').value='Jefferson';a.node('away').value='Auburn';
  a.node('publicStart').value='2027-01-12T19:15';
  a.node('setupHalfMinutes').value='40';
  if(sport==='basketball')a.run("rosterEditors.home.load('11, Player One')");
  await a.run(sport==='soccer'?'createCloudMatch(true)':'createGame(true)');
  assert.equal(a.db.tables.live_games.length,1);
  const row=a.db.tables.live_games[0];
  assert.equal(row.state.libraryStatus,'scheduled');
  assert.equal(row.state.running,false);
  assert.match(a.ctx.location.href,/status=scheduled/);
  await a.ctx.Pregame.start(a.ctx.Live.client,'A',row.id);
  const version=row.state.version;
  await a.ctx.Pregame.start(a.ctx.Live.client,'A',row.id);
  assert.equal(row.state.version,version);
  assert.equal(row.state.liveStarted,true);
  assert.equal(row.state.running,false);
  assert.equal(row.state.home,'Jefferson');
  if(sport==='basketball')assert.equal(row.state.rosters.home[0].name,'Player One');
 }
});

test('retrying a direct scheduled game after a lost response and reload reuses its key',async()=>{
 let url=new URL('https://example.org/soccer.html?plan=1'),saved;
 const client={from(){
  const q={insert:async row=>{
   if(saved)return {error:{code:'23505'}};
   saved=structuredClone(row);throw Error('response lost');
  },select(){return q},eq(key,value){
   if(key==='state->>scheduleKey')assert.equal(value,saved.state.scheduleKey);return q;
  },maybeSingle:async()=>({data:{id:saved.id}})};
  return q;
 }};
 function page(){
  const ctx=vm.createContext({window:{},URLSearchParams,crypto:require('node:crypto'),
   document:{addEventListener(){}},location:{pathname:url.pathname,search:url.search,assign(){}},
   history:{replaceState(a,b,path){url=new URL(path,url)}}});
  vm.runInContext(fs.readFileSync('pregame.js','utf8'),ctx);
  return ctx.window.Pregame;
 }
 const state={sport:'soccer',home:'Jefferson',away:'Auburn',scheduledAt:'2027-02-03T00:00:00Z'};
 await assert.rejects(page().save(client,'A','FIRST1',{...state}),/response lost/);
 assert.ok(url.searchParams.get('scheduleRequest'));
 await page().save(client,'A','RETRY2',{...state});
 assert.equal(url.searchParams.has('scheduleRequest'),false);
});

test('scheduled practice uses the saved lineup, isolates scores and resets from the original',async()=>{
 for(const sport of ['basketball','soccer']){
  const original={sport,libraryStatus:'scheduled',home:'Jefferson',away:'Harlem',scores:{home:0,away:0},rosters:{home:[{number:'4'}]},events:[]};
  const ctx=vm.createContext({window:{},location:{search:'?practice=ABC123'},document:{addEventListener(){}},URLSearchParams,structuredClone,Live:{read:async()=>({state:original})}});
  vm.runInContext(fs.readFileSync('pregame.js','utf8'),ctx);
  const practice=await ctx.window.Pregame.practice(sport);
  assert.equal(practice.demo,true);assert.equal(practice.rosters.home[0].number,'4');
  practice.scores.home=3;practice.events.push('score');
  const reset=await ctx.window.Pregame.practice(sport);
  assert.equal(reset.scores.home,0);assert.equal(reset.events.length,0);assert.equal(original.libraryStatus,'scheduled');
  original.libraryStatus='active';await assert.rejects(ctx.window.Pregame.practice(sport),/scheduled game/);
 }
});
