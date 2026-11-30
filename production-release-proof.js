// Read-only, public metadata from the same repository and workflow used by
// the production release check. No account, service or request data is sent.
const repository='https://api.github.com/repos/caliofmarian-ai/Acounting-business-and-life';
const workflow='/actions/workflows/release-get-proof.yml/runs?branch=main&event=push&per_page=1';
const validSha=value=>typeof value==='string'&&/^[0-9a-f]{40}$/.test(value);

export async function readProductionReleaseProof(fetcher=fetch,servedRevision=null){
  async function read(path){
    try{
      const res=await fetcher(repository+path,{
        redirect:'error',signal:AbortSignal.timeout(2500),
        headers:{Accept:'application/vnd.github+json','User-Agent':'Business-Life-Owner-Control-Tower'}
      });
      return res.ok?await res.json():null;
    }catch{return null}
  }
  const served=validSha(servedRevision)?servedRevision:null;
  const runsPath=served?workflow+'&head_sha='+served:workflow;
  const [ref,runs]=await Promise.all([read('/git/ref/heads/main'),read(runsPath)]);
  const head=ref?.ref==='refs/heads/main'&&validSha(ref.object?.sha)?ref.object.sha:null;
  const run=runs?.workflow_runs?.[0];
  const checkedRevision=served||head;
  const matches=checkedRevision&&run?.head_sha===checkedRevision&&run.head_branch==='main'&&run.event==='push';
  let state='unknown';
  if(matches){
    if(run.status!=='completed')state='pending';
    else if(run.conclusion==='success')state='passed';
    else if(run.conclusion==='failure')state='failed';
  }
  return {main_revision:head,checked_revision:checkedRevision,state,observed_at:new Date().toISOString(),
    run_id:matches&&Number.isSafeInteger(run.id)?run.id:null,
    completed_at:matches&&run.status==='completed'?run.updated_at:null};
}

let current=null;
let expires=0;
let cachedRevision;
export function cachedProductionReleaseProof(servedRevision){
  if(!current||Date.now()>=expires||cachedRevision!==servedRevision){
    expires=Date.now()+300000;
    cachedRevision=servedRevision;
    current=readProductionReleaseProof(fetch,servedRevision);
  }
  return current;
}
