import {createHash} from 'node:crypto';

export function synthetic(seed,count){
 let s=seed>>>0;
 const r=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296);
 return Array.from({length:count},()=>{
  const label=r()<0.15?1:0;
  const family=label?Math.floor(r()*4):-1;
  let amount=Math.floor(r()*130)+1, mismatch=false, unsupported=false, listed=false;
  if(family===0)mismatch=true;
  if(family===1)unsupported=true;
  if(family===2)listed=true;
  if(family===3) amount=105+Math.floor(r()*430);
  return {amount, personalMax:150,mismatch,unsupported,listed,preflight:amount<=500&&!listed&&!unsupported,label};
 });
}
const sigmoid=(v)=>1/(1+Math.exp(-v));
const featureNames=['amount / organizational scale','recipient differs','unsupported operation','listed destination','chain preflight failed'];
const features=(x)=>[Math.min(Number(x.amount)/500,2),+x.mismatch,+x.unsupported,+x.listed,+!x.preflight];
function fit(data){
 const w=[0,0,0,0,0,0];
 for(let epoch=0;epoch<280;epoch++){
  const grad=w.map(()=>0);
  for(const x of data){
   const f=[1,...features(x)], err=sigmoid(f.reduce((z,v,i)=>z+v*w[i],0))-x.label;
   for(let i=0;i<w.length;i++)grad[i]+=err*f[i];
  }
  for(let i=0;i<w.length;i++)w[i]-=0.65*(grad[i]/data.length+0.001*w[i]);
 }
 return w;
}
const weights=fit(synthetic(20261208,2200));
export const model={name:'synthetic-logistic-v1',features:featureNames,weights,trainingSeed:20261208,trainingCount:2200};
export const modelHash='0x'+createHash('sha256').update(JSON.stringify(model)).digest('hex');
export function score(x){
 const f=features(x);
 const contributions=Object.fromEntries(featureNames.map((name,i)=>[name,f[i]*weights[i+1]]));
 const ml=sigmoid(weights[0]+Object.values(contributions).reduce((a,b)=>a+b,0));
 const above=x.amount>x.personalMax;
 const rule=x.mismatch||x.unsupported||x.listed?1:above?0.62:0;
 const sim=x.preflight?0:1;
 const risk=0.4*rule+0.2*sim+0.4*ml;
 let verdict=0, reason='Declared intent matches; local transfer preflight passed.';
 if(x.unsupported){verdict=2;reason='Operation is not an allowed token transfer.';}
 else if(x.mismatch){verdict=2;reason='Recipient does not match the intent.';}
 else if(x.listed){verdict=2;reason='Recipient is listed in the threat registry.';}
 else if(!x.preflight){verdict=2;reason='Preflight failed: invalid operation, insufficient credit, or hard policy limit.';}
 else if(risk>=0.75){verdict=2;reason='Hybrid risk exceeds the blocking threshold.';}
 else if(above||risk>=0.40){verdict=1;reason=above?'Amount exceeds the personal cap; guardian confirmation is required.':'Hybrid risk requires guardian confirmation.';}
 return {verdict,riskBps:Math.round(risk*10000),reason,scores:{rule,simulation:sim,model:ml},contributions};
}
