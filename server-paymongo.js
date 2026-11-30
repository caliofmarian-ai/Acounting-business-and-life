import {attachLiveOrderSocket} from './merchant-live-order-call.js';
import express from 'express';
import {registerPhoneCheck} from './phone-check/routes.js';
import {pwaInstallAllowed} from './runtime-safety.js';
import pg from 'pg';
import {
  ensurePayMongoSchema,payMongoRuntimeConfig,createPayMongoCheckout,
  processPayMongoWebhook,executePayMongoRefund,ensurePayMongoWebhook,payMongoWebhookBootstrapStatus,
  payMongoLivePilotEvidence,reconcilePayMongoLivePayment
} from './paymongo-adapter.js';
import { requireAdminPermission,appendAdminAudit } from './admin-authorization.js';
import { emitNotificationEvent,businessNotificationRecipients } from './notification-core.js';
import { payMongoPilotReadiness,payMongoCheckoutPolicy } from './pilot-payment-readiness.js';
import { publicDeploymentEvidence } from './deployment-evidence.js';
import { runQaAcceptanceIfRequested } from './qa-acceptance.js';
import {
  controlledRoleFixtureGateRequired,
  runControlledRoleFixturesIfRequested
} from './controlled-role-fixtures.js';
import { startEmbeddedPaymentCore,stopEmbeddedPaymentCore } from './server-payments.js';
import {authHardeningFetch} from './server-auth-hardening.js';
import {ensureQaPhTestContext} from './qa-ph-test-context.js';
import {enforceHighRiskVelocity,highRiskVelocityErrorBody} from './abuse-velocity-core.js';
import {sessionSecurityMiddleware} from './session-cookie-core.js';
import {ensureAccountAccessSchema} from './account-access-core.js';
import {accountAccessPublicEnabled,registerPublicAccountAccessRoutes,registerStaffAccountAccessRoutes} from './server-account-access.js';

const {Pool}=pg;
const app=express();
const port=Number(process.env.PORT||3000);
const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL?{rejectUnauthorized:false}:undefined});
// Bound guest intake resources separately from the payment gateway pool.
const accountAccessPool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_URL?{rejectUnauthorized:false}:undefined,max:4,connectionTimeoutMillis:5000,idleTimeoutMillis:10000});
const body=express.json({limit:'30mb',verify:(req,_res,buf)=>{req.rawBody=Buffer.from(buf)}});
let paymentCoreReady=false;let shuttingDown=false;
let controlledRoleFixtureReady=!controlledRoleFixtureGateRequired();

const clean=(v,max=1000)=>String(v??'').trim().slice(0,max);
const authHeader=req=>req.headers.authorization||'';
const correlation=req=>clean(req.headers['x-request-id']||req.headers['x-correlation-id']||'',120);

const cspReportOnly=[
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https:",
  "style-src 'self' 'unsafe-inline' https:",
  "script-src 'self' 'unsafe-inline' https:",
  "connect-src 'self' https: wss:",
  "worker-src 'self' blob:",
  "manifest-src 'self'"
].join('; ');

app.use((_req,res,next)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy-Report-Only',cspReportOnly);
  next();
});

// Guest intake deliberately has no session authority and remains available
// when an expired cookie has outlived its CSRF token.
registerPublicAccountAccessRoutes(app,{pool:accountAccessPool,json:express.json});

// The public runtime terminates browser session transport here. Downstream
// services continue to receive the existing internal bearer contract without
// exposing the signed session token to browser JavaScript.
app.use(sessionSecurityMiddleware);
registerPhoneCheck(app,{pool,identity,json:express.json});
registerStaffAccountAccessRoutes(app,{pool:accountAccessPool,json:express.json,identity,requireAdminPermission});

async function identity(req){const r=await authHardeningFetch('/api/me',{headers:{Authorization:authHeader(req)}});const b=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(b.error||'Unauthorized'),{status:r.status});return b}

async function notifyPaymentConfirmed(result){
  if(!result?.ok||!result?.order_id||!result?.payment_id||result.duplicate)return;
  const q=await pool.query("SELECT o.id,o.order_number,o.customer_account_id,o.business_id,b.name business_name FROM orders o JOIN businesses b ON b.id=o.business_id WHERE o.id=$1",[Number(result.order_id)]);
  if(!q.rowCount)return;
  const o=q.rows[0],recipients=[];
  if(o.customer_account_id)recipients.push({accountId:Number(o.customer_account_id),roleHint:'customer'});
  recipients.push(...await businessNotificationRecipients(pool,o.business_id,'merchant'));
  await emitNotificationEvent(pool,{
    eventKey:'order:'+o.id+':paymongo:'+result.payment_id,
    eventCode:'order.payment_confirmed',
    sourceService:'paymongo',
    entityType:'order',
    entityId:String(o.id),
    correlationId:'paymongo:'+result.payment_id,
    category:'operational',
    priority:'high',
    emailDefault:false,
    pushDefault:true,
    data:{order_number:o.order_number||o.id,business_name:o.business_name||''},
    recipients
  }).catch(e=>console.error('PayMongo payment notification:',e.message));
}

app.post('/api/payments/webhooks/paymongo',express.raw({type:'application/json',limit:'2mb'}),async(req,res)=>{
  try{
    const raw=Buffer.isBuffer(req.body)?req.body:Buffer.from(req.body||'');
    const result=await processPayMongoWebhook(pool,{rawBody:raw,signatureHeader:req.headers['paymongo-signature']||''});
    await notifyPaymentConfirmed(result);
    if(result.manual_review)return res.status(202).json({ok:true,processing_status:'manual_review',reason:result.reason});
    return res.status(200).json({ok:true,duplicate:Boolean(result.duplicate),ignored:Boolean(result.ignored)});
  }catch(e){
    console.error('PayMongo webhook:',e.message);
    return res.status(e.status||500).json({error:e.status?e.message:'PayMongo webhook processing failed',code:e.code||'PAYMONGO_WEBHOOK_ERROR'});
  }
});

app.use(body);

const railwayServiceName=clean(process.env.RAILWAY_SERVICE_NAME||'',120);
function allowPwaAsset(_req,res,next){
  if(!pwaInstallAllowed())return res.status(404).type('text/plain').send('PWA installation is disabled on preview services.');
  next();
}
app.get('/manifest.webmanifest',allowPwaAsset);
app.get('/sw.js',allowPwaAsset);

app.get('/health',async(_req,res)=>{
  try{
    await pool.query('SELECT 1');
    const childAlive=paymentCoreReady&&controlledRoleFixtureReady;
    const cfg=payMongoRuntimeConfig();
    res.status(childAlive?200:503).json({
      ok:childAlive,db:true,payment_core:childAlive,paymongo:true,
      paymongo_mode:cfg.mode,paymongo_secret_ready:cfg.secretReady,paymongo_webhook_ready:cfg.webhookReady,
      version:'0.15-paymongo-webhook-bootstrap',deployment:publicDeploymentEvidence()
    });
  }catch{res.status(503).json({ok:false,db:false,payment_core:false,paymongo:false,version:'0.15-paymongo-webhook-bootstrap',deployment:publicDeploymentEvidence()})}
});

app.get('/api/payments/paymongo/status',async(req,res,next)=>{
  try{
    await identity(req);
    const cfg=payMongoRuntimeConfig();
    const p=await pool.query("SELECT provider_code,display_name,adapter_version,status,supported_methods,ledger_account,config_metadata,updated_at FROM payment_provider_configs WHERE provider_code='paymongo'");
    const bootstrap=payMongoWebhookBootstrapStatus();
    const evidence=await payMongoLivePilotEvidence(pool);
    const internalQa=payMongoPilotReadiness(cfg,bootstrap,'internal',evidence);
    const liveValidation=payMongoPilotReadiness(cfg,bootstrap,'live_validation',evidence);
    const controlledPilot=payMongoPilotReadiness(cfg,bootstrap,'controlled_pilot',evidence);
    const checkoutPolicy=payMongoCheckoutPolicy(cfg,bootstrap,{productionSurface:railwayServiceName==='accounting-business-life',evidence});
    res.json({
      provider:'paymongo',mode:cfg.mode,secret_ready:cfg.secretReady,webhook_ready:cfg.webhookReady,
      live_enabled:cfg.liveAllowed,methods:cfg.methods,ready:Boolean(cfg.secretReady&&cfg.webhookReady),
      webhook:{id:bootstrap.id,url:bootstrap.url,status:bootstrap.status,source:bootstrap.source,updated_at:bootstrap.updated_at,error:bootstrap.error},
      pilot_readiness:{internal_qa:internalQa,live_validation:liveValidation,controlled_pilot:controlledPilot},
      checkout_policy:checkoutPolicy,
      configuration:p.rows[0]||null
    });
  }catch(e){next(e)}
});

app.post('/api/payments/paymongo/checkout/:intent',async(req,res,next)=>{
  try{
    const me=await identity(req);
    const cfg=payMongoRuntimeConfig();
    const bootstrap=payMongoWebhookBootstrapStatus();
    const evidence=await payMongoLivePilotEvidence(pool);
    const productionSurface=railwayServiceName==='accounting-business-life';
    const policy=payMongoCheckoutPolicy(cfg,bootstrap,{productionSurface,evidence});
    let validationAssignment=null;
    if(!policy.checkout_enabled&&productionSurface){
      const validation=payMongoPilotReadiness(cfg,bootstrap,'live_validation',evidence);
      if(validation.state==='READY'){
        try{validationAssignment=await requireAdminPermission(pool,me.account.id,'payment.manage')}catch{}
      }
    }
    if(!policy.checkout_enabled&&!validationAssignment){
      const e=new Error(policy.required_stage==='controlled_pilot'?'PayMongo LIVE pilot evidence is not ready for external customers':'PayMongo sandbox is not ready for internal checkout testing');
      e.status=503;e.code='PAYMONGO_CHECKOUT_NOT_READY';e.blockers=policy.blockers;throw e;
    }
    const result=await createPayMongoCheckout(pool,{intentPublicId:req.params.intent,accountId:Number(me.account.id)});
    if(validationAssignment&&!result.already_paid){
      await appendAdminAudit(pool,{
        actorAccountId:me.account.id,assignmentId:validationAssignment.id,permission:'payment.manage',
        targetType:'payment_intent',targetId:String(req.params.intent),eventCode:'paymongo_live_validation_checkout_opened',
        after:{checkout_session_id:result.checkout_session_id||'',mode:'live'},
        reason:'Controlled pre-pilot live payment validation',correlationId:correlation(req)
      });
    }
    res.status(result.already_paid?200:201).json({...result,live_validation_override:Boolean(validationAssignment)});
  }catch(e){next(e)}
});

app.post('/api/payments/admin/paymongo/webhook/bootstrap',async(req,res,next)=>{
  try{
    const me=await identity(req);
    const assignment=await requireAdminPermission(pool,me.account.id,'payment.manage');
    const state=await ensurePayMongoWebhook(pool,{force:true});
    await appendAdminAudit(pool,{
      actorAccountId:me.account.id,assignmentId:assignment.id,permission:'payment.manage',
      targetType:'payment_provider_config',targetId:'paymongo',eventCode:'paymongo_webhook_bootstrap',
      after:{id:state.id,url:state.url,status:state.status,source:state.source,ready:state.ready,error:state.error},
      reason:'PayMongo webhook bootstrap/retry',correlationId:correlation(req)
    });
    res.status(state.ready?200:503).json(state);
  }catch(e){next(e)}
});

app.post('/api/payments/admin/paymongo/reconcile-live/:intent',async(req,res,next)=>{
  try{
    const me=await identity(req);
    const assignment=await requireAdminPermission(pool,me.account.id,'payment.reconcile');
    const result=await reconcilePayMongoLivePayment(pool,{intentPublicId:req.params.intent,actorAccountId:Number(me.account.id)});
    await appendAdminAudit(pool,{
      actorAccountId:me.account.id,assignmentId:assignment.id,permission:'payment.reconcile',
      targetType:'payment_intent',targetId:String(req.params.intent),
      eventCode:result.matched?'paymongo_live_payment_reconciled':'paymongo_live_payment_reconciliation_mismatch',
      after:{matched:Boolean(result.matched),run_public_id:result.run?.public_id||'',mismatch_codes:result.mismatch_codes||[]},
      reason:'First-pilot PayMongo live payment reconciliation',correlationId:correlation(req)
    });
    res.status(200).json(result);
  }catch(e){next(e)}
});

app.post('/api/payments/admin/paymongo/refunds/:id/execute',async(req,res,next)=>{
  try{
    const me=await identity(req);
    const assignment=await requireAdminPermission(pool,me.account.id,'payment.manage');
    await enforceHighRiskVelocity(pool,{actorAccountId:me.account.id,actionCode:'refund_request',subjectType:'refund',subjectId:req.params.id});
    const refund=await executePayMongoRefund(pool,{refundId:Number(req.params.id),actorAccountId:Number(me.account.id)});
    await appendAdminAudit(pool,{
      actorAccountId:me.account.id,assignmentId:assignment.id,permission:'payment.manage',
      targetType:'refund',targetId:String(refund.id),eventCode:'paymongo_refund_executed',
      after:{provider_refund_id:refund.provider_refund_id,status:refund.status,amount:refund.amount},
      reason:refund.reason||'',correlationId:correlation(req)
    });
    res.json(refund);
  }catch(e){next(e)}
});

app.use((err,_req,res,_next)=>{console.error(err);if(res.headersSent)return;if(err?.code==='HIGH_RISK_VELOCITY_LIMIT')res.set('Retry-After',String(Math.max(1,Number(err.retryAfterSeconds)||1)));const payload=err?.code==='HIGH_RISK_VELOCITY_LIMIT'?highRiskVelocityErrorBody(err):{error:err.status?err.message:'Unexpected PayMongo adapter error',code:err.code||undefined,blockers:Array.isArray(err.blockers)?err.blockers:undefined};res.status(err.status||500).json(payload)});

async function initDb(){
  await ensurePayMongoSchema(pool);
  if(accountAccessPublicEnabled())await ensureAccountAccessSchema(accountAccessPool);
  const state=await ensurePayMongoWebhook(pool);
  if(state.ready)console.log('PayMongo webhook ready: '+state.status+' via '+state.source);
  else console.log('PayMongo webhook not ready: '+state.status+(state.error?' ('+state.error+')':''));
  const qaContext=await ensureQaPhTestContext(pool);
  if(qaContext.enabled)console.log('QA_PH_TEST_CONTEXT_READY '+JSON.stringify(qaContext));
}
async function shutdown(sig){
  if(shuttingDown)return;shuttingDown=true;console.log('Received '+sig);
  await stopEmbeddedPaymentCore().catch(()=>{});
  await accountAccessPool.end().catch(()=>{});
  await pool.end().catch(()=>{});
  process.exit(0);
}
process.on('SIGTERM',()=>shutdown('SIGTERM'));
process.on('SIGINT',()=>shutdown('SIGINT'));

startEmbeddedPaymentCore().then(paymentApp=>{
  paymentCoreReady=true;
  app.use(paymentApp);
  return initDb();
}).then(()=>attachLiveOrderSocket(app.listen(port,'0.0.0.0',()=>{
  console.log('Business & Life PayMongo + Payment Core runtime listening on '+port);
  (async()=>{
    try{
      await runControlledRoleFixturesIfRequested({pool,port});
      controlledRoleFixtureReady=true;
    }catch(error){
      controlledRoleFixtureReady=false;
      console.error('Controlled startup acceptance failed:',clean(error?.message||'unknown',240));
      setTimeout(()=>process.exit(1),50);
      return;
    }
    try {
      await runQaAcceptanceIfRequested({pool,port});
    } catch(e) { console.error('QA acceptance runner failed safely:',clean(e?.message||'unknown',240)); }
    if(process.env.APP_ENV==='qa' && process.env.RAILWAY_GIT_COMMIT_SHA &&
       process.env.QA_LIVE_ORDER_CHECK_REVISION===process.env.RAILWAY_GIT_COMMIT_SHA &&
       process.env.QA_ACCEPTANCE_WAVE!=='merchant_live_call_943'){
      await runQaAcceptanceIfRequested({pool,port,env:{...process.env,QA_ACCEPTANCE_WAVE:'merchant_live_call_943'}})
        .catch(()=>console.error('QA live order check failed.'));
    }
  })();
}))).catch(e=>{console.error(e);process.exit(1)});
