const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

test('player lookup keeps team and jersey distinct and highlights linked credits and substitutions', () => {
 const nodes = new Map();
 function element() {
  return {value:'',children:[],append(child){this.children.push(child);},replaceChildren(...children){this.children=children;},
   addEventListener(){},querySelector(){return {};},classList:{toggle(key,value){this[key]=value;}}};
 }
 function el(id) { if(!nodes.has(id)) nodes.set(id,element()); return nodes.get(id); }
 const events = [
  {kind:'miss',team:'home',scorer:'01',block:{team:'away',player:'01'},rebound:{team:'home',player:'00'}},
  {kind:'score',team:'away',scorer:'00',assist:'01'},
  {kind:'turnover',team:'home',player:'0',steal:{team:'away',player:'01'}},
  {kind:'substitution',team:'home',in:'01, 00',out:'0, 25'}
 ];
 const context = {el,state:{events},id:'test',window:{},document:{createElement:element},Option:class{},SoccerBrand:{name:(_,side)=>side}};
 vm.runInNewContext(fs.readFileSync('basketball-jersey.js','utf8')+fs.readFileSync('basketball-player-lookup.js','utf8'),context);
 const rows = el('events').children = events.map(element);
 context.window.updateFlowPlayerLookup();
 const matches = () => rows.map(row=>row.classList['player-match']);
 el('flowPlayerNumber').value='1'; el('flowPlayerNumber').oninput();
 assert.deepEqual(matches(),[true,true,true,true]);
 el('flowPlayerPick').value='away:1'; el('flowPlayerPick').onchange();
 assert.deepEqual(matches(),[true,true,true,false]);
 el('flowPlayerPick').value='home:00'; el('flowPlayerPick').onchange();
 assert.deepEqual(matches(),[true,false,false,true]);
 el('flowPlayerNumber').value='0'; el('flowPlayerNumber').oninput();
 assert.deepEqual(matches(),[false,false,true,true]);
 el('flowPlayerClear').onclick();
 assert.deepEqual(matches(),[false,false,false,false]);
});
