import './home.css';
import { PrivateKey } from '@bsv/sdk';

const app = document.getElementById('app');
const events = [];
function record(type) {
  const key = PrivateKey.fromRandom();
  const event = Object.freeze({
    version: 1, id: crypto.randomUUID(), type,
    publicKey: key.toPublicKey().toString(),
    createdAt: new Date().toISOString(), status: 'local'
  });
  events.push(event);
  return event;
}

app.innerHTML = `
  <main class="home">
    <section class="welcome" aria-labelledby="welcome-title">
      <h1 id="welcome-title">Welcome to zHealth</h1>
      <p class="subtitle">Peer-to-peer healthcare app</p>
      <h2>How can I help you today?</h2>
      <form id="help-form">
        <label class="sr-only" for="request">How can I help you today?</label>
        <textarea id="request" placeholder="Tell me how I can help…" rows="3" maxlength="2000" required></textarea>
        <button type="submit">Get Help <span aria-hidden="true">→</span></button>
      </form>
      <p class="notice">Prototype · Please use synthetic information only.</p>
      <p id="status" role="status" aria-live="polite"></p>
    </section>
  </main>`;
record('session.start');
const form = document.getElementById('help-form');
const request = document.getElementById('request');
const status = document.getElementById('status');
form.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!request.value.trim()) { request.focus(); return; }
  try {
    record('help.request');
    request.value = '';
    status.textContent = 'Request event created locally. Network submission is not connected yet.';
  } catch {
    status.textContent = 'Unable to create the event. Please try again.';
  }
});
