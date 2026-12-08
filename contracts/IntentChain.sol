// SPDX-License-Identifier: MIT
pragma solidity 0.8.30;

/// Local classroom asset only. Not a production ERC-20 implementation.
contract DemoToken {
    string public constant name = "Intent Demo Token";
    string public constant symbol = "IDT";
    uint8 public constant decimals = 0;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    constructor() { balanceOf[msg.sender] = 1_000_000; emit Transfer(address(0), msg.sender, 1_000_000); }
    function transfer(address to, uint256 amount) external returns (bool) {
        _transfer(msg.sender, to, amount); return true;
    }
    function approve(address spender, uint256 amount) external returns (bool) {
        allowance[msg.sender][spender] = amount; emit Approval(msg.sender,spender,amount); return true;
    }
    function transferFrom(address from,address to,uint256 amount) external returns (bool) {
        allowance[from][msg.sender] -= amount; _transfer(from,to,amount); return true;
    }
    function _transfer(address from,address to,uint256 amount) private {
        require(to != address(0), "zero recipient");
        balanceOf[from] -= amount; balanceOf[to] += amount; emit Transfer(from,to,amount);
    }
}

/// Two independently controlled approvals and a delay for each exact change.
contract GovernanceTimelock {
    mapping(address => bool) public member;
    mapping(bytes32 => uint256) public readyAt;
    mapping(bytes32 => uint256) public votes;
    mapping(bytes32 => mapping(address => bool)) public voted;
    mapping(bytes32 => bool) public done;
    uint256 public immutable delay;
    event Scheduled(bytes32 indexed id, uint256 readyAt);
    event Applied(bytes32 indexed id);
    constructor(address[3] memory members,uint256 delay_) {
        require(delay_ > 0, "delay"); delay = delay_;
        for(uint256 i; i < 3; ++i) {
            require(members[i] != address(0) && !member[members[i]], "member"); member[members[i]]=true;
        }
    }
    function id(address target, bytes calldata data, bytes32 salt) public view returns(bytes32) {
        return keccak256(abi.encode(block.chainid,address(this),target,data,salt));
    }
    function approve(address target, bytes calldata data, bytes32 salt) external {
        require(member[msg.sender] && target.code.length > 0, "not committee or target");
        bytes32 key=id(target,data,salt);
        require(!done[key] && !voted[key][msg.sender], "already voted or executed");
        voted[key][msg.sender]=true;
        if (++votes[key] == 2) { readyAt[key] = block.timestamp+delay; emit Scheduled(key,readyAt[key]); }
    }
    function applyChange(address target, bytes calldata data, bytes32 salt) external {
        bytes32 key=id(target,data,salt);
        require(!done[key] && readyAt[key]!=0 && block.timestamp >= readyAt[key], "not ready");
        done[key]=true;
        (bool ok,)=target.call(data); require(ok,"change failed"); emit Applied(key);
    }
}

contract PolicyManager {
    address public immutable governance;
    uint8 public threshold = 4;
    uint64 public version = 1;
    uint256 public absoluteLimit = 500;
    bytes32 public modelHash;
    mapping(address => bool) public verifier;
    event PolicyChanged(uint64 indexed version, uint8 threshold, uint256 absoluteLimit, bytes32 modelHash);
    constructor(address gov, address[7] memory verifiers, bytes32 model) {
        require(gov.code.length > 0 && model != bytes32(0),"invalid setup");
        governance=gov; modelHash=model;
        for(uint256 i; i<7; ++i) {
            require(verifiers[i]!=address(0) && !verifier[verifiers[i]],"verifier"); verifier[verifiers[i]]=true;
        }
    }
    function setPolicy(uint8 k,uint256 maxAmount,bytes32 model) external {
        require(msg.sender==governance,"not governance");
        require(k>=4 && k<=7 && maxAmount>0 && model!=bytes32(0),"invalid policy");
        threshold=k; absoluteLimit=maxAmount; modelHash=model; ++version;
        emit PolicyChanged(version,k,maxAmount,model);
    }
}

contract ThreatRegistry {
    address public immutable governance;
    mapping(address => bytes32) public activeEvidence;
    event ThreatStatus(address indexed account,bytes32 indexed evidence);
    constructor(address gov) { require(gov.code.length>0,"governance"); governance=gov; }
    function setThreat(address account,bytes32 evidence) external {
        require(msg.sender==governance && account!=address(0),"not governance or zero account");
        activeEvidence[account]=evidence; emit ThreatStatus(account,evidence);
    }
}

contract IntentRegistry {
    mapping(address => mapping(bytes32 => uint64)) public expiry;
    event IntentAnchored(address indexed actor, bytes32 indexed intentHash, uint64 expiresAt);
    function anchor(bytes32 intentHash,uint64 expiresAt) external {
        require(intentHash!=bytes32(0) && expiresAt>block.timestamp && expiresAt<=block.timestamp+1 days,"invalid intent");
        require(expiry[msg.sender][intentHash]==0,"already anchored");
        expiry[msg.sender][intentHash]=expiresAt;
        emit IntentAnchored(msg.sender,intentHash,expiresAt);
    }
}

contract AttestationVerifier {
    enum Verdict { Allow, StepUp, Block }
    struct Attestation {
        address owner; bytes32 intentHash; bytes32 transactionHash; uint256 nonce; uint64 expiry;
        uint64 policyVersion; bytes32 modelHash; Verdict verdict; uint16 riskBps;
    }
    bytes32 private constant DOMAIN_TYPEHASH=keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 private constant ATTEST_TYPEHASH=keccak256("Attestation(address owner,bytes32 intentHash,bytes32 transactionHash,uint256 nonce,uint64 expiry,uint64 policyVersion,bytes32 modelHash,uint8 verdict,uint16 riskBps)");
    uint256 private constant HALF_N=0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0;
    PolicyManager public immutable policy;
    IntentRegistry public immutable intents;
    mapping(bytes32 => bool) public recorded;
    event Attested(bytes32 indexed digest,address indexed owner,bytes32 indexed intentHash,bytes32 transactionHash,uint8 verdict,uint16 riskBps,uint64 expiry,uint64 policyVersion,bytes32 modelHash);
    constructor(PolicyManager policy_,IntentRegistry intents_) { policy=policy_; intents=intents_; }
    function digest(Attestation calldata a) public view returns(bytes32) {
        bytes32 domain=keccak256(abi.encode(DOMAIN_TYPEHASH,keccak256("Intent Verification Ledger"),keccak256("1"),block.chainid,address(this)));
        bytes32 structure=keccak256(abi.encode(ATTEST_TYPEHASH,a.owner,a.intentHash,a.transactionHash,a.nonce,a.expiry,a.policyVersion,a.modelHash,a.verdict,a.riskBps));
        return keccak256(abi.encodePacked(hex"1901",domain,structure));
    }
    function valid(Attestation calldata a) public view returns(bool) {
        return a.owner!=address(0) && a.transactionHash!=bytes32(0) && a.expiry>block.timestamp &&
            a.expiry<=block.timestamp+10 minutes && a.expiry<=intents.expiry(a.owner,a.intentHash) &&
            a.policyVersion==policy.version() && a.modelHash==policy.modelHash() && a.riskBps<=10_000;
    }
    function record(Attestation calldata a,bytes[] calldata sigs) external returns(bytes32 key) {
        require(valid(a),"invalid or expired");
        require(sigs.length>=policy.threshold() && sigs.length<=7,"quorum");
        key=digest(a); require(!recorded[key],"already recorded");
        address last;
        for(uint256 i; i<sigs.length; ++i) {
            address recovered=_recover(key,sigs[i]);
            require(recovered>last && policy.verifier(recovered),"invalid, duplicate or unsorted verifier");
            last=recovered;
        }
        recorded[key]=true;
        emit Attested(key,a.owner,a.intentHash,a.transactionHash,uint8(a.verdict),a.riskBps,a.expiry,a.policyVersion,a.modelHash);
    }
    function _recover(bytes32 hash,bytes calldata sig) private pure returns(address) {
        require(sig.length==65,"signature length");
        bytes32 r; bytes32 s; uint8 v;
        assembly { r:=calldataload(sig.offset) s:=calldataload(add(sig.offset,32)) v:=byte(0,calldataload(add(sig.offset,64))) }
        require(uint256(s)<=HALF_N && (v==27 || v==28),"signature encoding");
        return ecrecover(hash,v,r,s);
    }
}

contract GuardedTransfer {
    AttestationVerifier public immutable ledger;
    DemoToken public immutable token;
    ThreatRegistry public immutable threats;
    mapping(address=>uint256) public credit;
    mapping(address=>uint256) public nonce;
    mapping(address=>address) public guardian;
    mapping(bytes32=>address) public approvedBy;
    event Funded(address indexed owner,uint256 amount);
    event GuardianChanged(address indexed owner,address indexed guardian);
    event StepUpApproved(address indexed guardian,bytes32 indexed digest);
    event Executed(address indexed owner,address indexed recipient,bytes32 indexed digest,uint256 amount,uint256 nonce);
    constructor(AttestationVerifier ledger_,DemoToken token_,ThreatRegistry threats_) {
        ledger=ledger_; token=token_; threats=threats_;
    }
    function setGuardian(address addr) external {
        require(addr!=msg.sender && addr!=address(0),"independent guardian");
        guardian[msg.sender]=addr; emit GuardianChanged(msg.sender,addr);
    }
    function deposit(uint256 amount) external {
        require(amount>0 && token.transferFrom(msg.sender,address(this),amount),"deposit");
        credit[msg.sender]+=amount; emit Funded(msg.sender,amount);
    }
    function transactionHash(address owner,address recipient,uint256 amount,uint256 sequence) public view returns(bytes32) {
        return keccak256(abi.encode(block.chainid,address(this),address(token),owner,recipient,amount,sequence));
    }
    function confirmStepUp(AttestationVerifier.Attestation calldata a) external {
        bytes32 key=ledger.digest(a);
        require(guardian[a.owner]==msg.sender && a.verdict==AttestationVerifier.Verdict.StepUp &&
            ledger.recorded(key) && ledger.valid(a) && a.nonce==nonce[a.owner],"approval not permitted");
        approvedBy[key]=msg.sender; emit StepUpApproved(msg.sender,key);
    }
    /// Read-only preflight of supported transfer effects; does not imply authorization.
    function preview(address owner,address recipient,uint256 amount) public view returns(uint256 ownerAfter,uint256 recipientAfter) {
        require(recipient!=address(0) && recipient!=address(this) && recipient!=owner && amount>0,"invalid transfer");
        require(amount<=ledger.policy().absoluteLimit() && amount<=credit[owner],"limit or balance");
        require(threats.activeEvidence(recipient)==bytes32(0),"listed recipient");
        return (credit[owner]-amount,token.balanceOf(recipient)+amount);
    }
    function execute(address recipient,uint256 amount,AttestationVerifier.Attestation calldata a) external {
        require(a.owner==msg.sender && a.nonce==nonce[msg.sender],"owner or nonce");
        require(a.transactionHash==transactionHash(msg.sender,recipient,amount,a.nonce),"changed call");
        bytes32 key=ledger.digest(a);
        require(ledger.recorded(key) && ledger.valid(a),"attestation invalid");
        require(a.verdict!=AttestationVerifier.Verdict.Block,"blocked");
        if(a.verdict==AttestationVerifier.Verdict.StepUp){
            require(guardian[msg.sender]!=address(0) && approvedBy[key]==guardian[msg.sender],"step-up required");
        }
        (uint256 afterCredit,)=preview(msg.sender,recipient,amount);
        credit[msg.sender]=afterCredit; nonce[msg.sender]+=1;
        require(token.transfer(recipient,amount),"transfer failed");
        emit Executed(msg.sender,recipient,key,amount,a.nonce);
    }
}
