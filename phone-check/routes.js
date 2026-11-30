import {fileURLToPath} from 'node:url';
import {merchantTodayFinanceSnapshot,merchantTodayViewModel} from '../merchant-today-core.js';
import {merchantCounterCatalog} from '../merchant-counter-catalog-core.js';
import {applyVoiceOrderTurn,voiceOrderVariantLabel} from '../merchant-voice-order-core.js';
import {publicDeploymentEvidence} from '../deployment-evidence.js';

import {saleHistory} from '../product-sale-history.js';

export const expires = Date.parse('2026-12-08T00:00:00Z');
const root = fileURLToPath(new URL('.',import.meta.url));
const api = '/api/owner-phone-check';
const runPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const screenOutcomes = new Set(['match','empty','unavailable','workspace','viewport','today','entry','history','layout','changed']);
const screenFields = new Set(['todayCompletedSales','todayMoneyReceived','todaySalesSources','quickSaleButton','recentItem','recentAmount']);
const layoutReasons = new Set(['clipped','overflow','covered','offscreen']);
const validRun = value => typeof value==='string'&&runPattern.test(value);
const fail = (status,message) => Object.assign(new Error(message),{status});


export function compareSales(rows,finance,business){
  const head=rows[0];
  const count=Number(head?.history_count??0), portions=Number(head?.history_quantity??0), amount=Number(head?.history_revenue??0);
  const today=merchantTodayViewModel({business,finance}).money;
  const cents=n=>Math.round(Number(n)*100);
  const qty=n=>Math.round(Number(n)*10000);
  const matches=qty(portions)===qty(today.sources.quick_sale_portions)&&cents(amount)===cents(today.sources.quick_sale_value)
    &&cents(amount)===cents(today.sources.confirmed_quick_sale_received)
    &&cents(today.completed_sales)===cents(today.sources.completed_order_value)+cents(amount)
    &&cents(today.confirmed_received)===cents(today.sources.confirmed_order_received)+cents(amount);
  return {result:!matches?'mismatch':count===0?'empty':'match',count,portions,amount,
    todayPortions:today.sources.quick_sale_portions,todayAmount:today.sources.quick_sale_value,
    cash:today.confirmed_received,completed:today.completed_sales,
    rows:rows.map(r=>({name:r.product_name_snapshot,quantity:Number(r.quantity),revenue:Number(r.revenue)}))};
}

async function workspace(db,me,wanted){
  if(!me.profiles?.some(p=>p.role==='merchant'&&p.enabled))throw fail(403,'merchant');
  const {rows}=await db.query(`SELECT b.id,b.name,b.currency_code FROM businesses b
    JOIN profile_business_bindings pb ON pb.business_id=b.id AND pb.account_id=$1 AND pb.role='merchant' AND pb.status='active'
    JOIN business_memberships bm ON bm.business_id=b.id AND bm.account_id=pb.account_id AND bm.active=TRUE
    LEFT JOIN account_business_preferences pref ON pref.account_id=pb.account_id AND pref.role=pb.role
    ORDER BY (b.id=pref.business_id) DESC NULLS LAST,pb.is_primary DESC,b.id`,[me.account.id]);
  const business=wanted==null?rows[0]:rows.find(b=>String(b.id)===String(wanted));
  if(!business)throw fail(403,'workspace');
  return {business,workspaces:rows.map(b=>({id:Number(b.id),name:b.name}))};
}

export function selectDraft(catalog,businessId,run){
  for(const product of catalog){
    if(!product.active||!product.available)continue;
    const variant=product.variant_mode?product.variants?.find(v=>v.active!==false&&v.in_stock!==false):null;
    if(product.variant_mode&&!variant)continue;
    const modifiers=(product.modifier_groups||[]).flatMap(g=>(g.options||[]).filter(o=>o.active!==false).slice(0,Number(g.min_select)||0).map(o=>o.name));
    const add={action:'add',quantity:1,product_name:product.name,variant_name:variant?voiceOrderVariantLabel(variant):null,modifier_names:modifiers};
    const args={catalog,businessId:Number(businessId),sessionId:run};
    const first=applyVoiceOrderTurn({...args,turn:{operations:[add]}});
    if(!first.needs_clarification&&first.draft.lines.length===1)return first.draft;
  }
  return null;
}

function displayLine(line){
  return line?{name:line.name,line_key:line.line_key,quantity:line.quantity,variant_name:line.variant_name,modifier_names:line.modifier_names}:null;
}

function report(req,run,stage,outcome){
  console.info('owner_phone_check_930',JSON.stringify({run,stage,outcome,
    android:/Android/i.test(req.get('user-agent')||''),revision:publicDeploymentEvidence().revision}));
}

export function registerPhoneCheck(app,{pool,identity,json,clock=Date.now}){
  async function owner(req,res,next){
    res.set({'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
      'Permissions-Policy':'microphone=(self), camera=(), geolocation=()'});
    if(clock()>=expires)return res.status(410).send('Verificarea temporară s-a încheiat.');
    try{
      const me=await identity(req);
      // Account 1 is the protected bootstrap platform owner. A company test alias is ineligible.
      if(Number(me?.account?.id)!==1||me.account.account_mode==='company_test')return res.status(403).send('Această verificare este rezervată contului personal al proprietarului.');
      req.phoneOwner=me;next();
    }catch(error){
      if(error.status===401&&req.path==='/verificare-telefon')return res.status(401).sendFile('login.html',{root,cacheControl:false});
      res.status(error.status===401?401:503).send('Sesiunea nu a putut fi verificată.');
    }
  }
  app.get('/verificare-telefon',owner,(_req,res)=>{
    res.set('Content-Security-Policy',res.get('Content-Security-Policy')+"; frame-src 'self'");
    res.sendFile('phone.html',{root,cacheControl:false});
  });
  // Only this owner's embedded view opts into same-origin framing. The ordinary
  // gateway still renders the root through its normal middleware and feature flags.
  function frame(req,res,next){
    if(req.get('sec-fetch-dest')!=='iframe')return res.sendStatus(403);
    res.set('Content-Security-Policy',"frame-ancestors 'self'; form-action 'none'; base-uri 'self'; object-src 'none'");
    res.set('Permissions-Policy','microphone=(), camera=(), geolocation=()');
    const reportPolicy=res.get('Content-Security-Policy-Report-Only');
    if(reportPolicy)res.set('Content-Security-Policy-Report-Only',reportPolicy.replace("frame-ancestors 'none'","frame-ancestors 'self'"));
    req.url='/';
    next('route');
  }
  app.get('/',(req,res,next)=>req.query.owner_merchant_screen==='1'?owner(req,res,next):next('route'),frame);
  app.use(api,owner);
  // API paths pass through the installed service worker without it re-fetching
  // navigation as an empty-destination request. Keep the genuine iframe check.
  app.get(api+'/merchant-screen',frame);
  app.get(api+'/client.js',(_req,res)=>res.sendFile('client.js',{root,cacheControl:false}));
  app.get(api+'/screens.js',(_req,res)=>res.sendFile('screens.js',{root,cacheControl:false}));
  app.get(api+'/screens.css',(_req,res)=>res.sendFile('screens.css',{root,cacheControl:false}));
  const read=(fn)=>async(req,res)=>{
    const run=req.query.run;
    if(!validRun(run))return res.status(400).json({error:'run'});
    let client;
    try{
      client=await pool.connect();await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
      const ctx=await workspace(client,req.phoneOwner,req.query.business);
      const data=await fn(client,ctx,req,run);await client.query('COMMIT');
      if(data.sales)report(req,run,'sales',data.sales.result);
      if(data.corrected)report(req,run,'guided_draft','quantity_changed');
      res.json(data);
    }catch(err){
      if(client)await client.query('ROLLBACK').catch(()=>{});
      res.status([403,409,422].includes(err.status)?err.status:503).json({error:err.status===403?'workspace':'unavailable'});
    }finally{client?.release()}
  };
  app.get(api+'/sales',read(async(db,{business,workspaces})=>{
    const rows=await saleHistory(db,business.id,true);
    const finance=await merchantTodayFinanceSnapshot(db,{business});
    return {business:{id:Number(business.id),name:business.name},workspaces,sales:compareSales(rows,finance,business)};
  }));
  app.get(api+'/draft',read(async(db,{business},req,run)=>{
    const draft=selectDraft(await merchantCounterCatalog(db,{businessId:business.id}),business.id,run);
    return {line:displayLine(draft?.lines[0])};
  }));
  app.post(api+'/guided',json({limit:'2kb'}),read(async(db,{business},req,run)=>{
    const catalog=await merchantCounterCatalog(db,{businessId:business.id});
    const draft=selectDraft(catalog,business.id,run);
    if(!draft||draft.lines[0].line_key!==req.body?.line||req.body?.quantity!==2)throw fail(409,'changed');
    const changed=applyVoiceOrderTurn({catalog,businessId:business.id,sessionId:run,previousDraft:draft,
      turn:{operations:[{action:'set_quantity',line_reference:'only',quantity:2}]}});
    if(changed.needs_clarification||changed.draft.lines[0]?.quantity!==2)throw fail(409,'unresolved');
    return {corrected:true,line:displayLine(changed.draft.lines[0])};
  }));
  // Operational evidence contains only fixed status codes, never speech or financial details.
  const outcomes=new Set(['unsupported','permission_denied','no_speech','recognition_error','unrecognized','no_product','guided_only','assistant_unavailable','assistant_corrected','assistant_unresolved','draft_error']);
  app.post(api+'/result',json({limit:'1kb'}),(req,res)=>{
    if(!validRun(req.body?.run))return res.sendStatus(400);
    if(req.body.stage==='merchant_screens'){
      const {outcome,width,height,platformAndroid,touch,field,reason}=req.body;
      const validSize=n=>Number.isInteger(n)&&n>=0&&n<=8192;
      if(!screenOutcomes.has(outcome)||!validSize(width)||!validSize(height)||
          (field!==undefined&&!screenFields.has(field))||(reason!==undefined&&!layoutReasons.has(reason))||
          typeof platformAndroid!=='boolean'||typeof touch!=='boolean'||
          (outcome==='match'&&(width!==390||height!==844)))return res.sendStatus(400);
      console.info('owner_phone_screens_932',JSON.stringify({run:req.body.run,outcome,width,height,platformAndroid,touch,field,reason,
        revision:publicDeploymentEvidence().revision}));
      return res.sendStatus(204);
    }
    if(!outcomes.has(req.body?.outcome))return res.sendStatus(400);
    report(req,req.body.run,'device',req.body.outcome);res.sendStatus(204);
  });
}
