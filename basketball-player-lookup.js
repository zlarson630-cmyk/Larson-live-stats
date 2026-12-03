(() => {
 const pick = el('flowPlayerPick'), number = el('flowPlayerNumber'), team = el('flowPlayerTeam');
 let currentGame, optionsKey, credits = [];

 function participants(play) {
  const result = new Set();
  function add(side, value) {
   if (['home','away'].includes(side) && /^\d{1,2}$/.test(String(value))) {
    result.add(side + ':' + basketballJerseyLabel(value));
   }
  }
  const shot = play.kind === 'score' || play.kind === 'miss';
  add(play.team, shot ? play.scorer : play.player);
  if (play.kind === 'score') add(play.team, play.assist);
  for (const detail of ['block','rebound','steal']) {
   if (play[detail]) add(play[detail].team, play[detail].player);
  }
  if (play.kind === 'substitution') {
   for (const value of [play.in, play.out]) {
    String(value || '').split(/[,\s]+/).forEach(jersey => add(play.team, jersey));
   }
  }
  return result;
 }

 function highlight() {
  const jersey = basketballJerseyLabel(number.value.trim());
  const rows = el('events').children;
  let count = 0;
  credits.forEach((players, index) => {
   const match = !!jersey && (team.value ? [team.value] : ['home','away']).some(side => players.has(side + ':' + jersey));
   rows[index]?.classList.toggle('player-match', match);
   if (match && (!el('flaggedOnly').checked || state.events[index].needsReview)) count++;
  });
  pick.value = jersey && team.value ? team.value + ':' + jersey : '';
  el('flowPlayerCount').textContent = jersey ? count + ' matching ' + (count === 1 ? 'play' : 'plays') : '';
 }
 window.updateFlowPlayerLookup = () => {
  if (currentGame !== id) { number.value = ''; team.value = ''; currentGame = id; }
  credits = state.events.map(participants);
  const choices = new Map();
  for (const side of ['away','home']) {
   for (const p of state.rosters?.[side] || []) {
    if (/^\d{1,2}$/.test(String(p.number))) choices.set(side + ':' + basketballJerseyLabel(p.number), p.name || '');
   }
  }
  for (const play of credits) for (const key of play) if (!choices.has(key)) choices.set(key, '');
  const names = {away: SoccerBrand.name(state,'away'), home: SoccerBrand.name(state,'home')};
  const key = JSON.stringify([names, [...choices]]);
  if (key !== optionsKey) {
   optionsKey = key;
   pick.replaceChildren(new Option('Choose player',''));
   for (const side of ['away','home']) {
    team.querySelector('option[value="'+side+'"]').textContent = names[side];
    const group = document.createElement('optgroup');
    group.label = names[side];
    const players = [...choices].filter(([key]) => key.startsWith(side + ':'));
    players.sort(([a],[b]) => Number(a.split(':')[1]) - Number(b.split(':')[1]) || a.localeCompare(b));
    for (const [key,name] of players) group.append(new Option('#'+key.split(':')[1]+' '+name,key));
    pick.append(group);
   }
  }
  highlight();
 };
 pick.onchange = () => {
  const [side,jersey] = pick.value.split(':');
  team.value = side; number.value = jersey || ''; highlight();
 };
 number.oninput = team.onchange = highlight;
 el('flaggedOnly').addEventListener('change',highlight);
 el('flowPlayerClear').onclick = () => { number.value = ''; team.value = ''; highlight(); };
})();
