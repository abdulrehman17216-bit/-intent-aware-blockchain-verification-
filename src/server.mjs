import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {boot,scenario} from './chain.mjs';
const page=readFileSync(new URL('./web.html',import.meta.url));
const choices=new Set(['allow','mismatch','approval','step-up','step-up-approved','blocked-threat']);
export function makeServer(chain){
 let busy=false;
 return createServer(async(req,res)=>{
 const json=(status,body)=>{res.writeHead(status,{'content-type':'application/json; charset=utf-8','cache-control':'no-store'});res.end(JSON.stringify(body));};
 if(req.method==='GET'&&req.url==='/'){res.writeHead(200,{'content-type':'text/html; charset=utf-8','x-content-type-options':'nosniff','content-security-policy':"default-src 'none'; connect-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-ancestors 'none'"});res.end(page);return;}
 if(req.method!=='POST'||req.url!=='/api/scenario'){json(404,{error:'Not found'});return;}
 const origin=req.headers.origin, host='http://'+req.headers.host;
 if((origin&&origin!==host)||!/^127\.0\.0\.1(?::\d+)?$/.test(req.headers.host??'')||!(req.headers['content-type']??'').startsWith('application/json')){
  json(403,{error:'Local JSON requests only'});return;
 }
 let text='',input;
 try{for await(const chunk of req){text+=chunk;if(text.length>1024){json(413,{error:'Request too large'});return;}}input=JSON.parse(text);}catch{json(400,{error:'Invalid JSON'});return;}
 if(!input||!choices.has(input.scenario)||![input.amount,input.personalMax].every(n=>Number.isSafeInteger(n)&&n>=1&&n<=500)){json(400,{error:'Choose a demo case and enter whole values from 1 to 500.'});return;}
 if(busy){json(409,{error:'Another verification is running. Try again after it finishes.'});return;}
 busy=true;
 try{json(200,await scenario(chain,input.scenario,{amount:BigInt(input.amount),personalMax:BigInt(input.personalMax)}));}
 catch(err){console.error(err);json(500,{error:'Local chain could not complete that workflow.'});}
 finally{busy=false;}
 });
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const c=await boot();
 const server=makeServer(c);
 server.listen(4180,'127.0.0.1',()=>console.log('Intent Verification Lab: http://127.0.0.1:4180'));
 for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>server.close(async()=>{await c.close();}));
}
