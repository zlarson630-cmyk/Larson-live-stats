(() => {
  const byId = id => document.getElementById(id);
  const auth = window.Live?.client?.auth;
  const form = byId('account');
  const status = byId('status');
  const submit = byId('submit');
  const toggle = byId('switchMode');
  let registering = true;
  function mode(create) {
    registering = create;
    byId('accountTitle').textContent = create ? 'Create your scorer account' : 'Sign in to your scorer account';
    submit.textContent = create ? 'Create account' : 'Sign in';
    toggle.textContent = create ? 'Already registered? Sign in' : 'New scorer? Create account';
    form.elements.password.autocomplete = create ? 'new-password' : 'current-password';
    form.elements.password.minLength = create ? 8 : 1;
    byId('hint').hidden = !create;
    byId('reset').hidden = create;
  }
  function sessionChanged(session) {
    const signedIn = Boolean(session?.user);
    form.hidden = toggle.hidden = signedIn;
    byId('startGame').hidden = !signedIn;
    byId('nextHint').hidden = signedIn;
    if (signedIn) {
      form.reset();
      byId('reset').hidden = true;
      byId('accountTitle').textContent = 'Your scorer account is ready';
      status.textContent = 'Signed in as ' + session.user.email;
    } else {
      mode(registering);
    }
  }
  toggle.onclick = () => { mode(!registering); status.textContent = ''; };
  if (!auth) {
    submit.disabled = true;
    status.textContent = 'The account service could not load. Refresh to try again.';
    return;
  }
  const callback = new URLSearchParams(location.hash.slice(1));
  if (callback.has('error')) status.textContent = 'That confirmation link has expired or is invalid. Try signing in or requesting a password reset.';
  auth.onAuthStateChange((_event, session) => sessionChanged(session));
  form.onsubmit = async event => {
    event.preventDefault();
    submit.disabled = toggle.disabled = true;
    const email = form.elements.email.value.trim();
    const password = form.elements.password.value;
    try {
      const result = registering
        ? await auth.signUp({email, password, options:{emailRedirectTo:new URL('start.html', location.href).href}})
        : await auth.signInWithPassword({email, password});
      if (result.error) throw result.error;
      if (result.data.session) sessionChanged(result.data.session);
      else {
        mode(false);
        form.elements.password.value = '';
        status.textContent = 'Check your inbox and spam folder for a confirmation link. Already have an account? Sign in above. You can follow the picture guide below while you wait.';
      }
    } catch (error) { status.textContent = error.message || 'Could not connect. Try again.'; }
    finally { submit.disabled = toggle.disabled = false; }
  };
})();
