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
function showEvents() {
  app.innerHTML = `<main class="home"><section class="welcome" style="text-align:left"><h1>Registered events</h1><p class="subtitle">${events.length} session events · Testnet</p><div id="event-list"></div><button id="back-home" type="button">Back to home</button></section></main>`;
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
    if (event.tx) {
      if(event.broadcastId){const p=document.createElement('p');p.textContent='Broadcast TXID: '+event.broadcastId;item.append(p);}
      else {const button=document.createElement('button');button.textContent='Fund & Broadcast';const panel=document.createElement('div');button.onclick=()=>fund(event,panel);item.append(button,panel);}
    }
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
