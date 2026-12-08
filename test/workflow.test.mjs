import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {id,TypedDataEncoder} from 'ethers';
import {boot,scenario,TYPES} from '../src/chain.mjs';
import {model,modelHash,score,synthetic} from '../src/risk.mjs';
import {makeServer} from '../src/server.mjs';
let c;
before(async()=>{c=await boot();});
after(async()=>{await c?.close();});
const reverts=(p)=>assert.rejects(p,e=>e.code==='CALL_EXCEPTION');
const record=(d)=>c.send(c.ledger.record(d.attestation,d.signatureSet));

test('matching transfer mines a receipt and changes the recipient balance exactly',async()=>{
 const r=await scenario(c,'allow');
 assert.equal(r.verdict,'ALLOW');assert.equal(r.executionStatus,'MINED');assert.equal(r.signatures,4);
 assert.equal(BigInt(r.recipientBalanceAfter)-BigInt(r.recipientBalanceBefore),40n);
 assert.equal((await c.provider.getTransactionReceipt(r.executionTx)).status,1);
 const events=await c.ledger.queryFilter(c.ledger.filters.Attested(r.digest));
 assert.equal(events.length,1);
 assert.equal(events[0].args.modelHash,modelHash);
});
test('recipient mismatch is auditable and changes no token balance',async()=>{
 const r=await scenario(c,'mismatch');
 assert.equal(r.verdict,'BLOCK');assert.equal(r.executionTx,null);
 assert.equal(r.recipientBalanceBefore,r.recipientBalanceAfter);
 assert.equal((await c.provider.getTransactionReceipt(r.ledgerTx)).status,1);
});
test('approval is outside the supported operations',async()=>{
 const r=await scenario(c,'approval');
 assert.equal(r.verdict,'BLOCK');assert.equal(r.executionTx,null);
});
test('personal cap requires separate guardian consent',async()=>{
 const d=await c.prepare({amount:150n});
 assert.equal(d.result.verdict,1);
 await record(d);
 await reverts(c.guard.execute.staticCall(d.destination,d.amount,d.attestation));
 await reverts(c.guard.confirmStepUp.staticCall(d.attestation));
 await c.send(c.guard.connect(c.guardian).confirmStepUp(d.attestation));
 await c.send(c.guard.execute(d.destination,d.amount,d.attestation));
});
test('miner and nonce prevent reuse of a consumed authorization',async()=>{
 const d=await c.prepare();await record(d);
 await c.send(c.guard.execute(d.destination,d.amount,d.attestation));
 await reverts(c.guard.execute.staticCall(d.destination,d.amount,d.attestation));
 assert.equal(await c.guard.nonce(c.addr[0]),d.attestation.nonce+1n);
});
test('expired attestations cannot execute or be newly recorded',async()=>{
 const a=await c.prepare({ttl:8});const b=await c.prepare({ttl:8});await record(a);
 await c.advance(9);
 await reverts(c.guard.execute.staticCall(a.destination,a.amount,a.attestation));
 await reverts(c.ledger.record.staticCall(b.attestation,b.signatureSet));
});
test('fewer than four signatures and duplicate signers do not record',async()=>{
 const d=await c.prepare();
 await reverts(c.ledger.record.staticCall(d.attestation,d.signatureSet.slice(0,3)));
 await reverts(c.ledger.record.staticCall(d.attestation,Array(4).fill(d.signatureSet[0])));
 assert.equal(await c.ledger.recorded(d.digest),false);
});
test('only enrolled verifier identities count and EIP-712 binds the chain',async()=>{
 const d=await c.prepare();
 const invalid=await c.pickSigns(d.attestation,[...c.verifiers.slice(0,3),c.wallets[5]]);
 await reverts(c.ledger.record.staticCall(d.attestation,invalid));
 const other={...c.domain,chainId:31338};
 assert.notEqual(TypedDataEncoder.hash(other,TYPES,d.attestation),d.digest);
 await record(d);
});
test('actual execution requires owner, exact amount and exact recipient',async()=>{
 const d=await c.prepare();await record(d);
 await reverts(c.guard.execute.staticCall(d.destination,d.amount+1n,d.attestation));
 await reverts(c.guard.execute.staticCall(c.addr[14],d.amount,d.attestation));
 await reverts(c.guard.connect(c.guardian).execute.staticCall(d.destination,d.amount,d.attestation));
});
test('direct policy changes fail; quorum and delay apply; old approvals become stale',async()=>{
 const d=await c.prepare();await record(d);
 const p=await c.policies.getAddress(), data=c.policies.interface.encodeFunctionData('setPolicy',[5,470n,modelHash]);
 const salt=id('policy-test');
 await reverts(c.policies.setPolicy.staticCall(5,470n,modelHash));
 await c.send(c.gov.connect(c.g1).approve(p,data,salt));
 await reverts(c.gov.applyChange.staticCall(p,data,salt));
 await reverts(c.gov.connect(c.g1).approve.staticCall(p,data,salt));
 await c.send(c.gov.connect(c.g2).approve(p,data,salt));
 await reverts(c.gov.applyChange.staticCall(p,data,salt));
 await c.advance(4);await c.send(c.gov.applyChange(p,data,salt));
 assert.equal(await c.policies.version(),2n);assert.equal(await c.policies.threshold(),5n);
 await reverts(c.guard.execute.staticCall(d.destination,d.amount,d.attestation));
 assert.equal((await scenario(c,'allow')).signatures,5);
});
test('threat registry blocks new and already-approved payments; audit still records BLOCK',async()=>{
 const dest=c.addr[15];const d=await c.prepare({expected:dest});await record(d);
 await c.governance(c.threats,'setThreat',[dest,id('classroom test evidence')]);
 await reverts(c.guard.execute.staticCall(dest,d.amount,d.attestation));
 const r=await scenario(c,'blocked-threat');assert.equal(r.verdict,'BLOCK');assert.equal(r.executionTx,null);
});
test('hard limits override ML on the local EVM',async()=>{
 const r=await c.run({amount:480n,personalMax:500n});
 assert.equal(r.verdict,'BLOCK');assert.equal(r.preview,null);assert.equal(r.executionTx,null);
});
test('synthetic model is deterministic and returns finite explanations',()=>{
 assert.equal(model.weights.length,6);assert.match(modelHash,/^0x[0-9a-f]{64}$/);
 assert.deepEqual(synthetic(7,20),synthetic(7,20));
 for(const x of synthetic(7,50)){const r=score(x);assert(r.riskBps>=0&&r.riskBps<=10000);assert(Object.values(r.contributions).every(Number.isFinite));}
});
test('local web entry point returns a real on-chain receipt and rejects invalid form data',async()=>{
 const web=makeServer(c);
 await new Promise(ok=>web.listen(0,'127.0.0.1',ok));
 try{
 const base='http://127.0.0.1:'+web.address().port;
 assert.match(await (await fetch(base)).text(),/Intent Verification Lab/);
 const post=(body)=>fetch(base+'/api/scenario',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
 assert.equal((await post({scenario:'other'})).status,400);
 const res=await post({scenario:'allow',amount:19,personalMax:50});
 assert.equal(res.status,200);
 const result=await res.json();
 assert.equal(result.verdict,'ALLOW');assert.equal((await c.provider.getTransactionReceipt(result.executionTx)).status,1);
 }finally{await new Promise(ok=>web.close(ok));}
});
