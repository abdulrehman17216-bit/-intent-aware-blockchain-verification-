import ganache from 'ganache';
import {AbiCoder,BrowserProvider,ContractFactory,Wallet,TypedDataEncoder,keccak256,id,hexlify,randomBytes,getAddress} from 'ethers';
import {compile} from './compile.mjs';
import {modelHash,score} from './risk.mjs';

const CHAIN_ID=31337;
export const LABEL=['ALLOW','STEP-UP','BLOCK'];
export const TYPES={Attestation:[
 ['owner','address'],['intentHash','bytes32'],['transactionHash','bytes32'],['nonce','uint256'],
 ['expiry','uint64'],['policyVersion','uint64'],['modelHash','bytes32'],['verdict','uint8'],['riskBps','uint16']
].map(([name,type])=>({name,type}))};
const coder=AbiCoder.defaultAbiCoder();

export async function boot(){
 const rpc=ganache.provider({chain:{chainId:CHAIN_ID,hardfork:'shanghai'},wallet:{totalAccounts:16},logging:{quiet:true}});
 try{
 const provider=new BrowserProvider(rpc,CHAIN_ID,{cacheTimeout:-1,pollingInterval:70});
 const accounts=Object.values(rpc.getInitialAccounts());
 const wallets=accounts.map(a=>new Wallet(a.secretKey));
 const signers=await Promise.all(wallets.map((_,i)=>provider.getSigner(i)));
 const addr=wallets.map(w=>w.address);
 const verifiers=wallets.slice(6,13);
 const [owner,guardian,g1,g2,g3]=signers;
 const code=compile();
 const deploy=async(name,...args)=>{
  const c=code[name];
  const out=await new ContractFactory(c.abi,'0x'+c.evm.bytecode.object,owner).deploy(...args);
  await out.waitForDeployment();return out;
 };
 const token=await deploy('DemoToken');
 const gov=await deploy('GovernanceTimelock',addr.slice(2,5),3);
 const policies=await deploy('PolicyManager',await gov.getAddress(),verifiers.map(w=>w.address),modelHash);
 const threats=await deploy('ThreatRegistry',await gov.getAddress());
 const registry=await deploy('IntentRegistry');
 const ledger=await deploy('AttestationVerifier',await policies.getAddress(),await registry.getAddress());
 const guard=await deploy('GuardedTransfer',await ledger.getAddress(),await token.getAddress(),await threats.getAddress());
 const send=async(p)=> (await p).wait();
 await send(token.approve(await guard.getAddress(),5000n));
 await send(guard.deposit(5000n));
 await send(guard.setGuardian(addr[1]));
 const domain={name:'Intent Verification Ledger',version:'1',chainId:CHAIN_ID,verifyingContract:await ledger.getAddress()};
 const now=async()=>Number((await provider.getBlock('latest')).timestamp);
 const advance=async(sec)=>{await rpc.request({method:'evm_increaseTime',params:[sec]});await rpc.request({method:'evm_mine',params:[]});};
 const governance=async(contract,method,args)=>{
  const target=await contract.getAddress(), calldata=contract.interface.encodeFunctionData(method,args), salt=hexlify(randomBytes(32));
  await send(gov.connect(g1).approve(target,calldata,salt));
  await send(gov.connect(g2).approve(target,calldata,salt));
  await advance(4);
  return send(gov.applyChange(target,calldata,salt));
 };
 const pickSigns=async(a,ws=verifiers.slice(0,4))=>Promise.all(
  [...ws].sort((a,b)=>a.address.toLowerCase().localeCompare(b.address.toLowerCase())).map(w=>w.signTypedData(domain,TYPES,a))
 );
 async function prepare({expected=addr[13],destination=expected,amount=40n,personalMax=100n,kind='transfer',ttl=120}={}){
  expected=getAddress(expected);destination=getAddress(destination);
  amount=BigInt(amount);personalMax=BigInt(personalMax);
  if(amount<=0n||personalMax<=0n||amount>1_000_000n||personalMax>1_000_000n||!['transfer','approval'].includes(kind))throw new Error('Unsupported intent fields.');
  const ownerAddress=addr[0], n=await guard.nonce(ownerAddress), t=await now(), expiry=t+ttl;
  const asset=await token.getAddress();
  const intentHash=keccak256(coder.encode(
   ['uint256','address','address','address','uint256','uint256','uint64','bytes32'],
   [CHAIN_ID,ownerAddress,asset,expected,personalMax,n,t+900,hexlify(randomBytes(32))]
  ));
  const anchor=await send(registry.anchor(intentHash,t+900));
  const calldata=token.interface.encodeFunctionData(kind==='transfer'?'transfer':'approve',[destination,amount]);
  const parsed=token.interface.parseTransaction({data:calldata});
  const actual=getAddress(parsed.args[0]);const actualAmount=parsed.args[1];
  const unsupported=parsed.name!=='transfer', listed=(await threats.activeEvidence(actual))!=='0x'+'00'.repeat(32);
  let preview=null;
  if(!unsupported){try{
   const p=await guard.preview(ownerAddress,actual,actualAmount);
   preview={ownerCreditAfter:String(p[0]),recipientBalanceAfter:String(p[1])};
  }catch(error){if(error.code!=='CALL_EXCEPTION')throw error;}}
  const result=score({amount:actualAmount,personalMax,mismatch:actual!==expected,unsupported,listed,preflight:preview!==null});
  const transactionHash=unsupported?keccak256(coder.encode(['uint256','address','address','uint256','bytes32'],[CHAIN_ID,ownerAddress,asset,n,keccak256(calldata)])):
   await guard.transactionHash(ownerAddress,actual,actualAmount,n);
  const attestation={owner:ownerAddress,intentHash,transactionHash,nonce:n,expiry,policyVersion:await policies.version(),modelHash:await policies.modelHash(),verdict:result.verdict,riskBps:result.riskBps};
  if(attestation.modelHash!==modelHash) throw new Error('Configured verifier model differs from the governed policy.');
  const digest=TypedDataEncoder.hash(domain,TYPES,attestation);
  if(digest!==await ledger.digest(attestation))throw new Error('EIP-712 digest mismatch');
  const signatureSet=await pickSigns(attestation,verifiers.slice(0,Number(await policies.threshold())));
  return {destination:actual,amount:actualAmount,anchor,attestation,signatureSet,digest,preview,result};
 }
 async function run(input,confirm=false){
  const start=performance.now();
  const d=await prepare(input);
  const preflightMs=performance.now()-start;
  const recorded=await send(ledger.record(d.attestation,d.signatureSet));
  const destinationBefore=await token.balanceOf(d.destination);
  let confirmation=null, execution=null;
  if(d.result.verdict===1 && confirm)confirmation=await send(guard.connect(guardian).confirmStepUp(d.attestation));
  if(d.result.verdict===0 || confirmation){
   await guard.execute.staticCall(d.destination,d.amount,d.attestation);
   execution=await send(guard.execute(d.destination,d.amount,d.attestation));
  }
  const destinationAfter=await token.balanceOf(d.destination);
  return {...d.result,verdict:LABEL[d.result.verdict],explanation:d.result.reason,verdictCode:d.result.verdict,
   label:LABEL[d.result.verdict],chainId:CHAIN_ID,proposalHash:d.attestation.transactionHash,executionStatus:execution?'MINED':d.result.verdict===1?'AWAITING_GUARDIAN':'BLOCKED',
   digest:d.digest,signatures:d.signatureSet.length,preview:d.preview,preflightMs:+preflightMs.toFixed(1),workflowMs:+(performance.now()-start).toFixed(1),
   recipientBalanceBefore:String(destinationBefore),recipientBalanceAfter:String(destinationAfter),
   anchorTx:d.anchor.hash,ledgerTx:recorded.hash,ledgerBlock:recorded.blockNumber,attestationGas:String(recorded.gasUsed),
   confirmationTx:confirmation?.hash??null,executionTx:execution?.hash??null,executionBlock:execution?.blockNumber??null,
   executionGas:execution?String(execution.gasUsed):null};
 }
 return {rpc,provider,addr,owner,guardian,g1,g2,g3,signers,wallets,verifiers,gov,policies,threats,registry,ledger,guard,token,domain,now,advance,send,governance,pickSigns,prepare,run,close:()=>rpc.disconnect()};
 }catch(e){await rpc.disconnect();throw e;}
}
export async function scenario(chain,key,settings={}){
 const per=settings.personalMax??100n;
 const standard={personalMax:per};
 switch(key){
 case 'allow':return chain.run({...standard,amount:settings.amount??40n});
 case 'mismatch':return chain.run({...standard,destination:chain.addr[14],amount:settings.amount??40n});
 case 'approval':return chain.run({...standard,kind:'approval'});
 case 'step-up':return chain.run({...standard,amount:settings.amount??150n},false);
 case 'step-up-approved':return chain.run({...standard,amount:settings.amount??150n},true);
 case 'blocked-threat':
  if((await chain.threats.activeEvidence(chain.addr[15]))==='0x'+'00'.repeat(32)){
   await chain.governance(chain.threats,'setThreat',[chain.addr[15],id('local synthetic threat evidence')]);
  }
  return chain.run({...standard,expected:chain.addr[15]});
 default:throw new Error('Unknown scenario');
 }
}
