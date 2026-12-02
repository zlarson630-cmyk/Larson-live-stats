(() => {
  const panel = document.querySelector('#schoolAccess details');
  const client = window.Live?.client;
  if (!panel || !client) return;
  const form = document.querySelector('#approveRole');
  const fields = form.elements;
  const roleText = document.querySelector('#schoolRole');
  const status = document.querySelector('#approvalStatus');
  let generation = 0;
  const byId = id => document.getElementById(id);
  const request = byId('requestRole');
  const more = byId('moreUsers');
  const label = role => role === 'director' ? 'Athletic director' : role === 'coach' ? 'Coach' : 'Official scorer';
  function clearLists() {
    for (const id of ['roleInbox','userDirectory','requestRole']) byId(id).hidden = true;
    for (const id of ['inboxRows','directoryRows','myRequests']) byId(id).replaceChildren();
    more.hidden = true;
  }
  function item(parent, tag, text) {
    const el = document.createElement(tag);
    el.textContent = text;
    parent.append(el);
    return el;
  }
  async function loadUsers(token) {
    const list = byId('directoryRows');
    more.disabled = true;
    try {
      const {data,error} = await client.rpc('admin_account_directory_with_coaches',{page_offset:list.children.length});
      if (token !== generation) return;
      if (error) throw error;
      for (const user of data) {
        const roles = [user.admin && 'Administrator', ...user.coach.map(s=>'Coach · '+s), ...user.director.map(s=>'AD · '+s), ...user.scorer.map(s=>'Official scorer · '+s)].filter(Boolean);
        item(list,'li',[user.email,roles.join(', ') || 'Fan',user.confirmed ? '' : 'Email unconfirmed'].filter(Boolean).join(' — '));
      }
      more.hidden = data.length < 50;
    } catch(err) { if(token===generation) status.textContent=err.message; }
    finally { if(token===generation) more.disabled=false; }
  }
  more.onclick = () => loadUsers(generation);
  async function updateRequest(button, rpc, args) {
    const token = generation;
    button.disabled = true;
    try {
      const {error} = await client.rpc(rpc,args);
      if(token!==generation) return;
      if(error) throw error;
      await refresh();
    } catch(err) { if(token===generation) status.textContent=err.message; }
    finally { button.disabled=false; }
  }
  request.onsubmit = event => {
    event.preventDefault();
    updateRequest(request.querySelector('button'),'request_school_access',{
      school_name:request.elements.school.value.trim(), requested_role:request.elements.role.value
    });
  };
  async function loadInbox(token,reviewer) {
    const {data,error} = await client.rpc('school_access_inbox');
    if(token!==generation) return;
    if(error) { status.textContent=error.message; return; }
    const inbox = byId('inboxRows');
    for(const row of data) {
      const description = label(row.role_name)+' · '+row.school;
      if(row.mine) { item(byId('myRequests'),'li',description+' · '+row.status); continue; }
      const line = item(inbox,'p',row.email+' · '+description+' ');
      for(const approve of [true,false]) {
        const button = item(line,'button',approve?'Approve':'Decline');
        button.onclick = () => updateRequest(button,'review_school_access',{request_id:row.request_id,approve});
      }
    }
    if(reviewer && !inbox.children.length) item(inbox,'p','No pending requests.');
    byId('roleInbox').hidden=!reviewer;
  }
  async function refresh() {
    const token = ++generation;
    clearLists();
    form.hidden = true;
    status.textContent = '';
    roleText.textContent = 'Loading account access…';
    const { data, error } = await client.rpc('my_school_access');
    if (token !== generation) return;
    if (error) { roleText.textContent = 'Could not load account access.'; return; }
    const roles = [];
    if (data.admin) roles.push('Administrator');
    if (data.director.length) roles.push('Athletic director · ' + data.director.join(', '));
    if (data.coach?.length) roles.push('Coach · ' + data.coach.join(', '));
    if (data.scorer.length) roles.push('Official scorer · ' + data.scorer.join(', '));
    roleText.textContent = roles.join(' / ') || 'Fan';
    fields.role.value = 'scorer';
    fields.role.querySelector('[value="director"]').disabled = !data.admin;
    fields.schoolName.disabled = !data.admin;
    fields.schoolName.parentElement.hidden = !data.admin;
    fields.assignedSchool.replaceChildren(...data.director.map(school => new Option(school, school)));
    fields.assignedSchool.parentElement.hidden = data.admin;
    form.hidden = !data.admin && !data.director.length;
    request.hidden = data.admin;
    byId('userDirectory').hidden = !data.admin;
    await Promise.all([loadInbox(token,!form.hidden),data.admin && loadUsers(token)]);
  }
  panel.addEventListener('toggle', () => { if (panel.open) refresh(); });
  if (location.hash === '#schoolAccess') panel.open = true;
  client.auth.onAuthStateChange(() => {
    generation++;
    clearLists();
    request.reset();
    form.reset();
    form.hidden = true;
    roleText.textContent = status.textContent = '';
    if (panel.open) setTimeout(refresh, 0);
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const token = generation;
    const school = fields.schoolName.disabled ? fields.assignedSchool.value : fields.schoolName.value.trim();
    button.disabled = true;
    try {
      const {error} = await client.rpc('approve_school_access', {
        account_email: fields.email.value.trim(), requested_role: fields.role.value, school_name: school
      });
      if (token !== generation) return;
      if (error) throw error;
      const message = fields.role.selectedOptions[0].text + ' approved for ' + school + '.';
      await refresh();
      status.textContent = message;
      fields.email.value = '';
    } catch (err) {
      if (token === generation) status.textContent = err.message;
    } finally { button.disabled = false; }
  });
})();
