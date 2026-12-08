import './home.css';
import { PrivateKey } from '@bsv/sdk';
import { buildTx } from './tx.js';

const app = document.getElementById('app');
const events = [];
const keys = new Map();
const pending = new Set();
import { fundingAddress, broadcastFunded, FUND_SATS } from './funding.js';
async function fund(event, panel) {
 const key = keys.get(event.id);
 if (!key) { panel.textContent = 'Event key unavailable.'; return; }
 panel.replaceChildren();
 try {
 if (!window.confirm('Testnet only: this text will be public and permanent. Confirm it contains only synthetic test data and no personal or medical information.')) return;
 const address = fundingAddress(key);
 const uri = 'bitcoin:' + address + '?amount=0.00001000';
 const note = document.createElement('p'); note.textContent = 'TESTNET ONLY · 1000 sats, all used as miner fee. Keep this tab open and save the recovery key before paying.'; panel.append(note);
 const backup = document.createElement('button'); backup.textContent = 'Save recovery key'; panel.append(backup);
 backup.onclick = async () => {
 const blob = new Blob([JSON.stringify({network:'testnet',address,privateKey:key.toHex(),text:event.tx.text})],{type:'application/json'});
 const url = URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='zhealth-testnet-'+event.id+'.json'; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
 backup.disabled=true;
 const p=document.createElement('p'); p.textContent=uri; panel.append(p);
 const img=document.createElement('img'); img.alt='Testnet funding QR'; img.width=220; panel.append(img);
 try { const qr=await import(/* @vite-ignore */ 'https://esm.sh/qrcode@1.5.4'); img.src=await qr.default.toDataURL(uri); } catch { img.remove(); }
 const check=document.createElement('button'); check.textContent='Check funding & broadcast'; panel.append(check);
 check.onclick=async()=>{ if(pending.has(event.id)||event.broadcastId)return; pending.add(event.id); check.disabled=true; try {event.broadcastId=await broadcastFunded(key,event.tx.text);event.status='Broadcast accepted';showEvents();}catch(e){note.textContent=e.message;}finally{pending.delete(event.id);check.disabled=false;} };
 };
 } catch(e) {panel.textContent=e.message;}
}
function complaintLabel(input) {
  const rules = [
    [/\b(headache|head hurts|head pain)\b/i,'Headache (Cephalalgia)'],
    [/\b(shortness of breath|trouble breathing|difficulty breathing|dyspnea)\b/i,'Dyspnea'],
    [/\b(stomach hurts|stomach pain|abdominal pain|belly pain)\b/i,'Abdominal pain'],
    [/\b(dizzy|dizziness|lightheaded)\b/i,'Dizziness'],
    [/\b(joints hurt|joint pain|arthralgia)\b/i,'Arthralgia'],
    [/\b(hurts when i swallow|painful swallowing|odynophagia)\b/i,'Odynophagia'],
    [/\b(heart is racing|heart racing|palpitations)\b/i,'Palpitations'],
    [/\b(chest pain|chest hurts)\b/i,'Chest pain'],
    [/\b(fever|high temperature)\b/i,'Reported fever'],
    [/\b(cough|coughing)\b/i,'Cough'],
    [/\b(nausea|nauseous)\b/i,'Nausea'],
    [/\b(vomiting|throwing up)\b/i,'Vomiting']
  ];
  // Conservative exact-phrase normalization only; preserve qualifiers and negations.
  const normalized = input.trim().replace(/^i (?:have|feel) /i,'').replace(/^my /i,'').replace(/[.!?]$/,'');
  for (const [pattern,label] of rules) {
    const match = normalized.match(pattern);
    if (match && match[0].toLowerCase() === normalized.toLowerCase()) return label;
  }
  return input;
}
function showEvents() {
  const provider = location.hash === '#provider';
  app.innerHTML = `<main class="home"><section class="welcome" style="text-align:left"><h1 style="margin-bottom:24px">Patient Complaints</h1><div id="event-list"></div><button id="back-home" type="button">Back to home</button></section></main>`;
  const list = document.getElementById('event-list');
  for (const event of [...events].reverse().filter(e => e.type === 'help.request' && e.tx)) {
    const item = document.createElement('article');
    item.style.cssText = 'background:white;border:1px solid #d6e1de;border-radius:14px;padding:16px;margin-bottom:12px;overflow-wrap:anywhere';
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap';
    const text = document.createElement('div');
    text.style.cssText = 'white-space:pre-wrap;flex:1;min-width:0';
    text.textContent = complaintLabel(event.tx.text);
    text.title = event.tx.text;
    row.append(text);
    const panel = document.createElement('div');
    if (provider) {
      const button = document.createElement('button');
      button.textContent = 'Review complaint';
      button.onclick = () => {
        panel.replaceChildren();
        const original = document.createElement('p');
        original.textContent = event.tx.text;
        const label = document.createElement('label');
        label.textContent = 'Proposed next step (synthetic test only)';
        const input = document.createElement('textarea');
        input.rows = 3; input.maxLength = 2000;
        input.value = event.providerNote || '';
        label.append(input);
        const save = document.createElement('button');
        save.textContent = 'Save care plan';
        const status = document.createElement('p');
        save.onclick = () => {
          if (!input.value.trim()) { input.focus(); return; }
          event.providerNote = input.value.trim();
          record('provider.review');
          status.textContent = 'Care plan saved locally.';
        };
        panel.append(original,label,save,status);
      };
      row.append(button);
    } else if (!event.broadcastId) {
      const button = document.createElement('button');
      button.textContent = 'Fund & Broadcast';
      button.onclick = () => fund(event,panel);
      row.append(button);
    }
    item.append(row,panel);
    list.append(item);
  }
  document.getElementById('back-home').addEventListener('click', () => { record('navigation.home'); location.hash = ''; showHome(); });
}
function record(type, key = PrivateKey.fromRandom(), tx = null) {
  const event = {
    version: 1, id: crypto.randomUUID(), type,
    publicKey: key.toPublicKey().toString(),
    createdAt: new Date().toISOString(), status: tx ? 'Unfunded transaction template' : 'local', tx
  };
  if (tx) keys.set(event.id,key);
  events.push(event);
  return event;
}

function showHome() {
app.innerHTML = `
  <header style="position:absolute;top:24px;left:24px;text-align:left"><div style="font-size:25px;font-weight:600;color:#155e56;letter-spacing:-.04em">zHealth</div><div style="font-size:13px;color:#667775">p2p healthcare app</div></header>
  <button id="provider-entry" type="button" style="position:absolute;top:24px;right:24px;width:auto;background:transparent;color:#155e56;border:1px solid #155e56;padding:10px 16px;border-radius:10px">I am a provider</button>
  <main class="home" style="padding-top:110px">
    <section class="welcome" aria-labelledby="welcome-title">
      <h2 id="welcome-title">Describe your healthcare needs.</h2>
      <form id="help-form">
        <label class="sr-only" for="request">Describe your healthcare needs.</label>
        <textarea id="request" placeholder="Enter your healthcare request…" rows="3" maxlength="2000"></textarea>
        <button type="submit">Get Help <span aria-hidden="true">→</span></button>
      </form>
      <p id="status" role="status" aria-live="polite"></p>
    </section>
  </main>`;
document.getElementById('provider-entry').onclick = () => { record('provider.entry'); location.hash = 'provider'; showEvents(); };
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
window.addEventListener('hashchange', () => { if ((location.hash === '#events' || location.hash === '#provider')) showEvents(); else showHome(); });
if ((location.hash === '#events' || location.hash === '#provider')) showEvents(); else showHome();
