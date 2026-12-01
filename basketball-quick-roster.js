/* Quick Roster Editor — basketball. Game edits persist through the normal cloud write queue. */
(()=>{
let side='home',busy=false,editingGame,original;
const $=id=>document.getElementById(id);
const panel=document.createElement('div');
panel.id='quickRosterPanel';panel.className='qr-overlay';panel.hidden=true;
panel.innerHTML='<div class="qr-sheet" role="dialog" aria-modal="true" aria-label="Quick Roster Editor"><div class="qr-top"><div><small>LARSON LIVE STATS · BASKETBALL</small><h2>Quick Roster Editor</h2></div><button id="qrClose" type="button">✕ Close</button></div><div class="qr-tabs"><button id="qrHome" type="button">Home</button><button id="qrAway" type="button">Visitor</button></div><p class="qr-note">Save Game Roster updates this game only. The clock keeps its current state.</p><div id="qrEditor"></div><div class="qr-staff"><label><span id="qrCoachLabel">Coaches</span><textarea id="qrCoaches" rows="2" placeholder="One name per line"></textarea></label><label>Game officials<textarea id="qrOfficials" rows="2" placeholder="One name per line"></textarea></label></div><div class="qr-actions"><button id="qrSave" class="primary" type="button">Save Game Roster</button></div><p id="qrStatus" role="status" aria-live="polite"></p></div>';
document.body.append(panel);
const css=document.createElement('style');css.textContent=`
.qr-overlay[hidden]{display:none!important}.qr-overlay{position:fixed;inset:0;z-index:45;background:#080f1be8;display:flex;justify-content:center;align-items:center;padding:10px}
.qr-sheet{width:min(850px,100%);max-height:95dvh;overflow:auto;background:#182438;border:1px solid #65748a;border-top:6px solid #c91c2b;border-radius:14px;padding:15px;color:#fff;box-shadow:0 20px 60px #0009}
.qr-staff{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px}.qr-staff textarea{width:100%;min-height:3.5em;display:block}.qr-top,.qr-tabs,.qr-actions{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.qr-top h2{margin:3px 0;font-size:26px}.qr-top small{color:#f19ba4;letter-spacing:.1em}.qr-note{font-size:12px;color:#c1cede}.qr-tabs button{flex:1}.qr-tabs .selected{background:#b62d43}.qr-actions{margin-top:12px}.qr-actions button{flex:1;min-width:155px}.qr-sheet button:disabled{opacity:.5}.qr-sheet #qrStatus{min-height:18px;font-size:13px}.qr-sheet #qrStatus.error{color:#ff9aa5}@media(max-width:550px){.qr-sheet{padding:9px}.qr-actions button{min-width:125px;font-size:12px}}
`;document.head.append(css);
const editor=BasketballRosterEditor.mount($('qrEditor'),{label:'Game roster'});
const button=document.createElement('button');button.id='quickRosterOpen';button.type='button';button.textContent='✎ Rosters';button.onclick=()=>open('home');
const tabs=document.querySelector('#app > .row');if(tabs)tabs.append(button);
function status(t,error=false){$('qrStatus').textContent=t;$('qrStatus').classList.toggle('error',error)}
function read(){
 editingGame=id;
 original={roster:structuredClone(state.rosters?.[side]||[]),coaches:state.coaches?.[side]||'',officials:state.officials||''};
 editor.setPlayers(original.roster);
 $('qrCoaches').value=original.coaches;
 $('qrOfficials').value=original.officials;
 $('qrCoachLabel').textContent=(side==='home'?'Home':'Visitor')+' coaches';
 paint();
}
function changedStaff(){return $('qrCoaches').value!==original.coaches||$('qrOfficials').value!==original.officials;}
function open(which){if(!state||!canWrite()){scorerToast('Sign in as game owner to edit rosters',true);return}side=which;panel.hidden=false;read();status('Unsaved changes remain here until you choose Save.')}
function close(){if(busy)return;panel.hidden=true}
function setSide(which){if(which===side)return;if((editor.changed()||changedStaff())&&!confirm('Discard unsaved roster edits?'))return;side=which;read();status('')}
function paint(){
 $('qrHome').textContent='Home · '+(state?.home||'');$('qrAway').textContent='Visitor · '+(state?.away||'');
 $('qrHome').classList.toggle('selected',side==='home');$('qrAway').classList.toggle('selected',side==='away');
}
async function save(){
 if(busy)return;let next;try{next=editor.players()}catch(e){status(e.message,true);return}
 if(!canWrite()){status('You must be the game owner.',true);return}
 const coaches=$('qrCoaches').value.trim(),officials=$('qrOfficials').value.trim();
 const rosterChanged=editor.changed();
 if(editingGame!==id){status('Reopen the editor for the current game.',true);return}
 busy=true;panel.querySelectorAll('button,input,textarea').forEach(field=>field.disabled=true);status('Saving game roster…');
 try{
  const ok=await write(game=>{
   if(rosterChanged){
    const current=game.rosters?.[side]||[];
    if(JSON.stringify(current)!==JSON.stringify(original.roster))throw Error('Roster changed on another device. Reopen the editor to review.');
    const nextNumbers=new Set(next.map(player=>player.number));
    const removed=new Set(current.filter(p=>!nextNumbers.has(String(p.number))).map(p=>basketballJerseyLabel(p.number)));
    const used=[...(game.startingLineups?.[side]||[])];
    for(const play of game.events||[]){
     if(play.team===side)used.push(play.scorer,play.assist,play.player,...String(play.out||'').split(', '),...String(play.in||'').split(', '));
     for(const credit of [play.rebound,play.block,play.steal])if(credit?.team===side)used.push(credit.player);
    }
    if(used.some(n=>removed.has(basketballJerseyLabel(n))))throw Error('Keep the jersey numbers of starters and players with recorded plays.');
    const byNumber=new Map(current.map(p=>[String(p.number),p]));
    game.rosters={...game.rosters,[side]:next.map(p=>({...byNumber.get(p.number),...p,pronunciation:p.pronunciation||''}))};
   }
   if(coaches!==original.coaches){
    if((game.coaches?.[side]||'')!==original.coaches)throw Error('Coaches changed on another device. Reopen the editor to review.');
    game.coaches={...game.coaches,[side]:coaches};
   }
   if(officials!==original.officials){
    if((game.officials||'')!==original.officials)throw Error('Officials changed on another device. Reopen the editor to review.');
    game.officials=officials;
   }
  });
  if(!ok)throw Error('Game roster did not save. Review the save message before retrying.');
  read();
  status('Game roster saved. Existing plays and statistics preserved.');
 }catch(e){status(e.message,true)}
 finally{busy=false;panel.querySelectorAll('button,input,textarea').forEach(field=>field.disabled=field.classList.contains('bre-add')&&editor.rowCount()>=50)}
}
$('qrClose').onclick=close;$('qrHome').onclick=()=>setSide('home');$('qrAway').onclick=()=>setSide('away');$('qrSave').onclick=save;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden)close()});
})();
