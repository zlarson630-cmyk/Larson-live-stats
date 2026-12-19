'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../spotting-board.js'),'utf8');
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.value='';this.hidden=false;this.textContent='';this.attrs={};}
 setAttribute(key,value){this.attrs[key]=value;}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=nodes;}
 createTHead(){const e=new Element('thead');this.append(e);return e;}
 createTBody(){const e=new Element('tbody');this.append(e);return e;}
 insertRow(){const e=new Element('tr');this.append(e);return e;}
}
const flatten=e=>[e,...e.children.flatMap(flatten)];
async function mount({owner='acct1',game='',match,box,listing,read,confirm=()=>true}={}){
 const ids=new Map('gate boardLogin editor saved newBoard saveBoard printBoard deleteBoard importGame gameInput notice boardDate gameNotes teams printSheet'.split(' ').map(id=>[id,new Element()]));
 const storage=new Map(),events=new Map(),queries=[];
 const document={createElement:tag=>new Element(tag),getElementById:id=>ids.get(id)||flatten(ids.get('teams')).find(e=>e.id===id)};
 let auth, print=0;
 const win={addEventListener:(name,cb)=>events.set(name,cb),print:()=>print++};
 const Live={viewer:{rpc:async()=>({data:box})},client:{auth:{onAuthStateChange:fn=>{auth=fn;}}},read:read|| (async(_v,table,code)=>{queries.push([table,code]);return match;})};
 win.Live=Live;
 const ctx={window:win,document,Live,Option:class extends Element{constructor(text,value){super('option');this.textContent=text;this.value=value;}},
  location:{href:'https://larsonlivestats.com/spotting-board.html',origin:'https://larsonlivestats.com',search:game?'?game='+game:''},
  SchoolDirectory:{browse:async filter=>{queries.push(filter);return typeof listing==='function'?listing(filter):listing||[];}},
  BasketballRosterEditor:{parse:rows=>rows},URL,URLSearchParams,confirm,crypto:{randomUUID:()=> 'local-board'},setTimeout,
  localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
 vm.runInNewContext(source,ctx);
 const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
 const session=async id=>{auth('SIGNED_IN',id?{user:{id}}:null);await tick();};
 await session(owner);
 return {field:document.getElementById,session,tick,queries,storage,print:()=>print,events};
}
const game={sport:'basketball',teams:{away:{name:'Visitors'},home:{name:'Hosts'}},game_day:'2026-12-19',program:'girls',game_level:'Varsity'};
const box={teams:{away:{players:[{number:'21',name:'Second'},{number:'02',name:'<em>First</em>'},{number:'team',name:'Team'},{number:'8',name:null}]},home:{players:[]}}};
test('signed-out game links cannot read game data or display/print a board',async()=>{
 const ui=await mount({owner:null,game:'ABC123',match:game,box});
 assert.equal(ui.field('editor').hidden,true);
 assert.equal(ui.field('boardLogin').hidden,false);
 ui.field('printBoard').onclick();
 assert.equal(ui.print(),0);
 assert.deepEqual(ui.queries,[]);
});
test('imports named shared players in jersey order, safely as text, with exact season fallback',async()=>{
 const ui=await mount({game:'ABC123',match:game,box,listing:({team})=>team==='Hosts'?[{official:true,roster:[{number:'4',name:'Home Four'}]}]:[]});
 assert.equal(ui.field('away-number-0').value,'02');
 assert.equal(ui.field('away-name-0').value,'<em>First</em>');
 assert.equal(ui.field('away-number-1').value,'21');
 assert.equal(ui.field('away-number-2'),undefined);
 assert.equal(ui.field('home-name-0').value,'Home Four');
 assert.ok(ui.queries.some(item=>item.team==='Hosts'&&item.season==='2026–27'&&item.level==='varsity'&&item.program==='girls'));
 assert.ok(flatten(ui.field('printSheet')).some(item=>item.tag==='td'&&item.textContent==='<em>First</em>'));
 assert.ok(!flatten(ui.field('printSheet')).some(item=>item.tag==='em'));
});
test('saves, restores, prints, deletes and separates accounts on a shared browser',async()=>{
 const ui=await mount({game:'ABC123',match:game,box});
 const field=ui.field('away-notes-0');field.value='Test storyline';field.oninput();
 ui.field('saveBoard').onclick();
 assert.equal(ui.field('saved').value,'local-board');
 ui.field('printBoard').onclick();
 assert.equal(ui.print(),1);
 await ui.session('acct2');
 assert.equal(ui.field('saved').children.length,1);
 assert.equal(ui.field('away-notes-0').value,'');
 await ui.session('acct1');
 assert.equal(ui.field('saved').value,'local-board');
 assert.equal(ui.field('away-notes-0').value,'Test storyline');
 ui.field('deleteBoard').onclick();
 assert.equal(ui.field('saved').children.length,1);
 await ui.session(null);
 assert.equal(ui.field('printSheet').hidden,true);
 assert.equal(ui.field('printSheet').children.length,0);
});
test('missing roster is explicit and a manual player can be added',async()=>{
 const ui=await mount({game:'ABC123',match:game,box,listing:[{official:false,roster:[]},{official:false,roster:[]}]});
 assert.match(ui.field('notice').textContent,/home roster manually/);
 const add=flatten(ui.field('teams')).find(e=>e.attrs['aria-label']==='Add home player');
 Element.prototype.focus=function(){};
 add.onclick();
 const field=ui.field('home-number-0');field.value='x9';field.oninput();
 assert.equal(field.value,'9');
});
test('an account change invalidates an in-flight matchup before it populates the board',async()=>{
 let finish;
 const ui=await mount({game:'ABC123',box,read:()=>new Promise(resolve=>{finish=resolve;})});
 await ui.session(null);
 finish(game);await ui.tick();
 assert.equal(ui.field('editor').hidden,true);
 assert.equal(ui.field('printSheet').children.length,0);
});
test('shows each import source and count without adding unconfirmed season players',async()=>{
 const partial={teams:{away:{players:[{number:'02',name:'First'}]},home:{players:[]}}};
 const ui=await mount({game:'ABC123',match:game,box:partial,listing:({team})=>[{official:true,roster:team==='Visitors'
  ? [{number:'02',name:'First',pronunciation:'FURST'},{number:'12',name:'Not confirmed'}]
  : [{number:'4',name:'Home Four'},{number:'5',name:'Home Five'}]}]});
 const findCopy=()=>flatten(ui.field('teams')).filter(e=>e.className==='hint roster-source').map(e=>e.textContent);
 const expected=['1 player imported from the shared game. Confirm the active lineup.',
  '2 players imported from the published season roster. Confirm the active lineup.'];
 assert.equal(ui.field('away-number-1'),undefined);
 assert.equal(ui.field('away-pronunciation-0').value,'FURST');
 assert.deepEqual(findCopy(),expected);
 ui.field('saveBoard').onclick();
 await ui.session(null);
 await ui.session('acct1');
 assert.deepEqual(findCopy(),expected);
});
