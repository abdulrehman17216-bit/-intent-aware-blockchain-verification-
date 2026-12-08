import { model,modelHash,score,synthetic } from './risk.mjs';
const data=synthetic(20261209,1200);
function metric(decision){
 let tp=0,tn=0,fp=0,fn=0;
 for(const x of data){ const hit=decision(x);if(x.label){if(hit)tp++;else fn++;}else{if(hit)fp++;else tn++;}}
 const precision=tp/(tp+fp||1),recall=tp/(tp+fn||1);
 return {tp,tn,fp,fn,precision,recall,f1:2*precision*recall/(precision+recall||1),fpr:fp/(fp+tn||1)};
}
function auc(){
 const xs=data.map(x=>[x.label,score(x).riskBps]);let wins=0,pairs=0;
 const neg=xs.filter(([l])=>!l);
 for(const [label,v] of xs){if(!label)continue; for(const [,n] of neg){wins+=v>n?1:v===n?0.5:0;pairs++;}}
 return wins/pairs;
}
console.log(JSON.stringify({scope:'New synthetic benchmark only; not the historical report experiment and not real-world effectiveness.',model:model.name,modelHash,fitCount:2200,fitSeed:20261208,testCount:data.length,testSeed:20261209,flagDefinition:'BLOCK or STEP-UP',results:{
 baseline:metric(()=>false),ruleOnly:metric(x=>x.mismatch||x.unsupported||x.listed||!x.preflight||x.amount>x.personalMax),
 mlOnly:metric(x=>score(x).scores.model>=.5),hybrid:metric(x=>score(x).verdict!==0)
 },hybridAuc:auc()},null,2));
