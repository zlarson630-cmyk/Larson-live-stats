(() => {
  const panel = document.querySelector('#schoolAccess details');
  const client = window.Live?.client;
  if (!panel || !client) return;
  const form = document.querySelector('#approveRole');
  const fields = form.elements;
  const roleText = document.querySelector('#schoolRole');
  const status = document.querySelector('#approvalStatus');
  let generation = 0;
  async function refresh() {
    const token = ++generation;
    form.hidden = true;
    status.textContent = '';
    roleText.textContent = 'Loading account access…';
    const { data, error } = await client.rpc('my_school_access');
    if (token !== generation) return;
    if (error) { roleText.textContent = 'Could not load account access.'; return; }
    const roles = [];
    if (data.admin) roles.push('Administrator');
    if (data.director.length) roles.push('Athletic director · ' + data.director.join(', '));
    if (data.scorer.length) roles.push('Official scorer · ' + data.scorer.join(', '));
    roleText.textContent = roles.join(' / ') || 'Fan';
    fields.role.value = 'scorer';
    fields.role.querySelector('[value="director"]').disabled = !data.admin;
    fields.schoolName.disabled = !data.admin;
    fields.schoolName.parentElement.hidden = !data.admin;
    fields.assignedSchool.replaceChildren(...data.director.map(school => new Option(school, school)));
    fields.assignedSchool.parentElement.hidden = data.admin;
    form.hidden = !data.admin && !data.director.length;
  }
  panel.addEventListener('toggle', () => { if (panel.open) refresh(); });
  client.auth.onAuthStateChange(() => {
    generation++;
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
      status.textContent = fields.role.selectedOptions[0].text + ' approved for ' + school + '.';
      fields.email.value = '';
    } catch (err) {
      if (token === generation) status.textContent = err.message;
    } finally { button.disabled = false; }
  });
})();
