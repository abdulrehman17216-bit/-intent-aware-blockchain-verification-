import fs from 'node:fs';
import solc from 'solc';
let cache;
export function compile(){
 if(cache) return cache;
 const name='IntentChain.sol';
 const content=fs.readFileSync(new URL('../contracts/'+name,import.meta.url),'utf8');
 const input={language:'Solidity',sources:{[name]:{content}},settings:{evmVersion:'shanghai',viaIR:true,optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
 const result=JSON.parse(solc.compile(JSON.stringify(input)));
 const errors=(result.errors??[]).filter(e=>e.severity==='error');
 if(errors.length) throw new Error(errors.map(e=>e.formattedMessage).join('\n'));
 return cache=result.contracts[name];
}
if (process.argv[1]?.endsWith('compile.mjs')) console.log('Compiled:',Object.keys(compile()).join(', '));
