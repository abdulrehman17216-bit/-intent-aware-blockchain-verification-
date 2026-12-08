import { boot,scenario } from './chain.mjs';
const c=await boot();
try {
 const result={network:'Local Ethereum-compatible EVM (Ganache)',chainId:31337,contracts:{intent:await c.registry.getAddress(),attestations:await c.ledger.getAddress(),guard:await c.guard.getAddress(),governance:await c.gov.getAddress()},cases:{}};
 for(const name of ['allow','mismatch','approval','step-up','step-up-approved','blocked-threat']) result.cases[name]=await scenario(c,name);
 console.log(JSON.stringify(result,null,2));
}finally{await c.close();}
