const OWNER='00000000-0000-4000-8000-000000000001';
const PLAYER='00000000-0000-4000-8000-000000000011';
const key=y=>`example school|boys|${y}–${String(y+1).slice(-2)}|varsity`;
function fixture(){
 const memberships=[2024,2025,2026].map(y=>({owner_id:OWNER,season_key:key(y),player_id:PLAYER,name:'Example Player',number:y===2026?'11':'3',version:1}));
 const imports=[{id:'import-2024',owner_id:OWNER,season_key:key(2024),player_id:PLAYER,totals:{pts:286,reb:90},expected_games:2,source:'Fictional test summary',verified:true,version:1},{id:'import-2025',owner_id:OWNER,season_key:key(2025),player_id:PLAYER,totals:{pts:472},expected_games:2,source:'Fictional test summary',verified:true,version:1}];
 const manual=[22,19,26,21].map((pts,i)=>({id:'tournament-'+i,owner_id:OWNER,season_key:key(2026),game_day:`2026-11-${23+i}`,opponent:'Tournament '+i,points:70,opponent_points:60,players:[{player_id:PLAYER,name:'Example Player',number:'11',stats:{pts,reb:3,ast:2}}],version:1}));
 const live={id:'LIVE05',game_day:'2026-12-02',opponent:'Home opener',points:64,opponent_points:52,mode:'streamlined',partial:false,phone:false,attempts:false,players:[{number:'11',name:'Example Player',stats:{pts:28,fgm:12,tm:2,ftm:2,pf:0}}]};
 return {active_season_year:2026,players:[{id:PLAYER,owner_id:OWNER,name:'Example Player',school:'example school',program:'boys',first_season:2024,graduation_year:2028,version:1}],memberships,imports,reconciliations:[],records:[],seasons:[2024,2025,2026].map(y=>({season_key:key(y),roster:`${y===2026?'11':'3'}, Example Player`,finals:y===2026?[live]:[],manual:y===2026?manual:[],game_revision:'revision-'+y}))};
}
module.exports={OWNER,PLAYER,key,fixture};
