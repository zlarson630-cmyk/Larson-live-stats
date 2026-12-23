// Uses public matchup/roster APIs only. Board edits are local and never touch a scored game.
(() => {
 'use strict';
 const el=id=>document.getElementById(id);
 const node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 const sides=['away','home'];
 const labels={away:'Visitor',home:'Home'};
 const fields=[['number','No.',2],['name','Player',100],['pronunciation','Pronunciation',100],['notes','On-air notes',160]];
 const cap=50, boardLimit=40;
 const rosterSources={game:'the shared game',season:'the published season roster'};
 const requested=new URLSearchParams(location.search).get('game');
 let account=null, active=null, dirty=false, loadToken=0, authReady=false;
 let model;
 const notice=text=>{el('notice').textContent=text;};
 const key=()=> 'lls-spotting-boards-v1:'+account;
 const short=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';
 function player(value){
  const row=Object.fromEntries(fields.map(([id,,max])=>[id,short(value?.[id],max)]));
  row.number=/^\d{1,2}$/.test(row.number)?row.number:'';
  return row;
 }
 function empty(){return {date:'',note:'',game:'',teams:{away:{name:'',rows:[]},home:{name:'',rows:[]}}};}
 function normalize(value){
  const board=empty();
  board.date=/^\d{4}-\d{2}-\d{2}$/.test(value?.date)?value.date:'';
  board.note=short(value?.note,160);
  board.game=/^[A-Z0-9]{6}$/.test(value?.game)?value.game:'';
  for(const side of sides){
   const t=value?.teams?.[side];
   const source=Object.hasOwn(rosterSources,t?.source)?t.source:'';
   const imported=Number.isInteger(t?.imported)&&t.imported>0?Math.min(t.imported,cap):0;
   board.teams[side]={name:short(t?.name,100),rows:(Array.isArray(t?.rows)?t.rows:[]).slice(0,cap).map(player),source,imported};
  }
  return board;
 }
 function readSaved(){
  const rows=JSON.parse(localStorage.getItem(key())||'[]');
  if(!Array.isArray(rows))throw Error('Invalid saved boards');
  return rows.filter(row=>typeof row?.id==='string').slice(0,boardLimit);
 }
 function summary(board){return (board.teams.away.name||'Visitor')+' at '+(board.teams.home.name||'Home')+(board.date?' · '+board.date:'');}
 function updateSaved(){
  const select=el('saved');
  select.replaceChildren(new Option('Open a saved board',''));
  if(!account){el('deleteBoard').disabled=true;return;}
  try{
   for(const row of readSaved())select.append(new Option(summary(normalize(row.board)),row.id));
  }catch{notice('Saved boards are unavailable in this browser. You can still print.');}
  select.value=active||'';
  el('deleteBoard').disabled=!active;
 }
 function change(){dirty=true;updatePrint();}
 function discard(){return !dirty||confirm('Discard unsaved changes to this spotting board?');}
 function input(label,value,max){
  const field=node('input');field.value=value;field.maxLength=max;field.autocomplete='off';field.setAttribute('aria-label',label);return field;
 }
 function render(){
  el('boardDate').value=model.date;el('gameNotes').value=model.note;
  el('teams').replaceChildren(...sides.map(side=>{
   const team=model.teams[side],label=labels[side];
   const card=node('section');card.className='team';card.setAttribute('aria-label',label+' roster');
   const top=node('div');top.className='team-top';
   const wrap=node('label',label+' team');
   const name=input(label+' team name',team.name,100);wrap.append(name);
   name.oninput=()=>{team.name=name.value;change();};
   const add=node('button','+ Player');add.setAttribute('aria-label','Add '+label.toLowerCase()+' player');
   add.type='button';add.disabled=team.rows.length>=cap;
   add.onclick=()=>{if(team.rows.length>=cap)return;team.rows.push(player());render();change();el(side+'-number-'+(team.rows.length-1))?.focus();};
   top.append(wrap,add);
   const grid=node('div');grid.className='roster-grid';
   for(const [,column] of fields)grid.append(node('small',column));
   grid.append(node('span'));
   team.rows.forEach((row,index)=>{
    for(const [id,col,max] of fields){
     const item=input(label+' player '+(index+1)+' '+col,row[id],max);item.id=side+'-'+id+'-'+index;
     if(id==='number'){item.inputMode='numeric';item.className='jersey';}
     item.oninput=()=>{if(id==='number')item.value=item.value.replace(/\D/g,'');row[id]=item.value;change();};
     grid.append(item);
    }
    const remove=node('button','×');remove.type='button';remove.setAttribute('aria-label','Remove '+label.toLowerCase()+' player '+(index+1));
    remove.onclick=()=>{team.rows.splice(index,1);render();change();(el(side+'-number-'+Math.min(index,team.rows.length-1))||document.querySelector('[aria-label="Add '+label.toLowerCase()+' player"]'))?.focus();};
    grid.append(remove);
   });
   card.append(top);
   if(team.source&&team.imported){
    const count=team.imported;
    const source=node('p',count+' '+(count===1?'player':'players')+' imported from '+rosterSources[team.source]+'. Confirm the active lineup.');
    source.className='hint roster-source';
    card.append(source);
   }
   card.append(grid);
   if(!team.rows.length){const hint=node('p','No players yet. Add a player or import a public matchup.');hint.className='hint';card.append(hint);}
   return card;
  }));
  updateSaved();updatePrint();
 }
 function updatePrint(){
  const host=el('printSheet');
  if(!account||!model){host.hidden=true;host.replaceChildren();return;}
  const board=normalize(model),heading=node('h1','Broadcast spotting board');
  const context=node('p',[board.date,board.note].filter(Boolean).join(' · '));
  const teams=node('div');teams.className='print-teams';
  for(const side of sides){
   const team=board.teams[side];
   const panel=node('section');panel.append(node('h2',team.name||labels[side]));
   const table=node('table');table.setAttribute('aria-label',(team.name||labels[side])+' roster');
   const head=table.createTHead().insertRow();
   for(const [,label] of fields){const th=node('th',label);th.scope='col';head.append(th);}
   const body=table.createTBody();
   const rows=team.rows.filter(row=>Object.values(row).some(Boolean));
   for(const row of rows.length?rows:Array.from({length:8},()=>player())){
    const tr=body.insertRow();
    for(const [id] of fields)tr.append(node('td',row[id]||'\u00a0'));
   }
   panel.append(table);teams.append(panel);
  }
  host.replaceChildren(heading,context,teams);host.hidden=false;
 }
 function codeFrom(text){
  const value=text.trim();if(/^[a-z0-9]{6}$/i.test(value))return value.toUpperCase();
  try{
   const url=new URL(value,location.href),code=url.searchParams.get('game');
   if((url.origin===location.origin||url.origin==='https://larsonlivestats.com')&&/^[a-z0-9]{6}$/i.test(code||''))return code.toUpperCase();
  }catch{}
  return '';
 }
 function roster(rows){
  const seen=new Set();
  return (Array.isArray(rows)?rows:[]).map(player).filter(row=>{
   if(!row.number||!row.name||seen.has(row.number))return false;
   seen.add(row.number);return true;
  }).sort((a,b)=>Number(a.number)-Number(b.number)).slice(0,cap);
 }
 function rosterRows(shared,listing){
  if(!shared.length)return listing;
  const metadata=new Map(listing.map(row=>[row.number,row]));
  return shared.map(row=>({...row,pronunciation:metadata.get(row.number)?.name===row.name?metadata.get(row.number).pronunciation:''}));
 }
 function season(date){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return '';
  const start=Number(date.slice(0,4))-(Number(date.slice(5,7))<7?1:0);
  return start+'–'+String(start+1).slice(-2);
 }
 async function importGame(code){
  if(!account)return;
  if(!code){notice('Enter a six-character game code or a Larson Live Stats game link.');return;}
  if((dirty||model.game||sides.some(side=>model.teams[side].name||model.teams[side].rows.length))&&
   !confirm('Import this matchup into a new board? The current board will be closed.'))return;
  const token=++loadToken, startedWith=account, previous=model;
  const stamp=JSON.stringify(previous);
  const current=()=>token===loadToken&&account===startedWith;
  notice('Looking up the public matchup…');
  try{
   const [gameResult,boxResult]=await Promise.allSettled([
    Live.read(Live.viewer,'media_daily_games',code),
    Live.viewer.rpc('basketball_media_box',{game_code:code})
   ]);
   if(!current())return;
   const match=gameResult.status==='fulfilled'?gameResult.value:null;
   const box=boxResult.status==='fulfilled'&&!boxResult.value.error?boxResult.value.data:null;
   if((match&&match.sport!=='basketball')||(!match&&!box)){
    notice('No public basketball matchup found. Check the code or build the board manually.');return;
   }
   const next=empty();
   next.game=code;next.date=match?.game_day||'';
   const missing=[];
   const level=typeof match?.game_level==='string'?match.game_level.toLowerCase():'';
   await Promise.all(sides.map(async side=>{
    const team=next.teams[side];
    team.name=match?.teams?.[side]?.name||box?.teams?.[side]?.name||'';
    const shared=roster(box?.teams?.[side]?.players);
    let listing=[];
    if(team.name&&season(next.date)&&['boys','girls'].includes(match?.program)&&['varsity','jv','freshman'].includes(level)){
     try{
      const rows=await SchoolDirectory.browse({team:team.name,season:season(next.date),program:match.program,level});
      const source=rows.find(row=>row.official)||(rows.length===1?rows[0]:null);
      if(source)listing=roster(BasketballRosterEditor.parse(source.roster));
     }catch{ /* Directory miss never blocks a shared box score or manual entry. */ }
    }
    team.rows=rosterRows(shared,listing);
    team.source=shared.length?'game':listing.length?'season':'';
    team.imported=team.rows.length;
    if(!team.rows.length)missing.push(side);
   }));
   if(!current())return;
   if(model!==previous||JSON.stringify(model)!==stamp){notice('The current board was edited while the matchup loaded. Import again if you still want it.');return;}
   model=normalize(next); active=null;dirty=true;render();
   notice(missing.length?'Matchup imported. Add the '+sides.filter(side=>missing.includes(side)).map(side=>labels[side].toLowerCase()).join(' and ')+' roster manually; no matching public roster was found.':'Matchup imported. Confirm both active lineups before air.');
  }catch{if(current())notice('Matchup lookup failed. Try again or build the board manually.');}
 }
 function auth(session){
  const next=session?.user?.id||null;
  if(authReady&&next===account)return;
  authReady=true;account=next;++loadToken;
  active=null;dirty=false;model=empty();notice('');
  el('editor').hidden=!account;el('boardLogin').hidden=!!account;
  el('gate').hidden=!!account;
  el('gate').textContent=Live.client?'Sign in to create a basketball spotting board.':'Sign-in is unavailable. Check your connection and reload.';
  el('gameInput').value=account?codeFrom(requested||''):'';
  render();
  if(account&&el('gameInput').value){
   let savedMatch;
   try{savedMatch=readSaved().find(row=>row.board?.game===el('gameInput').value);}catch{}
   if(savedMatch){model=normalize(savedMatch.board);active=savedMatch.id;render();notice('Saved board opened.');}
   else void importGame(el('gameInput').value);
  }
 }
 el('boardDate').oninput=event=>{model.date=event.target.value;change();};
 el('gameNotes').oninput=event=>{model.note=event.target.value;change();};
 el('importGame').onsubmit=event=>{event.preventDefault();void importGame(codeFrom(el('gameInput').value));};
 el('newBoard').onclick=()=>{if(!account||!discard())return;++loadToken;model=empty();active=null;dirty=false;el('gameInput').value='';render();notice('New board.');};
 el('saved').onchange=()=>{
  if(!account)return;
  const id=el('saved').value;
  if(!id||!discard()){el('saved').value=active||'';return;}
  try{
   const row=readSaved().find(entry=>entry.id===id);
   if(!row)throw Error();
   ++loadToken;model=normalize(row.board);active=row.id;dirty=false;el('gameInput').value=model.game;render();notice('Saved board opened.');
  }catch{notice('That board is no longer available in this browser.');}
 };
 el('saveBoard').onclick=()=>{
  if(!account)return;
  const board=normalize(model);
  if(!sides.some(side=>board.teams[side].name)){notice('Enter at least one team name before saving.');return;}
  try{
   const rows=readSaved().filter(row=>row.id!==active);
   if(rows.length>=boardLimit){notice('This browser has 40 boards saved. Delete one before saving another.');return;}
   const id=active||crypto.randomUUID();
   localStorage.setItem(key(),JSON.stringify([{id,board},...rows]));
   active=id;dirty=false;updateSaved();notice('Saved in this browser.');
  }catch{notice('Could not save in this browser. You can still use Print / PDF.');}
 };
 el('deleteBoard').onclick=()=>{
  if(!account||!active||!confirm('Delete this saved board from this browser?'))return;
  try{
   const rows=readSaved().filter(row=>row.id!==active);
   localStorage.setItem(key(),JSON.stringify(rows));
   ++loadToken;model=empty();active=null;dirty=false;el('gameInput').value='';render();notice('Saved board deleted.');
  }catch{notice('Could not delete the saved board.');}
 };
 el('printBoard').onclick=()=>{if(account){updatePrint();window.print();}};
 window.addEventListener('beforeprint',updatePrint);
 window.addEventListener('beforeunload',event=>{if(account&&dirty){event.preventDefault();event.returnValue='';}});
 if(window.Live?.client)Live.client.auth.onAuthStateChange((_event,session)=>{
  // Do not run Supabase requests inside its auth lock.
  setTimeout(()=>auth(session),0);
 });
 else auth(null);
})();
