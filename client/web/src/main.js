import './home.css';
import { PrivateKey } from '@bsv/sdk';
import { buildTx } from './tx.js';

const app = document.getElementById('app');
const events = [];
function showEvents() {
  app.innerHTML = `<main class="home"><section class="welcome" style="text-align:left"><h1>Registered events</h1><p class="subtitle">${events.length} local events · Not broadcast</p><div id="event-list"></div><button id="back-home" type="button">Back to home</button></section></main>`;
  const list = document.getElementById('event-list');
  for (const event of [...events].reverse()) {
    const item = document.createElement('article');
    item.style.cssText = 'background:white;border:1px solid #d6e1de;border-radius:14px;padding:16px;margin-bottom:12px;overflow-wrap:anywhere';
    const title = document.createElement('h3');
    title.textContent = event.type === 'session.start' ? 'Welcome to zHealth' : event.type === 'help.request' ? 'Get Help' : 'Back to home';
    item.append(title);
    for (const [label,value] of [['Event ID',event.id],['Public key',event.publicKey],['Created',event.createdAt],['Status',event.status], ...(event.tx ? [['OP_RETURN',event.tx.text],['Template transaction ID',event.tx.txid],['Raw transaction',event.tx.rawHex]] : [])]) {
      const p = document.createElement('p'); p.style.fontSize = '13px'; p.textContent = label + ': ' + value; item.append(p);
    }
    list.append(item);
  }
  document.getElementById('back-home').addEventListener('click', () => { record('navigation.home'); location.hash = ''; showHome(); });
}
function record(type, key = PrivateKey.fromRandom(), tx = null) {
  const event = Object.freeze({
    version: 1, id: crypto.randomUUID(), type,
    publicKey: key.toPublicKey().toString(),
    createdAt: new Date().toISOString(), status: tx ? 'Unfunded transaction template' : 'local', tx
  });
  events.push(event);
  return event;
}

function showHome() {
app.innerHTML = `
  <main class="home">
    <section class="welcome" aria-labelledby="welcome-title">
      <h1 id="welcome-title">Welcome to zHealth</h1>
      <p class="subtitle">Peer-to-peer healthcare app</p>
      <h2>How can I help you today?</h2>
      <form id="help-form">
        <label class="sr-only" for="request">How can I help you today?</label>
        <textarea id="request" placeholder="Tell me how I can help…" rows="3" maxlength="2000"></textarea>
        <label class="notice"><input id="synthetic" type="checkbox" required> I confirm this is synthetic test text, not personal or medical information.</label>
        <button type="submit">Get Help <span aria-hidden="true">→</span></button>
      </form>
      <p class="notice">Prototype · Please use synthetic information only.</p>
      <p id="status" role="status" aria-live="polite"></p>
    </section>
  </main>`;
const form = document.getElementById('help-form');
const request = document.getElementById('request');
const status = document.getElementById('status');
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const text = request.value;
    if (!text.trim()) { status.textContent = 'Enter synthetic test text first.'; return; }
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const key = PrivateKey.fromRandom();
      const tx = await buildTx(text, key.toHex());
      if (!tx.verified) throw new Error('Signature validation failed');
      record('help.request', key, tx);
    } finally { button.disabled = false; }
    request.value = '';
    location.hash = 'events';
    showEvents();
  } catch {
    status.textContent = 'Unable to create the event. Please try again.';
  }
});

}
record('session.start');
window.addEventListener('hashchange', () => { if (location.hash === '#events') showEvents(); else showHome(); });
if (location.hash === '#events') showEvents(); else showHome();
