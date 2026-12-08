(() => {
 const demos = {
  basketball: ['Basketball','First team to 10 points or three minutes of game clock','basketball.html?demo=1'],
  soccer: ['Soccer','Three minutes of game clock','soccer.html?demo=1'],
  volleyball: ['Volleyball','Five rallies','volleyball.html?demo=1'],
  wrestling: ['Wrestling','One completed bout','wrestling.html?demo=late'],
  football: ['Football','Three drives. Use End drive when possession changes','field-sports.html?sport=football&demo=1'],
  baseball: ['Baseball','One inning, including both halves','field-sports.html?sport=baseball&demo=1'],
  softball: ['Softball','One inning, including both halves','field-sports.html?sport=softball&demo=1']
 };
 const sport = new URLSearchParams(location.search).get('sport');
 const el = id => document.getElementById(id);
 if (!Object.hasOwn(demos,sport)) {
  el('description').textContent = 'Choose a sport from All sport demos.';
  return;
 }
 const [name,limit,route] = demos[sport];
 el('title').textContent = name + ' test game';
 el('description').textContent = limit + '. Try the scorer with a fictional lineup. Your plays stay out of live scores.';
 el('consent').hidden = false;
 let frame;
 function end(completed) {
  if (!frame) return;
  frame.remove(); frame = null;
  el('session').hidden = true;
  el('intro').hidden = false;
  el('title').textContent = completed ? 'Demo complete' : 'Demo ended';
  el('description').textContent = (completed ? limit + '. ' : '') + 'Your practice results have been discarded.';
  el('finished').hidden = false;
  el('consent').reset();
  el('consent').querySelector('button').textContent = 'Restart demo';
  el('title').tabIndex = -1; el('title').focus();
 }
 el('consent').onsubmit = event => {
  event.preventDefault();
  if (frame) return;
  el('badge').textContent = name + ' demo · Unsaved';
  frame = document.createElement('iframe');
  frame.title = name + ' practice scorer';
  frame.setAttribute('sandbox','allow-scripts allow-forms allow-modals');
  frame.src = route + '&trial=1';
  el('intro').hidden = true; el('session').hidden = false;
  el('session').append(frame); frame.focus();
 };
 el('exit').onclick = () => end(false);
 window.addEventListener('message', e => {
  if (frame && e.source === frame.contentWindow && e.origin === 'null') {
   if (e.data === 'trial-complete') end(true);
   if (e.data === 'trial-exit') end(false);
  }
 });
 window.addEventListener('pagehide', () => end(false));
})();
