(() => {
  'use strict';
  const el = id => document.getElementById(id);
  const client = window.Live?.client;
  const status = message => { el('notice').textContent = message; };
  let accountId, registering = true, editing, logo = null, imageVersion = 0, saving = false;
  let request = 0, pendingId;
  function authMode(create) {
    registering = create;
    el('authTitle').textContent = create ? 'Create your account' : 'Sign in to Larson Live Stats';
    el('authSubmit').textContent = create ? 'Create account' : 'Sign in';
    el('toggle').textContent = create ? 'Already registered? Sign in' : 'Need an account? Sign up';
    el('password').autocomplete = create ? 'new-password' : 'current-password';
    el('password').minLength = create ? 8 : 1;
  }
  el('toggle').onclick = () => authMode(!registering);
  el('authForm').onsubmit = async event => {
    event.preventDefault();
    el('authFields').disabled = true;
    const credentials = {email:el('email').value.trim(), password:el('password').value};
    try {
      const response = registering
        ? await client.auth.signUp({...credentials, options:{emailRedirectTo:new URL('league-setup.html',location.href).href}})
        : await client.auth.signInWithPassword(credentials);
      if (response.error) throw response.error;
      el('password').value = '';
      if (!response.data.session) {
        authMode(false);
        status('Check your email to confirm your account, then sign in here.');
      }
    } catch (error) { status(error.message); }
    finally { el('authFields').disabled = false; }
  };
  function showLogo(value) {
    logo = value;
    el('preview').hidden = el('remove').hidden = !value;
    if (value) el('preview').src = value;
    else el('preview').removeAttribute('src');
  }
  function openEditor(league) {
    imageVersion++;
    editing = league;
    pendingId = league?.id || crypto.randomUUID();
    el('setup').reset();
    el('fields').disabled = el('save').disabled = false;
    el('name').value = league?.name || '';
    el('conference').value = league?.conference || '';
    el('teams').value = (league?.teams || []).join('\n');
    showLogo(league?.logo || null);
    el('formTitle').textContent = league ? 'Edit league' : 'Create new league';
    el('save').textContent = league ? 'Save changes' : 'Create league';
    el('editor').hidden = false;
    el('dashboard').hidden = true;
    status('League settings are private to your account.');
    el('name').focus();
  }
  async function listLeagues(message = '') {
    const ticket = ++request;
    el('editor').hidden = true;
    el('dashboard').hidden = false;
    el('list').replaceChildren();
    status('Loading your leagues…');
    try {
      const {data,error} = await client.from('league_setups').select('id,name,conference,teams,logo,revision').order('name');
      if (ticket !== request || !accountId) return;
      if (error) throw error;
      for (const league of data) {
        const button = document.createElement('button');
        button.className = 'league';
        if (league.logo) {
          const image = new Image();
          image.className = 'logo'; image.alt = ''; image.src = league.logo;
          button.append(image);
        }
        button.append(document.createTextNode(league.name+' · '+league.teams.length+' teams'));
        button.onclick = () => openEditor(league);
        el('list').append(button);
      }
      if (el('editor').hidden) status(message || (data.length ? 'Choose a league to edit its setup.' : 'Create your first basketball league.'));
    } catch (error) { if (ticket === request) status(error.message); }
  }
  el('create').onclick = () => openEditor(null);
  el('cancel').onclick = () => { imageVersion++; listLeagues(); };
  el('remove').onclick = () => {
    imageVersion++; el('upload').value = ''; showLogo(null); el('save').disabled = false;
  };
  el('upload').onchange = async () => {
    const version = ++imageVersion, file = el('upload').files[0];
    if (!file) { el('save').disabled = false; return; }
    el('save').disabled = true;
    let url;
    try {
      if (!['image/png','image/jpeg','image/webp'].includes(file.type)) throw Error('Choose a PNG, JPEG, or WebP logo.');
      const image = new Image();
      url = URL.createObjectURL(file); image.src = url; await image.decode();
      if (version !== imageVersion) return;
      const canvas = document.createElement('canvas'), scale = Math.min(1,256/Math.max(image.width,image.height));
      canvas.width = Math.max(1,Math.round(image.width*scale)); canvas.height = Math.max(1,Math.round(image.height*scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      showLogo(canvas.toDataURL('image/png')); status('Logo ready. Save the league to keep it.');
    } catch (error) {
      if (version === imageVersion) { el('upload').value = ''; status(error.message); }
    } finally {
      if (url) URL.revokeObjectURL(url);
      if (version === imageVersion) el('save').disabled = false;
    }
  };
  el('setup').onsubmit = async event => {
    event.preventDefault();
    if (!accountId || saving || el('save').disabled) return;
    const owner = accountId, name = el('name').value.trim();
    const teams = el('teams').value.split(/\r?\n/).map(n=>n.trim()).filter(Boolean);
    if (!name) return status('Enter a league name.');
    if (new Set(teams.map(n=>n.toLowerCase())).size !== teams.length) return status('Enter each team only once.');
    if (teams.length > 200 || teams.some(n=>n.length>100)) return status('Use up to 200 teams with names of 100 characters or fewer.');
    const payload = {name,conference:el('conference').value.trim(),teams,logo};
    el('fields').disabled = saving = true;
    try {
      const table = client.from('league_setups');
      const write = editing ? table.update({...payload,revision:editing.revision+1}).eq('id',editing.id).eq('revision',editing.revision)
        : table.insert({...payload,id:pendingId});
      const {data,error} = await write.select('id').maybeSingle();
      if (accountId !== owner) return;
      if (!editing && error?.code === '23505') { await listLeagues('Check your saved league before retrying.'); return; }
      if (error) throw error;
      if (!data) throw Error('This league changed in another session. Cancel and reopen it before saving.');
      await listLeagues(name+' saved.');
    } catch (error) { if (accountId === owner) status(error.message); }
    finally { saving = false; el('fields').disabled = false; }
  };
  if (!client) { status('The account service could not load. Refresh to try again.'); return; }
  client.auth.onAuthStateChange((_event,session) => {
    const id = session?.user?.id || null;
    if (id === accountId) return;
    accountId = id; request++; imageVersion++;
    editing = null; el('setup').reset(); showLogo(null); el('list').replaceChildren();
    el('editor').hidden = el('dashboard').hidden = true; el('account').hidden = Boolean(id);
    if (id) setTimeout(()=>{ if(accountId === id) listLeagues(); },0);
    else status('Use your Larson Live Stats account to set up a league.');
  });
})();
