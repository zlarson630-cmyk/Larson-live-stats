// Per-game player edits. Compare the original player before merging into the latest game.
const GamePlayers=(()=>{
 function update(game,side,original,number,name,inactive){
  if(!['home','away'].includes(side)||game.finished||['trash','completed'].includes(game.libraryStatus))throw Error('This roster is closed.');
  if(!/^\d{1,2}$/.test(number)||!name.trim())throw Error('Enter a jersey number and player name.');
  const roster=(game.rosters||={})[side]||=[];
  const jersey=basketballJerseyLabel(number);
  const player=original&&roster.find(p=>String(p.number)===String(original.number));
  if(original&&(!player||player.name!==original.name||!!player.inactive!==!!original.inactive))throw Error('This player changed. Reopen the roster to edit.');
  if(roster.some(p=>p!==player&&basketballJerseyLabel(p.number)===jersey))throw Error('That jersey is already in use.');
  if(!player&&roster.length>=50)throw Error('This roster already has 50 players.');
  if(player&&basketballJerseyLabel(player.number)!==jersey)wfRenumberPlayer(game,side,player.number,jersey);
  const target=player||{number:jersey};
  target.name=name.trim();
  if(inactive)target.inactive=true;else delete target.inactive;
  if(!player)roster.push(target);
 }
 function open(game,side,number,save){
  const dialog=document.createElement('dialog');
  dialog.style.cssText='width:min(400px,92vw);max-height:85dvh;overflow:auto;padding:18px;border-radius:12px';
  dialog.innerHTML='<form style="display:grid;gap:10px"><h2>Game roster</h2><label>Team <select name="side"></select></label><label>Player <select name="player"></select></label><label>Jersey number <input name="jersey" inputmode="numeric" pattern="[0-9]{1,2}" maxlength="2" required></label><label>Name <input name="playerName" maxlength="100" required></label><label><input type="checkbox" name="inactive" style="width:auto"> Mark inactive</label><p role="status" aria-live="polite"></p><button type="submit">Save player</button> <button type="button">Close</button></form>';
  document.body.append(dialog);
  const form=dialog.querySelector('form'),f=form.elements,status=form.querySelector('[role=status]');
  const close=form.querySelector('[type=button]');
  let original,busy=false;
  for(const t of ['home','away'])f.side.add(new Option(game[t]||t,t));
  function selectPlayer(){
   original=structuredClone((game.rosters?.[side]||[]).find(p=>String(p.number)===f.player.value)||null);
   f.jersey.value=original?.number??'';f.playerName.value=original?.name||'';f.inactive.checked=!!original?.inactive;status.textContent='';
  }
  function list(selected){
   f.side.value=side;f.player.replaceChildren();
   const players=game.rosters?.[side]||[];
   for(const p of players)f.player.add(new Option('#'+basketballJerseyLabel(p.number)+' '+(p.name||'')+(p.inactive?' (inactive)':''),String(p.number)));
   f.player.add(new Option('+ Add player',''));
   f.player.value=selected===undefined?String(players[0]?.number??''):String(selected??'');selectPlayer();
  }
  list(number);
  f.side.onchange=()=>{side=f.side.value;list();};f.player.onchange=selectPlayer;
  close.onclick=()=>dialog.close();dialog.onclose=()=>dialog.remove();dialog.oncancel=e=>{if(busy)e.preventDefault();};
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   const jersey=f.jersey.value.trim(),name=f.playerName.value.trim(),inactive=f.inactive.checked;
   const change=s=>update(s,side,original,jersey,name,inactive);
   busy=true;for(const field of f)field.disabled=true;
   try{change(structuredClone(game));game=await save(change);dialog.close();}
   catch(error){status.textContent=error.message;}
   finally{busy=false;for(const field of f)field.disabled=false;}
  };
  dialog.showModal();if(number===null)f.jersey.focus();
 }
 return {open,update};
})();
