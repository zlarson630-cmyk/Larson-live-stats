/* Shared player rows for basketball game setup, saved seasons, and game edits. */
window.BasketballRosterEditor=(()=>{
 const fields=[
  ['number','Jersey #'],['name','Name'],['height','Height'],['weight','Weight'],
  ['position','Position'],['year','Year'],['pronunciation','Pronunciation']
 ];
 // Keep the original text storage and first five columns, with two optional columns appended.
 const storageKeys=['number','name','height','year','pronunciation','weight','position'];
 const publicKeys=['number','name','height','year'];
 const maxPlayers=50;
 const jersey=/^\d{1,2}$/;
 const clean=value=>String(value??'').trim();
 const safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const active=row=>fields.some(([key])=>clean(row[key]));
 function parseLine(line){
  // Recognize quoted fields without treating an unquoted inches mark as CSV quoting.
  return Array.from(line.matchAll(/(?:^|[,\t]) *(?:"((?:[^"]|"")*)" *(?=[,\t]|$)|([^,\t]*))/g),
   match=>clean(match[1]===undefined?match[2]:match[1].replace(/""/g,'"')));
 }
 function parse(text){
  return String(text??'').split(/\r?\n/).map(parseLine).filter(cells=>jersey.test(cells[0]))
   .slice(0,maxPlayers).map(cells=>Object.fromEntries(storageKeys.map((key,i)=>[key,cells[i]||''])));
 }
 function serialize(rows,keys=storageKeys){
  return rows.map(row=>{
   const cells=keys.map(key=>clean(row[key]).replace(/[\r\n]+/g,' '));
   while(cells.length>2&&!cells.at(-1))cells.pop();
   return cells.map(value=>/[,\t]|^"/.test(value)?'"'+value.replace(/"/g,'""')+'"':value).join(', ');
  }).join('\n');
 }
 function validate(rows,{allowLegacyNames=false}={}){
  const players=[],numbers=new Set();
  for(const [index,row] of rows.entries()){
   if(!active(row))continue;
   const player=Object.fromEntries(storageKeys.map(key=>[key,clean(row[key])]));
   if(!jersey.test(player.number))throw Error('Player '+(index+1)+': enter a one- or two-digit jersey number.');
   if(!player.name&&!(allowLegacyNames&&row._legacyNameless===player.number))throw Error('Player '+(index+1)+': enter a name.');
   const number=basketballJerseyLabel(player.number);
   if(numbers.has(number))throw Error('Player '+(index+1)+': jersey #'+number+' is already in use.');
   numbers.add(number);
   players.push(player);
  }
  return players;
 }
 function mount(host,{label,onChange=()=>{}}={}){
  host.classList.add('basketball-roster-editor');
  host.innerHTML='<p class="small bre-help">Start with a jersey number and name. Other fields are optional.</p><div class="bre-scroll"><table aria-label="'+safe(label)+'"><thead><tr>'+fields.map(([key,title],i)=>'<th scope="col" class="bre-'+key+(i>4?' bre-extra':'')+'">'+title+'</th>').join('')+'<th scope="col"><span class="bre-sr">Remove player</span></th></tr></thead><tbody></tbody></table></div><div class="bre-actions"><button type="button" class="bre-add">+ Add player</button><label><input type="checkbox" class="bre-details"> Show year and pronunciation</label></div>';
  const body=host.querySelector('tbody'),addButton=host.querySelector('.bre-add'),details=host.querySelector('.bre-details');
  let rows=[],changed=false;
  function focus(index,key='number'){body.querySelector('[data-row="'+index+'"][data-key="'+key+'"]')?.focus()}
  function paint(){
   body.innerHTML=rows.map((row,index)=>'<tr>'+fields.map(([key,title],i)=>'<td class="bre-'+key+(i>4?' bre-extra':'')+'"><input type="text" aria-label="Player '+(index+1)+' '+title+'" data-row="'+index+'" data-key="'+key+'" autocomplete="off" '+(key==='number'?'inputmode="numeric" maxlength="2" ':'')+'value="'+safe(row[key])+'"></td>').join('')+'<td><button type="button" data-remove="'+index+'" aria-label="Remove player '+(index+1)+'">×</button></td></tr>').join('');
   addButton.disabled=rows.length>=maxPlayers;
  }
  function notify(){changed=true;onChange()}
  function add(){
   if(rows.length>=maxPlayers)return;
   rows.push({});paint();focus(rows.length-1);
  }
  function setPlayers(players){
   rows=players.slice(0,maxPlayers).map(player=>({...player,...(!clean(player.name)?{_legacyNameless:clean(player.number)}:{})}));
   if(!rows.length)rows.push({});
   changed=false;paint();
  }
  details.onchange=()=>host.classList.toggle('bre-show-details',details.checked);
  addButton.onclick=add;
  body.addEventListener('input',event=>{
   const {row,key}=event.target.dataset;
   if(!key||!rows[row])return;
   rows[row][key]=event.target.value;
   notify();
  });
  body.addEventListener('click',event=>{
   const {remove}=event.target.dataset;
   if(remove===undefined)return;
   const [removed]=rows.splice(Number(remove),1);
   if(!rows.length)rows.push({});
   paint();focus(Math.min(Number(remove),rows.length-1));
   if(active(removed))notify();
  });
  body.addEventListener('keydown',event=>{
   const {row,key}=event.target.dataset;
   if(event.key!=='Enter'||event.isComposing||!key)return;
   event.preventDefault();
   if(+row+1<rows.length)focus(+row+1);else add();
  });
  setPlayers([]);
  return {setPlayers,load:text=>setPlayers(parse(text)),players:()=>validate(rows,{allowLegacyNames:true}),
   preview:()=>rows.filter(row=>jersey.test(clean(row.number))),hasRows:()=>rows.some(active),changed:()=>changed,rowCount:()=>rows.length,focus:()=>focus(0)};
 }
 return {mount,parse,serialize,publicKeys,validate};
})();
