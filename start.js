(() => {
  const byId = id => document.getElementById(id);
  const auth = window.Live?.client?.auth;
  const form = byId('account');
  const status = byId('status');
  const submit = byId('submit');
  const toggle = byId('switchMode');
  const params = new URLSearchParams(location.search);
  const game = params.get('game');
  const returnToGame = params.get('next') === 'score' && /^[A-Z0-9]{6}$/.test(game || '');
  const confirmation = new URL('start.html', location.href);
  if (returnToGame) {
    byId('phoneLogin').href = 'phone-login.html' + ScorerReturn.query;
    confirmation.search = new URLSearchParams({next:'score', game}).toString();
    document.querySelector('main h1').textContent = 'Sign up to continue to your game';
    byId('nextHint').textContent = 'After sign-up, you’ll return to the game you selected.';
    byId('reset').href = 'profile.html' + confirmation.search + '#profileLogin';
  }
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
    if (signedIn && returnToGame) {
      location.replace('basketball-pregame.html?game=' + encodeURIComponent(game));
      return;
    }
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
        ? await auth.signUp({email, password, options:{emailRedirectTo:confirmation.href}})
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
