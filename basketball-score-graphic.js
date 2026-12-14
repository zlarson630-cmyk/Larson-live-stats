/* Scorer-only, read-only export. Never publishes or changes the game. */
const BasketballScoreGraphic=(()=>{
 const sides=['away','home'];
 const validScore=n=>Number.isSafeInteger(n)&&n>=0;
 function stage(game){
  if(!game||!sides.every(t=>validScore(game.scores?.[t])))return null;
  if(game.libraryStatus==='completed')return 'final';
  if(['scheduled','trash'].includes(game.libraryStatus))return null;
  const end=basketballRegulationPeriods(game.clockFormat)/2;
  if(game.period===end&&remaining(game)===0)return 'halftime';
  if(game.period===end+1&&!game.running&&remaining(game)===basketballPeriodSeconds(game)&&
     !(game.events||[]).some(e=>e.period>end))return 'halftime';
  return null;
 }
 function model(game){
  const moment=stage(game);
  if(!moment)return null;
  const end=moment==='halftime'?basketballRegulationPeriods(game.clockFormat)/2:
   Math.max(1,Number(game.period)||1);
  const events=(game.events||[]).filter(e=>Number.isInteger(e.period)&&e.period>=1&&e.period<=end);
  const scoped={...game,events};
  const {totals,teams,periods}=basketballBoxScore(scoped);
  const coverage=basketballBoxCoverage(scoped);
  const labels=Array.from({length:end},(_,i)=>basketballPeriodLabel(game,i+1));
  const bothComplete=sides.every(t=>teams[t].pts===game.scores[t]);
  const mode=coverage.makesOnly?'MAKES TRACKED':game.statCoveragePartial?'RECORDED STATS ONLY':'GAME STATS';
  return {moment,labels,mode,date:game.scheduledAt||game.finalAt||null,venue:game.venue||null,
   teams:sides.map(t=>{
    const brand=game.teamBrands?.[t]||{},score=game.scores[t],stats=teams[t];
    const known=stats.pts===score;
    const name=SoccerBrand.name(game,t)||(t==='home'?'Home':'Away');
    const entries=Object.entries(totals[t]).filter(([n,p])=>/^\d{1,2}$/.test(n)&&p.pts>0)
      .sort((a,b)=>b[1].pts-a[1].pts||Number(a[0])-Number(b[0])||a[0].localeCompare(b[0]));
    const leaders=coverage.players&&known?entries.slice(0,5).map(([num,player])=>{
     const rosterName=(game.rosters?.[t]||[]).find(v=>String(v.number)===num)?.name;
     return {name:rosterName||'#'+basketballJerseyLabel(num),points:player.pts,
      detail:coverage.advanced?[player.reb+' REB',player.ast+' AST']:[]};
    }):[];
    const shots=coverage.makesOnly
     ? [['2-PT MADE',stats.fgm-stats.tm],['3-PT MADE',stats.tm],['FT MADE',stats.ftm]]
     : [['FIELD GOALS',stats.fgm,stats.fga],['3-POINTERS',stats.tm,stats.ta],['FREE THROWS',stats.ftm,stats.fta]];
    const advanced=coverage.advanced?[['REBOUNDS',stats.reb],['ASSISTS',stats.ast],['STEALS',stats.stl],['BLOCKS',stats.blk],['TURNOVERS',stats.to]]:[];
    return {name,short:brand.shortName||name,score,known,periods:labels.map((_,i)=>known?(periods[t][i+1]||0):null),
     accent:[brand.scheme?.accent,brand.scheme?.jersey,game.colors?.[t]].find(v=>/^#[\da-f]{6}$/i.test(v||'')),
     logo:game.logos?.[t]||brand.logo||'',stats:bothComplete?[...shots,...advanced.filter(([,v])=>Number.isInteger(v))]:[],
     leaders};
   })};
 }
 const logoCache=new Map();
 function logoSource(raw){
  if(/^data:image\/(png|jpeg|webp);base64,[a-z\d+/=]+$/i.test(raw)&&raw.length<400001)return raw;
  try{const url=new URL(raw,location.href);if(url.protocol==='https:'||url.origin===location.origin&&url.protocol==='http:')return url.href;}catch{}
  return '';
 }
 function getLogo(raw){
  const src=raw&&logoSource(raw);
  if(!src)return null;
  if(!logoCache.has(src)){
   if(logoCache.size>=24)logoCache.delete(logoCache.keys().next().value);
   const img=new Image();
   img.crossOrigin='anonymous';img.referrerPolicy='no-referrer';img.src=src;
   logoCache.set(src,img);
  }
  const img=logoCache.get(src);
  return img.complete&&img.naturalWidth>0?img:null;
 }
 function prime(game){for(const t of sides)getLogo(game?.logos?.[t]||game?.teamBrands?.[t]?.logo);}
 function draw(ctx,card,logos=[]){
  const W=1080,left=54,right=1026,center=540;
  const ink='#f7f8fb',muted='#b9c3d4',line='#344052',red='#ff5165';
  const rect=(x,y,w,h,fill)=>{ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);};
  const text=(value,x,y,size,o={})=>{
   const {color=ink,align='left',max,regular=false,condensed=false}=o;
   let s=String(value??'').trim();
   ctx.font=(regular?'400 ':'700 ')+size+'px '+(condensed?'Barlow Condensed, Barlow, Arial':'Barlow, Arial');
   if(max&&ctx.measureText(s).width>max){while(s&&ctx.measureText(s+'…').width>max)s=Array.from(s).slice(0,-1).join('');s+='…';}
   ctx.textAlign=align;ctx.fillStyle=color;ctx.fillText(s,x,y);
  };
  const statsRows=card.teams[0].stats.length;
  const leaderRows=Math.max(...card.teams.map(t=>t.leaders.length));
  const statsEnd=608+(statsRows?66+statsRows*51:42);
  const H=statsEnd+(leaderRows?103+leaderRows*48:38)+67;
  ctx.canvas.width=W;ctx.canvas.height=H;
  rect(0,0,W,H,'#10151e');rect(17,17,W-34,H-34,'#151e2c');
  const glow=ctx.createLinearGradient(17,95,W-17,550);
  glow.addColorStop(0,'#202c3d');glow.addColorStop(1,'#10151f');
  ctx.fillStyle=glow;ctx.fillRect(17,85,W-34,505);
  ctx.save();ctx.beginPath();ctx.rect(17,85,W-34,505);ctx.clip();
  ctx.strokeStyle='#ffffff12';ctx.lineWidth=4;
  for(const r of [110,292,346]){ctx.beginPath();ctx.arc(center,340,r,0,Math.PI*2);ctx.stroke();}
  rect(17,338,W-34,4,'#ffffff0d');ctx.restore();
  rect(17,17,W-34,6,red);
  const d=new Date(card.date||NaN);
  const date=Number.isFinite(d.getTime())?new Intl.DateTimeFormat('en-US',{month:'short',day:'numeric',timeZone:'America/Chicago'}).format(d):'';
  text([card.venue,date].filter(Boolean).join('  /  ').toUpperCase()||'BASKETBALL GAME REPORT',center,64,26,{align:'center',color:muted,max:900});
  text(card.moment.toUpperCase(),center,164,77,{color:red,align:'center',condensed:true,max:520});
  const tied=card.teams[0].score===card.teams[1].score;
  const winner=card.teams[card.teams[0].score>card.teams[1].score?0:1];
  text(tied?'TIED GAME':card.moment==='final'?winner.short+' WINS':winner.short+' LEADS',center,207,26,{align:'center',max:460});
  card.teams.forEach((t,i)=>{
   const x=i?842:238,accent=t.accent||(i?'#ff5165':'#6aa5ff'),img=logos[i];
   rect(x-54,234,108,4,accent);
   if(img){
    const scale=Math.min(120/img.naturalWidth,110/img.naturalHeight);
    const w=img.naturalWidth*scale,h=img.naturalHeight*scale;
    ctx.drawImage(img,x-w/2,300-h/2,w,h);
   } else {
    const initials=t.name.split(/\s+/).slice(0,3).map(w=>Array.from(w)[0]).join('').toUpperCase();
    text(initials,x,322,60,{align:'center',condensed:true,max:120});
   }
   text(t.name.toUpperCase(),x,394,39,{align:'center',condensed:true,max:280});
   text(t.score,x,511,118,{align:'center',condensed:true});
   text(i?'HOME':'AWAY',x,550,21,{align:'center',color:muted});
  });
  const shown=card.labels.slice(0,7);
  if(card.labels.length>7)shown.push('OT+');
  const gap=Math.min(52,326/(shown.length+1));
  const start=center-(shown.length*gap)/2;
  text('PERIOD SCORES',center,353,20,{align:'center',color:muted});
  shown.forEach((label,i)=>text(label,start+(i+1)*gap,391,20,{align:'center',color:muted}));
  card.teams.forEach((t,i)=>{
   const y=424+i*34;
   text(i?'HOME':'AWAY',start-8,y,16,{align:'right',condensed:true,max:45});
   shown.forEach((label,k)=>{
    const v=label==='OT+'&&t.known?t.periods.slice(k).reduce((sum,n)=>sum+n,0):t.periods[k];
    text(v??'—',start+(k+1)*gap,y,24,{align:'center'});
   });
  });
  rect(left,585,right-left,2,line);
  if(statsRows){
   text(card.mode,center,633,26,{align:'center',color:muted});
   card.teams.forEach((t,i)=>{
    const x=i?559:54,edge=i?1026:521,accent=t.accent||(i?'#ff5165':'#6aa5ff');
    t.stats.forEach(([label,n,d],row)=>{
     const y=682+row*51;
     text(label,x+7,y,25,{condensed:true,max:270});
     text(d==null?n:n+'–'+d,edge-7,y,26,{align:'right'});
     if(d>0){
      rect(x+7,y+9,edge-x-14,5,line);
      if(n>0)rect(x+7,y+9,(edge-x-14)*Math.min(n/d,1),5,accent);
     } else rect(x+7,y+11,edge-x-14,1,line);
    });
   });
  }else text('Detailed stats unavailable for this score',center,626,24,{align:'center',color:muted});
  if(leaderRows){
   rect(left,statsEnd,right-left,2,line);
   text('SCORING LEADERS',center,statsEnd+43,27,{align:'center',color:muted});
   card.teams.forEach((t,i)=>{
    const x=i?565:60,edge=i?1020:515,accent=t.accent||(i?'#ff5165':'#6aa5ff');
    text(t.short.toUpperCase(),x,statsEnd+75,23,{color:muted,max:450});
    rect(x,statsEnd+86,edge-x,3,accent);
    if(!t.leaders.length)text('No player scoring recorded',x,statsEnd+122,25,{color:muted,max:450});
    t.leaders.forEach((player,index)=>{
     const y=statsEnd+119+48*index;
     const detail=player.detail.join('  /  ');
     text(player.name,x,y,29,{condensed:true,max:detail?253:367});
     if(detail)text(detail,edge-74,y,20,{condensed:true,align:'right',color:muted,max:124});
     text(player.points+' PTS',edge,y,24,{condensed:true,align:'right',max:67});
     rect(x,y+12,edge-x,1,line);
    });
   });
  }
  rect(left,H-72,right-left,2,line);
  text('LARSON LIVE STATS',center,H-33,22,{align:'center',color:muted,condensed:true});
 }
 return {stage,model,prime,getLogo,draw};
})();
let basketballGraphicExporting=false,basketballGraphicFonts=false;
function renderBasketballScoreGraphicActions(report=basketballPdfGame()){
 const moment=BasketballScoreGraphic.stage(report);
 el('basketballHalftimeGraphic').hidden=moment!=='halftime';
 el('basketballFinalGraphic').hidden=moment!=='final';
 if(report){
  BasketballScoreGraphic.prime(report);
  if(!basketballGraphicFonts&&document.fonts){
   basketballGraphicFonts=true;
   Promise.allSettled([document.fonts.load('700 77px Barlow Condensed'),document.fonts.load('700 25px Barlow')]);
  }
 }
}
async function exportBasketballScoreGraphic(moment){
 if(basketballGraphicExporting)return;
 if(pendingWrites||basketballConflict){scorerToast('Wait for the score to finish saving, then try again.',true);return;}
 const game=basketballPdfGame(),card=BasketballScoreGraphic.model(game);
 if(!card||card.moment!==moment)return;
 basketballGraphicExporting=true;
 try{
  const canvas=document.createElement('canvas');
  const logos=card.teams.map(t=>BasketballScoreGraphic.getLogo(t.logo));
  BasketballScoreGraphic.draw(canvas.getContext('2d'),card,logos);
  const stem=card.teams.map(t=>t.short).join('-at-').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,90)||'basketball';
  const filename=stem+'-'+moment+'.png';
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
  if(!blob)throw Error('Image could not be exported.');
  const file=new File([blob],filename,{type:'image/png'});
  if(navigator.canShare?.({files:[file]})){
   try{await navigator.share({files:[file]});return;}
   catch(error){if(error.name==='AbortError')return;}
  }
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
  scorerToast('Score graphic downloaded');
 }catch{scorerToast('Could not export the score graphic. Try again.',true);}
 finally{basketballGraphicExporting=false;}
}
