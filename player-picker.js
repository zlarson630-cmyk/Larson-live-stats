// One tap selects a player. A canceled pick never commits a play.
window.pickScorerPlayer = function({title,players,skip='',exclude='',manual=true}){
 const dialog=document.createElement('dialog');
 dialog.className='scorer-player-picker';dialog.setAttribute('aria-label',title);
 const heading=document.createElement('h2');heading.textContent=title;
 const grid=document.createElement('div');grid.className='jersey-grid';
 dialog.append(heading,grid);
 document.body.append(dialog);
 return new Promise(resolve=>{
  let result=null;
  function choose(value){result=value;dialog.close();}
  function button(parent,label,onClick){
   const b=document.createElement('button');b.type='button';b.textContent=label;
   b.onclick=onClick;parent.append(b);return b;
  }
  for(const {id,name} of players){
   if(id===exclude)continue;
   const b=button(grid,'',()=>choose(id));
   const number=document.createElement('strong');number.textContent='#'+id;
   const label=document.createElement('span');label.textContent=name||'';
   b.append(number,label);
  }
  if(manual){
   const form=document.createElement('form'), input=document.createElement('input'),use=document.createElement('button');
   input.placeholder='Jersey #';input.setAttribute('aria-label','Jersey number');input.inputMode='numeric';
   input.required=true;input.pattern='[0-9]{1,3}';input.maxLength=3;
   use.textContent='Use jersey';form.append(input,use);dialog.append(form);
   form.onsubmit=e=>{e.preventDefault();if(input.value!==exclude)choose(input.value);else input.select();};
  }
  if(skip)button(dialog,skip,()=>choose(''));
  button(dialog,'Cancel',()=>choose(null));
  dialog.addEventListener('close',()=>{dialog.remove();resolve(result);},{once:true});
  dialog.showModal();
 });
};
