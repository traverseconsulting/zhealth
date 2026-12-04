import { PrivateKey, Transaction, P2PKH, Script, OP, Utils } from '@bsv/sdk';
const API='https://api.whatsonchain.com/v1/bsv/test';
const FEE=100; // fixed testnet fee per transaction; not a live quote
const safeLabels=new Set(['Welcome to zHealth','Provider','Recipient','Back','Settlement','End session','Continue']);
const wallet=PrivateKey.fromRandom();
const address=wallet.toPublicKey().toAddress('testnet');
const events=[];
let queue=Promise.resolve(), enabled=false;
async function request(path,options){const r=await fetch(API+path,options);if(!r.ok)throw Error('Testnet API HTTP '+r.status);return r.json()}
async function broadcast(tx){const id=tx.id('hex');const result=await request('/tx/raw',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({txhex:tx.toHex()})});if(result!==id)throw Error('Broadcast response did not match transaction ID');return id}
async function publish(event,key){
 const utxos=await request('/address/'+address+'/unspent');
 const u=utxos.find(x=>Number.isSafeInteger(x.value)&&x.value>=2*FEE+1);
 if(!u)throw Error('Fund the testnet wallet first');
 const raw=await fetch(API+'/tx/'+u.tx_hash+'/hex');if(!raw.ok)throw Error('Cannot load funding transaction');
 const source=Transaction.fromHex((await raw.text()).trim().replace(/^"|"$/g,''));
 if(source.id('hex')!==u.tx_hash||source.outputs[u.tx_pos]?.satoshis!==u.value)throw Error('Funding mismatch');
 const parent=new Transaction();
 parent.addInput({sourceTransaction:source,sourceOutputIndex:u.tx_pos,unlockingScriptTemplate:new P2PKH().unlock(wallet)});
 parent.addOutput({lockingScript:new P2PKH().lock(key.toPublicKey().toAddress('testnet')),satoshis:FEE});
 parent.addOutput({lockingScript:new P2PKH().lock(address),satoshis:u.value-2*FEE});
 await parent.sign();
 const tx=new Transaction();
 tx.addInput({sourceTransaction:parent,sourceOutputIndex:0,unlockingScriptTemplate:new P2PKH().unlock(key)});
 const script=new Script();script.writeOpCode(OP.OP_FALSE);script.writeOpCode(OP.OP_RETURN);script.writeBin(Utils.toArray(event.label,'utf8'));
 tx.addOutput({lockingScript:script,satoshis:0});await tx.sign();
 event.parentTxid=await broadcast(parent);event.fee=FEE;
 event.txid=await broadcast(tx);event.fee=2*FEE;event.status='broadcast';
}
function refresh(){
 const panel=document.getElementById('testnet-infrastructure');if(!panel)return;
 panel.querySelector('[data-status]').textContent=events.length+' events · '+events.filter(e=>e.status==='broadcast').length+' broadcast · '+events.reduce((n,e)=>n+e.fee,0)+' sats accepted transaction fees';
 panel.querySelector('[data-events]').textContent=events.map(e=>e.label+' — '+e.status+(e.txid?' '+e.txid:'')+(e.error?' ('+e.error+')':'')).join('\n');
}
export function installInfrastructure(){
 const panel=document.createElement('aside');panel.id='testnet-infrastructure';panel.style.cssText='padding:16px;border-top:1px solid #ccc;max-width:900px;margin:auto;overflow-wrap:anywhere';
 panel.innerHTML='<h2>Testnet infrastructure</h2><p>Synthetic testing only. Public events use generic labels for clinical actions. Wallet exists only in this tab; do not send real BSV.</p><p>Funding address: <code data-address></code></p><button type="button" data-backup>Save testnet wallet backup</button> <a href="https://scrypt.io/faucet" target="_blank" rel="noopener">Testnet faucet</a><p><label><input type="checkbox" data-enable> Enable public testnet broadcasting (200 sats per successful click, including funding transaction)</label></p><p data-status></p><pre data-events style="white-space:pre-wrap"></pre><button type="button" data-settle>Settlement</button><div data-qr></div>';
 document.body.append(panel);panel.querySelector('[data-address]').textContent=address;
 panel.querySelector('[data-backup]').onclick=()=>{const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({network:'testnet',address,privateKeyHex:wallet.toHex()})],{type:'application/json'}));a.href=url;a.download='zhealth-testnet-wallet.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 panel.querySelector('[data-enable]').onchange=e=>{enabled=e.target.checked};
 document.addEventListener('click',e=>{
 const b=e.target.closest('button');if(!b||!enabled||(!b.closest('#app')&&!b.matches('[data-settle]')))return;
 const label=b.matches('[data-settle]')?'Settlement':(b.querySelector('.role-name')?.textContent||b.textContent).trim();
 const event={label:safeLabels.has(label)?label:'Interaction',status:'pending',fee:0};const key=PrivateKey.fromRandom();events.push(event);refresh();
 queue=queue.then(()=>publish(event,key)).catch(err=>{event.status='failed';event.error=String(err.message)}).finally(refresh);
 },true);
 panel.querySelector('[data-settle]').onclick=async()=>{await queue;const host=panel.querySelector('[data-qr]');host.replaceChildren();const sats=events.reduce((n,e)=>n+e.fee,0);if(!sats){host.textContent='No accepted transaction fees to settle.';return}const uri='bitcoin:'+address+'?amount='+(sats/1e8).toFixed(8);const p=document.createElement('p');p.textContent='Infrastructure reimbursement only (not clinical payment): '+sats+' testnet sats. Payment not verified.';host.append(p);const link=document.createElement('a');link.href=uri;link.textContent=uri;host.append(link);try{const QR=await import('https://esm.sh/qrcode@1.5.4');const canvas=document.createElement('canvas');await QR.default.toCanvas(canvas,uri);host.append(canvas)}catch{host.append(document.createTextNode(' QR unavailable; use payment URI.'))}};
 refresh();
}
