// Hands a Lobby invitation to Lobby. The invitation is the part of this page's address after the #, which browsers never
// send to the server. It is read here, taken out of the address bar, and given to the Open button as a lobby:join# link,
// which macOS opens with Lobby. Lobby checks everything in it again; this page only reads the microapp's name to show it.
(() => {
  const payload = location.hash.slice(1);
  history.replaceState(null, '', location.pathname + location.search);
  // Another invitation link opened in this tab changes only the part after the #: read it afresh.
  addEventListener('hashchange', () => location.reload());

  const $ = (id) => document.getElementById(id);
  const name = nameIn(payload);
  if (name === undefined) {
    $('broken').hidden = false;
    return;
  }
  $('title').textContent = `Join ${name} in Lobby`;
  document.title = `Join ${name} in Lobby`;
  const open = $('open');
  open.href = `lobby:join#${payload}`;
  open.hidden = false;
  $('after').hidden = false;

  // The microapp's name, as plain text, from an invitation Lobby wrote: base64url of its JSON. Anything else is undefined.
  function nameIn(text) {
    if (!/^[A-Za-z0-9_-]{1,4096}$/.test(text)) return undefined;
    try {
      const b64 = text.replace(/-/g, '+').replace(/_/g, '/');
      const bytes = Uint8Array.from(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
      const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const n = value && value.v === 1 && value.microapp && value.microapp.name;
      if (typeof n !== 'string') return undefined;
      const plain = Array.from(n.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').trim()).slice(0, 100).join('');
      return plain === '' ? undefined : plain;
    } catch {
      return undefined;
    }
  }
})();
