// Public basketball listings use upcoming until a scorer starts the game.
function basketballPregameLabel(start,status='upcoming',sport='basketball',now=Date.now()){
 const tip=Date.parse(start);
 if(sport!=='basketball'||!['scheduled','upcoming'].includes(status)||!Number.isFinite(tip)||now<tip-30*60000)return '';
 if(now>tip){
  const day=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago'});
  if(day.format(now)!==day.format(tip))return '';
 }
 return 'Pre-game';
}
