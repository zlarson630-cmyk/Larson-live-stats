const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const script=fs.readFileSync('profile.js','utf8');
function harness({user=null,preview=false,rows=[],storageEntries=[],deferred=null}={}){
 const nodes=new Map(),storage=new Map(storageEntries),listeners={};
 const node=id=>{if(!nodes.has(id)){const e={value:'',hidden:false,dataset:{},style:{},children:[],text:'',set textContent(v){this.text=v;this.children=[]},get textContent(){return this.text},append(...v){this.children.push(...v)},setAttribute(){},addEventListener(k,v){this[k]=v}};nodes.set(id,e)}return nodes.get(id)};
 let current=user;const queryCalls=[],removed=new Set();
 const client={rpc:async name=>({data:name==="has_season_preview"&&preview}),auth:{getSession:async()=>({data:{session:current?{user:current}:null}}),onAuthStateChange(fn){listeners.auth=fn},signOut:async()=>{current=null;listeners.auth('SIGNED_OUT',null);return {}}},from(table){let deleting=false;const q={select(){return q},
 upsert(row){removed.add(row.team_key);return {error:null}},
 delete(){deleting=true;return q},
 eq(k,v){queryCalls.push([table,k,v]);if(deleting&&k==='team_key')removed.delete(v);return q},order(){return q},async range(start,end){if(table==='account_season_teams')return {data:[]};if(table==='removed_profile_teams')return {data:[...removed].map(team_key=>({team_key}))};return deferred?await deferred:{data:rows.slice(start,end+1).map(r=>({owner_id:current?.id,...r}))}}};return q}};
 const ctx=vm.createContext({window:{},document:{body:{dataset:{},hasAttribute:()=>true},createElement:()=>node(Symbol()),getElementById:node,querySelector:()=>node('header')},localStorage:{get length(){return storage.size},key:i=>[...storage.keys()][i],getItem:k=>storage.get(k)||null},setTimeout,URLSearchParams,encodeURIComponent,console});ctx.window=ctx;ctx.addEventListener=()=>{};ctx.Live={client};node('profileSport').value='all';vm.runInContext(script,ctx);
 return {ctx,node,storage,queryCalls,async flush(){await new Promise(r=>setTimeout(r,15))},signOut:()=>node('profileSignOut').onclick()};
}
test('signed-out profile does not list old browser-only games as account history',async()=>{const h=harness({storageEntries:[['lls-game-OLD123',JSON.stringify({home:'Old',away:'Game'})]]});await h.flush();assert.equal(h.node('gamesCount').textContent,0);assert.match(h.node('profileIdentity').textContent,/Signed out/);});
test('account games use access-controlled paginated reads, correct sport links and account status',async()=>{const h=harness({user:{id:'A',email:'z@example.com'},rows:[{id:'ABC123',state:{sport:'soccer',home:'Home',away:'Away',scores:{home:1,away:0}},updated_at:'2026-11-06T12:00:00Z'}]});await h.flush();assert.deepEqual(h.queryCalls,[['removed_profile_teams','owner_id','A'],['account_season_teams','owner_id','A']]);assert.equal(h.node('gamesCount').textContent,1);assert.match(h.node('profileIdentity').textContent,/Signed in as z@example.com/);assert.equal(h.ctx.ProfileData.href({id:'ABC123',sport:'soccer',source:'account'}),'soccer.html?game=ABC123');assert.equal(h.node('profileLogin').hidden,true);assert.equal(h.ctx.document.body.dataset.auth,'signed-in');});
test('signing out hides private games and an in-flight read cannot restore them',async()=>{let release;const pending=new Promise(r=>release=r);const h=harness({user:{id:'A',email:'a@example.com'},deferred:pending});await h.flush();await h.signOut();assert.equal(h.ctx.document.body.dataset.auth,'signed-out');release({data:[{id:'SECRET',state:{home:'Private',away:'Hidden'}}]});await h.flush();assert.equal(h.node('gamesCount').textContent,0);assert.match(h.node('profileIdentity').textContent,/Signed out/);});
test('search filters cloud game history',async()=>{const h=harness({user:{id:'A'},rows:[{id:'ABC123',state:{home:'Safe',away:'Team'}}]});await h.flush();assert.equal(h.node('gamesCount').textContent,1);h.node('profileSearch').value='missing';h.node('profileSearch').input();assert.equal(h.node('profileGames').children[0].textContent,'No matching games.');});

test('history labels final and unpublished games correctly and filters volleyball',async()=>{
 const state={home:'Home',away:'Away',scores:{home:2,away:0}};
 const h=harness({user:{id:'A'},rows:[
  {id:'BASKET',state:{...state,libraryStatus:'completed'}},
  {id:'VOLLEY',state:{...state,sport:'volleyball',finished:true}},
  {id:'VTRASH',state:{...state,sport:'volleyball',libraryStatus:'trash'}}
 ]});
 await h.flush();
 const cards=h.node('profileGames').children;
 assert.ok(cards.find(card=>card.children.some(child=>child.textContent==='Game BASKET')).children.some(child=>child.textContent==='0 – 2 · Final'));
 h.node('profileSport').value='volleyball';
 h.node('profileSport').change();
 const volleyball=h.node('profileGames').children;
 assert.equal(volleyball.length,2);
 assert.ok(volleyball.every(card=>card.children.some(child=>child.textContent==='Volleyball')));
 const unpublished=volleyball.find(card=>card.children.some(child=>child.textContent.includes('Unpublished')));
 assert.ok(unpublished);
 assert.ok(!unpublished.children.some(child=>child.href));
});

test('trash and restore preserve final status, stop a running clock, and retry a concurrent score',async()=>{
 const {ctx}=harness();
 let state={home:'Home',away:'Away',scores:{home:1,away:0},seconds:120,running:true,startedAt:Date.now()-2000,version:1};
 let conflicts=1,writes=0;
 const client={from(){
  let pending;
  const q={eq(){return q},is(){return q},update({state}){pending=state;return q;},
   maybeSingle:async()=>({data:{state}}),
   select(){
    if(!pending)return q;
    writes++;
    if(conflicts-- >0){
     state={...state,scores:{home:3,away:0},version:2};
     return Promise.resolve({data:[]});
    }
    state=pending;
    return Promise.resolve({data:[{state}]});
   }};
  return q;
 }};
 const action=trash=>ctx.ProfileData.setGameTrash(client,'A','ABC123',trash,()=>true);
 await action(true);
 assert.equal(writes,2);
 assert.equal(state.libraryStatus,'trash');
 assert.equal(state.scores.home,3);
 assert.equal(state.running,false);
 assert.ok(state.seconds<=118);
 await action(false);
 assert.equal(state.libraryStatus,'active');
 state={...state,libraryStatus:'completed'};
 await action(true);
 await action(false);
 assert.equal(state.libraryStatus,'completed');
 state={sport:'soccer',seconds:120,clockMode:'up',running:true,startedAt:Date.now()-2000,version:4};
 await action(true);
 assert.equal(state.libraryStatus,'trash');
 assert.ok(state.seconds>=122);
 await action(false);
 assert.equal(state.libraryStatus,'active');
});

test('season and game rosters share their team card and player search finds it',async()=>{
 const state={home:'Jefferson',away:'Guilford',teamSeasons:{home:{season:'2026-2027',program:'boys',level:'varsity'}},rosters:{home:[{number:'11',name:'Jordan Robinson'}]}};
 const h=harness({user:{id:'A'},rows:[{id:'ABC123',state}]});
 await h.flush();
 const {rosters,teams}=h.ctx.ProfileData;
 const games=[{id:'ABC123',sport:'basketball',state}];
 const grouped=teams([{name:'Jefferson'}],games,rosters(games,{
  'jefferson|boys|2026–27':'11, Jordan Robinson',
  'soccer|auburn|girls|2026–27':'9, Casey Young',
 }));
 assert.deepEqual(Array.from(grouped,t=>t.name),['auburn','Guilford','Jefferson']);
 assert.deepEqual(Array.from(grouped[2].rosters,r=>r.kind),['Season roster','Game roster']);
 h.node('profileSearch').value='robinson';
 h.node('profileSearch').input();
 const [card]=h.node('profileTeams').children;
 assert.equal(h.node('profileTeams').children.length,1);
 assert.match(card.children[0].textContent,/2026–2027.*boys.*basketball.*varsity.*Jefferson/);
 assert.match(card.children[2].children[0].textContent,/Game roster.*ABC123/);
});

test('remove and restore a team independently of saved games',async()=>{
 const h=harness({user:{id:'A'},rows:[
  {id:'GAME01',state:{home:'Central',away:'West'}},
  {id:'GAME02',state:{home:'Old',away:'Fake',libraryStatus:'trash'}}
 ]});
 await h.flush();
 const cards=()=>h.node('profileTeams').children;
 assert.deepEqual(cards().map(c=>c.children[0].textContent),['Year unspecified · basketball · Central','Year unspecified · basketball · West']);
 await cards()[0].children.at(-1).onclick();
 assert.equal(h.node('teamsCount').textContent,1);
 assert.equal(h.node('gamesCount').textContent,2);
 h.node('teamListView').value='removed';h.node('teamListView').change();
 assert.match(cards()[0].children[0].textContent,/Central$/);
 await cards()[0].children.at(-1).onclick();
 assert.equal(h.node('teamsCount').textContent,2);
});

test('filters season squads without duplicating their shared game',async()=>{
 const home={season:'2026–27',program:'girls',level:'jv'};
 const h=harness({user:{id:'A'},rows:[{id:'MATCH1',state:{home:'Central',away:'West',teamSeasons:{home,away:home},teamBrands:{home:{state:'IL',conference:'NIC-10'}}}}]});
 await h.flush();
 for(const [key,value] of [['season','2026–2027'],['level','jv'],['league','NIC-10'],['state','IL']]){
  const el=h.node('teamFilter-'+key);el.value=value;el.change();
 }
 assert.equal(h.node('seasonGameLinks').children.length,1);
 assert.match(h.node('seasonGameLinks').children[0].textContent,/West at Central/);
 assert.equal(h.node('profileTeams').children.length,1);
 assert.match(h.node('profileTeams').children[0].children[0].textContent,/Central/);
});

test('explicit brand and season team persist in the view with zero or more games',async()=>{
 const h=harness(),row={name:'Jefferson',season:'2026–27',sport:'basketball',program:'boys',level:'varsity',brand_id:'wing'};
 const brands=[{id:'wing',name:'J-Hawks',logo:'https://example.org/j.png'}];
 const teams=h.ctx.ProfileData.teams(brands,[],[],[row]);
 assert.equal(teams.length,1);assert.equal(teams[0].brand.logo,brands[0].logo);
 const merged=h.ctx.ProfileData.teams(brands,[{id:'G',sport:'basketball',state:{home:'Jefferson',away:'East',teamSeasons:{home:row}}}],[],[row]);
 const team=merged.find(t=>t.name==='Jefferson');
 assert.equal(merged.length,2);assert.equal(team.games.length,1);assert.equal(team.brand.id,'wing');
});

test('assigned scorer sees Start scoring on the original game, owner keeps assignment and trash controls',async()=>{
 const game={id:'SHARED',owner_id:'A',scorer_email:'alex@example.com',state:{sport:'basketball',home:'Jefferson',away:'Harlem',libraryStatus:'scheduled'}};
 for(const id of ['A','B']){
  const h=harness({user:{id},rows:[game]});await h.flush();
  function labels(n){return [n.textContent,...n.children.flatMap(labels)]}
  const text=labels(h.node('profileGames'));
  assert.ok(text.includes('Start scoring'));
  assert.equal(text.includes('Move to Trash'),id==='A');
  assert.equal(text.includes('Scorer · alex@example.com'),id==='A');
  assert.equal(text.includes('Assigned to score'),id==='B');
 }
});

test('My Rosters filters boys and girls within the selected season',async()=>{
 const rows=['boys','girls'].map(program=>({
  id:program,state:{home:'Jefferson',teamSeasons:{home:{program,season:'2026–27',level:'varsity'}}}
 }));
 const h=harness({user:{id:'A'},rows});
 await h.flush();
 const program=h.node('teamFilter-program');
 const season=h.node('teamFilter-season');
 season.value='2026–2027';
 for(const value of ['girls','boys','']){
  program.value=value;
  program.change();
  const titles=h.node('profileTeams').children.map(card=>card.children[0].textContent);
  assert.equal(titles.length,value?1:2);
  if(value)assert.ok(titles[0].includes(value));
 }
});

test('season preview link appears only for the enabled account and disappears at sign-out',async()=>{
 const normal=harness({user:{id:'A'}}),owner=harness({user:{id:'B'},preview:true});
 await Promise.all([normal.flush(),owner.flush()]);
 assert.equal(normal.node('seasonPreviewLink').hidden,true);
 assert.equal(owner.node('seasonPreviewLink').hidden,false);
 await owner.signOut();
 assert.equal(owner.node('seasonPreviewLink').hidden,true);
});
