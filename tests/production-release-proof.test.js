import test from 'node:test';
import assert from 'node:assert/strict';
import {readProductionReleaseProof} from '../production-release-proof.js';
const sha='a'.repeat(40);
const ref={ref:'refs/heads/main',object:{sha}};
const run={id:123,head_sha:sha,head_branch:'main',event:'push',status:'completed',conclusion:'success',updated_at:'2026-11-30T07:00:00Z'};
function read(reference,latest){
  return readProductionReleaseProof(async url=>({ok:true,json:async()=>url.includes('/git/ref/')?reference:{workflow_runs:[latest]}}));
}
test('reports only the proof from the current main push and retains its completion time',async()=>{
  const result=await read(ref,run);
  assert.equal(result.main_revision,sha);assert.equal(result.state,'passed');assert.equal(result.run_id,123);
  assert.equal(result.completed_at,run.updated_at);
  assert.equal((await read(ref,{...run,status:'in_progress',conclusion:null})).state,'pending');
  assert.equal((await read(ref,{...run,conclusion:'failure'})).state,'failed');
});
test('an earlier success, a different event, or an unavailable source cannot certify the release',async()=>{
  for(const result of [await read(ref,{...run,head_sha:'b'.repeat(40)}),await read(ref,{...run,event:'workflow_dispatch'}),await read(null,run),await readProductionReleaseProof(async()=>{throw Error('offline')})]){
    assert.equal(result.state,'unknown');assert.equal(result.run_id,null);
  }
});

test('a newer main revision cannot hide or relabel a verified deployed revision',async()=>{
  const newer='b'.repeat(40);
  const result=await readProductionReleaseProof(async url=>{
    if(url.includes('/git/ref/'))return {ok:true,json:async()=>({...ref,object:{sha:newer}})};
    assert.equal(new URL(url).searchParams.get('head_sha'),sha);
    return {ok:true,json:async()=>({workflow_runs:[run]})};
  },sha);
  assert.equal(result.main_revision,newer);
  assert.equal(result.checked_revision,sha);
  assert.equal(result.state,'passed');
});
