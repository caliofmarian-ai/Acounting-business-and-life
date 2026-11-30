import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../qa-acceptance.js',import.meta.url),'utf8');
const restoreStart=source.indexOf('async function restoreAutomationCredentials(pool){');
const restoreEnd=source.indexOf('\nasync function verifySupplierDeliveryRootComposition',restoreStart);
const runnerStart=source.indexOf('export async function runQaAcceptanceIfRequested(');
const runnerEnd=source.indexOf('\nexport {',runnerStart);
assert.ok(restoreStart>=0&&restoreEnd>restoreStart&&runnerStart>=0&&runnerEnd>runnerStart);

// Execute the shipped restoration and top-level runner functions verbatim.
// Only their external database, acceptance-wave and console dependencies are
// supplied by the fixture; no copy of the cleanup or result logic lives here.
const actualFunctions=source.slice(restoreStart,restoreEnd)+'\n'+
  source.slice(runnerStart,runnerEnd).replace(/^export /,'');
const wave='customer_sales_documents_857';
const saved=(ids=[81,82])=>new Map(ids.map(id=>[id,{
  salt:'synthetic-original-salt-'+id,hash:'synthetic-original-hash-'+id
}]));
function deferred(){
  let resolve;
  const promise=new Promise(done=>{resolve=done});
  return{promise,resolve};
}
function fixture({credentials=saved(),query=async()=>({rowCount:1}),runWave=async()=>({status:'PASS',wave})}={}){
  const calls=[],logs=[];
  const pool={async query(sql,params){calls.push({sql,params});return query(sql,params);}};
  const dependencies={
    originalAutomationCredentials:credentials,
    qaAcceptanceConfig:()=>({enabled:true,wave,secret:'synthetic-fixture-secret'}),
    CUSTOMER_SALES_DOCUMENTS_857_WAVE:wave,
    runCustomerSalesDocuments857Acceptance:runWave,
    MERCHANT_TEAM_TERMINAL_863_WAVE:'merchant_team_terminal_863',
    runMerchantTeamTerminal863Acceptance(){throw new Error('The sales restoration fixture must not start another acceptance wave');},
    MERCHANT_ALIAS:'merchant@example.test',CUSTOMER_ALIAS:'customer@example.test',
    qaAccountSession(){throw new Error('The isolated runner must not authenticate');},
    ensureActiveRole(){throw new Error('The isolated runner must not change profiles');},
    clean:(value,max)=>String(value??'').trim().slice(0,max),
    console:{log:(...args)=>logs.push({level:'log',args}),error:(...args)=>logs.push({level:'error',args})}
  };
  const compile=new Function(...Object.keys(dependencies),actualFunctions+
    '\nreturn {restore:restoreAutomationCredentials,run:runQaAcceptanceIfRequested};');
  const functions=compile(...Object.values(dependencies));
  const results=()=>logs.filter(entry=>String(entry.args[0]).startsWith('QA_ACCEPTANCE_RESULT '));
  return{credentials,calls,logs,results,
    restore:()=>functions.restore(pool),run:()=>functions.run({pool,port:8080,env:{}})};
}

test('credential originals are removed only after each controlled account update is confirmed',async()=>{
  const credentials=saved(),originals=new Map(credentials);
  const h=fixture({credentials,query:async(sql,params)=>{
    const accountId=params[2];
    assert.ok(credentials.has(accountId),'original remains available until the write succeeds');
    assert.deepEqual(params,[originals.get(accountId).salt,originals.get(accountId).hash,accountId]);
    assert.match(sql,/WHERE id=\$3 AND account_mode='company_test'/);
    return{rowCount:1};
  }});
  await h.restore();
  assert.deepEqual(h.calls.map(call=>call.params[2]),[81,82]);
  assert.equal(credentials.size,0);
});

test('restoration attempts every account, aggregates failures and retains only unconfirmed originals for retry',async()=>{
  let recover=false;
  const credentials=saved([81,82,83]);
  const h=fixture({credentials,query:async(_sql,params)=>{
    if(!recover&&params[2]===81)throw new Error('Database failure with '+credentials.get(81).hash);
    return{rowCount:!recover&&params[2]===82?0:1};
  }});
  await assert.rejects(h.restore(),error=>{
    assert.ok(error instanceof AggregateError);
    assert.equal(error.errors.length,2);
    assert.match(error.message,/QA credential restore failed/);
    assert.ok(error.errors.every(failure=>!failure.message.includes('synthetic-original')));
    return true;
  });
  assert.deepEqual(h.calls.map(call=>call.params[2]),[81,82,83]);
  assert.deepEqual([...credentials.keys()],[81,82]);
  recover=true;
  await h.restore();
  assert.deepEqual(h.calls.slice(3).map(call=>call.params[2]),[81,82]);
  assert.equal(credentials.size,0);
});

test('a missing or non-exact update count never discards the saved original',async()=>{
  for(const rowCount of [undefined,0,2]){
    const h=fixture({credentials:saved([81]),query:async()=>({rowCount})});
    await assert.rejects(h.restore(),AggregateError);
    assert.deepEqual([...h.credentials.keys()],[81]);
  }
});

test('the runner emits its single PASS only after the final credential restore finishes',async()=>{
  const entered=deferred(),release=deferred();
  const h=fixture({query:async(_sql,params)=>{
    if(params[2]===82){entered.resolve();await release.promise;}
    return{rowCount:1};
  }});
  const pending=h.run();
  await entered.promise;
  assert.equal(h.results().length,0,'a pending restoration cannot publish a terminal result');
  assert.deepEqual([...h.credentials.keys()],[82]);
  release.resolve();
  const result=await pending;
  assert.equal(result.status,'PASS');
  assert.equal(h.credentials.size,0);
  assert.equal(h.results().length,1);
  assert.equal(h.results()[0].level,'log');
  assert.deepEqual(JSON.parse(h.results()[0].args[0].slice('QA_ACCEPTANCE_RESULT '.length)),result);
});

test('a passing acceptance wave becomes FAIL if restoration fails, with no credential values in results or logs',async()=>{
  const h=fixture({query:async(_sql,params)=>{
    if(params[2]===81)throw new Error('Driver included synthetic-original-hash-81 and synthetic-original-salt-81');
    return{rowCount:1};
  }});
  const result=await h.run();
  assert.equal(result.status,'FAIL');
  assert.equal(result.reason,'QA credential restore failed.');
  assert.deepEqual(h.calls.map(call=>call.params[2]),[81,82]);
  assert.deepEqual([...h.credentials.keys()],[81]);
  assert.equal(h.results().length,1);
  assert.equal(h.results()[0].level,'error');
  assert.doesNotMatch(JSON.stringify({result,logs:h.logs}),/synthetic-original|"status":"PASS"/);
});

test('a failed acceptance wave still restores every saved credential before its final FAIL',async()=>{
  const h=fixture({runWave:async()=>{throw new Error('Controlled acceptance check failed');}});
  const result=await h.run();
  assert.equal(result.status,'FAIL');
  assert.equal(result.reason,'Controlled acceptance check failed');
  assert.equal(h.credentials.size,0);
  assert.deepEqual(h.calls.map(call=>call.params[2]),[81,82]);
  assert.equal(h.results().length,1);
  assert.equal(h.results()[0].level,'error');
});

test('simultaneous acceptance and restoration failures cannot report PASS or lose the pending original',async()=>{
  const h=fixture({credentials:saved([81]),
    runWave:async()=>{throw new Error('Acceptance failed');},
    query:async()=>({rowCount:0})});
  const result=await h.run();
  assert.equal(result.status,'FAIL');
  assert.equal(result.reason,'QA credential restore failed.');
  assert.deepEqual([...h.credentials.keys()],[81]);
  assert.equal(h.results().length,1);
  assert.doesNotMatch(JSON.stringify(h.logs),/"status":"PASS"/);
});
