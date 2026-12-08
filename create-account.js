// Capture the invitation before the auth client processes the callback URL.
(() => {
  const hash = new URLSearchParams(location.hash.slice(1));
  const query = new URLSearchParams(location.search);
  const type = hash.get('type') || query.get('type');
  const invited = ['invite', 'recovery'].includes(type);
  const token = hash.get('access_token');
  const otp = query.get('token_hash');
  const pending = 'lls-password-setup-account';
  document.addEventListener('DOMContentLoaded', async () => {
    const auth = window.Live?.client?.auth;
    const form = document.querySelector('form');
    const message = document.getElementById('message');
    const login = document.getElementById('login');
    const password = document.getElementById('password');
    const confirm = document.getElementById('confirm');
    if (ScorerReturn.game) login.href = 'profile.html' + ScorerReturn.query + '#profileLogin';
    let userId;
    function expired() {
      form.hidden = true;
      login.hidden = false;
      message.textContent = 'Open your invitation email or request a fresh password link.';
    }
    try {
      if (!auth || hash.has('error') || query.has('error')) throw Error();
      if (invited && otp) {
        const {error} = await auth.verifyOtp({token_hash:otp,type});
        if (error) throw error;
      }
      const {data:{session},error} = await auth.getSession();
      if (error || !session) throw Error();
      const valid = invited && (otp || (token && token === session.access_token));
      if (!valid && (invited || hash.size || (query.size && location.search !== ScorerReturn.query) || sessionStorage.getItem(pending) !== session.user.id)) throw Error();
      userId = session.user.id;
      sessionStorage.setItem(pending,userId);
      history.replaceState(null,'',location.pathname + ScorerReturn.query);
      message.textContent = 'Choose a password for ' + session.user.email + '. Use at least 8 characters.';
      form.hidden = false;
      auth.onAuthStateChange((event,current) => { if (current?.user.id !== userId) expired(); });
    } catch { expired(); return; }
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (password.value !== confirm.value) {
        message.textContent = 'The passwords do not match.';
        confirm.focus();
        return;
      }
      const button = form.querySelector('button');
      button.disabled = true;
      try {
        const {data:{session}} = await auth.getSession();
        if (session?.user.id !== userId) { expired(); return; }
        const {error} = await auth.updateUser({password:password.value});
        if (error) throw error;
        form.reset();
        sessionStorage.removeItem(pending);
        location.replace(ScorerReturn.pregame || 'profile.html');
      } catch (error) { message.textContent = error.message || 'Could not save your password. Try again.'; }
      finally { button.disabled = false; }
    });
  });
})();
