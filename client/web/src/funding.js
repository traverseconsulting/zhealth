import { Transaction, P2PKH, Script, OP, Utils } from '@bsv/sdk';
const API = 'https://api.whatsonchain.com/v1/bsv/test';
export const FUND_SATS = 1000;
async function get(path) {
 const response = await fetch(API + path);
 if (!response.ok) throw new Error('Testnet lookup failed: ' + response.status);
 return response;
}
export function fundingAddress(key) {
 const address = key.toPublicKey().toAddress('testnet');
 if (!/^[mn]/.test(address)) throw new Error('Expected a testnet address');
 return address;
}
export async function broadcastFunded(key, text) {
 const address = fundingAddress(key);
 const utxos = await (await get('/address/' + address + '/unspent')).json();
 const u = utxos.find(x => x.value === FUND_SATS && x.height > 0);
 if (!u) throw new Error('Waiting for an exact 1000-sat confirmed testnet payment.');
 const source = Transaction.fromHex((await (await get('/tx/' + u.tx_hash + '/hex')).text()).trim());
 const output = source.outputs[u.tx_pos];
 if (source.id('hex') !== u.tx_hash || !output || output.satoshis !== FUND_SATS ||
 output.lockingScript.toHex() !== new P2PKH().lock(address).toHex()) throw new Error('Funding output verification failed');
 const script = new Script();
 script.writeOpCode(OP.OP_FALSE); script.writeOpCode(OP.OP_RETURN);
 script.writeBin(Utils.toArray(text, 'utf8'));
 const tx = new Transaction();
 tx.addInput({sourceTransaction:source,sourceOutputIndex:u.tx_pos,unlockingScriptTemplate:new P2PKH().unlock(key)});
 tx.addOutput({lockingScript:script,satoshis:0});
 await tx.sign();
 const response = await fetch(API + '/tx/raw',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({txhex:tx.toHex()})});
 if (!response.ok) throw new Error('Broadcast not confirmed: ' + response.status);
 const id = (await response.text()).trim().replace(/^"|"$/g,'');
 if (id !== tx.id('hex')) throw new Error('Unexpected broadcast response; check explorer before retrying.');
 return id;
}
