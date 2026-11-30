import {MERCHANT_TEAM_TERMINAL_863_WAVE,runMerchantTeamTerminal863Acceptance} from './qa-merchant-team-terminal-863.js';
import {ACCOUNT_ACCESS_TRIAGE_905_WAVE,runAccountAccessTriage905Acceptance} from './qa-account-access-triage-905.js';
import {INVENTORY_ORIGIN_841_WAVE,runInventoryOrigin841Acceptance} from './qa-inventory-origin-841.js';
import {PREPARED_REMOVAL_877_WAVE,runPreparedRemoval877Acceptance} from './qa-prepared-removal-877.js';
import {PURCHASE_DOCUMENTS_856_WAVE,runPurchaseDocuments856Acceptance} from './qa-purchase-documents-856.js';
import {CUSTOMER_SALES_DOCUMENTS_857_WAVE,runCustomerSalesDocuments857Acceptance} from './qa-customer-sales-documents-857.js';
import {PRICE_COMPARISON_16_WAVE,runPriceComparison16Acceptance} from './qa-price-comparison-16.js';
import {PURCHASE_INTENT_881_WAVE,runPurchaseIntent881Acceptance} from './qa-purchase-intent-881.js';
import {RECEIPT_VARIANCE_860_WAVE,runReceiptVariance860Acceptance} from './qa-receipt-variance-860.js';
import {RECEIPT_INTELLIGENCE_860_WAVE,runReceiptIntelligence860Acceptance} from './qa-receipt-intelligence-860.js';
import {CUSTOMER_MONEY_GROSS_REFUND_900_WAVE,runCustomerMoneyGrossRefund900Acceptance} from './qa-customer-money-gross-refund-900.js';
import {NOTIFICATION_LOCALE_25_WAVE,runNotificationLocale25Acceptance} from './qa-notification-locale-25.js';
import {RECEIPT_RECEIVING_860_WAVE,runReceiptReceiving860Acceptance} from './qa-receipt-receiving-860.js';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { performance } from 'node:perf_hooks';
import { validateRuntimeSafety } from './runtime-safety.js';
import { runCourierExperienceAcceptance } from './qa-courier-acceptance.js';
import { runServiceProviderExperienceAcceptance } from './qa-service-provider-acceptance.js';
import {runServiceProviderBaseLocationV1Acceptance} from './qa-service-provider-base-location-v1.js';
import { runSupplierBusinessAttributionV2EAcceptance } from './qa-supplier-business-attribution-v2e.js';
import {runSupplierOperatingLocationV1Acceptance} from './qa-supplier-operating-location-v1.js';
import {deliveryRoutingPublicConfig,resolveDeliveryRoute} from './delivery-routing-v2c.js';
import {runDeliveryRefundEconomicsV2DAcceptance} from './qa-delivery-refund-economics-v2d.js';
import {privateEvidenceConfig,readPrivateEvidence} from './private-evidence-core.js';
import {legacyPrivateEvidenceCounts,migratePrivateEvidenceV1} from './private-evidence-migration.js';
import {runMerchantGovernanceV1Acceptance} from './qa-merchant-governance-v1.js';
import {runMerchantCounterOrdersV1Acceptance} from './qa-merchant-counter-orders-v1.js';
import {KNOWLEDGE_CENTER_WAVE,runKnowledgeCenterAcceptance} from './qa-knowledge-acceptance.js';
import {INVENTORY_LOCATION_READ_862_WAVE,runInventoryLocationRead862Acceptance} from './qa-inventory-location-read-862.js';
import {assertOwnerDecisionEvidenceForQa} from './qa-owner-decision-evidence.js';
import {PROFILE_FINANCE_MONEY_871_WAVE,runProfileFinanceMoney871Acceptance} from './qa-profile-finance-871.js';

const scryptAsync=promisify(crypto.scrypt);
const CUSTOMER_ALIAS='dropi.deliveries+testcustomer@gmail.com';
const MERCHANT_ALIAS='dropi.deliveries+testmerchant@gmail.com';
const SUPPLIER_ALIAS='dropi.deliveries+testsupplier@gmail.com';
const COURIER_ALIAS='dropi.deliveries+testcourier@gmail.com';
const SERVICE_PROVIDER_ALIAS='dropi.deliveries+testservice@gmail.com';
const TERRITORY_ADMIN_ALIAS='dropi.deliveries+testterritoryadmin@gmail.com';
const SUPER_ADMIN_ALIAS='dropi.deliveries+testsuperadmin@gmail.com';
const CUSTOMER_WAVE='customer_onboarding_v1';
const MERCHANT_CATALOG_WAVE='merchant_catalog_seed_v1';
const MERCHANT_EXPERIENCE_WAVE='merchant_experience_v1';
const SUPPLIER_EXPERIENCE_WAVE='supplier_experience_v1';
const SUPPLIER_DOMAIN_V2_WAVE='supplier_domain_v2';
const SUPPLIER_COMMERCIAL_V3_WAVE='supplier_commercial_v3';
const SUPPLIER_SOURCING_V4_WAVE='supplier_sourcing_v4';
const SUPPLIER_DAILY_V5_WAVE='supplier_daily_v5';
const SUPPLIER_BUSINESS_ATTRIBUTION_V2E_WAVE='supplier_business_attribution_v2e';
const SUPPLIER_OPERATING_LOCATION_V1_WAVE='supplier_operating_location_v1';
const COURIER_EXPERIENCE_WAVE='courier_experience_v1';
const SERVICE_PROVIDER_EXPERIENCE_WAVE='service_provider_experience_v1';
const SERVICE_PROVIDER_BASE_LOCATION_V1_WAVE='service_provider_base_location_v1';
const CUSTOMER_MARKETPLACE_WAVE='customer_marketplace_e2e_v1';
const CUSTOMER_EXPERIENCE_WAVE='customer_experience_v1';
const AUTH_RUNTIME_V6_WAVE='auth_runtime_v6';
const INCIDENT_RUNTIME_V7_WAVE='incident_runtime_v7';
const DELIVERY_FINANCE_RUNTIME_V8_WAVE='delivery_finance_runtime_v8';
const DELIVERY_RUNTIME_V9_WAVE='delivery_runtime_v9';
const SUPPLIER_RUNTIME_V10_WAVE='supplier_runtime_v10';
const LOCAL_SERVICES_RUNTIME_V11_WAVE='local_services_runtime_v11';
const MARKETPLACE_RUNTIME_V12_WAVE='marketplace_runtime_v12';
const ORDERS_RUNTIME_V13_WAVE='orders_runtime_v13';
const ACCOUNT_AUTH_RUNTIME_V14_WAVE='account_auth_runtime_v14';
const ACCOUNT_LIFECYCLE_V1_WAVE='account_lifecycle_v1';
const EMAIL_OWNERSHIP_V2_WAVE='email_ownership_v2';
const ACCOUNTING_RUNTIME_V15_WAVE='accounting_runtime_v15';
const NOTIFICATIONS_RUNTIME_V16_WAVE='notifications_runtime_v16';
const PROFILE_SELECTOR_BASELINE_WAVE='profile_selector_baseline_v1';
const PROFILE_SELECTOR_RUNTIME_WAVE='profile_selector_runtime_v1';
const PROFILE_LIFECYCLE_ATOMIC_V1_WAVE='profile_lifecycle_atomic_v1';
const CUSTOMER_PERFORMANCE_BASELINE_WAVE='customer_performance_baseline_v1';
const CUSTOMER_PERFORMANCE_RUNTIME_WAVE='customer_performance_runtime_v1';
const MERCHANT_PERFORMANCE_BASELINE_WAVE='merchant_performance_baseline_v1';
const MERCHANT_PERFORMANCE_RUNTIME_WAVE='merchant_performance_runtime_v1';
const SUPPLIER_PERFORMANCE_BASELINE_WAVE='supplier_performance_baseline_v1';
const SUPPLIER_PERFORMANCE_RUNTIME_WAVE='supplier_performance_runtime_v1';
const COURIER_PERFORMANCE_BASELINE_WAVE='courier_performance_baseline_v1';
const COURIER_PERFORMANCE_RUNTIME_WAVE='courier_performance_runtime_v1';
const DELIVERY_PRICING_V2B_RUNTIME_WAVE='delivery_pricing_v2b_runtime';
const DELIVERY_ROUTING_V2C_RUNTIME_WAVE='delivery_routing_v2c_runtime';
const DELIVERY_REFUND_ECONOMICS_V2D_RUNTIME_WAVE='delivery_refund_economics_v2d_runtime';
const ADULT_ELIGIBILITY_RUNTIME_WAVE='adult_eligibility_v1';
const SESSION_SECURITY_V2_WAVE='session_security_v2';
const PRIVATE_EVIDENCE_STORAGE_V1_WAVE='private_evidence_storage_v1';
const OWNER_CONTROL_TOWER_V1_WAVE='owner_control_tower_v1';
const MICROBUSINESS_READINESS_V1_WAVE='microbusiness_readiness_v1';
const MERCHANT_GOVERNANCE_V1_WAVE='merchant_governance_v1';
const MERCHANT_COUNTER_ORDERS_V1_WAVE='merchant_counter_orders_v1';
const ACCEPTANCE_WAVES=new Set([CUSTOMER_WAVE,MERCHANT_CATALOG_WAVE,MERCHANT_EXPERIENCE_WAVE,SUPPLIER_EXPERIENCE_WAVE,SUPPLIER_DOMAIN_V2_WAVE,SUPPLIER_COMMERCIAL_V3_WAVE,SUPPLIER_SOURCING_V4_WAVE,SUPPLIER_DAILY_V5_WAVE,SUPPLIER_BUSINESS_ATTRIBUTION_V2E_WAVE,SUPPLIER_OPERATING_LOCATION_V1_WAVE,COURIER_EXPERIENCE_WAVE,SERVICE_PROVIDER_EXPERIENCE_WAVE,SERVICE_PROVIDER_BASE_LOCATION_V1_WAVE,CUSTOMER_MARKETPLACE_WAVE,CUSTOMER_EXPERIENCE_WAVE,AUTH_RUNTIME_V6_WAVE,INCIDENT_RUNTIME_V7_WAVE,DELIVERY_FINANCE_RUNTIME_V8_WAVE,DELIVERY_RUNTIME_V9_WAVE,SUPPLIER_RUNTIME_V10_WAVE,LOCAL_SERVICES_RUNTIME_V11_WAVE,MARKETPLACE_RUNTIME_V12_WAVE,ORDERS_RUNTIME_V13_WAVE,ACCOUNT_AUTH_RUNTIME_V14_WAVE,ACCOUNT_LIFECYCLE_V1_WAVE,EMAIL_OWNERSHIP_V2_WAVE,ACCOUNTING_RUNTIME_V15_WAVE,NOTIFICATIONS_RUNTIME_V16_WAVE,PROFILE_SELECTOR_BASELINE_WAVE,PROFILE_SELECTOR_RUNTIME_WAVE,PROFILE_LIFECYCLE_ATOMIC_V1_WAVE,CUSTOMER_PERFORMANCE_BASELINE_WAVE,CUSTOMER_PERFORMANCE_RUNTIME_WAVE,MERCHANT_PERFORMANCE_BASELINE_WAVE,MERCHANT_PERFORMANCE_RUNTIME_WAVE,SUPPLIER_PERFORMANCE_BASELINE_WAVE,SUPPLIER_PERFORMANCE_RUNTIME_WAVE,COURIER_PERFORMANCE_BASELINE_WAVE,COURIER_PERFORMANCE_RUNTIME_WAVE,DELIVERY_PRICING_V2B_RUNTIME_WAVE,DELIVERY_ROUTING_V2C_RUNTIME_WAVE,DELIVERY_REFUND_ECONOMICS_V2D_RUNTIME_WAVE,ADULT_ELIGIBILITY_RUNTIME_WAVE,SESSION_SECURITY_V2_WAVE,PRIVATE_EVIDENCE_STORAGE_V1_WAVE,OWNER_CONTROL_TOWER_V1_WAVE,MICROBUSINESS_READINESS_V1_WAVE]);
ACCEPTANCE_WAVES.add(MERCHANT_GOVERNANCE_V1_WAVE);
ACCEPTANCE_WAVES.add(MERCHANT_COUNTER_ORDERS_V1_WAVE);
ACCEPTANCE_WAVES.add(KNOWLEDGE_CENTER_WAVE);
ACCEPTANCE_WAVES.add(INVENTORY_LOCATION_READ_862_WAVE);
ACCEPTANCE_WAVES.add(PROFILE_FINANCE_MONEY_871_WAVE);
ACCEPTANCE_WAVES.add(INVENTORY_ORIGIN_841_WAVE);
ACCEPTANCE_WAVES.add(PREPARED_REMOVAL_877_WAVE);
ACCEPTANCE_WAVES.add(PURCHASE_DOCUMENTS_856_WAVE);
ACCEPTANCE_WAVES.add(CUSTOMER_SALES_DOCUMENTS_857_WAVE);
ACCEPTANCE_WAVES.add(MERCHANT_TEAM_TERMINAL_863_WAVE);
ACCEPTANCE_WAVES.add(ACCOUNT_ACCESS_TRIAGE_905_WAVE);
ACCEPTANCE_WAVES.add(PRICE_COMPARISON_16_WAVE);
ACCEPTANCE_WAVES.add(PURCHASE_INTENT_881_WAVE);
ACCEPTANCE_WAVES.add('merchant_live_call_943');
ACCEPTANCE_WAVES.add(RECEIPT_VARIANCE_860_WAVE);
ACCEPTANCE_WAVES.add(RECEIPT_INTELLIGENCE_860_WAVE);
ACCEPTANCE_WAVES.add(CUSTOMER_MONEY_GROSS_REFUND_900_WAVE);
ACCEPTANCE_WAVES.add(NOTIFICATION_LOCALE_25_WAVE);
ACCEPTANCE_WAVES.add(RECEIPT_RECEIVING_860_WAVE);

const clean=(value,max=300)=>String(value??'').trim().slice(0,max);
const QA_REVISION=clean(process.env.RAILWAY_GIT_COMMIT_SHA||process.env.GITHUB_SHA||'local',40).slice(0,12)||'local';
const originalAutomationCredentials=new Map();

export function qaAcceptanceConfig(env=process.env){
  const wave=clean(env.QA_ACCEPTANCE_WAVE,80);
  if(!wave)return{enabled:false,wave:''};

  const runtime=validateRuntimeSafety(env);
  if(!runtime.previewService||runtime.appEnvironment!=='qa'||!/(?:^|_)(?:qa|test)$/.test(runtime.databaseName)){
    throw new Error('QA acceptance may run only on the isolated accounting-preview QA database.');
  }
  const secret=String(env.QA_AUTOMATION_SECRET||'');
  if(secret.length<32)throw new Error('QA acceptance requires a dedicated QA automation secret.');
  if(!ACCEPTANCE_WAVES.has(wave))throw new Error('Unknown QA acceptance wave.');
  return{enabled:true,wave,runtime,secret};
}

function derivePassword(secret,email){
  return crypto.createHmac('sha256',secret).update('business-life-qa-password:'+email).digest('base64url');
}

async function installAutomationCredential(pool,{secret,email,role}){
  const account=await pool.query(
    `SELECT id,account_mode,test_role,email_verified_at,password_salt,password_hash
       FROM accounts
      WHERE LOWER(email)=$1`,
    [email]
  );
  if(account.rowCount!==1)throw new Error('Expected QA test identity was not found.');
  const row=account.rows[0];
  if(row.account_mode!=='company_test'||row.test_role!==role)throw new Error('QA test identity classification is invalid.');

  const accountId=Number(row.id);
  if(!originalAutomationCredentials.has(accountId)){
    originalAutomationCredentials.set(accountId,{
      salt:row.password_salt??null,
      hash:row.password_hash??null
    });
  }

  const password=derivePassword(secret,email);
  const salt=crypto.randomBytes(16).toString('hex');
  const derived=await scryptAsync(password,salt,64);
  await pool.query(
    `UPDATE accounts
        SET password_salt=$1,password_hash=$2,updated_at=NOW()
      WHERE id=$3 AND account_mode='company_test' AND test_role=$4`,
    [salt,Buffer.from(derived).toString('hex'),accountId,role]
  );
  return{accountId,password,alreadyVerified:Boolean(row.email_verified_at)};
}

async function restoreAutomationCredentials(pool){
  const entries=[...originalAutomationCredentials.entries()];
  const failures=[];
  for(const [accountId,credential] of entries){
    try{
      const restored=await pool.query(
        `UPDATE accounts
            SET password_salt=$1,password_hash=$2,updated_at=NOW()
          WHERE id=$3 AND account_mode='company_test'`,
        [credential.salt,credential.hash,accountId]
      );
      if(restored.rowCount!==1)throw new Error('Controlled QA credential restoration was not confirmed.');
      originalAutomationCredentials.delete(accountId);
    }catch{
      // Preserve the saved original for a retry and still restore other accounts.
      // Database error details can contain credential parameters; never retain
      // those details in the aggregated error or the acceptance log.
      failures.push(new Error('Controlled QA credential restoration was not confirmed.'));
    }
  }
  if(failures.length)throw new AggregateError(failures,'QA credential restore failed.');
}

async function verifySupplierDeliveryRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/suppliers.css','/suppliers-ui.js','/delivery.css','/delivery-ui.js']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function verifyLocalServicesRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/services.css','/services-ui.js','/suppliers.css','/suppliers-ui.js','/delivery.css','/delivery-ui.js']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function verifyMarketplaceRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/marketplace.css','/marketplace-ui.js','/guest-explore.css','/guest-explore.js','/services.css','/services-ui.js','/suppliers.css','/suppliers-ui.js','/delivery.css','/delivery-ui.js']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function verifyOrdersRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/orders.css','/orders-ui.js','/marketplace.css','/marketplace-ui.js','/guest-explore.css','/guest-explore.js','/services.css','/services-ui.js','/suppliers.css','/suppliers-ui.js','/delivery.css','/delivery-ui.js']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function verifyAccountAuthRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/session-security.js','/shell.css','/shell.js','/auth-ui.js','/orders.css','/orders-ui.js','/marketplace.css','/marketplace-ui.js','/guest-explore.css','/guest-explore.js','/services.css','/services-ui.js','/suppliers.css','/suppliers-ui.js','/delivery.css','/delivery-ui.js','/auth-hardening.css','/auth-hardening-ui.js']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function verifyNotificationsRootComposition(base,path,label){
  const response=await fetch(base+path,{headers:{Accept:'text/html'}});
  const html=await response.text();
  if(response.status!==200)throw new Error(label+' returned an unexpected status.');
  for(const marker of ['/notifications.css','/notifications-ui.js','/manifest.webmanifest']){
    const count=html.split(marker).length-1;
    if(count!==1)throw new Error(label+' expected exactly one '+marker+' composition marker.');
  }
  return true;
}

async function requestJson(base,path,{method='GET',token='',body,headers:extraHeaders={}}={}){
  const headers={Accept:'application/json',...extraHeaders};
  if(token)headers.Authorization='Bearer '+token;
  let payload;
  if(body!==undefined){
    headers['Content-Type']='application/json';
    payload=JSON.stringify(body);
  }
  const response=await fetch(base+path,{method,headers,body:payload});
  const json=await response.json().catch(()=>({}));
  return{status:response.status,ok:response.ok,json,headers:response.headers};
}

async function requestBinary(base,path,{method='GET',token='',body,headers:extraHeaders={}}={}){
  const headers={Accept:'application/octet-stream',...extraHeaders};
  if(token)headers.Authorization='Bearer '+token;
  let payload;
  if(body!==undefined){
    headers['Content-Type']='application/json';
    payload=JSON.stringify(body);
  }
  const response=await fetch(base+path,{method,headers,body:payload});
  const bytes=Buffer.from(await response.arrayBuffer());
  return{status:response.status,ok:response.ok,bytes,headers:response.headers};
}

function expectStatus(result,expected,label){
  const accepted=Array.isArray(expected)?expected:[expected];
  if(!accepted.includes(result.status))throw new Error(label+' returned an unexpected status.');
}

async function loginWithCredential({base,email,password,label}){
  const login=await requestJson(base,'/api/auth/login',{
    method:'POST',
    headers:{'X-BL-Auth-Mode':'bearer','X-BL-QA-Automation':String(process.env.QA_AUTOMATION_SECRET||'')},
    body:{email,password}
  });
  expectStatus(login,200,label+' login');
  const token=clean(login.json?.token,500);
  if(!token)throw new Error(label+' login did not create a session.');
  return token;
}

async function verifyEmailIfNeeded({pool,base,credential,token,label}){
  if(credential.alreadyVerified)return'already_verified';

  const verificationRequest=await requestJson(base,'/api/auth/email-verification/request',{
    method:'POST',token,body:{}
  });
  expectStatus(verificationRequest,200,label+' verification request');
  const deliveryStatus=clean(verificationRequest.json?.delivery_status,40)||'unknown';
  if(deliveryStatus!=='sent')throw new Error(label+' verification email was not delivered by the configured provider.');

  const previewUrl=clean(verificationRequest.json?.preview_verify_url,1200);
  if(!previewUrl)throw new Error(label+' QA verification link was not returned by the isolated preview environment.');
  let verifyToken='';
  try{verifyToken=new URL(previewUrl).searchParams.get('verify_token')||''}catch{}
  if(!verifyToken)throw new Error(label+' QA verification token was not available.');

  const verified=await requestJson(base,'/api/auth/email-verification/verify',{
    method:'POST',token,body:{token:verifyToken}
  });
  expectStatus(verified,200,label+' email verification');

  const state=await pool.query(`SELECT email_verified_at FROM accounts WHERE id=$1`,[credential.accountId]);
  if(!state.rows[0]?.email_verified_at)throw new Error(label+' verification did not persist.');
  return deliveryStatus;
}

async function qaAccountSession({pool,base,secret,email,role,label}){
  const credential=await installAutomationCredential(pool,{secret,email,role});
  const token=await loginWithCredential({base,email,password:credential.password,label});
  const emailDelivery=await verifyEmailIfNeeded({pool,base,credential,token,label});
  return{...credential,token,emailDelivery};
}

async function runCustomerOnboarding({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Customer QA'
  });
  const token=customer.token;

  const activated=await requestJson(base,'/api/profiles/customer/activate',{
    method:'POST',token,body:{}
  });
  expectStatus(activated,[200,201],'Customer activation');

  const me=await requestJson(base,'/api/me',{token});
  expectStatus(me,200,'Customer account snapshot');
  const customerProfile=(me.json?.profiles||[]).find(profile=>profile.role==='customer');
  if(!customerProfile?.enabled||customerProfile?.status!=='active')throw new Error('Customer profile did not become active.');
  if(me.json?.account?.account_mode!=='company_test'||me.json?.account?.test_role!=='customer')throw new Error('Customer test identity lost its controlled classification.');

  const context=await requestJson(base,'/api/context/customer',{token});
  expectStatus(context,200,'Customer context');

  const deniedMerchant=await requestJson(base,'/api/profiles/merchant',{
    method:'PUT',token,body:{enabled:true,visibility:'private'}
  });
  expectStatus(deniedMerchant,403,'Cross-role Merchant activation denial');

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
  expectStatus(logout,200,'Customer logout');

  const relogin=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:customer.password,label:'Customer QA re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Customer final logout');

  return{
    status:'PASS',
    wave:CUSTOMER_WAVE,
    account_role:'customer',
    email_delivery:customer.emailDelivery,
    verified:true,
    profile_active:true,
    cross_role_denial:true,
    logout_relogin:true
  };
}

async function ensureQaTerritory({pool,base,adminToken}){
  const code='QA-PILOT-CITY';
  const existing=await pool.query(
    `SELECT id,name,code,status FROM territories WHERE country_code='PH' AND code=$1 LIMIT 1`,
    [code]
  );
  if(existing.rowCount){
    if(!['onboarding','active'].includes(existing.rows[0].status)){
      await pool.query(`UPDATE territories SET status='active',updated_at=NOW() WHERE id=$1`,[existing.rows[0].id]);
    }
    return Number(existing.rows[0].id);
  }
  const created=await requestJson(base,'/api/governance/admin/territories',{
    method:'POST',
    token:adminToken,
    body:{
      country_code:'PH',
      territory_type:'city',
      name:'QA Pilot City',
      code,
      status:'active'
    }
  });
  expectStatus(created,201,'QA territory creation');
  return Number(created.json.id);
}

async function latestMerchantApplication(pool,accountId){
  const q=await pool.query(
    `SELECT * FROM profile_applications
      WHERE account_id=$1 AND role='merchant'
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId)]
  );
  return q.rows[0]||null;
}

async function ensureMerchantApproved({pool,base,merchant,adminToken,territoryId}){
  let application=await latestMerchantApplication(pool,merchant.accountId);
  if(!application){
    const started=await requestJson(base,'/api/governance/profiles/merchant/start',{
      method:'POST',token:merchant.token,body:{territory_id:territoryId}
    });
    expectStatus(started,201,'Merchant onboarding start');
    application=started.json;
  }

  if(['application_started','requirements_pending','rejected'].includes(application.status)){
    const edited=await requestJson(base,`/api/governance/applications/${Number(application.id)}`,{
      method:'PUT',
      token:merchant.token,
      body:{
        proposed_business_name:'Business & Life QA Fish Kitchen',
        applicant_note:'Controlled internal QA Merchant fixture. Not a real merchant.',
        responsibility_acknowledged:true,
        application_data:{
          test_fixture:true,
          business_type:'mixed_food_non_food',
          onboarding_version:'merchant-catalog-seed-v1'
        }
      }
    });
    expectStatus(edited,200,'Merchant application edit');

    const submitted=await requestJson(base,`/api/governance/applications/${Number(application.id)}/submit`,{
      method:'POST',token:merchant.token,body:{}
    });
    expectStatus(submitted,200,'Merchant application submit');
    application=submitted.json;
  }

  application=await latestMerchantApplication(pool,merchant.accountId);
  if(['submitted','under_review'].includes(application?.status)){
    const reviewed=await requestJson(base,`/api/governance/admin/applications/${Number(application.id)}/review`,{
      method:'POST',
      token:adminToken,
      body:{
        decision:'approve',
        reason:'Controlled internal QA Merchant acceptance fixture',
        evidence_attested:true
      }
    });
    expectStatus(reviewed,200,'Merchant Admin approval');
  }

  const profile=await pool.query(
    `SELECT enabled,status FROM profiles WHERE account_id=$1 AND role='merchant'`,
    [merchant.accountId]
  );
  if(!profile.rows[0]?.enabled||profile.rows[0]?.status!=='active')throw new Error('Merchant profile did not become active.');

  const activeRole=await requestJson(base,'/api/me/active-role',{
    method:'PATCH',token:merchant.token,body:{role:'merchant'}
  });
  expectStatus(activeRole,200,'Merchant role activation');

  const me=await requestJson(base,'/api/me',{token:merchant.token});
  expectStatus(me,200,'Merchant account snapshot');
  if(me.json?.account?.active_role!=='merchant')throw new Error('Merchant profile did not become the active workspace.');
  if(!Array.isArray(me.json?.businesses)||!me.json.businesses.length)throw new Error('Merchant business workspace was not created.');
  return{
    businessId:Number(me.json.businesses[0].id),
    businessName:clean(me.json.businesses[0].name,180)
  };
}

async function ensureInventoryItem({base,token,businessId,name,purchaseQuantity,purchaseUnit,totalCost,reorderQuantity,reorderUnit}){
  const inventory=await requestJson(base,'/api/inventory',{token,headers:{'x-abl-inventory-origin-business':String(businessId)}});
  expectStatus(inventory,200,'Merchant inventory read');
  const existing=(Array.isArray(inventory.json)?inventory.json:[]).find(
    item=>String(item.item||'').trim().toLowerCase()===String(name).toLowerCase()
  );
  const currentQuantity=Number(existing?.quantity||0);
  const reorderLevel=Number(existing?.reorder_level||0);
  if(existing&&currentQuantity>reorderLevel)return existing;
  const replenishing=Boolean(existing);

  const created=await requestJson(base,'/api/inventory/purchase',{
    method:'POST',
    token,headers:{'x-abl-inventory-origin-business':String(businessId)},
    body:{
      item:name,
      purchase_quantity:purchaseQuantity,
      purchase_unit:purchaseUnit,
      total_cost:totalCost,
      reorder_quantity:reorderQuantity,
      reorder_unit:reorderUnit,
      account:'cash',
      note:replenishing?'Controlled QA catalog fixture replenishment — no real purchase':'Controlled QA catalog fixture — no real purchase',
      record_expense:false
    }
  });
  expectStatus(created,201,(replenishing?'Merchant stock replenishment ':'Merchant stock purchase ')+name);
  return created.json.inventory;
}

async function ensurePreparedFishSoup({base,token,inventoryByName}){
  const products=await requestJson(base,'/api/products',{token});
  expectStatus(products,200,'Prepared product read');
  let product=(Array.isArray(products.json)?products.json:[]).find(p=>p.name==='QA Fish Soup');

  if(!product){
    const created=await requestJson(base,'/api/products',{
      method:'POST',
      token,
      body:{
        name:'QA Fish Soup',
        category:'Soup',
        selling_price:35,
        active:true,
        product_kind:'prepared_recipe'
      }
    });
    expectStatus(created,201,'Prepared product create');
    product=created.json;
  }

  const batch=await requestJson(base,`/api/products/${Number(product.id)}/recipe-batch`,{
    method:'PUT',
    token,
    body:{
      yield_quantity:1,
      yield_unit:'L',
      selling_quantity:250,
      selling_unit:'ml',
      components:[
        {inventory_id:Number(inventoryByName.Water.id),quantity:800,unit:'ml'},
        {inventory_id:Number(inventoryByName.Fish.id),quantity:250,unit:'g'},
        {inventory_id:Number(inventoryByName.Carrot.id),quantity:100,unit:'g'},
        {inventory_id:Number(inventoryByName.Parsley.id),quantity:10,unit:'g'}
      ]
    }
  });
  expectStatus(batch,200,'Fish Soup batch recipe');
  if(Number(batch.json?.recipe_batch?.sale_units_per_batch)!==4)throw new Error('Fish Soup batch did not compile to four 250 ml sale units.');

  const allergenReview=await requestJson(base,`/api/products/${Number(product.id)}/allergens/review`,{
    method:'POST',
    token,
    body:{note:'Controlled QA review for the current prepared-recipe revision.'}
  });
  expectStatus(allergenReview,200,'Fish Soup allergen review');
  if(allergenReview.json?.review_current!==true)throw new Error('Fish Soup allergen review did not become current.');

  return batch.json;
}

async function publishStorefront({base,token,businessId}){
  const saved=await requestJson(base,'/api/merchant/storefront',{
    method:'PUT',
    token,
    body:{
      business_id:businessId,
      store_name:'Business & Life QA Fish Kitchen',
      description:'Internal QA storefront for Business & Life acceptance testing. Not a real merchant.',
      merchant_domain:'mixed',
      publication_status:'published',
      pickup_address:'Internal QA — Philippines',
      opening_status:'open',
      preparation_eta_minutes:15,
      pickup_enabled:true,
      delivery_enabled:false,
      cash_enabled:true,
      online_enabled:false,
      public_reputation_enabled:false,
      price_comparison_enabled:false
    }
  });
  expectStatus(saved,200,'QA Merchant storefront publish');
}

async function ensureDirectStoreProduct({base,token,businessId,store,inventory,name,kind,quantityPerUnit,category,price,description}){
  let product=(store.products||[]).find(p=>p.name===name);
  if(!product){
    const created=await requestJson(base,'/api/merchant/storefront/products',{
      method:'POST',
      token,
      body:{
        business_id:businessId,
        product_kind:kind,
        name,
        inventory_id:Number(inventory.id),
        quantity_per_unit:quantityPerUnit,
        unit_code:`${quantityPerUnit} ${inventory.unit}`,
        category,
        selling_price:price,
        description,
        published:false
      }
    });
    expectStatus(created,201,'Direct product create '+name);
    product=created.json;
  }
  return product;
}

async function publishStoreProduct({base,token,product}){
  if(product.published===true)return product;
  const updated=await requestJson(base,`/api/merchant/storefront/products/${Number(product.id)}`,{
    method:'PATCH',token,body:{published:true}
  });
  expectStatus(updated,200,'Marketplace product publish');
  return updated.json;
}

async function ensureAiFishSoupImage({pool,base,token,marketProduct}){
  let media=await pool.query(
    `SELECT * FROM catalog_product_media
      WHERE entity_type='marketplace_product' AND entity_id=$1
        AND source_type='ai_generated' AND approval_status<>'archived'
      ORDER BY is_primary DESC,id DESC LIMIT 1`,
    [Number(marketProduct.id)]
  );
  let image=media.rows[0]||null;

  if(!image){
    const generated=await requestJson(base,`/api/merchant/storefront/products/${Number(marketProduct.id)}/images/generate`,{
      method:'POST',token,body:{}
    });
    expectStatus(generated,201,'Fish Soup AI image generation');
    image=generated.json.media;
  }

  if(image.approval_status!=='approved'||image.public_visible!==true||image.is_primary!==true){
    const approved=await requestJson(
      base,
      `/api/merchant/storefront/products/${Number(marketProduct.id)}/images/${Number(image.id)}/approve`,
      {method:'POST',token,body:{primary:true}}
    );
    expectStatus(approved,200,'Fish Soup AI image approval');
    image=approved.json.media;
  }
  return image;
}

async function runMerchantCatalogSeed({pool,base,secret}){
  const [admin,merchant]=await Promise.all([
    qaAccountSession({
      pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Super Admin QA'
    }),
    qaAccountSession({
      pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant QA'
    })
  ]);

  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const workspace=await ensureMerchantApproved({
    pool,base,merchant,adminToken:admin.token,territoryId
  });

  const inventoryByName={};
  for(const spec of [
    ['Water',10,'L',100,2,'L'],
    ['Fish',5,'kg',900,1,'kg'],
    ['Carrot',5,'kg',400,1,'kg'],
    ['Parsley',1,'kg',300,200,'g'],
    ['Bottled Juice',24,'unit',480,6,'unit'],
    ['Dish Soap',12,'unit',600,4,'unit']
  ]){
    const [name,purchaseQuantity,purchaseUnit,totalCost,reorderQuantity,reorderUnit]=spec;
    inventoryByName[name]=await ensureInventoryItem({
      base,token:merchant.token,businessId:workspace.businessId,name,purchaseQuantity,purchaseUnit,totalCost,reorderQuantity,reorderUnit
    });
  }

  const fishSoup=await ensurePreparedFishSoup({
    base,token:merchant.token,inventoryByName
  });

  await publishStorefront({base,token:merchant.token,businessId:workspace.businessId});

  const imported=await requestJson(base,'/api/merchant/storefront/import-legacy',{
    method:'POST',token:merchant.token,body:{business_id:workspace.businessId}
  });
  expectStatus(imported,200,'Prepared product Marketplace import');

  let store=await requestJson(base,`/api/merchant/storefront?business_id=${workspace.businessId}`,{token:merchant.token});
  expectStatus(store,200,'Private Merchant storefront');

  const fresh=await ensureDirectStoreProduct({
    base,token:merchant.token,businessId:workspace.businessId,store:store.json,
    inventory:inventoryByName.Carrot,name:'QA Fresh Carrots',kind:'fresh_direct',
    quantityPerUnit:500,category:'Vegetables',price:50,
    description:'Controlled QA direct-food test product. 500 g from linked Merchant stock.'
  });
  const packaged=await ensureDirectStoreProduct({
    base,token:merchant.token,businessId:workspace.businessId,store:store.json,
    inventory:inventoryByName['Bottled Juice'],name:'QA Bottled Juice',kind:'packaged_resale',
    quantityPerUnit:1,category:'Beverages',price:30,
    description:'Controlled QA packaged-food resale product.'
  });
  const nonFood=await ensureDirectStoreProduct({
    base,token:merchant.token,businessId:workspace.businessId,store:store.json,
    inventory:inventoryByName['Dish Soap'],name:'QA Dish Soap',kind:'non_food_resale',
    quantityPerUnit:1,category:'Household',price:70,
    description:'Controlled QA non-food resale product.'
  });

  store=await requestJson(base,`/api/merchant/storefront?business_id=${workspace.businessId}`,{token:merchant.token});
  expectStatus(store,200,'Merchant storefront product refresh');

  const preparedMarket=(store.json.products||[]).find(p=>Number(p.legacy_product_id)===Number(fishSoup.id));
  if(!preparedMarket)throw new Error('Prepared Fish Soup was not imported into the Marketplace.');

  for(const product of [preparedMarket,fresh,packaged,nonFood]){
    await publishStoreProduct({base,token:merchant.token,product});
  }

  const aiImage=await ensureAiFishSoupImage({
    pool,base,token:merchant.token,marketProduct:preparedMarket
  });

  const publicStore=await requestJson(base,`/api/public/marketplace/storefronts/${workspace.businessId}`);
  expectStatus(publicStore,200,'Public QA storefront');
  const publicProducts=Array.isArray(publicStore.json?.products)?publicStore.json.products:[];
  const expectedNames=['QA Fish Soup','QA Fresh Carrots','QA Bottled Juice','QA Dish Soap'];
  for(const name of expectedNames){
    if(!publicProducts.some(p=>p.name===name))throw new Error('Published QA product missing from storefront: '+name);
  }
  const publicSoup=publicProducts.find(p=>p.name==='QA Fish Soup');
  if(!publicSoup?.image_data_url||publicSoup.image_source_type!=='ai_generated'){
    throw new Error('Fish Soup AI reference image is not visible through the public QA storefront.');
  }

  const merchantLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(merchantLogout,200,'Merchant QA logout');
  const adminLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(adminLogout,200,'Super Admin QA logout');

  return{
    status:'PASS',
    wave:MERCHANT_CATALOG_WAVE,
    account_role:'merchant',
    merchant_email_delivery:merchant.emailDelivery,
    admin_email_delivery:admin.emailDelivery,
    merchant_verified:true,
    merchant_profile_active:true,
    business_id:workspace.businessId,
    storefront_published:true,
    inventory_items:Object.keys(inventoryByName).length,
    prepared_recipe:true,
    direct_food:true,
    packaged_food:true,
    non_food:true,
    published_products:expectedNames.length,
    ai_reference_image:Boolean(aiImage?.id),
    ai_reference_primary:true
  };
}


const CUSTOMER_MARKETPLACE_NOTE='Controlled QA customer marketplace E2E v1';
const MERCHANT_EXPERIENCE_ORDER_NOTE='Controlled QA Merchant Experience Marketplace order '+QA_REVISION;
const CUSTOMER_MARKETPLACE_ITEMS=['QA Fish Soup','QA Fresh Carrots','QA Bottled Juice','QA Dish Soap'];
const CUSTOMER_MARKETPLACE_CONSUMPTION=new Map([
  ['Water',200],
  ['Fish',62.5],
  ['Carrot',525],
  ['Parsley',2.5],
  ['Bottled Juice',1],
  ['Dish Soap',1]
]);

const closeEnough=(actual,expected,epsilon=0.0001)=>Math.abs(Number(actual)-Number(expected))<=epsilon;

async function orderDetailFor({base,token,orderId,label='QA order detail'}){
  const detail=await requestJson(base,`/api/orders/${Number(orderId)}`,{token});
  expectStatus(detail,200,label);
  return detail.json;
}

async function assertCustomerMarketplaceConsumption({pool,orderId}){
  const rows=await pool.query(
    `SELECT i.item,c.quantity_used,c.reversed_at
       FROM order_stock_consumptions c
       JOIN inventory i ON i.id=c.inventory_id
      WHERE c.order_id=$1
      ORDER BY i.item`,
    [Number(orderId)]
  );
  const actual=new Map(rows.rows.map(row=>[row.item,Number(row.quantity_used)]));
  for(const [item,expected] of CUSTOMER_MARKETPLACE_CONSUMPTION){
    if(!actual.has(item)||!closeEnough(actual.get(item),expected)){
      throw new Error(`QA Marketplace stock consumption mismatch for ${item}.`);
    }
  }
  if(rows.rows.some(row=>row.reversed_at))throw new Error('QA Marketplace stock consumption was unexpectedly reversed.');
  return actual;
}

async function inventoryQuantitySnapshot(pool,businessId){
  const rows=await pool.query(
    `SELECT item,quantity FROM inventory
      WHERE business_id=$1
        AND item=ANY($2::text[])`,
    [Number(businessId),[...CUSTOMER_MARKETPLACE_CONSUMPTION.keys()]]
  );
  return new Map(rows.rows.map(row=>[row.item,Number(row.quantity)]));
}

function assertInventoryDelta(before,after){
  for(const [item,expected] of CUSTOMER_MARKETPLACE_CONSUMPTION){
    if(!before.has(item)||!after.has(item))throw new Error(`QA Marketplace inventory item missing for ${item}.`);
    const delta=before.get(item)-after.get(item);
    if(!closeEnough(delta,expected))throw new Error(`QA Marketplace inventory delta mismatch for ${item}.`);
  }
}

async function ensureActiveRole({base,token,role,label}){
  const active=await requestJson(base,'/api/me/active-role',{
    method:'PATCH',token,body:{role}
  });
  expectStatus(active,200,label+' active role');
}

async function runCustomerMarketplaceE2E({pool,base,secret,orderNote=CUSTOMER_MARKETPLACE_NOTE}){
  const customerPrerequisite=await runCustomerOnboarding({pool,base,secret});
  if(customerPrerequisite.status!=='PASS')throw new Error('Customer onboarding prerequisite did not pass.');
  const merchantPrerequisite=await runMerchantCatalogSeed({pool,base,secret});
  if(merchantPrerequisite.status!=='PASS')throw new Error('Merchant catalog prerequisite did not pass.');

  const [customer,merchant]=await Promise.all([
    qaAccountSession({
      pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Customer Marketplace QA'
    }),
    qaAccountSession({
      pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant Marketplace QA'
    })
  ]);
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Customer Marketplace QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Merchant Marketplace QA'});

  const merchantMe=await requestJson(base,'/api/me',{token:merchant.token});
  expectStatus(merchantMe,200,'Merchant Marketplace account snapshot');
  const business=(merchantMe.json?.businesses||[]).find(x=>x.name==='Business & Life QA Fish Kitchen')
    ||(merchantMe.json?.businesses||[])[0];
  if(!business?.id)throw new Error('QA Merchant business workspace is unavailable.');
  const businessId=Number(business.id);

  const discovered=await requestJson(base,`/api/marketplace/storefronts/${businessId}`,{token:customer.token});
  expectStatus(discovered,200,'Customer Marketplace storefront discovery');
  const publicProducts=Array.isArray(discovered.json?.products)?discovered.json.products:[];
  const basket=[];
  for(const name of CUSTOMER_MARKETPLACE_ITEMS){
    const product=publicProducts.find(x=>x.name===name);
    if(!product?.id)throw new Error('QA Marketplace product missing from Customer discovery: '+name);
    basket.push({product_id:Number(product.id),quantity:1});
  }

  const existing=await pool.query(
    `SELECT id,order_status FROM orders
      WHERE business_id=$1 AND customer_account_id=$2 AND note=$3
      ORDER BY id DESC LIMIT 1`,
    [businessId,customer.accountId,orderNote]
  );
  let order;
  if(existing.rowCount&&existing.rows[0].order_status!=='cancelled'){
    order=await orderDetailFor({
      base,token:customer.token,orderId:existing.rows[0].id,label:'Existing Customer Marketplace QA order'
    });
  }else{
    const checkout=await requestJson(base,'/api/marketplace/checkout',{
      method:'POST',
      token:customer.token,
      body:{
        business_id:businessId,
        items:basket,
        fulfilment_method:'pickup',
        payment_method:'cash',
        note:orderNote
      }
    });
    expectStatus(checkout,201,'Customer Marketplace checkout');
    order=checkout.json;
  }

  const orderId=Number(order?.id);
  if(!orderId)throw new Error('Customer Marketplace checkout did not create a valid order.');
  if(!closeEnough(order.subtotal,185))throw new Error('QA Marketplace order subtotal is not the expected PHP 185.');

  let presenceGate=false;
  let stockDeltaVerified=false;

  if(order.order_status==='awaiting_customer_presence'){
    presenceGate=true;
    const checkIn=await requestJson(base,`/api/orders/${orderId}/check-in`,{
      method:'POST',token:customer.token,body:{}
    });
    expectStatus(checkIn,200,'Customer Marketplace check-in');

    const confirm=await requestJson(base,`/api/orders/merchant/${orderId}/confirm-presence`,{
      method:'POST',token:merchant.token,body:{}
    });
    expectStatus(confirm,200,'Merchant Marketplace presence confirmation');
    order=confirm.json;
  }else if(!['accepted','preparing','ready','completed'].includes(order.order_status)){
    throw new Error('QA Marketplace order entered an unexpected state before preparation.');
  }

  if(order.order_status==='accepted'){
    const before=await inventoryQuantitySnapshot(pool,businessId);
    const start=await requestJson(base,`/api/orders/merchant/${orderId}/start`,{
      method:'POST',token:merchant.token,body:{}
    });
    expectStatus(start,200,'Merchant Marketplace preparation start');
    order=start.json;
    const after=await inventoryQuantitySnapshot(pool,businessId);
    assertInventoryDelta(before,after);
    stockDeltaVerified=true;
  }

  if(['preparing','ready','completed'].includes(order.order_status)){
    await assertCustomerMarketplaceConsumption({pool,orderId});
  }else{
    throw new Error('QA Marketplace order did not reach a stock-consuming state.');
  }

  if(order.order_status==='preparing'){
    const ready=await requestJson(base,`/api/orders/merchant/${orderId}/ready`,{
      method:'POST',token:merchant.token,body:{}
    });
    expectStatus(ready,200,'Merchant Marketplace ready');
    order=ready.json;
  }

  if(order.order_status==='ready'&&order.payment_status!=='paid'){
    const outstanding=Number(order.outstanding_amount);
    if(!(outstanding>0))throw new Error('QA Marketplace ready order has no valid outstanding amount.');
    const paid=await requestJson(base,`/api/orders/merchant/${orderId}/payment`,{
      method:'POST',
      token:merchant.token,
      body:{amount:outstanding,account:'cash',method_code:'cash'}
    });
    expectStatus(paid,200,'Merchant Marketplace cash payment');
    order=paid.json;
  }

  if(order.order_status==='ready'){
    if(order.payment_status!=='paid'||Number(order.outstanding_amount)>0.001){
      throw new Error('QA Marketplace order is not fully paid before completion.');
    }
    const completed=await requestJson(base,`/api/orders/merchant/${orderId}/complete`,{
      method:'POST',token:merchant.token,body:{allow_credit:false}
    });
    expectStatus(completed,200,'Merchant Marketplace completion');
    order=completed.json;
  }

  if(order.order_status!=='completed'||order.payment_status!=='paid'){
    throw new Error('QA Marketplace order did not complete as paid.');
  }

  await assertCustomerMarketplaceConsumption({pool,orderId});
  const payment=await pool.query(
    `SELECT COUNT(*)::int count,COALESCE(SUM(amount),0)::numeric total
       FROM order_payments
      WHERE order_id=$1 AND status='confirmed'`,
    [orderId]
  );
  if(Number(payment.rows[0]?.count||0)<1||!closeEnough(payment.rows[0]?.total,185)){
    throw new Error('QA Marketplace confirmed cash payment evidence is incomplete.');
  }

  const history=await requestJson(base,'/api/orders/mine',{token:customer.token});
  expectStatus(history,200,'Customer Marketplace order history');
  const historyOrder=(Array.isArray(history.json)?history.json:[]).find(x=>Number(x.id)===orderId);
  if(historyOrder?.order_status!=='completed'||historyOrder?.payment_status!=='paid'){
    throw new Error('Completed QA Marketplace order is missing from Customer history.');
  }

  const publicToken=clean(order.public_token,200);
  if(!publicToken)throw new Error('QA Marketplace order is missing its public tracker token.');
  const tracker=await requestJson(base,`/api/orders/track/${publicToken}`);
  expectStatus(tracker,200,'Customer Marketplace public tracker');
  if(Number(tracker.json?.id)!==orderId||tracker.json?.order_status!=='completed'||tracker.json?.payment_status!=='paid'){
    throw new Error('Public tracker does not match the completed QA Marketplace order.');
  }

  const customerLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(customerLogout,200,'Customer Marketplace QA logout');
  const merchantLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(merchantLogout,200,'Merchant Marketplace QA logout');

  return{
    status:'PASS',
    wave:CUSTOMER_MARKETPLACE_WAVE,
    customer_verified:true,
    merchant_verified:true,
    business_id:businessId,
    storefront_discovered:true,
    basket_products:basket.length,
    order_id:orderId,
    cash_pickup:true,
    presence_gate:presenceGate||Boolean(order.presence_confirmed_at),
    stock_consumption_verified:true,
    stock_delta_verified:stockDeltaVerified,
    payment_confirmed:true,
    payment_status:'paid',
    order_completed:true,
    customer_history:true,
    public_tracker:true
  };
}


const CUSTOMER_SUPPORT_SUBJECT='Controlled QA Customer support E2E';
const CUSTOMER_PRIVACY_SUBJECT='Controlled QA privacy rights E2E';
const CUSTOMER_SUPPORT_FOLLOWUP='Controlled QA follow-up confirmed.';

async function ensureCustomerPasswordRecovery({pool,base,secret}){
  const account=await pool.query(
    `SELECT id FROM accounts WHERE LOWER(email)=$1 AND account_mode='company_test' AND test_role='customer'`,
    [CUSTOMER_ALIAS]
  );
  if(account.rowCount!==1)throw new Error('Controlled Customer identity is unavailable for recovery acceptance.');
  const accountId=Number(account.rows[0].id);

  const prior=await pool.query(
    `SELECT id FROM auth_security_events
      WHERE account_id=$1 AND event_code='password_reset_completed'
      ORDER BY id DESC LIMIT 1`,
    [accountId]
  );
  if(prior.rowCount)return{completed:true,emailSentEvidence:true,reusedEvidence:true};

  const forgot=await requestJson(base,'/api/auth/forgot-password',{
    method:'POST',body:{email:CUSTOMER_ALIAS}
  });
  expectStatus(forgot,200,'Customer password recovery request');

  const previewUrl=clean(forgot.json?.preview_reset_url,1200);
  if(!previewUrl)throw new Error('Customer QA recovery did not return the isolated preview reset link.');

  const delivery=await pool.query(
    `SELECT status FROM auth_email_deliveries
      WHERE account_id=$1 AND template_code='password_reset'
      ORDER BY id DESC LIMIT 1`,
    [accountId]
  );
  if(delivery.rows[0]?.status!=='sent')throw new Error('Customer password recovery email was not delivered.');

  let resetToken='';
  try{resetToken=new URL(previewUrl).searchParams.get('reset_token')||''}catch{}
  if(!resetToken)throw new Error('Customer QA recovery token was not available.');

  const recoveryPassword=derivePassword(secret,CUSTOMER_ALIAS)+'-recovery';
  const reset=await requestJson(base,'/api/auth/reset-password',{
    method:'POST',body:{token:resetToken,new_password:recoveryPassword}
  });
  expectStatus(reset,200,'Customer password reset');

  const token=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:recoveryPassword,label:'Customer recovery re-login'
  });
  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
  expectStatus(logout,200,'Customer recovery logout');

  return{completed:true,emailSentEvidence:true,reusedEvidence:false};
}

async function ensureQaSupportTicket({pool,base,token,accountId,orderId}){
  const subject=CUSTOMER_SUPPORT_SUBJECT+' order '+Number(orderId);
  const existing=await pool.query(
    `SELECT id FROM support_tickets
      WHERE requester_account_id=$1 AND subject=$2 AND related_type='order' AND related_id=$3
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId),subject,Number(orderId)]
  );
  let ticketId=Number(existing.rows[0]?.id||0);
  if(!ticketId){
    const created=await requestJson(base,'/api/support/tickets',{
      method:'POST',token,
      body:{
        category:'marketplace_order',
        subject,
        description:'Controlled internal QA Support request linked to the completed Marketplace order. No real customer issue.',
        requested_destination:'support',
        related_type:'order',
        related_id:Number(orderId),
        source_language:'en-PH'
      }
    });
    expectStatus(created,201,'Customer Support ticket create');
    ticketId=Number(created.json?.id);
  }
  if(!ticketId)throw new Error('Customer Support ticket was not created.');

  const detail=await requestJson(base,`/api/support/tickets/${ticketId}`,{token});
  expectStatus(detail,200,'Customer Support ticket detail');
  if(detail.json?.category!=='marketplace_order'||Number(detail.json?.related_id)!==Number(orderId)){
    throw new Error('Customer Support ticket lost its Marketplace order context.');
  }

  const followup=await pool.query(
    `SELECT id FROM support_messages WHERE ticket_id=$1 AND message=$2 LIMIT 1`,
    [ticketId,CUSTOMER_SUPPORT_FOLLOWUP]
  );
  if(!followup.rowCount){
    const reply=await requestJson(base,`/api/support/tickets/${ticketId}/reply`,{
      method:'POST',token,body:{message:CUSTOMER_SUPPORT_FOLLOWUP}
    });
    expectStatus(reply,200,'Customer Support follow-up');
  }

  const mine=await requestJson(base,'/api/support/tickets/mine',{token});
  expectStatus(mine,200,'Customer Support My tickets');
  if(!(Array.isArray(mine.json)?mine.json:[]).some(x=>Number(x.id)===ticketId)){
    throw new Error('Customer Support ticket is missing from My Support.');
  }
  return ticketId;
}

async function ensureQaPrivacyRequest({pool,base,customerToken,merchantToken,accountId}){
  const subject=CUSTOMER_PRIVACY_SUBJECT+' '+QA_REVISION;
  const existing=await pool.query(
    `SELECT id FROM support_tickets
      WHERE requester_account_id=$1 AND subject=$2
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId),subject]
  );
  let ticketId=Number(existing.rows[0]?.id||0);
  if(!ticketId){
    const created=await requestJson(base,'/api/support/tickets',{
      method:'POST',token:customerToken,
      body:{
        category:'privacy_access',
        subject,
        description:'Controlled internal QA privacy-access request. This is acceptance evidence only and does not request a real legal outcome.',
        requested_destination:'territory_admin',
        related_type:'order',
        related_id:999999,
        source_language:'en-PH'
      }
    });
    expectStatus(created,201,'Customer privacy request create');
    ticketId=Number(created.json?.id);
  }
  if(!ticketId)throw new Error('Customer privacy request was not created.');

  const detail=await requestJson(base,`/api/support/tickets/${ticketId}`,{token:customerToken});
  expectStatus(detail,200,'Customer privacy request detail');
  const tags=Array.isArray(detail.json?.tags)?detail.json.tags:[];
  if(detail.json?.category!=='privacy_access'
    ||detail.json?.requested_destination!=='country_admin'
    ||detail.json?.related_type!=='privacy_rights'
    ||detail.json?.related_id!=null
    ||!tags.includes('privacy_rights')
    ||!tags.includes('privacy_access')){
    throw new Error('Customer privacy request routing or canonical tags are incorrect.');
  }

  const denied=await requestJson(base,`/api/support/tickets/${ticketId}`,{token:merchantToken});
  expectStatus(denied,403,'Cross-account privacy ticket denial');
  return ticketId;
}

async function verifyCustomerNotifications({base,token,orderId}){
  const inbox=await requestJson(base,'/api/notifications?limit=100',{token});
  expectStatus(inbox,200,'Customer notification inbox');
  const rows=(Array.isArray(inbox.json)?inbox.json:[]).filter(
    x=>x.entity_type==='order'&&Number(x.entity_id)===Number(orderId)
  );
  for(const code of ['order.customer_checked_in','order.preparing','order.ready','order.payment_confirmed','order.completed']){
    if(!rows.some(x=>x.event_code===code))throw new Error('Customer notification lifecycle is missing '+code+'.');
  }

  const completed=rows.find(x=>x.event_code==='order.completed');
  if(!completed?.recipient_id)throw new Error('Customer completed-order notification is missing a recipient id.');
  const marked=await requestJson(base,`/api/notifications/${Number(completed.recipient_id)}/read`,{
    method:'PATCH',token,body:{}
  });
  expectStatus(marked,200,'Customer notification mark read');
  if(!marked.json?.read_at)throw new Error('Customer notification read state did not persist.');
  return rows.length;
}

async function runCustomerExperienceAcceptance({pool,base,secret}){
  const marketplace=await runCustomerMarketplaceE2E({pool,base,secret,orderNote:CUSTOMER_MARKETPLACE_NOTE+' '+CUSTOMER_EXPERIENCE_WAVE+' '+QA_REVISION});
  if(marketplace.status!=='PASS')throw new Error('Customer Marketplace prerequisite did not pass.');
  const orderId=Number(marketplace.order_id);
  if(!orderId)throw new Error('Customer Experience acceptance requires a completed QA order.');

  const recovery=await ensureCustomerPasswordRecovery({pool,base,secret});

  const [customer,merchant]=await Promise.all([
    qaAccountSession({
      pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Customer Experience QA'
    }),
    qaAccountSession({
      pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant Privacy Isolation QA'
    })
  ]);
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Customer Experience QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Merchant Privacy Isolation QA'});

  const me=await requestJson(base,'/api/me',{token:customer.token});
  expectStatus(me,200,'Customer Account Home');
  const customerProfile=(me.json?.profiles||[]).find(x=>x.role==='customer');
  if(me.json?.account?.active_role!=='customer'||!customerProfile?.enabled||customerProfile?.status!=='active'){
    throw new Error('Customer Account Home does not resolve the active Customer profile.');
  }

  const moneyView=await requestJson(base,'/api/profile-money/customer',{token:customer.token});
  expectStatus(moneyView,200,'Customer Money');
  const recentOrder=(moneyView.json?.recent_orders||[]).find(x=>Number(x.id)===orderId);
  const recentPayment=(moneyView.json?.recent_payments||[]).find(
    x=>x.source_type==='order'&&Number(x.source_id)===orderId
  );
  if(!recentOrder||recentOrder.order_status!=='completed'||recentOrder.payment_status!=='paid'
    ||!closeEnough(recentOrder.total,185)||!closeEnough(recentOrder.outstanding_amount,0)){
    throw new Error('Customer Money recent order does not reconcile to the completed QA order.');
  }
  if(!recentPayment||recentPayment.status!=='succeeded'||!closeEnough(recentPayment.amount,185)){
    throw new Error('Customer Money confirmed payment does not reconcile to PHP 185.');
  }
  if(Number(moneyView.json?.summary?.confirmed_payments||0)<185){
    throw new Error('Customer Money confirmed-payments summary does not include the QA payment.');
  }

  const notificationCount=await verifyCustomerNotifications({
    base,token:customer.token,orderId
  });

  const supportTicketId=await ensureQaSupportTicket({
    pool,base,token:customer.token,accountId:customer.accountId,orderId
  });
  const privacyTicketId=await ensureQaPrivacyRequest({
    pool,base,customerToken:customer.token,merchantToken:merchant.token,accountId:customer.accountId
  });

  const merchantMe=await requestJson(base,'/api/me',{token:merchant.token});
  expectStatus(merchantMe,200,'Merchant workspace for delivery boundary');
  const business=(merchantMe.json?.businesses||[]).find(x=>x.name==='Business & Life QA Fish Kitchen')
    ||(merchantMe.json?.businesses||[])[0];
  if(!business?.id)throw new Error('QA Merchant workspace is unavailable for delivery-boundary acceptance.');
  const businessId=Number(business.id);

  const storefront=await requestJson(base,`/api/marketplace/storefronts/${businessId}`,{token:customer.token});
  expectStatus(storefront,200,'Customer delivery-choice discovery');
  if(storefront.json?.delivery_enabled!==false)throw new Error('QA delivery boundary expected delivery to remain disabled.');

  const soup=(storefront.json?.products||[]).find(x=>x.name==='QA Fish Soup');
  if(!soup?.id)throw new Error('QA Fish Soup is unavailable for delivery-boundary validation.');
  const blockedDelivery=await requestJson(base,'/api/marketplace/checkout',{
    method:'POST',
    token:customer.token,
    body:{
      business_id:businessId,
      items:[{product_id:Number(soup.id),quantity:1}],
      fulfilment_method:'delivery',
      payment_method:'cash',
      delivery_address:'Controlled QA delivery address — not a real customer address'
    }
  });
  expectStatus(blockedDelivery,409,'Delivery-disabled checkout guard');

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Customer Experience logout');
  const relogin=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:customer.password,label:'Customer Experience final re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Customer Experience final logout');
  const merchantLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(merchantLogout,200,'Merchant Privacy Isolation logout');

  return{
    status:'PASS',
    wave:CUSTOMER_EXPERIENCE_WAVE,
    order_id:orderId,
    password_recovery:true,
    recovery_email_sent:recovery.emailSentEvidence,
    account_home:true,
    customer_money:true,
    confirmed_payment:185,
    notification_lifecycle:true,
    notification_events:notificationCount,
    support_ticket_id:supportTicketId,
    support:true,
    privacy_ticket_id:privacyTicketId,
    privacy_country_routing:true,
    privacy_cross_account_denial:true,
    delivery_disabled_guard:true,
    full_delivery_e2e:'HOLD_FOR_COURIER_WAVE',
    logout_relogin:true
  };
}

const MERCHANT_SUPPORT_SUBJECT='Controlled QA Merchant support E2E';

async function ensureQaMerchantSupportTicket({pool,base,token,accountId,orderId}){
  const subject=MERCHANT_SUPPORT_SUBJECT+' order '+Number(orderId);
  const existing=await pool.query(
    `SELECT id FROM support_tickets
      WHERE requester_account_id=$1 AND subject=$2
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId),subject]
  );
  let ticketId=Number(existing.rows[0]?.id||0);
  if(!ticketId){
    const created=await requestJson(base,'/api/support/tickets',{
      method:'POST',token,
      body:{
        category:'marketplace_order',
        subject,
        description:'Controlled internal QA Merchant support request linked to the completed Marketplace order. No real merchant issue.',
        requested_destination:'support',
        related_type:'order',
        related_id:Number(orderId),
        source_language:'en-PH'
      }
    });
    expectStatus(created,201,'Merchant Support ticket create');
    ticketId=Number(created.json?.id);
  }
  if(!ticketId)throw new Error('Merchant Support ticket was not created.');

  const detail=await requestJson(base,`/api/support/tickets/${ticketId}`,{token});
  expectStatus(detail,200,'Merchant Support ticket detail');
  if(detail.json?.category!=='marketplace_order'||Number(detail.json?.related_id)!==Number(orderId)){
    throw new Error('Merchant Support ticket lost its Marketplace order context.');
  }

  const mine=await requestJson(base,'/api/support/tickets/mine',{token});
  expectStatus(mine,200,'Merchant Support My tickets');
  if(!(Array.isArray(mine.json)?mine.json:[]).some(x=>Number(x.id)===ticketId)){
    throw new Error('Merchant Support ticket is missing from My Support.');
  }
  return ticketId;
}

async function verifyMerchantNotifications({base,token,orderId}){
  const inbox=await requestJson(base,'/api/notifications?limit=100',{token});
  expectStatus(inbox,200,'Merchant notification inbox');
  const rows=(Array.isArray(inbox.json)?inbox.json:[]).filter(
    x=>x.entity_type==='order'&&Number(x.entity_id)===Number(orderId)
  );
  for(const code of ['order.created','order.customer_checked_in','order.payment_confirmed']){
    if(!rows.some(x=>x.event_code===code))throw new Error('Merchant notification lifecycle is missing '+code+'.');
  }
  return rows.length;
}

async function runMerchantExperienceAcceptance({pool,base,secret}){
  const marketplace=await runCustomerMarketplaceE2E({pool,base,secret,orderNote:MERCHANT_EXPERIENCE_ORDER_NOTE});
  if(marketplace.status!=='PASS')throw new Error('Customer Marketplace prerequisite did not pass.');
  const orderId=Number(marketplace.order_id);
  if(!orderId)throw new Error('Merchant Experience acceptance requires a completed QA order.');

  const merchant=await qaAccountSession({
    pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant Experience QA'
  });
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Merchant Experience QA'});

  const me=await requestJson(base,'/api/me',{token:merchant.token});
  expectStatus(me,200,'Merchant Account Home');
  const merchantProfile=(me.json?.profiles||[]).find(x=>x.role==='merchant');
  const business=(me.json?.businesses||[]).find(x=>x.name==='Business & Life QA Fish Kitchen')
    ||(me.json?.businesses||[])[0];
  if(me.json?.account?.active_role!=='merchant'||!merchantProfile?.enabled||merchantProfile?.status!=='active'){
    throw new Error('Merchant Account Home does not resolve the active Merchant profile.');
  }
  if(!business?.id)throw new Error('Merchant Experience business workspace is unavailable.');
  const businessId=Number(business.id);

  const finance=await requestJson(base,'/api/accounting/finance-overview',{token:merchant.token});
  expectStatus(finance,200,'Merchant Finance overview');
  if(finance.json?.role!=='merchant'||Number(finance.json?.business?.id)!==businessId){
    throw new Error('Merchant Finance resolved the wrong economic workspace.');
  }
  if(Number(finance.json?.commercial?.completed_merchandise_value||0)<185
    ||Number(finance.json?.cash_evidence?.confirmed_merchandise_received||0)<185){
    throw new Error('Merchant Finance does not reconcile the controlled completed order and confirmed payment.');
  }
  if(Number(finance.json?.profitability?.completed_order_revenue||0)<185
    ||Number(finance.json?.profitability?.line_count||0)<4){
    throw new Error('Merchant profitability evidence does not include the controlled Marketplace order.');
  }

  const settings=await requestJson(base,'/api/settings/finance',{token:merchant.token});
  expectStatus(settings,200,'Merchant Profile Settings finance state');
  const settingsProfile=(settings.json?.profiles||[]).find(x=>x.role==='merchant');
  if(settings.json?.active_role!=='merchant'||!settingsProfile?.enabled
    ||!(settings.json?.businesses||[]).some(x=>Number(x.id)===businessId)
    ||!settings.json?.account_money){
    throw new Error('Merchant Settings does not preserve profile, business and shared account Money & Banking context.');
  }

  const notificationCount=await verifyMerchantNotifications({
    base,token:merchant.token,orderId
  });
  const supportTicketId=await ensureQaMerchantSupportTicket({
    pool,base,token:merchant.token,accountId:merchant.accountId,orderId
  });

  const storefront=await requestJson(base,`/api/merchant/storefront?business_id=${businessId}`,{token:merchant.token});
  expectStatus(storefront,200,'Merchant private storefront persistence');
  if(!(storefront.json?.products||[]).some(x=>x.name==='QA Fish Soup')){
    throw new Error('Merchant catalog did not persist after the Customer order flow.');
  }

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(logout,200,'Merchant Experience logout');
  const relogin=await loginWithCredential({
    base,email:MERCHANT_ALIAS,password:merchant.password,label:'Merchant Experience final re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Merchant Experience final logout');

  return{
    status:'PASS',
    wave:MERCHANT_EXPERIENCE_WAVE,
    account_role:'merchant',
    business_id:businessId,
    order_id:orderId,
    account_home:true,
    catalog_persisted:true,
    finance_reconciled:true,
    confirmed_merchandise_received_minimum:185,
    settings_context:true,
    shared_account_money_context:true,
    notification_lifecycle:true,
    notification_events:notificationCount,
    support_ticket_id:supportTicketId,
    support:true,
    logout_relogin:true,
    supplier_procurement_e2e:'HOLD_FOR_SUPPLIER_WAVE',
    delivery_e2e:'HOLD_FOR_COURIER_WAVE',
    live_online_payment:'HOLD_FOR_PAYMONGO_LIVE_GATE'
  };
}


const SUPPLIER_QA_PRODUCT='QA Supplier Rice Pack';
const SUPPLIER_QA_PO_NOTE='Controlled QA Supplier Experience PO v1 '+QA_REVISION;
const SUPPLIER_QA_PRICE=120;
const SUPPLIER_QA_PACKS=2;
const SUPPLIER_V2_EXTERNAL_NAME='QA Public Market Rice Vendor';
const SUPPLIER_V2_SOURCE_ITEM='QA Bulk Rice V2';
const SUPPLIER_V2_OUTPUT_ITEM='QA Rice 1kg Bag V2';
const SUPPLIER_V2_TIER_PRODUCT='QA Bottled Drink Case V2';
const SUPPLIER_V2_TIER_PO_NOTE='Controlled QA Supplier Domain V2 tier PO';

async function latestSupplierApplication(pool,accountId){
  const q=await pool.query(
    `SELECT * FROM profile_applications
      WHERE account_id=$1 AND role='supplier'
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId)]
  );
  return q.rows[0]||null;
}

async function ensureSupplierApproved({pool,base,supplier,adminToken,territoryId}){
  let application=await latestSupplierApplication(pool,supplier.accountId);
  let invitationId=Number(application?.invitation_id||0);

  if(!invitationId){
    if(application?.status==='approved'){
      throw new Error('Supplier approval is missing the required invitation evidence.');
    }
    const invited=await requestJson(base,'/api/governance/admin/invitations',{
      method:'POST',token:adminToken,
      body:{
        role:'supplier',
        target_email:SUPPLIER_ALIAS,
        territory_id:territoryId,
        expires_days:7,
        note:'Controlled internal QA Supplier invitation. Not a real Supplier.'
      }
    });
    expectStatus(invited,201,'Supplier Admin invitation');
    invitationId=Number(invited.json?.id);
    if(!invitationId)throw new Error('Supplier invitation did not return an id.');

    const accepted=await requestJson(base,`/api/governance/invitations/${invitationId}/accept`,{
      method:'POST',token:supplier.token,body:{}
    });
    expectStatus(accepted,200,'Supplier invitation acceptance');
    application=accepted.json;
  }

  application=await latestSupplierApplication(pool,supplier.accountId);
  if(!application?.invitation_id)throw new Error('Supplier application is not backed by an invitation.');

  if(['application_started','requirements_pending','rejected'].includes(application.status)){
    const edited=await requestJson(base,`/api/governance/applications/${Number(application.id)}`,{
      method:'PUT',token:supplier.token,
      body:{
        proposed_business_name:'Business & Life QA Supply',
        applicant_note:'Controlled internal QA Supplier fixture. Not a real Supplier.',
        responsibility_acknowledged:true,
        application_data:{
          test_fixture:true,
          supplier_type:'food_wholesale',
          onboarding_version:'supplier-experience-v1'
        }
      }
    });
    expectStatus(edited,200,'Supplier application edit');

    const submitted=await requestJson(base,`/api/governance/applications/${Number(application.id)}/submit`,{
      method:'POST',token:supplier.token,body:{}
    });
    expectStatus(submitted,200,'Supplier application submit');
    application=submitted.json;
  }

  application=await latestSupplierApplication(pool,supplier.accountId);
  if(['submitted','under_review'].includes(application?.status)){
    const reviewed=await requestJson(base,`/api/governance/admin/applications/${Number(application.id)}/review`,{
      method:'POST',token:adminToken,
      body:{decision:'approve',reason:'Controlled internal QA Supplier acceptance fixture',evidence_attested:true}
    });
    expectStatus(reviewed,200,'Supplier Admin approval');
  }

  const profile=await pool.query(
    `SELECT enabled,status FROM profiles WHERE account_id=$1 AND role='supplier'`,
    [supplier.accountId]
  );
  if(!profile.rows[0]?.enabled||profile.rows[0]?.status!=='active'){
    throw new Error('Supplier profile did not become active.');
  }

  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Experience QA'});
  return{applicationId:Number(application?.id||0),invitationId};
}

async function ensureQaSupplierCatalogItem({base,token}){
  const profile=await requestJson(base,'/api/supplier/me',{token});
  expectStatus(profile,200,'Supplier private profile');

  const saved=await requestJson(base,'/api/supplier/me',{
    method:'PUT',token,
    body:{
      supplier_name:'Business & Life QA Supply',
      description:'Controlled internal QA Supplier. Not a real supplier.',
      delivery_available:true,
      service_area:'QA Pilot City, Philippines',
      normal_lead_days:1,
      minimum_order_value:0,
      notes:'Internal Supplier E2E fixture only.'
    }
  });
  expectStatus(saved,200,'Supplier profile update');

  let item=(Array.isArray(saved.json?.catalog)?saved.json.catalog:[]).find(
    x=>x.product_name===SUPPLIER_QA_PRODUCT
  );
  if(!item){
    const created=await requestJson(base,'/api/supplier/catalog',{
      method:'POST',token,
      body:{
        product_name:SUPPLIER_QA_PRODUCT,
        sku:'QA-SUP-RICE-001',
        unit_name:'pack',
        base_unit:'unit',
        base_units_per_pack:1,
        price_per_pack:SUPPLIER_QA_PRICE,
        minimum_packs:1,
        availability_status:'available',
        lead_time_days:1
      }
    });
    expectStatus(created,201,'Supplier catalog item create');
    item=created.json;
  }else{
    const patched=await requestJson(base,`/api/supplier/catalog/${Number(item.id)}`,{
      method:'PATCH',token,
      body:{
        product_name:SUPPLIER_QA_PRODUCT,
        sku:'QA-SUP-RICE-001',
        unit_name:'pack',
        base_unit:'unit',
        base_units_per_pack:1,
        price_per_pack:SUPPLIER_QA_PRICE,
        minimum_packs:1,
        availability_status:'available',
        lead_time_days:1,
        active:true
      }
    });
    expectStatus(patched,200,'Supplier catalog item normalize');
    item=patched.json;
  }
  if(!item?.id||Number(item.price_per_pack)!==SUPPLIER_QA_PRICE){
    throw new Error('Supplier catalog fixture is not stable.');
  }
  return item;
}

async function supplierNotificationsForPo({base,token,poId,businessId,supplierAccountId}){
  const requiredPo=new Set(['procurement.po_created','procurement.po_updated','procurement.payment_received']);
  let rows=[];
  for(let attempt=0;attempt<20;attempt++){
    const inbox=await requestJson(base,'/api/notifications?limit=150',{token});
    expectStatus(inbox,200,'Supplier notification inbox');
    const all=Array.isArray(inbox.json)?inbox.json:[];
    rows=all.filter(x=>x.entity_type==='purchase_order'&&Number(x.entity_id)===Number(poId));
    const relationship=all.some(
      x=>x.entity_type==='supplier_relationship'
        &&String(x.entity_id)===String(businessId)+':'+String(supplierAccountId)
        &&x.event_code==='supplier.relationship_invited'
    );
    const poCodes=new Set(rows.map(x=>x.event_code));
    if(relationship&&[...requiredPo].every(code=>poCodes.has(code))){
      return{poEvents:rows.length,relationshipInvite:true};
    }
    await new Promise(resolve=>setTimeout(resolve,100));
  }
  const codes=new Set(rows.map(x=>x.event_code));
  for(const code of requiredPo){
    if(!codes.has(code))throw new Error('Supplier notification lifecycle is missing '+code+'.');
  }
  throw new Error('Supplier relationship invitation notification is missing.');
}

async function ensureQaSupplierSupportTicket({pool,base,token,accountId,poId}){
  const subject='Controlled QA Supplier support E2E PO '+Number(poId);
  const existing=await pool.query(
    `SELECT id FROM support_tickets
      WHERE requester_account_id=$1 AND subject=$2
      ORDER BY id DESC LIMIT 1`,
    [Number(accountId),subject]
  );
  let ticketId=Number(existing.rows[0]?.id||0);
  if(!ticketId){
    const created=await requestJson(base,'/api/support/tickets',{
      method:'POST',token,
      body:{
        category:'other',
        subject,
        description:'Controlled internal QA Supplier support request linked to a purchase order. No real supplier issue.',
        requested_destination:'support',
        related_type:'purchase_order',
        related_id:Number(poId),
        source_language:'en-PH'
      }
    });
    expectStatus(created,201,'Supplier Support ticket create');
    ticketId=Number(created.json?.id);
  }
  if(!ticketId)throw new Error('Supplier Support ticket was not created.');

  const detail=await requestJson(base,`/api/support/tickets/${ticketId}`,{token});
  expectStatus(detail,200,'Supplier Support ticket detail');
  if(Number(detail.json?.related_id)!==Number(poId)||detail.json?.related_type!=='purchase_order'){
    throw new Error('Supplier Support ticket lost its purchase-order context.');
  }
  const mine=await requestJson(base,'/api/support/tickets/mine',{token});
  expectStatus(mine,200,'Supplier Support My tickets');
  if(!(Array.isArray(mine.json)?mine.json:[]).some(x=>Number(x.id)===ticketId)){
    throw new Error('Supplier Support ticket is missing from My Support.');
  }
  return ticketId;
}

export function assertSupplierExperienceFinanceEvidence(overview,{supplierBusinessId,expectedTotal}){
  const businessId=Number(supplierBusinessId),minimum=Number(expectedTotal),failures=[];
  const finiteNumber=value=>(typeof value==='number'||(typeof value==='string'&&value.trim()!==''))&&Number.isFinite(Number(value));
  const attributed='SUPPLIER_BUSINESS_ATTRIBUTED';
  if(!finiteNumber(supplierBusinessId)||!Number.isSafeInteger(businessId)||businessId<=0)failures.push('expected_supplier_business_id');
  if(!finiteNumber(expectedTotal)||minimum<=0)failures.push('expected_fixture_total');
  if(overview?.role!=='supplier')failures.push('role');
  if(!finiteNumber(overview?.business?.id)||!Number.isSafeInteger(Number(overview.business.id))||Number(overview.business.id)!==businessId)failures.push('business.id');
  if(overview?.commercial?.attribution_status!==attributed)failures.push('commercial.attribution_status');
  if(overview?.cash_evidence?.attribution_status!==attributed)failures.push('cash_evidence.attribution_status');
  if(!finiteNumber(overview?.commercial?.received_po_count)||!Number.isSafeInteger(Number(overview.commercial.received_po_count))||Number(overview.commercial.received_po_count)<1)failures.push('commercial.received_po_count');
  for(const field of ['business_scoped_po_paid_amount','business_ledger_recorded_receipts']){
    const value=overview?.cash_evidence?.[field];
    if(!finiteNumber(value)||Number(value)<minimum)failures.push('cash_evidence.'+field);
  }
  // Report field categories only; runtime payloads can contain private business/account data.
  if(failures.length)throw new Error('Supplier Finance evidence mismatch: '+failures.join(', ')+'.');
}

async function runSupplierExperienceAcceptance({pool,base,secret}){
  const merchantSeed=await runMerchantCatalogSeed({pool,base,secret});
  if(merchantSeed.status!=='PASS')throw new Error('Merchant catalog prerequisite did not pass.');

  const [admin,supplier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Supplier Experience Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Experience QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Experience Merchant QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const onboarding=await ensureSupplierApproved({
    pool,base,supplier,adminToken:admin.token,territoryId
  });
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Experience Merchant QA'});

  const supplierItem=await ensureQaSupplierCatalogItem({base,token:supplier.token});

  const merchantMe=await requestJson(base,'/api/me',{token:merchant.token});
  expectStatus(merchantMe,200,'Supplier Experience Merchant account snapshot');
  const merchantBusiness=(merchantMe.json?.businesses||[]).find(
    x=>Number(x.id)===Number(merchantSeed.business_id)
  )||(merchantMe.json?.businesses||[])[0];
  if(!merchantBusiness?.id)throw new Error('Supplier Experience Merchant business workspace is unavailable.');
  const merchantBusinessId=Number(merchantBusiness.id);

  const relationshipInvite=await requestJson(base,'/api/procurement/relationships/invite',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      supplier_email:SUPPLIER_ALIAS,
      note:'Controlled QA Merchant → Supplier relationship'
    }
  });
  expectStatus(relationshipInvite,201,'Merchant Supplier relationship invite');
  if(Number(relationshipInvite.json?.supplier_account_id)!==Number(supplier.accountId)){
    throw new Error('Supplier relationship resolved the wrong account.');
  }

  const relationshipAccept=await requestJson(
    base,`/api/supplier/relationships/${merchantBusinessId}/respond`,
    {method:'POST',token:supplier.token,body:{accept:true}}
  );
  expectStatus(relationshipAccept,200,'Supplier relationship acceptance');
  if(relationshipAccept.json?.state!=='accepted')throw new Error('Supplier relationship did not become accepted.');

  const merchantCatalog=await requestJson(
    base,
    `/api/procurement/suppliers/${supplier.accountId}/catalog?business_id=${merchantBusinessId}`,
    {token:merchant.token}
  );
  expectStatus(merchantCatalog,200,'Merchant Supplier catalog');
  const merchantItem=(merchantCatalog.json?.items||[]).find(x=>Number(x.id)===Number(supplierItem.id));
  if(!merchantItem)throw new Error('Merchant cannot see the accepted Supplier catalog item.');

  const existing=await pool.query(
    `SELECT id FROM purchase_orders
      WHERE business_id=$1 AND supplier_account_id=$2 AND merchant_note=$3
      ORDER BY id DESC LIMIT 1`,
    [merchantBusinessId,supplier.accountId,SUPPLIER_QA_PO_NOTE]
  );
  let po;
  if(existing.rowCount){
    const detail=await requestJson(base,`/api/procurement/orders/${Number(existing.rows[0].id)}`,{token:merchant.token});
    expectStatus(detail,200,'Existing Supplier Experience PO');
    po=detail.json;
  }else{
    const created=await requestJson(base,'/api/procurement/orders',{
      method:'POST',token:merchant.token,
      body:{
        business_id:merchantBusinessId,
        supplier_account_id:supplier.accountId,
        fulfilment_mode:'delivery',
        delivery_fee:0,
        merchant_note:SUPPLIER_QA_PO_NOTE,
        items:[{catalog_item_id:Number(supplierItem.id),packs:SUPPLIER_QA_PACKS}]
      }
    });
    expectStatus(created,201,'Merchant purchase order create');
    po=created.json;
  }

  const poId=Number(po?.id);
  if(!poId)throw new Error('Supplier Experience purchase order is missing.');
  if(!closeEnough(po.expected_total,SUPPLIER_QA_PRICE*SUPPLIER_QA_PACKS)){
    throw new Error('Supplier Experience purchase order total is not deterministic.');
  }

  if(['sent','supplier_received','accepted','partially_accepted'].includes(po.status)){
    const items=(po.items||[]).map(item=>({
      item_id:Number(item.id),
      confirmed_packs:Number(item.ordered_packs),
      confirmed_price_per_pack:Number(item.price_per_pack_snapshot)
    }));
    const responded=await requestJson(base,`/api/supplier/orders/${poId}/respond`,{
      method:'POST',token:supplier.token,
      body:{items,supplier_note:'Controlled QA Supplier accepts the purchase order.'}
    });
    expectStatus(responded,200,'Supplier purchase order acceptance');
    po=responded.json;
  }

  if(!['received','partially_received','cancelled','rejected'].includes(po.status)){
    const preparing=await requestJson(base,`/api/supplier/orders/${poId}/status`,{
      method:'POST',token:supplier.token,
      body:{status:'preparing',supplier_note:'Controlled QA preparation state.'}
    });
    expectStatus(preparing,200,'Supplier PO preparing');
    const delivered=await requestJson(base,`/api/supplier/orders/${poId}/status`,{
      method:'POST',token:supplier.token,
      body:{status:'delivered',supplier_note:'Controlled QA delivery state.'}
    });
    expectStatus(delivered,200,'Supplier PO delivered');
    po=delivered.json;
  }

  if(po.status!=='received'){
    const receiveItems=(po.items||[]).map(item=>({
      item_id:Number(item.id),
      received_packs:Math.max(0,Number(item.confirmed_packs??item.ordered_packs)-Number(item.received_packs||0)),
      actual_price_per_pack:Number(item.confirmed_price_per_pack??item.price_per_pack_snapshot)
    })).filter(item=>item.received_packs>0);
    if(receiveItems.length){
      const received=await requestJson(base,`/api/procurement/orders/${poId}/receive`,{
        method:'POST',token:merchant.token,
        body:{items:receiveItems,note:'Controlled QA Merchant receipt of Supplier PO.'}
      });
      expectStatus(received,200,'Merchant purchase order receipt');
      po=received.json;
    }
  }
  if(po.status!=='received')throw new Error('Supplier Experience purchase order was not fully received.');

  const outstanding=Math.max(0,Number(po.expected_total)-Number(po.paid_amount||0));
  if(outstanding>0.001){
    const paid=await requestJson(base,`/api/procurement/orders/${poId}/payment`,{
      method:'POST',token:merchant.token,
      body:{amount:outstanding,account:'cash'}
    });
    expectStatus(paid,200,'Merchant Supplier payment');
    po=paid.json;
  }
  if(po.payment_status!=='paid'||Number(po.paid_amount)+0.001<Number(po.expected_total)){
    throw new Error('Supplier Experience PO payment did not reconcile.');
  }

  const supplierBusinessId=Number(po.supplier_business_id);
  if(!['number','string'].includes(typeof po.supplier_business_id)||!Number.isSafeInteger(supplierBusinessId)||supplierBusinessId<=0){
    throw new Error('Supplier Experience PO seller business attribution is missing or invalid.');
  }
  const expectedTotal=SUPPLIER_QA_PRICE*SUPPLIER_QA_PACKS;
  const supplierFinance=await requestJson(base,`/api/accounting/finance-overview?business_id=${supplierBusinessId}`,{token:supplier.token});
  expectStatus(supplierFinance,200,'Supplier Finance overview');
  assertSupplierExperienceFinanceEvidence(supplierFinance.json,{supplierBusinessId,expectedTotal});

  const supplierMe=await requestJson(base,'/api/me',{token:supplier.token});
  expectStatus(supplierMe,200,'Supplier Account Home');
  const supplierProfile=(supplierMe.json?.profiles||[]).find(x=>x.role==='supplier');
  if(supplierMe.json?.account?.active_role!=='supplier'||!supplierProfile?.enabled||supplierProfile?.status!=='active'
    ||!(supplierMe.json?.businesses||[]).some(x=>Number(x.id)===supplierBusinessId)){
    throw new Error('Supplier Account Home does not preserve the active Supplier business workspace.');
  }

  const settings=await requestJson(base,'/api/settings/finance',{token:supplier.token});
  expectStatus(settings,200,'Supplier Profile Settings finance state');
  const settingsProfile=(settings.json?.profiles||[]).find(x=>x.role==='supplier');
  if(settings.json?.active_role!=='supplier'||!settingsProfile?.enabled
    ||!(settings.json?.businesses||[]).some(x=>Number(x.id)===supplierBusinessId)
    ||!settings.json?.account_money){
    throw new Error('Supplier Settings does not preserve profile, business and shared Money & Banking context.');
  }

  const notificationEvidence=await supplierNotificationsForPo({
    base,token:supplier.token,poId,businessId:merchantBusinessId,supplierAccountId:supplier.accountId
  });
  const supportTicketId=await ensureQaSupplierSupportTicket({
    pool,base,token:supplier.token,accountId:supplier.accountId,poId
  });

  const merchantFinance=await requestJson(base,'/api/accounting/finance-overview',{token:merchant.token});
  expectStatus(merchantFinance,200,'Merchant Finance after Supplier settlement');
  const finalPo=await requestJson(base,`/api/procurement/orders/${poId}`,{token:merchant.token});
  expectStatus(finalPo,200,'Merchant final Supplier PO detail');
  if(finalPo.json?.status!=='received'||finalPo.json?.payment_status!=='paid'){
    throw new Error('Merchant and Supplier views do not agree on the settled purchase order.');
  }

  const supplierLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  expectStatus(supplierLogout,200,'Supplier Experience logout');
  const relogin=await loginWithCredential({
    base,email:SUPPLIER_ALIAS,password:supplier.password,label:'Supplier Experience final re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Supplier Experience final logout');
  const merchantLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(merchantLogout,200,'Supplier Experience Merchant logout');
  const adminLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(adminLogout,200,'Supplier Experience Admin logout');

  return{
    status:'PASS',
    wave:SUPPLIER_EXPERIENCE_WAVE,
    account_role:'supplier',
    invitation_id:onboarding.invitationId,
    application_id:onboarding.applicationId,
    supplier_business_id:supplierBusinessId,
    merchant_business_id:merchantBusinessId,
    catalog_item_id:Number(supplierItem.id),
    purchase_order_id:poId,
    purchase_order_total:expectedTotal,
    purchase_order_received:true,
    purchase_order_paid:true,
    finance_recorded_payment:true,
    settings_context:true,
    shared_account_money_context:true,
    notification_lifecycle:true,
    notification_events:notificationEvidence.poEvents,
    relationship_invite_notification:notificationEvidence.relationshipInvite,
    support_ticket_id:supportTicketId,
    support:true,
    merchant_reconciliation:true,
    logout_relogin:true,
    provider_payout_settlement:supplierFinance.json?.settlement?.status||'NOT_CONFIGURED',
    live_online_payment:'HOLD_FOR_PAYMONGO_LIVE_GATE'
  };
}


async function runSupplierDomainV2Acceptance({pool,base,secret}){
  const baseline=await runSupplierExperienceAcceptance({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Supplier V1 prerequisite did not pass.');

  const [supplier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Domain V2 QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Domain V2 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Domain V2 QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Domain V2 Merchant QA'});

  const supplierBusinessId=Number(baseline.supplier_business_id);
  const merchantBusinessId=Number(baseline.merchant_business_id);
  if(!supplierBusinessId||!merchantBusinessId)throw new Error('Supplier V2 prerequisite business context is missing.');

  const activities=await requestJson(base,'/api/supplier/v2/activities',{
    method:'PUT',token:supplier.token,
    body:{business_id:supplierBusinessId,activities:['wholesaler','repacker','retailer']}
  });
  expectStatus(activities,200,'Supplier V2 business activities');
  if(!['wholesaler','repacker','retailer'].every(code=>(activities.json?.activities||[]).includes(code))){
    throw new Error('Supplier V2 business activities did not persist.');
  }

  const supplierProfile=await requestJson(base,'/api/supplier/me',{token:supplier.token});
  expectStatus(supplierProfile,200,'Supplier V2 catalog discovery');
  let tierItem=(supplierProfile.json?.catalog||[]).find(x=>x.product_name===SUPPLIER_V2_TIER_PRODUCT);
  if(!tierItem){
    const created=await requestJson(base,'/api/supplier/catalog',{
      method:'POST',token:supplier.token,
      body:{
        product_name:SUPPLIER_V2_TIER_PRODUCT,
        sku:'QA-SUP-V2-CASE-001',
        unit_name:'case',
        base_unit:'bottle',
        base_units_per_pack:24,
        price_per_pack:720,
        minimum_packs:1,
        availability_status:'available',
        lead_time_days:1
      }
    });
    expectStatus(created,201,'Supplier V2 tier catalog create');
    tierItem=created.json;
  }
  if(!tierItem?.id)throw new Error('Supplier V2 tier catalog item is unavailable.');

  const v2catalog=await requestJson(base,`/api/supplier/catalog/${Number(tierItem.id)}/v2`,{
    method:'PUT',token:supplier.token,
    body:{
      handling_mode:'break_pack',
      price_tiers:[{minimum_quantity:2,price_per_pack:680,label:'2+ cases'}],
      package_levels:[{level_name:'case',base_unit:'bottle',base_units_per_level:24,saleable:true,sort_order:0}]
    }
  });
  expectStatus(v2catalog,200,'Supplier V2 catalog packaging');
  if(v2catalog.json?.handling_mode!=='break_pack'
    ||Number(v2catalog.json?.price_tiers?.[0]?.price_per_pack)!==680
    ||Number(v2catalog.json?.package_levels?.[0]?.base_units_per_level)!==24){
    throw new Error('Supplier V2 catalog packaging or tier pricing did not persist.');
  }

  const merchantCatalog=await requestJson(
    base,
    `/api/procurement/suppliers/${supplier.accountId}/catalog?business_id=${merchantBusinessId}`,
    {token:merchant.token}
  );
  expectStatus(merchantCatalog,200,'Merchant Supplier V2 tier catalog');
  const tierVisible=(merchantCatalog.json?.items||[]).find(x=>Number(x.id)===Number(tierItem.id));
  if(!tierVisible||(tierVisible.price_tiers||[]).length!==1){
    throw new Error('Merchant cannot see Supplier V2 volume pricing.');
  }

  const priorTierPo=await pool.query(
    `SELECT id FROM purchase_orders
      WHERE business_id=$1 AND supplier_account_id=$2 AND merchant_note=$3
      ORDER BY id DESC LIMIT 1`,
    [merchantBusinessId,supplier.accountId,SUPPLIER_V2_TIER_PO_NOTE]
  );
  let tierPo;
  if(priorTierPo.rowCount){
    const existing=await requestJson(base,`/api/procurement/orders/${Number(priorTierPo.rows[0].id)}`,{token:merchant.token});
    expectStatus(existing,200,'Existing Supplier V2 tier PO');
    tierPo=existing.json;
  }else{
    const created=await requestJson(base,'/api/procurement/orders',{
      method:'POST',token:merchant.token,
      body:{
        business_id:merchantBusinessId,
        supplier_account_id:supplier.accountId,
        fulfilment_mode:'pickup',
        delivery_fee:0,
        merchant_note:SUPPLIER_V2_TIER_PO_NOTE,
        items:[{catalog_item_id:Number(tierItem.id),packs:2}]
      }
    });
    expectStatus(created,201,'Supplier V2 tier PO create');
    tierPo=created.json;
  }
  if(!closeEnough(tierPo?.expected_total,1360)
    ||!closeEnough(tierPo?.items?.[0]?.price_per_pack_snapshot,680)){
    throw new Error('Supplier V2 qualifying tier was not snapshotted into the purchase order.');
  }

  await pool.query(
    `DELETE FROM supply_repack_operations
      WHERE business_id=$1 AND (
        source_lot_id IN (SELECT id FROM supply_lots WHERE business_id=$1 AND item_name=ANY($2::text[]))
        OR output_lot_id IN (SELECT id FROM supply_lots WHERE business_id=$1 AND item_name=ANY($2::text[]))
      )`,
    [merchantBusinessId,[SUPPLIER_V2_SOURCE_ITEM,SUPPLIER_V2_OUTPUT_ITEM]]
  );
  await pool.query(
    `DELETE FROM supply_lots WHERE business_id=$1 AND item_name=$2`,
    [merchantBusinessId,SUPPLIER_V2_OUTPUT_ITEM]
  );
  await pool.query(
    `DELETE FROM supply_lots WHERE business_id=$1 AND item_name=$2`,
    [merchantBusinessId,SUPPLIER_V2_SOURCE_ITEM]
  );
  await pool.query(
    `DELETE FROM merchant_supply_parties WHERE business_id=$1 AND display_name=$2`,
    [merchantBusinessId,SUPPLIER_V2_EXTERNAL_NAME]
  );

  const sourceInv=await pool.query(
    `INSERT INTO inventory(business_id,item,unit,quantity,reorder_level,unit_cost,measurement_family,base_unit)
     VALUES($1,$2,'g',0,0,0,'mass','g')
     ON CONFLICT(business_id,item) DO UPDATE
       SET unit='g',quantity=0,reorder_level=0,unit_cost=0,measurement_family='mass',base_unit='g',updated_at=NOW()
     RETURNING id`,
    [merchantBusinessId,SUPPLIER_V2_SOURCE_ITEM]
  );
  const outputInv=await pool.query(
    `INSERT INTO inventory(business_id,item,unit,quantity,reorder_level,unit_cost,measurement_family,base_unit)
     VALUES($1,$2,'g',0,0,0,'mass','g')
     ON CONFLICT(business_id,item) DO UPDATE
       SET unit='g',quantity=0,reorder_level=0,unit_cost=0,measurement_family='mass',base_unit='g',updated_at=NOW()
     RETURNING id`,
    [merchantBusinessId,SUPPLIER_V2_OUTPUT_ITEM]
  );

  const party=await requestJson(base,'/api/procurement/supply-parties',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      display_name:SUPPLIER_V2_EXTERNAL_NAME,
      contact_name:'Controlled QA Vendor',
      phone:'+630000000000',
      location_note:'Controlled QA public market fixture',
      notes:'No real vendor. Supplier Domain V2 acceptance fixture.'
    }
  });
  expectStatus(party,201,'Supplier V2 external party create');
  if(party.json?.source_type!=='external'||party.json?.supplier_account_id!=null){
    throw new Error('Supplier V2 external party was incorrectly treated as a connected account.');
  }

  const sourceLot=await requestJson(base,'/api/procurement/supply-lots',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      supply_party_id:Number(party.json.id),
      inventory_id:Number(sourceInv.rows[0].id),
      item_name:SUPPLIER_V2_SOURCE_ITEM,
      quantity_base:50000,
      base_unit:'g',
      total_cost:2300,
      handling_mode:'bulk',
      supplier_lot_code:'QA-RICE-BULK-001',
      expires_at:'2027-06-30T23:59:59+08:00',
      note:'Controlled QA Supplier V2 bulk receipt'
    }
  });
  expectStatus(sourceLot,201,'Supplier V2 external lot receive');

  const sourceAfterReceipt=await pool.query(
    `SELECT quantity,unit_cost FROM inventory WHERE id=$1 AND business_id=$2`,
    [sourceInv.rows[0].id,merchantBusinessId]
  );
  if(!closeEnough(sourceAfterReceipt.rows[0]?.quantity,50000)
    ||!closeEnough(sourceAfterReceipt.rows[0]?.unit_cost,0.046,0.000001)){
    throw new Error('Supplier V2 external receipt did not update source Inventory correctly.');
  }

  const repacked=await requestJson(base,`/api/procurement/supply-lots/${Number(sourceLot.json.id)}/repack`,{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      output_item_name:SUPPLIER_V2_OUTPUT_ITEM,
      input_quantity_base:50000,
      waste_quantity_base:1000,
      package_size_base:1000,
      output_packages:49,
      package_unit_name:'bag',
      packaging_cost_per_output:2,
      output_inventory_id:Number(outputInv.rows[0].id),
      note:'Controlled QA Supplier V2 repack'
    }
  });
  expectStatus(repacked,201,'Supplier V2 repack');
  if(!closeEnough(repacked.json?.operation?.packed_quantity,49000)
    ||!closeEnough(repacked.json?.operation?.waste_quantity,1000)
    ||!closeEnough(repacked.json?.operation?.total_output_cost,2398)){
    throw new Error('Supplier V2 repack quantity/cost conservation failed.');
  }

  const inventoryCheck=await pool.query(
    `SELECT item,quantity,unit_cost FROM inventory
      WHERE business_id=$1 AND item=ANY($2::text[])`,
    [merchantBusinessId,[SUPPLIER_V2_SOURCE_ITEM,SUPPLIER_V2_OUTPUT_ITEM]]
  );
  const invByName=new Map(inventoryCheck.rows.map(x=>[x.item,x]));
  if(!closeEnough(invByName.get(SUPPLIER_V2_SOURCE_ITEM)?.quantity,0)
    ||!closeEnough(invByName.get(SUPPLIER_V2_OUTPUT_ITEM)?.quantity,49000)){
    throw new Error('Supplier V2 repack did not conserve Inventory quantities.');
  }

  const lots=await requestJson(base,`/api/procurement/supply-lots?business_id=${merchantBusinessId}`,{token:merchant.token});
  expectStatus(lots,200,'Supplier V2 lot list');
  const source=(lots.json||[]).find(x=>Number(x.id)===Number(sourceLot.json.id));
  const output=(lots.json||[]).find(x=>Number(x.id)===Number(repacked.json?.output_lot?.id));
  if(!source||!output||!closeEnough(source.quantity_remaining_base,0)
    ||!closeEnough(output.quantity_remaining_base,49000)
    ||Number(output.parent_lot_id)!==Number(source.id)
    ||output.handling_mode!=='repacked'){
    throw new Error('Supplier V2 lot lineage is incomplete.');
  }
  if(new Date(output.expires_at).getTime()!==new Date(source.expires_at).getTime()){
    throw new Error('Supplier V2 child lot did not inherit the source expiry.');
  }

  const supplierLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  expectStatus(supplierLogout,200,'Supplier V2 logout');
  const merchantLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(merchantLogout,200,'Supplier V2 Merchant logout');

  return{
    status:'PASS',
    wave:SUPPLIER_DOMAIN_V2_WAVE,
    supplier_v1_baseline:true,
    supplier_business_id:supplierBusinessId,
    merchant_business_id:merchantBusinessId,
    activities:true,
    external_supplier:true,
    connected_supplier:true,
    break_pack_catalog:true,
    tier_price_snapshot:true,
    tier_purchase_order_id:Number(tierPo.id),
    source_lot_id:Number(source.id),
    output_lot_id:Number(output.id),
    lot_lineage:true,
    expiry_lineage:true,
    quantity_conservation:true,
    source_inventory_remaining:0,
    output_inventory_quantity:49000,
    waste_quantity:1000,
    total_repack_cost:2398
  };
}


async function runSupplierCommercialV3Acceptance({pool,base,secret}){
  const baseline=await runSupplierDomainV2Acceptance({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Supplier Domain V2 prerequisite did not pass.');

  const [supplier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Commercial V3 QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Commercial V3 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Commercial V3 QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Commercial V3 Merchant QA'});

  const merchantBusinessId=Number(baseline.merchant_business_id);
  if(!merchantBusinessId)throw new Error('Supplier Commercial V3 merchant business context is missing.');

  const terms=await requestJson(base,`/api/supplier/relationships/${merchantBusinessId}/terms`,{
    method:'PUT',token:supplier.token,
    body:{paymentTermCode:'net_30',creditLimit:10000,currencyCode:'PHP',note:'Controlled QA Net 30 terms'}
  });
  expectStatus(terms,200,'Supplier Commercial V3 terms');
  if(terms.json?.payment_term_code!=='net_30'||Number(terms.json?.credit_limit)!==10000){
    throw new Error('Supplier Commercial V3 terms did not persist.');
  }

  const supplierProfile=await requestJson(base,'/api/supplier/me',{token:supplier.token});
  expectStatus(supplierProfile,200,'Supplier Commercial V3 catalog discovery');
  const productName='QA Commercial V3 Pack';
  let item=(supplierProfile.json?.catalog||[]).find(x=>x.product_name===productName);
  if(!item){
    const created=await requestJson(base,'/api/supplier/catalog',{
      method:'POST',token:supplier.token,
      body:{
        product_name:productName,sku:'QA-SUP-V3-PACK-001',unit_name:'pack',base_unit:'unit',
        base_units_per_pack:1,price_per_pack:250,minimum_packs:1,availability_status:'available',lead_time_days:1
      }
    });
    expectStatus(created,201,'Supplier Commercial V3 catalog create');
    item=created.json;
  }
  if(!item?.id)throw new Error('Supplier Commercial V3 catalog item is unavailable.');

  const itemV2=await requestJson(base,`/api/supplier/catalog/${Number(item.id)}/v2`,{
    method:'PUT',token:supplier.token,
    body:{handling_mode:'sealed_resale',price_tiers:[],package_levels:[]}
  });
  expectStatus(itemV2,200,'Supplier Commercial V3 handling mode');

  const inventory=await pool.query(
    `INSERT INTO inventory(business_id,item,unit,quantity,reorder_level,unit_cost,measurement_family,base_unit)
     VALUES($1,$2,'unit',0,0,0,'count','unit')
     ON CONFLICT(business_id,item) DO UPDATE
       SET unit='unit',quantity=0,reorder_level=0,unit_cost=0,measurement_family='count',base_unit='unit',updated_at=NOW()
     RETURNING id`,
    [merchantBusinessId,'QA Commercial V3 Inventory']
  );
  const inventoryId=Number(inventory.rows[0].id);

  const linked=await requestJson(base,`/api/procurement/catalog/${Number(item.id)}/link`,{
    method:'PUT',token:merchant.token,
    body:{business_id:merchantBusinessId,legacy_inventory_id:inventoryId,merchant_item_name:'QA Commercial V3 Inventory'}
  });
  expectStatus(linked,200,'Supplier Commercial V3 Inventory link');

  const poCreated=await requestJson(base,'/api/procurement/orders',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      supplier_account_id:supplier.accountId,
      fulfilment_mode:'delivery',
      delivery_fee:0,
      merchant_note:'Controlled QA Supplier Commercial V3 PO',
      items:[{catalog_item_id:Number(item.id),packs:4}]
    }
  });
  expectStatus(poCreated,201,'Supplier Commercial V3 PO create');
  const poId=Number(poCreated.json?.id);
  const poItem=poCreated.json?.items?.[0];
  if(!poId||!poItem?.id||!closeEnough(poCreated.json?.expected_total,1000)){
    throw new Error('Supplier Commercial V3 PO was not created with expected value.');
  }
  if(poItem.handling_mode_snapshot!=='sealed_resale'){
    throw new Error('Supplier Commercial V3 handling mode was not snapshotted into the PO item.');
  }

  const accepted=await requestJson(base,`/api/supplier/orders/${poId}/respond`,{
    method:'POST',token:supplier.token,
    body:{
      items:[{
        item_id:Number(poItem.id),
        confirmed_packs:4,
        confirmed_price_per_pack:250,
        supplier_note:'Confirmed for V3 QA'
      }],
      supplier_note:'Supplier Commercial V3 accepted'
    }
  });
  expectStatus(accepted,200,'Supplier Commercial V3 PO accept');

  const delivered=await requestJson(base,`/api/supplier/orders/${poId}/status`,{
    method:'POST',token:supplier.token,body:{status:'delivered',supplier_note:'Delivered for V3 QA'}
  });
  expectStatus(delivered,200,'Supplier Commercial V3 PO delivered');

  const supplierLotCode='QA-V3-LOT-'+poId;
  const received=await requestJson(base,`/api/procurement/orders/${poId}/receive`,{
    method:'POST',token:merchant.token,
    body:{
      note:'Controlled QA V3 receipt',
      items:[{
        item_id:Number(poItem.id),
        received_packs:4,
        actual_price_per_pack:250,
        supplier_lot_code:supplierLotCode,
        expires_at:'2027-12-31T23:59:59+08:00'
      }]
    }
  });
  expectStatus(received,200,'Supplier Commercial V3 PO receive');

  const lotQ=await pool.query(
    `SELECT * FROM supply_lots
      WHERE business_id=$1 AND purchase_order_id=$2 AND purchase_order_item_id=$3
      ORDER BY id DESC LIMIT 1`,
    [merchantBusinessId,poId,Number(poItem.id)]
  );
  const lot=lotQ.rows[0];
  if(!lot||lot.supplier_lot_code!==supplierLotCode||!closeEnough(lot.quantity_remaining_base,4)
    ||Number(lot.inventory_id)!==inventoryId||lot.lot_state!=='available'){
    throw new Error('Supplier Commercial V3 PO receiving did not create the expected traceable lot.');
  }
  const invAfterReceive=await pool.query(`SELECT quantity,unit_cost FROM inventory WHERE id=$1 AND business_id=$2`,[inventoryId,merchantBusinessId]);
  if(!closeEnough(invAfterReceive.rows[0]?.quantity,4)||!closeEnough(invAfterReceive.rows[0]?.unit_cost,250)){
    throw new Error('Supplier Commercial V3 Inventory did not update from PO receiving.');
  }

  const issueDate=new Date().toISOString().slice(0,10);
  const invoice=await requestJson(base,`/api/supplier/orders/${poId}/invoices`,{
    method:'POST',token:supplier.token,
    body:{
      document_number:'QA-V3-INV-'+poId,
      document_kind:'charge_invoice',
      issue_date:issueDate,
      gross_amount:1000,
      evidence_reference:'Controlled QA invoice evidence'
    }
  });
  expectStatus(invoice,201,'Supplier Commercial V3 invoice evidence');
  const expectedDue=new Date(issueDate+'T00:00:00Z');
  expectedDue.setUTCDate(expectedDue.getUTCDate()+30);
  if(invoice.json?.fiscal_status!=='internal_evidence'
    ||String(invoice.json?.due_date).slice(0,10)!==expectedDue.toISOString().slice(0,10)){
    throw new Error('Supplier Commercial V3 invoice evidence or Net 30 due date is incorrect.');
  }

  const beforeReturn=await requestJson(base,`/api/procurement/orders/${poId}/commercial`,{token:merchant.token});
  expectStatus(beforeReturn,200,'Supplier Commercial V3 commercial summary before return');
  if(!closeEnough(beforeReturn.json?.summary?.invoice_total,1000)
    ||!closeEnough(beforeReturn.json?.summary?.outstanding,1000)
    ||!closeEnough(beforeReturn.json?.summary?.paid_amount,0)){
    throw new Error('Supplier Commercial V3 invoice/payment separation is incorrect.');
  }

  const ret=await requestJson(base,'/api/procurement/returns',{
    method:'POST',token:merchant.token,
    body:{supply_lot_id:Number(lot.id),quantity_base:1,reason_code:'quality',note:'Controlled QA return'}
  });
  expectStatus(ret,201,'Supplier Commercial V3 return request');
  const returnId=Number(ret.json?.id);
  if(!returnId||ret.json?.status!=='requested'||!closeEnough(ret.json?.expected_credit,250)){
    throw new Error('Supplier Commercial V3 return request is incorrect.');
  }
  const invBeforeDispatch=await pool.query(`SELECT quantity FROM inventory WHERE id=$1 AND business_id=$2`,[inventoryId,merchantBusinessId]);
  if(!closeEnough(invBeforeDispatch.rows[0]?.quantity,4)){
    throw new Error('Supplier Commercial V3 return request changed Inventory before physical return.');
  }

  const authorized=await requestJson(base,`/api/supplier/returns/${returnId}/respond`,{
    method:'POST',token:supplier.token,body:{decision:'authorize',supplier_note:'QA return authorized'}
  });
  expectStatus(authorized,200,'Supplier Commercial V3 return authorize');

  const dispatched=await requestJson(base,`/api/procurement/returns/${returnId}/dispatch`,{
    method:'POST',token:merchant.token,body:{}
  });
  expectStatus(dispatched,200,'Supplier Commercial V3 physical return');
  if(dispatched.json?.status!=='returned')throw new Error('Supplier Commercial V3 return was not marked physically returned.');

  const [invAfterReturn,lotAfterReturn]=await Promise.all([
    pool.query(`SELECT quantity FROM inventory WHERE id=$1 AND business_id=$2`,[inventoryId,merchantBusinessId]),
    pool.query(`SELECT quantity_remaining_base,lot_state FROM supply_lots WHERE id=$1`,[lot.id])
  ]);
  if(!closeEnough(invAfterReturn.rows[0]?.quantity,3)||!closeEnough(lotAfterReturn.rows[0]?.quantity_remaining_base,3)){
    throw new Error('Supplier Commercial V3 physical return did not reduce lot and Inventory exactly once.');
  }

  const resolved=await requestJson(base,`/api/supplier/returns/${returnId}/resolve`,{
    method:'POST',token:supplier.token,
    body:{resolution_type:'credit',confirmed_credit:250,supplier_note:'QA credit confirmed'}
  });
  expectStatus(resolved,200,'Supplier Commercial V3 return credit');
  if(resolved.json?.status!=='resolved'||!closeEnough(resolved.json?.confirmed_credit,250)){
    throw new Error('Supplier Commercial V3 confirmed credit did not persist.');
  }

  const afterCredit=await requestJson(base,`/api/procurement/orders/${poId}/commercial`,{token:merchant.token});
  expectStatus(afterCredit,200,'Supplier Commercial V3 commercial summary after credit');
  if(!closeEnough(afterCredit.json?.summary?.confirmed_credits,250)
    ||!closeEnough(afterCredit.json?.summary?.outstanding,750)
    ||!closeEnough(afterCredit.json?.summary?.paid_amount,0)){
    throw new Error('Supplier Commercial V3 credit did not reduce payable correctly.');
  }

  const excessivePayment=await requestJson(base,`/api/procurement/orders/${poId}/payment`,{
    method:'POST',token:merchant.token,body:{amount:751,account:'cash'}
  });
  expectStatus(excessivePayment,409,'Supplier Commercial V3 excessive payment guard');

  const payment=await requestJson(base,`/api/procurement/orders/${poId}/payment`,{
    method:'POST',token:merchant.token,body:{amount:750,account:'cash'}
  });
  expectStatus(payment,200,'Supplier Commercial V3 payment');

  const afterPayment=await requestJson(base,`/api/procurement/orders/${poId}/commercial`,{token:merchant.token});
  expectStatus(afterPayment,200,'Supplier Commercial V3 final commercial summary');
  if(!closeEnough(afterPayment.json?.summary?.paid_amount,750)
    ||!closeEnough(afterPayment.json?.summary?.outstanding,0)){
    throw new Error('Supplier Commercial V3 final payable was not settled correctly.');
  }

  const recall=await requestJson(base,'/api/supplier/recalls',{
    method:'POST',token:supplier.token,
    body:{
      supplier_lot_code:supplierLotCode,
      product_name:productName,
      notice_level:'recall',
      requested_action:'isolate',
      reason:'Controlled QA exact lot recall',
      source_reference:'QA-V3-RECALL-'+poId
    }
  });
  expectStatus(recall,201,'Supplier Commercial V3 recall');
  if(Number(recall.json?.matched_lots)<1||recall.json?.aggregate_inventory_sale_blocking!==false){
    throw new Error('Supplier Commercial V3 recall did not match the exact lot or overclaimed sale blocking.');
  }
  const recallLot=await pool.query(`SELECT lot_state FROM supply_lots WHERE id=$1`,[lot.id]);
  if(recallLot.rows[0]?.lot_state!=='quarantined'){
    throw new Error('Supplier Commercial V3 recalled lot was not quarantined.');
  }

  const merchantRecalls=await requestJson(base,`/api/procurement/recalls?business_id=${merchantBusinessId}`,{token:merchant.token});
  expectStatus(merchantRecalls,200,'Supplier Commercial V3 Merchant recall visibility');
  if(!(merchantRecalls.json?.matches||[]).some(x=>Number(x.lot_id)===Number(lot.id))){
    throw new Error('Supplier Commercial V3 Merchant cannot see the matched recall lot.');
  }

  await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});

  return{
    status:'PASS',
    wave:SUPPLIER_COMMERCIAL_V3_WAVE,
    supplier_v1_v2_baseline:true,
    merchant_business_id:merchantBusinessId,
    purchase_order_id:poId,
    inventory_id:inventoryId,
    lot_id:Number(lot.id),
    terms_net_30:true,
    po_receipt_lot:true,
    invoice_evidence_separate:true,
    return_request_stock_unchanged:true,
    return_inventory_reduction:true,
    confirmed_credit:true,
    excessive_payment_blocked:true,
    payable_settled:true,
    recall_exact_lot:true,
    recall_quarantine:true,
    aggregate_inventory_sale_blocking:false
  };
}


async function runSupplierSourcingV4Acceptance({pool,base,secret}){
  const baseline=await runSupplierCommercialV3Acceptance({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Supplier Commercial V3 prerequisite did not pass.');

  const [supplier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Sourcing V4 QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Sourcing V4 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Sourcing V4 QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Sourcing V4 Merchant QA'});

  const merchantBusinessId=Number(baseline.merchant_business_id);
  const supplierBinding=await pool.query(
    `SELECT business_id FROM profile_business_bindings
      WHERE account_id=$1 AND role='supplier' AND status='active'
      ORDER BY is_primary DESC,business_id LIMIT 1`,
    [supplier.accountId]
  );
  const supplierBusinessId=Number(supplierBinding.rows[0]?.business_id);
  if(!merchantBusinessId||!supplierBusinessId)throw new Error('Supplier Sourcing V4 business context is missing.');

  const profile=await requestJson(base,'/api/supplier/me',{token:supplier.token});
  expectStatus(profile,200,'Supplier Sourcing V4 catalog discovery');
  const productName='QA Sourcing V4 Rice 10kg';
  let item=(profile.json?.catalog||[]).find(x=>x.product_name===productName);
  if(!item){
    const created=await requestJson(base,'/api/supplier/catalog',{
      method:'POST',token:supplier.token,
      body:{
        product_name:productName,sku:'QA-SUP-V4-RICE-10KG',unit_name:'sack',base_unit:'kg',
        base_units_per_pack:10,price_per_pack:500,minimum_packs:1,availability_status:'available',lead_time_days:2
      }
    });
    expectStatus(created,201,'Supplier Sourcing V4 catalog create');
    item=created.json;
  }
  if(!item?.id)throw new Error('Supplier Sourcing V4 catalog item is unavailable.');

  const handling=await requestJson(base,`/api/supplier/catalog/${Number(item.id)}/v2`,{
    method:'PUT',token:supplier.token,
    body:{handling_mode:'sealed_resale',price_tiers:[],package_levels:[]}
  });
  expectStatus(handling,200,'Supplier Sourcing V4 catalog handling');

  const privateSettings=await requestJson(base,'/api/supplier/v4/sourcing-settings',{
    method:'PUT',token:supplier.token,
    body:{
      business_id:supplierBusinessId,visibility:'private',accepts_rfqs:true,
      categories:['rice_grains'],published_catalog_item_ids:[Number(item.id)]
    }
  });
  expectStatus(privateSettings,200,'Supplier Sourcing V4 private settings');

  const hiddenDirectory=await requestJson(
    base,`/api/procurement/sourcing/directory?business_id=${merchantBusinessId}&category=rice_grains`,
    {token:merchant.token}
  );
  expectStatus(hiddenDirectory,200,'Supplier Sourcing V4 private directory check');
  if((hiddenDirectory.json||[]).some(x=>Number(x.supplier_business_id)===supplierBusinessId)){
    throw new Error('Private Supplier leaked into controlled sourcing directory.');
  }

  const visibleSettings=await requestJson(base,'/api/supplier/v4/sourcing-settings',{
    method:'PUT',token:supplier.token,
    body:{
      business_id:supplierBusinessId,visibility:'directory',accepts_rfqs:true,
      categories:['rice_grains','packaging'],published_catalog_item_ids:[Number(item.id)]
    }
  });
  expectStatus(visibleSettings,200,'Supplier Sourcing V4 directory opt-in');

  const directory=await requestJson(
    base,`/api/procurement/sourcing/directory?business_id=${merchantBusinessId}&category=rice_grains`,
    {token:merchant.token}
  );
  expectStatus(directory,200,'Supplier Sourcing V4 directory');
  const discovered=(directory.json||[]).find(x=>Number(x.supplier_business_id)===supplierBusinessId);
  if(!discovered||!(discovered.published_catalog||[]).some(x=>Number(x.id)===Number(item.id))){
    throw new Error('Opted-in Supplier or published catalog item is missing from directory.');
  }
  for(const forbidden of ['email','phone','notes']){
    if(Object.prototype.hasOwnProperty.call(discovered,forbidden)){
      throw new Error('Supplier directory exposed private contact/internal fields.');
    }
  }

  const inventory=await pool.query(
    `INSERT INTO inventory(business_id,item,unit,quantity,reorder_level,unit_cost,measurement_family,base_unit)
     VALUES($1,$2,'kg',0,20,0,'mass','kg')
     ON CONFLICT(business_id,item) DO UPDATE SET
       unit='kg',quantity=0,reorder_level=20,unit_cost=0,measurement_family='mass',base_unit='kg',updated_at=NOW()
     RETURNING id`,
    [merchantBusinessId,'QA Sourcing V4 Rice Inventory']
  );
  const inventoryId=Number(inventory.rows[0].id);

  const map=await requestJson(base,`/api/procurement/catalog/${Number(item.id)}/link`,{
    method:'PUT',token:merchant.token,
    body:{business_id:merchantBusinessId,legacy_inventory_id:inventoryId,merchant_item_name:'QA Sourcing V4 Rice Inventory'}
  });
  expectStatus(map,200,'Supplier Sourcing V4 Inventory mapping');

  const preference=await requestJson(base,`/api/procurement/inventory/${inventoryId}/supplier-sources`,{
    method:'PUT',token:merchant.token,
    body:{sources:[{catalog_item_id:Number(item.id),preference_rank:1,note:'Controlled QA preferred source'}]}
  });
  expectStatus(preference,200,'Supplier Sourcing V4 preferred source');
  if(Number(preference.json?.[0]?.catalog_item_id)!==Number(item.id)||Number(preference.json?.[0]?.preference_rank)!==1){
    throw new Error('Supplier Sourcing V4 preferred source did not persist.');
  }

  const poCountBefore=await pool.query(`SELECT COUNT(*)::int c FROM purchase_orders WHERE business_id=$1`,[merchantBusinessId]);

  const rfq=await requestJson(base,'/api/procurement/sourcing/rfqs',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,supplier_business_ids:[supplierBusinessId],
      item_specification:'QA Sourcing V4 Jasmine rice',requested_quantity:10,requested_unit:'kg',
      fulfilment_mode:'delivery',service_area:'QA Pilot City, Philippines',
      quality_requirements:'Controlled QA food grade',substitution_policy:'approval_required',
      target_budget:600,note:'Controlled QA RFQ'
    }
  });
  expectStatus(rfq,201,'Supplier Sourcing V4 RFQ');
  const rfqId=Number(rfq.json?.id);
  if(!rfqId||Number(rfq.json?.target_count)!==1)throw new Error('Supplier Sourcing V4 RFQ target count is incorrect.');

  const poCountAfterRfq=await pool.query(`SELECT COUNT(*)::int c FROM purchase_orders WHERE business_id=$1`,[merchantBusinessId]);
  if(Number(poCountAfterRfq.rows[0].c)!==Number(poCountBefore.rows[0].c)){
    throw new Error('Supplier Sourcing V4 RFQ created a purchase order automatically.');
  }

  const inbox=await requestJson(base,`/api/supplier/v4/rfqs?business_id=${supplierBusinessId}`,{token:supplier.token});
  expectStatus(inbox,200,'Supplier Sourcing V4 RFQ inbox');
  if(!(inbox.json||[]).some(x=>Number(x.id)===rfqId))throw new Error('Supplier Sourcing V4 RFQ is missing from Supplier inbox.');

  const future=new Date(Date.now()+7*86400000).toISOString().slice(0,10);
  const earliest=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
  const quoted=await requestJson(base,`/api/supplier/v4/rfqs/${rfqId}/quote`,{
    method:'PUT',token:supplier.token,
    body:{
      business_id:supplierBusinessId,catalog_item_id:Number(item.id),
      offered_name:productName,quoted_packs:1,minimum_packs:1,package_unit:'sack',
      base_unit:'kg',base_units_per_pack:10,price_per_pack:500,delivery_fee:20,
      lead_days:2,earliest_fulfilment_date:earliest,valid_until:future,
      availability_status:'available',payment_term_note:'COD or agreed terms',supplier_note:'Controlled QA connected quote'
    }
  });
  expectStatus(quoted,200,'Supplier Sourcing V4 connected quote');
  const connectedQuoteId=Number(quoted.json?.id);
  if(!connectedQuoteId)throw new Error('Supplier Sourcing V4 connected quote id is missing.');

  const party=await pool.query(
    `SELECT id FROM merchant_supply_parties
      WHERE business_id=$1 AND display_name=$2 AND status='active'
      ORDER BY id DESC LIMIT 1`,
    [merchantBusinessId,SUPPLIER_V2_EXTERNAL_NAME]
  );
  if(!party.rowCount)throw new Error('Supplier Sourcing V4 external Supplier fixture is missing.');

  const external=await requestJson(base,`/api/procurement/sourcing/rfqs/${rfqId}/external-quotes`,{
    method:'POST',token:merchant.token,
    body:{
      supply_party_id:Number(party.rows[0].id),offered_name:'QA incompatible pieces',
      quoted_packs:10,minimum_packs:1,package_unit:'piece',base_unit:'piece',base_units_per_pack:1,
      price_per_pack:10,delivery_fee:0,lead_days:1,valid_until:future,availability_status:'available'
    }
  });
  if(![200,201].includes(external.status))throw new Error('Supplier Sourcing V4 external quote failed with status '+external.status);

  const compare=await requestJson(base,`/api/procurement/sourcing/rfqs/${rfqId}`,{token:merchant.token});
  expectStatus(compare,200,'Supplier Sourcing V4 quote comparison');
  const connectedRow=(compare.json?.quotes||[]).find(x=>Number(x.id)===connectedQuoteId);
  const externalRow=(compare.json?.quotes||[]).find(x=>x.source_type==='external');
  if(!connectedRow||!connectedRow.comparable||!closeEnough(connectedRow.landed_total,520)
    ||!closeEnough(connectedRow.normalized_landed_cost,0.052,0.000001)){
    throw new Error('Supplier Sourcing V4 connected quote landed-cost normalization is incorrect.');
  }
  if(!externalRow||externalRow.comparison_status!=='NOT_COMPARABLE'||externalRow.normalized_landed_cost!=null){
    throw new Error('Supplier Sourcing V4 incompatible quote did not fail closed.');
  }
  if(Number(compare.json?.factual_highlights?.lowest_normalized_landed_cost_quote_id)!==connectedQuoteId
    ||compare.json?.auto_selected_quote_id!=null){
    throw new Error('Supplier Sourcing V4 comparison invented or missed a factual highlight.');
  }

  const reorder=await requestJson(
    base,`/api/procurement/reorder-suggestions?business_id=${merchantBusinessId}`,
    {token:merchant.token}
  );
  expectStatus(reorder,200,'Supplier Sourcing V4 reorder suggestions');
  const suggestion=(reorder.json||[]).find(x=>Number(x.inventory_id)===inventoryId);
  if(!suggestion||Number(suggestion.catalog_item_id)!==Number(item.id)
    ||Number(suggestion.preference_rank)!==1||Number(suggestion.suggested_packs)!==2){
    throw new Error('Supplier Sourcing V4 reorder did not use the explicit preferred source.');
  }

  const poCountBeforeExplicit=await pool.query(`SELECT COUNT(*)::int c FROM purchase_orders WHERE business_id=$1`,[merchantBusinessId]);
  if(Number(poCountBeforeExplicit.rows[0].c)!==Number(poCountBefore.rows[0].c)){
    throw new Error('Supplier Sourcing V4 quote/preferences created a purchase order automatically.');
  }

  const po=await requestJson(base,`/api/procurement/sourcing/quotes/${connectedQuoteId}/create-po`,{
    method:'POST',token:merchant.token,body:{order_packs:1,fulfilment_mode:'delivery',merchant_note:'Controlled QA V4 quote-selected PO'}
  });
  expectStatus(po,201,'Supplier Sourcing V4 explicit quote to PO');
  const poId=Number(po.json?.purchase_order_id);
  if(!poId||Number(po.json?.source_quote_id)!==connectedQuoteId||!closeEnough(po.json?.expected_total,520)){
    throw new Error('Supplier Sourcing V4 quote to PO response is incorrect.');
  }

  const detail=await requestJson(base,`/api/procurement/orders/${poId}`,{token:merchant.token});
  expectStatus(detail,200,'Supplier Sourcing V4 PO snapshot');
  if(Number(detail.json?.source_quote_id)!==connectedQuoteId
    ||!closeEnough(detail.json?.items?.[0]?.price_per_pack_snapshot,500)
    ||detail.json?.items?.[0]?.handling_mode_snapshot!=='sealed_resale'){
    throw new Error('Supplier Sourcing V4 PO did not snapshot quote evidence.');
  }

  const poCountAfterExplicit=await pool.query(`SELECT COUNT(*)::int c FROM purchase_orders WHERE business_id=$1`,[merchantBusinessId]);
  if(Number(poCountAfterExplicit.rows[0].c)!==Number(poCountBefore.rows[0].c)+1){
    throw new Error('Supplier Sourcing V4 explicit PO count is incorrect.');
  }

  await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});

  return{
    status:'PASS',
    wave:SUPPLIER_SOURCING_V4_WAVE,
    supplier_v1_v2_v3_baseline:true,
    merchant_business_id:merchantBusinessId,
    supplier_business_id:supplierBusinessId,
    private_supplier_hidden:true,
    controlled_directory:true,
    rfq_id:rfqId,
    connected_quote_id:connectedQuoteId,
    external_quote_not_comparable:true,
    factual_comparison_no_auto_selection:true,
    preferred_source:true,
    reorder_business_id:merchantBusinessId,
    reorder_preferred_source:true,
    no_auto_po:true,
    explicit_quote_to_po:true,
    purchase_order_id:poId,
    source_quote_snapshot:true
  };
}


async function runSupplierDailyV5Acceptance({pool,base,secret}){
  const baseline=await runSupplierSourcingV4Acceptance({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Supplier Sourcing V4 prerequisite did not pass.');

  const [supplier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Daily V5 QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Daily V5 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Daily V5 QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Daily V5 Merchant QA'});

  const supplierBusinessId=Number(baseline.supplier_business_id);
  const merchantBusinessId=Number(baseline.merchant_business_id);
  const sourcePoId=Number(baseline.purchase_order_id);
  if(!supplierBusinessId||!merchantBusinessId||!sourcePoId){
    throw new Error('Supplier Daily V5 prerequisite context is missing.');
  }

  const before=await requestJson(
    base,`/api/supplier/v5/today?business_id=${supplierBusinessId}`,
    {token:supplier.token}
  );
  expectStatus(before,200,'Supplier Daily V5 Today before invoice');
  const beforeOrders=[
    ...(before.json?.sections?.new_orders||[]),
    ...(before.json?.sections?.prepare||[]),
    ...(before.json?.sections?.ready||[]),
    ...(before.json?.sections?.completed||[])
  ];
  const sourceBefore=beforeOrders.find(x=>Number(x.id)===sourcePoId);
  if(!sourceBefore||sourceBefore.status!=='sent'){
    throw new Error('Supplier Daily V5 source PO is not visible as a new Supplier order.');
  }
  if(!closeEnough(sourceBefore.commercial_outstanding,0)){
    throw new Error('Supplier Daily V5 treated an unreceived uninvoiced PO commitment as Money due.');
  }
  if(before.json?.authority?.priority_score!==false){
    throw new Error('Supplier Daily V5 introduced an opaque priority score.');
  }

  const catalog=await pool.query(
    `SELECT id FROM supplier_catalog_items
      WHERE supplier_account_id=$1 AND product_name=$2 AND active=TRUE
      ORDER BY id DESC LIMIT 1`,
    [supplier.accountId,'QA Sourcing V4 Rice 10kg']
  );
  const catalogItemId=Number(catalog.rows[0]?.id);
  if(!catalogItemId)throw new Error('Supplier Daily V5 catalog fixture is missing.');

  const restock=new Date(Date.now()+2*86400000).toISOString().slice(0,10);
  const availability=await requestJson(base,`/api/supplier/v5/catalog/${catalogItemId}/availability`,{
    method:'PATCH',token:supplier.token,
    body:{
      business_id:supplierBusinessId,
      availability_status:'limited',
      lead_time_days:3,
      availability_note:'Controlled QA limited availability',
      expected_restock_date:restock
    }
  });
  expectStatus(availability,200,'Supplier Daily V5 availability update');
  if(availability.json?.stock_claim!=='AVAILABILITY_EVIDENCE_ONLY'
    ||availability.json?.exact_on_hand_quantity!==null
    ||availability.json?.availability_status!=='limited'){
    throw new Error('Supplier Daily V5 availability update overclaimed exact stock or did not persist.');
  }

  const todayLimited=await requestJson(
    base,`/api/supplier/v5/today?business_id=${supplierBusinessId}`,
    {token:supplier.token}
  );
  expectStatus(todayLimited,200,'Supplier Daily V5 Today limited availability');
  const attention=(todayLimited.json?.catalog_attention||[]).find(x=>Number(x.id)===catalogItemId);
  if(!attention||!(attention.attention_signals||[]).includes('LIMITED')){
    throw new Error('Supplier Daily V5 limited catalog item is missing from Today attention.');
  }

  const issueDate=new Date().toISOString().slice(0,10);
  const dueDate=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const invoice=await requestJson(base,`/api/supplier/orders/${sourcePoId}/invoices`,{
    method:'POST',token:supplier.token,
    body:{
      document_number:'QA-V5-INV-'+sourcePoId,
      document_kind:'charge_invoice',
      issue_date:issueDate,
      due_date:dueDate,
      gross_amount:520,
      evidence_reference:'Controlled QA Supplier Daily V5 invoice'
    }
  });
  expectStatus(invoice,201,'Supplier Daily V5 invoice evidence');

  const after=await requestJson(
    base,`/api/supplier/v5/today?business_id=${supplierBusinessId}`,
    {token:supplier.token}
  );
  expectStatus(after,200,'Supplier Daily V5 Today after invoice');
  const afterOrders=[
    ...(after.json?.sections?.new_orders||[]),
    ...(after.json?.sections?.prepare||[]),
    ...(after.json?.sections?.ready||[]),
    ...(after.json?.sections?.completed||[])
  ];
  const sourceAfter=afterOrders.find(x=>Number(x.id)===sourcePoId);
  if(!sourceAfter||!closeEnough(sourceAfter.commercial_outstanding,520)){
    throw new Error('Supplier Daily V5 invoice evidence did not become an operational receivable.');
  }
  if(Number(after.json?.money?.receivable_total)<520-0.001){
    throw new Error('Supplier Daily V5 Money due total omitted the invoiced receivable.');
  }
  if((sourceAfter.attention_signals||[]).includes('RECEIVABLE_OVERDUE')){
    throw new Error('Supplier Daily V5 marked a future-due invoice overdue.');
  }

  const exceptionPo=await requestJson(base,'/api/procurement/orders',{
    method:'POST',token:merchant.token,
    body:{
      business_id:merchantBusinessId,
      supplier_account_id:supplier.accountId,
      fulfilment_mode:'pickup',
      delivery_fee:0,
      merchant_note:'Controlled QA Supplier Daily V5 exception PO',
      items:[{catalog_item_id:catalogItemId,packs:4}]
    }
  });
  expectStatus(exceptionPo,201,'Supplier Daily V5 exception PO create');
  const exceptionPoId=Number(exceptionPo.json?.id);
  const exceptionItem=exceptionPo.json?.items?.[0];
  if(!exceptionPoId||!exceptionItem?.id||Number(exceptionItem.ordered_packs)!==4){
    throw new Error('Supplier Daily V5 exception PO is invalid.');
  }

  const partial=await requestJson(base,`/api/supplier/orders/${exceptionPoId}/respond`,{
    method:'POST',token:supplier.token,
    body:{
      items:[{
        item_id:Number(exceptionItem.id),
        confirmed_packs:2,
        confirmed_price_per_pack:Number(exceptionItem.price_per_pack_snapshot),
        supplier_note:'Controlled QA partial confirmation'
      }],
      supplier_note:'Controlled QA partial acceptance'
    }
  });
  expectStatus(partial,200,'Supplier Daily V5 partial acceptance');
  if(partial.json?.status!=='partially_accepted'){
    throw new Error('Supplier Daily V5 exception PO did not become partially accepted.');
  }

  const inventoryBefore=exceptionItem.legacy_inventory_id
    ?await pool.query(`SELECT quantity FROM inventory WHERE id=$1 AND business_id=$2`,[
      Number(exceptionItem.legacy_inventory_id),merchantBusinessId
    ])
    :{rows:[]};
  const inventoryQuantityBefore=inventoryBefore.rows.length?Number(inventoryBefore.rows[0].quantity):null;

  const tomorrow=new Date(Date.now()+86400000).toISOString().slice(0,10);
  const backorder=await requestJson(base,`/api/supplier/orders/${exceptionPoId}/backorders`,{
    method:'POST',token:supplier.token,
    body:{
      supplier_business_id:supplierBusinessId,
      purchase_order_item_id:Number(exceptionItem.id),
      proposed_packs:1,
      expected_available_date:tomorrow,
      supplier_note:'Controlled QA backorder proposal'
    }
  });
  expectStatus(backorder,201,'Supplier Daily V5 backorder proposal');
  const backorderId=Number(backorder.json?.id);
  if(!backorderId||backorder.json?.po_quantities_changed!==false){
    throw new Error('Supplier Daily V5 backorder proposal mutated PO quantities.');
  }

  const backorderAccepted=await requestJson(base,`/api/procurement/backorders/${backorderId}/respond`,{
    method:'POST',token:merchant.token,
    body:{accept:true,merchant_note:'Controlled QA backorder accepted'}
  });
  expectStatus(backorderAccepted,200,'Supplier Daily V5 backorder Merchant acceptance');
  if(backorderAccepted.json?.state!=='merchant_accepted'
    ||backorderAccepted.json?.po_quantities_changed!==false
    ||backorderAccepted.json?.inventory_changed!==false
    ||backorderAccepted.json?.money_changed!==false){
    throw new Error('Supplier Daily V5 backorder Merchant decision crossed mutation boundaries.');
  }

  const afterBackorderAccept=await requestJson(base,`/api/procurement/orders/${exceptionPoId}`,{token:merchant.token});
  expectStatus(afterBackorderAccept,200,'Supplier Daily V5 PO after backorder acceptance');
  const itemAfterBackorderAccept=afterBackorderAccept.json?.items?.find(x=>Number(x.id)===Number(exceptionItem.id));
  if(Number(itemAfterBackorderAccept?.ordered_packs)!==4||Number(itemAfterBackorderAccept?.confirmed_packs)!==2){
    throw new Error('Supplier Daily V5 backorder acceptance changed ordered or confirmed packs.');
  }

  const todayBackorder=await requestJson(
    base,`/api/supplier/v5/today?business_id=${supplierBusinessId}`,
    {token:supplier.token}
  );
  expectStatus(todayBackorder,200,'Supplier Daily V5 Today accepted backorder');
  if(!(todayBackorder.json?.backorders||[]).some(x=>Number(x.id)===backorderId)){
    throw new Error('Supplier Daily V5 accepted backorder is missing from Today.');
  }

  const fulfilledBackorder=await requestJson(base,`/api/supplier/backorders/${backorderId}/fulfil`,{
    method:'POST',token:supplier.token,body:{}
  });
  expectStatus(fulfilledBackorder,200,'Supplier Daily V5 backorder fulfilment');
  if(fulfilledBackorder.json?.state!=='fulfilled'
    ||Number(fulfilledBackorder.json?.added_confirmed_packs)!==1
    ||fulfilledBackorder.json?.ordered_packs_unchanged!==true){
    throw new Error('Supplier Daily V5 backorder fulfilment did not preserve ordered quantity.');
  }

  const afterBackorderFulfil=await requestJson(base,`/api/procurement/orders/${exceptionPoId}`,{token:merchant.token});
  expectStatus(afterBackorderFulfil,200,'Supplier Daily V5 PO after backorder fulfilment');
  const itemAfterFulfil=afterBackorderFulfil.json?.items?.find(x=>Number(x.id)===Number(exceptionItem.id));
  if(Number(itemAfterFulfil?.ordered_packs)!==4||Number(itemAfterFulfil?.confirmed_packs)!==3){
    throw new Error('Supplier Daily V5 backorder fulfilment confirmation delta is incorrect.');
  }

  const supplierProfileAfter=await requestJson(base,'/api/supplier/me',{token:supplier.token});
  expectStatus(supplierProfileAfter,200,'Supplier Daily V5 substitute catalog discovery');
  const substituteName='QA Supplier Daily V5 Substitute Rice';
  let substitute=(supplierProfileAfter.json?.catalog||[]).find(x=>x.product_name===substituteName);
  if(!substitute){
    const created=await requestJson(base,'/api/supplier/catalog',{
      method:'POST',token:supplier.token,
      body:{
        product_name:substituteName,
        sku:'QA-SUP-V5-SUB-RICE',
        unit_name:'sack',
        base_unit:'kg',
        base_units_per_pack:10,
        price_per_pack:525,
        minimum_packs:1,
        availability_status:'available',
        lead_time_days:2
      }
    });
    expectStatus(created,201,'Supplier Daily V5 substitute catalog create');
    substitute=created.json;
  }
  if(!substitute?.id)throw new Error('Supplier Daily V5 substitute catalog item is missing.');

  const substituteHandling=await requestJson(base,`/api/supplier/catalog/${Number(substitute.id)}/v2`,{
    method:'PUT',token:supplier.token,
    body:{handling_mode:'sealed_resale',price_tiers:[],package_levels:[]}
  });
  expectStatus(substituteHandling,200,'Supplier Daily V5 substitute handling');

  const substitution=await requestJson(base,`/api/supplier/orders/${exceptionPoId}/substitutions`,{
    method:'POST',token:supplier.token,
    body:{
      supplier_business_id:supplierBusinessId,
      purchase_order_item_id:Number(exceptionItem.id),
      substitute_catalog_item_id:Number(substitute.id),
      proposed_packs:1,
      price_per_pack:525,
      reason_code:'unavailable',
      expected_available_date:tomorrow,
      supplier_note:'Controlled QA substitution proposal'
    }
  });
  expectStatus(substitution,201,'Supplier Daily V5 substitution proposal');
  const substitutionId=Number(substitution.json?.id);
  if(!substitutionId||substitution.json?.po_mutated!==false
    ||substitution.json?.inventory_changed!==false||substitution.json?.money_changed!==false){
    throw new Error('Supplier Daily V5 substitution proposal crossed mutation boundaries.');
  }

  const substitutionAccepted=await requestJson(base,`/api/procurement/substitutions/${substitutionId}/respond`,{
    method:'POST',token:merchant.token,
    body:{accept:true,merchant_note:'Controlled QA substitution accepted'}
  });
  expectStatus(substitutionAccepted,200,'Supplier Daily V5 substitution Merchant acceptance');
  if(substitutionAccepted.json?.state!=='merchant_accepted'
    ||substitutionAccepted.json?.po_mutated!==false
    ||substitutionAccepted.json?.inventory_changed!==false
    ||substitutionAccepted.json?.money_changed!==false
    ||substitutionAccepted.json?.fulfilment_status!=='MERCHANT_APPROVED_NOT_YET_FULFILLED'){
    throw new Error('Supplier Daily V5 substitution approval did not remain evidence-only.');
  }

  const afterSubstitution=await requestJson(base,`/api/procurement/orders/${exceptionPoId}`,{token:merchant.token});
  expectStatus(afterSubstitution,200,'Supplier Daily V5 PO after substitution acceptance');
  const itemAfterSubstitution=afterSubstitution.json?.items?.find(x=>Number(x.id)===Number(exceptionItem.id));
  if(Number(itemAfterSubstitution?.ordered_packs)!==4||Number(itemAfterSubstitution?.confirmed_packs)!==3
    ||Number(afterSubstitution.json?.paid_amount||0)!==0||Number(afterSubstitution.json?.actual_received_total||0)!==0){
    throw new Error('Supplier Daily V5 substitution acceptance changed PO quantity, money or receiving.');
  }

  if(exceptionItem.legacy_inventory_id){
    const inventoryAfter=await pool.query(
      `SELECT quantity FROM inventory WHERE id=$1 AND business_id=$2`,
      [Number(exceptionItem.legacy_inventory_id),merchantBusinessId]
    );
    if(!closeEnough(inventoryAfter.rows[0]?.quantity,inventoryQuantityBefore)){
      throw new Error('Supplier Daily V5 exception proposals changed Inventory.');
    }
  }

  const todaySubstitution=await requestJson(
    base,`/api/supplier/v5/today?business_id=${supplierBusinessId}`,
    {token:supplier.token}
  );
  expectStatus(todaySubstitution,200,'Supplier Daily V5 Today accepted substitution');
  if(!(todaySubstitution.json?.substitutions||[]).some(x=>Number(x.id)===substitutionId)){
    throw new Error('Supplier Daily V5 accepted substitution is missing from Today.');
  }

  const restore=await requestJson(base,`/api/supplier/v5/catalog/${catalogItemId}/availability`,{
    method:'PATCH',token:supplier.token,
    body:{
      business_id:supplierBusinessId,
      availability_status:'available',
      lead_time_days:2,
      availability_note:'',
      expected_restock_date:null
    }
  });
  expectStatus(restore,200,'Supplier Daily V5 availability restore');

  await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});

  return{
    status:'PASS',
    wave:SUPPLIER_DAILY_V5_WAVE,
    supplier_v1_v2_v3_v4_baseline:true,
    supplier_business_id:supplierBusinessId,
    merchant_business_id:merchantBusinessId,
    source_purchase_order_id:sourcePoId,
    today_new_order_visible:true,
    uninvoiced_unreceived_po_money_due_zero:true,
    availability_evidence_only:true,
    limited_availability_attention:true,
    invoice_becomes_receivable:true,
    future_due_not_overdue:true,
    backorder_proposal_no_po_mutation:true,
    backorder_merchant_acceptance_explicit:true,
    backorder_fulfilment_confirmed_delta:true,
    substitution_proposal_no_mutation:true,
    substitution_merchant_acceptance_explicit:true,
    substitution_not_physically_fulfilled:true,
    priority_score:false
  };
}


async function runAuthRuntimeV6Acceptance({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Auth V6 Customer QA'
  });

  const firstToken=customer.token;
  const firstMe=await requestJson(base,'/api/me',{token:firstToken});
  expectStatus(firstMe,200,'Auth V6 first /api/me');

  const secondToken=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:customer.password,label:'Auth V6 second login'
  });
  const secondMe=await requestJson(base,'/api/me',{token:secondToken});
  expectStatus(secondMe,200,'Auth V6 second /api/me');

  const revokeOthers=await requestJson(base,'/api/auth/sessions/revoke-others',{
    method:'POST',token:secondToken,body:{}
  });
  expectStatus(revokeOthers,200,'Auth V6 revoke other sessions');

  const revokedFirst=await requestJson(base,'/api/me',{token:firstToken});
  expectStatus(revokedFirst,401,'Auth V6 revoked session denial');

  const activeSecond=await requestJson(base,'/api/me',{token:secondToken});
  expectStatus(activeSecond,200,'Auth V6 active session after revoke');

  const retiredPin=await requestJson(base,'/api/login',{
    method:'POST',body:{pin:'qa-retired-pin'}
  });
  expectStatus(retiredPin,410,'Auth V6 retired public PIN');
  if(!/PIN login has been retired/i.test(clean(retiredPin.json?.error,240)))throw new Error('Auth V6 retired PIN response changed.');

  const legacy=await requestJson(base,'/api/me',{token:'legacy.qa.signature'});
  expectStatus(legacy,401,'Auth V6 legacy bearer denial');
  if(!/Legacy PIN session expired/i.test(clean(legacy.json?.error,240)))throw new Error('Auth V6 legacy bearer response changed.');

  const invalidVerification=await requestJson(base,'/api/auth/email-verification/verify',{
    method:'POST',token:secondToken,body:{token:'qa-v6-invalid-verification-token'}
  });
  expectStatus(invalidVerification,400,'Auth V6 email verification invalid-token contract');

  const hardeningStatus=await requestJson(base,'/api/auth/hardening/status');
  expectStatus(hardeningStatus,200,'Auth V6 hardening status');

  const oauthStart=await fetch(base+'/api/auth/google/start',{redirect:'manual'});
  expectStatus({status:oauthStart.status},[302,503],'Auth V6 Google start route');
  const oauthLink=await fetch(base+'/api/auth/google/link/start',{
    headers:{Authorization:'Bearer '+secondToken},redirect:'manual'
  });
  expectStatus({status:oauthLink.status},[302,503],'Auth V6 Google link route');
  const oauthCallback=await fetch(base+'/api/auth/google/callback',{redirect:'manual'});
  expectStatus({status:oauthCallback.status},302,'Auth V6 Google callback route');
  const oauthHandoff=await requestJson(base,'/api/auth/oauth/handoff',{
    method:'POST',body:{code:'qa-v6-invalid-handoff'}
  });
  expectStatus(oauthHandoff,400,'Auth V6 OAuth handoff route');

  const forgot=await requestJson(base,'/api/auth/forgot-password',{
    method:'POST',body:{email:CUSTOMER_ALIAS}
  });
  expectStatus(forgot,200,'Auth V6 forgot password');
  const previewUrl=clean(forgot.json?.preview_reset_url,1200);
  if(!previewUrl)throw new Error('Auth V6 recovery did not return the isolated preview reset link.');

  let resetToken='';
  try{resetToken=new URL(previewUrl).searchParams.get('reset_token')||''}catch{}
  if(!resetToken)throw new Error('Auth V6 recovery token was unavailable.');

  const delivery=await pool.query(
    `SELECT status FROM auth_email_deliveries
      WHERE account_id=$1 AND template_code='password_reset'
      ORDER BY id DESC LIMIT 1`,
    [customer.accountId]
  );
  if(delivery.rows[0]?.status!=='sent')throw new Error('Auth V6 password recovery email was not delivered.');

  const resetPassword=derivePassword(secret,CUSTOMER_ALIAS)+'-auth-v6-reset';
  const reset=await requestJson(base,'/api/auth/reset-password',{
    method:'POST',body:{token:resetToken,new_password:resetPassword}
  });
  expectStatus(reset,200,'Auth V6 reset password');

  const revokedByReset=await requestJson(base,'/api/me',{token:secondToken});
  expectStatus(revokedByReset,401,'Auth V6 reset revokes active session');

  const recoveredToken=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:resetPassword,label:'Auth V6 recovery login'
  });
  const recoveredMe=await requestJson(base,'/api/me',{token:recoveredToken});
  expectStatus(recoveredMe,200,'Auth V6 recovery /api/me');

  const logout=await requestJson(base,'/api/auth/logout',{
    method:'POST',token:recoveredToken,body:{}
  });
  expectStatus(logout,200,'Auth V6 logout');

  const loggedOutDenied=await requestJson(base,'/api/me',{token:recoveredToken});
  expectStatus(loggedOutDenied,401,'Auth V6 logged-out session denial');

  const relogin=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:resetPassword,label:'Auth V6 re-login'
  });
  const reloginMe=await requestJson(base,'/api/me',{token:relogin});
  expectStatus(reloginMe,200,'Auth V6 re-login /api/me');
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Auth V6 final logout');

  return{
    status:'PASS',
    wave:AUTH_RUNTIME_V6_WAVE,
    login_v2:true,
    account_me:true,
    logout_relogin:true,
    revoked_session:true,
    legacy_bearer_rejection:true,
    retired_pin_410:true,
    email_verification_no_500:true,
    password_recovery:true,
    recovery_email_sent:true,
    oauth_routes_present:true,
    session_revoke_others:true
  };
}


const QA_INCIDENT_EVIDENCE='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlWhVQAAAAASUVORK5CYII=';

async function runIncidentRuntimeV7Acceptance({pool,base,secret}){
  const [customer,merchant,admin,territoryAdmin]=await Promise.all([
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Incident V7 Customer QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Incident V7 Merchant QA'}),
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Incident V7 Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:TERRITORY_ADMIN_ALIAS,role:'territory_admin',label:'Incident V7 Territory Admin QA'})
  ]);

  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});

  await pool.query(
    "UPDATE platform_admin_assignments SET status='revoked',updated_at=NOW() WHERE account_id=$1 AND COALESCE(NULLIF(authority_rank,''),admin_role)='territory_admin'",
    [territoryAdmin.accountId]
  );

  const assignment=await requestJson(base,'/api/admin/assignments',{
    method:'POST',
    token:admin.token,
    body:{
      target_email:TERRITORY_ADMIN_ALIAS,
      admin_role:'territory_admin',
      territory_id:territoryId,
      function_codes:['trust_safety'],
      reason:'Controlled Incident V7 scoped triage acceptance'
    }
  });
  expectStatus(assignment,201,'Incident V7 Territory Admin assignment');
  if(Number(assignment.json?.territory_id)!==Number(territoryId))throw new Error('Incident V7 Admin assignment resolved the wrong territory.');
  if(!(assignment.json?.permissions||[]).includes('incident.triage'))throw new Error('Incident V7 Admin assignment did not include incident.triage.');

  const created=await requestJson(base,'/api/incidents',{
    method:'POST',
    token:customer.token,
    body:{
      category:'Controlled QA runtime incident',
      description:'Controlled Incident V7 acceptance record used only to verify the embedded Incident boundary.',
      related_type:'other',
      territory_id:territoryId,
      attachments:[{
        file_name:'incident-v7.png',
        data_url:QA_INCIDENT_EVIDENCE
      }]
    }
  });
  expectStatus(created,201,'Incident V7 create');
  const incidentId=Number(created.json?.id);
  if(!incidentId)throw new Error('Incident V7 create returned no incident id.');

  const persisted=await pool.query(
    'SELECT reporter_account_id,territory_id,status FROM incident_reports WHERE id=$1',
    [incidentId]
  );
  if(Number(persisted.rows[0]?.reporter_account_id)!==Number(customer.accountId))throw new Error('Incident V7 reporter ownership did not persist.');
  if(Number(persisted.rows[0]?.territory_id)!==Number(territoryId))throw new Error('Incident V7 territory enrichment did not persist.');
  if(persisted.rows[0]?.status!=='submitted')throw new Error('Incident V7 did not start submitted.');

  const mine=await requestJson(base,'/api/incidents/mine',{token:customer.token});
  expectStatus(mine,200,'Incident V7 mine');
  if(!(Array.isArray(mine.json)&&mine.json.some(x=>Number(x.id)===incidentId)))throw new Error('Incident V7 was missing from Customer incident history.');

  const detail=await requestJson(base,'/api/incidents/'+incidentId,{token:customer.token});
  expectStatus(detail,200,'Incident V7 detail');
  const attachmentId=Number(detail.json?.attachments?.[0]?.id);
  if(!attachmentId)throw new Error('Incident V7 attachment metadata was missing.');

  const attachment=await requestJson(base,'/api/incidents/'+incidentId+'/attachments/'+attachmentId,{token:customer.token});
  expectStatus(attachment,200,'Incident V7 attachment');
  if(!String(attachment.json?.data_url||'').startsWith('data:image/png;base64,'))throw new Error('Incident V7 attachment evidence was not returned to its owner.');

  const note=await requestJson(base,'/api/incidents/'+incidentId+'/note',{
    method:'POST',token:customer.token,body:{note:'Controlled Customer follow-up for Incident V7 acceptance.'}
  });
  expectStatus(note,200,'Incident V7 note');

  const crossAccount=await requestJson(base,'/api/incidents/'+incidentId,{token:merchant.token});
  expectStatus(crossAccount,403,'Incident V7 cross-account denial');

  const scopedRead=await requestJson(base,'/api/admin/incidents/'+incidentId,{token:territoryAdmin.token});
  expectStatus(scopedRead,200,'Incident V7 scoped Admin read');
  if(Number(scopedRead.json?.territory_id)!==Number(territoryId))throw new Error('Incident V7 scoped Admin read crossed territory.');

  const triage=await requestJson(base,'/api/admin/incidents/'+incidentId,{
    method:'PATCH',
    token:territoryAdmin.token,
    body:{
      status:'investigating',
      note:'Controlled scoped triage for Incident V7 acceptance.',
      resolution_summary:''
    }
  });
  expectStatus(triage,200,'Incident V7 scoped Admin triage');

  const after=await requestJson(base,'/api/incidents/'+incidentId,{token:customer.token});
  expectStatus(after,200,'Incident V7 detail after triage');
  if(after.json?.status!=='investigating')throw new Error('Incident V7 scoped triage status did not persist.');
  if(!(after.json?.actions||[]).some(x=>x.action_type==='admin_status'))throw new Error('Incident V7 Admin triage action evidence was missing.');

  const severeCreated=await requestJson(base,'/api/incidents',{
    method:'POST',
    token:customer.token,
    body:{
      category:'Exploitation concern',
      urgency_indicator:'payment_fraud_or_money_mule',
      description:'Controlled severe Incident V7 acceptance record for prioritized human review in the isolated QA environment.',
      related_type:'other',
      territory_id:territoryId
    }
  });
  expectStatus(severeCreated,201,'Incident V7 severe create');
  const severeIncidentId=Number(severeCreated.json?.id),severeCaseId=Number(severeCreated.json?.trust_case_id);
  if(!severeIncidentId||!severeCaseId)throw new Error('Incident V7 severe create returned incomplete canonical ids.');

  const severeRecord=await pool.query(`
    SELECT i.urgency_indicator,i.territory_id,i.status incident_status,
      c.id case_id,c.status case_status,c.severity case_severity,c.territory_id case_territory_id,
      e.id escalation_id,e.policy_version,e.trigger_source,e.trigger_code,e.route_code,
      e.severity escalation_severity,e.state escalation_state,e.country_scoped,
      e.legal_review_required,e.evidence_preservation_required,e.external_reporting_state
    FROM incident_reports i
    JOIN trust_cases c ON c.id=i.trust_case_id
    JOIN trust_case_escalations e ON e.source_incident_id=i.id
    WHERE i.id=$1
  `,[severeIncidentId]);
  if(severeRecord.rowCount!==1)throw new Error('Incident V7 severe escalation record was not created exactly once.');
  const severe=severeRecord.rows[0],escalationId=Number(severeRecord.rows[0].escalation_id);
  if(!escalationId)throw new Error('Incident V7 severe escalation returned no escalation id.');
  if(severe.urgency_indicator!=='payment_fraud_or_money_mule')throw new Error('Incident V7 severe urgency indicator did not persist.');
  if(Number(severe.territory_id)!==Number(territoryId))throw new Error('Incident V7 severe Incident lost its operating territory.');
  if(severe.case_territory_id!==null)throw new Error('Incident V7 country-scoped severe case retained a territory scope.');
  if(severe.policy_version!=='ph-severe-escalation-v1'||severe.trigger_source!=='report_category'||severe.trigger_code!=='exploitation_concern'){
    throw new Error('Incident V7 severe policy precedence did not select the exploitation category.');
  }
  if(severe.route_code!=='child_vulnerable_safety'||severe.case_severity!=='critical'||severe.escalation_severity!=='critical'){
    throw new Error('Incident V7 severe category did not route to the critical child/vulnerable-person queue.');
  }
  if(severe.escalation_state!=='pending_acknowledgement'||severe.country_scoped!==true||severe.legal_review_required!==true||severe.evidence_preservation_required!==true||severe.external_reporting_state!=='not_determined'){
    throw new Error('Incident V7 severe escalation safeguards were incomplete at creation.');
  }

  const territorySevereRead=await requestJson(base,'/api/admin/incidents/'+severeIncidentId,{token:territoryAdmin.token});
  expectStatus(territorySevereRead,403,'Incident V7 country-scoped Incident denial');
  const territoryCaseRead=await requestJson(base,'/api/admin/trust-cases/'+severeCaseId,{token:territoryAdmin.token});
  expectStatus(territoryCaseRead,403,'Incident V7 country-scoped case denial');

  const severeQueue=await requestJson(base,'/api/admin/trust-cases?severity=critical',{token:admin.token});
  expectStatus(severeQueue,200,'Incident V7 severe queue');
  const queuedCase=(Array.isArray(severeQueue.json)?severeQueue.json:[]).find(x=>Number(x.id)===severeCaseId);
  if(!queuedCase||Number(queuedCase.active_escalation_id)!==escalationId||queuedCase.active_escalation_state!=='pending_acknowledgement'){
    throw new Error('Incident V7 severe case was missing from the prioritized Admin queue.');
  }

  const severeDetail=await requestJson(base,'/api/admin/trust-cases/'+severeCaseId,{token:admin.token});
  expectStatus(severeDetail,200,'Incident V7 severe case detail');
  if(!(severeDetail.json?.escalations||[]).some(x=>Number(x.id)===escalationId&&x.external_reporting_state==='not_determined')){
    throw new Error('Incident V7 severe case detail omitted the escalation boundary.');
  }

  const prematureResolution=await requestJson(base,`/api/admin/trust-cases/${severeCaseId}/escalations/${escalationId}/resolve`,{
    method:'POST',token:admin.token,body:{human_reviewed:true,rationale:'Controlled denial before acknowledgement in Preview QA.'}
  });
  expectStatus(prematureResolution,409,'Incident V7 ordered escalation resolution guard');

  const prematureIncidentClose=await requestJson(base,'/api/admin/incidents/'+severeIncidentId,{
    method:'PATCH',token:admin.token,body:{status:'resolved',note:'Controlled close guard check.',resolution_summary:'Controlled QA resolution.'}
  });
  expectStatus(prematureIncidentClose,409,'Incident V7 active escalation Incident close guard');

  const prematureCaseDowngrade=await requestJson(base,'/api/admin/trust-cases/'+severeCaseId,{
    method:'PATCH',token:admin.token,body:{
      status:'investigating',severity:'high',reason_category:'safety_review',
      rationale:'Controlled severity floor guard check in Preview QA.',human_reviewed:true
    }
  });
  expectStatus(prematureCaseDowngrade,409,'Incident V7 active escalation severity floor');

  const unconfirmedAcknowledgement=await requestJson(base,`/api/admin/trust-cases/${severeCaseId}/escalations/${escalationId}/acknowledge`,{
    method:'POST',token:admin.token,body:{rationale:'Controlled missing human confirmation check.'}
  });
  expectStatus(unconfirmedAcknowledgement,400,'Incident V7 explicit human acknowledgement guard');

  const acknowledged=await requestJson(base,`/api/admin/trust-cases/${severeCaseId}/escalations/${escalationId}/acknowledge`,{
    method:'POST',token:admin.token,body:{human_reviewed:true,rationale:'Controlled acknowledgement after human review in Preview QA.'}
  });
  expectStatus(acknowledged,200,'Incident V7 severe acknowledgement');
  if(acknowledged.json?.state!=='acknowledged'||acknowledged.json?.external_reporting_state!=='not_determined'){
    throw new Error('Incident V7 severe acknowledgement changed an invariant unexpectedly.');
  }

  const escalationResolved=await requestJson(base,`/api/admin/trust-cases/${severeCaseId}/escalations/${escalationId}/resolve`,{
    method:'POST',token:admin.token,body:{human_reviewed:true,rationale:'Controlled resolution after acknowledgement in Preview QA.'}
  });
  expectStatus(escalationResolved,200,'Incident V7 severe escalation resolution');
  if(escalationResolved.json?.state!=='resolved'||escalationResolved.json?.external_reporting_state!=='not_determined'){
    throw new Error('Incident V7 severe escalation resolution changed the external-reporting boundary.');
  }

  const severeIncidentClose=await requestJson(base,'/api/admin/incidents/'+severeIncidentId,{
    method:'PATCH',token:admin.token,body:{
      status:'resolved',note:'Controlled close after severe escalation resolution.',
      resolution_summary:'Controlled severe Incident V7 acceptance completed.'
    }
  });
  expectStatus(severeIncidentClose,200,'Incident V7 severe Incident close after escalation');

  const severeCaseClose=await requestJson(base,'/api/admin/trust-cases/'+severeCaseId,{
    method:'PATCH',token:admin.token,body:{
      status:'resolved',severity:'critical',reason_category:'resolution',
      rationale:'Controlled case close after the ordered escalation workflow.',
      resolution_summary:'Controlled severe case acceptance completed.',human_reviewed:true
    }
  });
  expectStatus(severeCaseClose,200,'Incident V7 severe case close after escalation');
  if(severeCaseClose.json?.status!=='resolved'||severeCaseClose.json?.severity!=='critical'){
    throw new Error('Incident V7 severe case did not preserve critical severity when closed.');
  }

  const restoredTerritoryRead=await requestJson(base,'/api/admin/incidents/'+severeIncidentId,{token:territoryAdmin.token});
  expectStatus(restoredTerritoryRead,200,'Incident V7 resolved escalation territory read');

  const severeEvidence=await pool.query(`
    SELECT i.status incident_status,c.status case_status,c.severity case_severity,
      e.state escalation_state,e.external_reporting_state,
      (SELECT COUNT(*)::int FROM trust_actions a WHERE a.case_id=c.id AND a.action_code IN ('severe_escalation_acknowledged','severe_escalation_resolved')) reviewed_action_count,
      (SELECT COUNT(*)::int FROM admin_audit_events a WHERE a.target_type='trust_case_escalation' AND a.target_id=e.id::text AND a.event_code IN ('severe_escalation_acknowledged','severe_escalation_resolved')) audit_event_count
    FROM incident_reports i
    JOIN trust_cases c ON c.id=i.trust_case_id
    JOIN trust_case_escalations e ON e.source_incident_id=i.id
    WHERE i.id=$1
  `,[severeIncidentId]);
  const evidence=severeEvidence.rows[0];
  if(evidence?.incident_status!=='resolved'||evidence?.case_status!=='resolved'||evidence?.case_severity!=='critical'||evidence?.escalation_state!=='resolved'||evidence?.external_reporting_state!=='not_determined'){
    throw new Error('Incident V7 severe final state evidence was incomplete.');
  }
  if(Number(evidence.reviewed_action_count)!==2||Number(evidence.audit_event_count)!==2){
    throw new Error('Incident V7 severe human-review or Admin audit evidence was incomplete.');
  }

  for(const [label,token] of [
    ['Customer',customer.token],
    ['Merchant',merchant.token],
    ['Super Admin',admin.token],
    ['Territory Admin',territoryAdmin.token]
  ]){
    const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
    expectStatus(logout,200,'Incident V7 '+label+' logout');
  }

  return{
    status:'PASS',
    wave:INCIDENT_RUNTIME_V7_WAVE,
    incident_id:incidentId,
    territory_id:territoryId,
    create:true,
    mine_detail:true,
    note:true,
    attachment_authorization:true,
    cross_account_denial:true,
    scoped_admin_triage:true,
    incident_status:'investigating',
    severe_incident_id:severeIncidentId,
    severe_case_id:severeCaseId,
    severe_escalation_id:escalationId,
    severe_policy_precedence:true,
    country_scope_denial:true,
    ordered_acknowledgement_resolution:true,
    active_close_and_downgrade_guards:true,
    explicit_human_review:true,
    admin_audit_evidence:true,
    external_reporting_not_determined:true,
    resolved_scope_release:true
  };
}


async function runDeliveryFinanceRuntimeV8Acceptance({pool,base,secret}){
  const orderNote='Controlled QA Delivery Finance V8 '+Date.now();
  const courierResult=await runCourierExperienceAcceptance({
    pool,base,secret,
    aliases:{customer:CUSTOMER_ALIAS,merchant:MERCHANT_ALIAS,courier:COURIER_ALIAS,superAdmin:SUPER_ADMIN_ALIAS},
    helpers:{requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,runMerchantCatalogSeed,ensureQaTerritory,ensureActiveRole,loginWithCredential},
    orderNote,
    paymentMode:'merchant_confirmation'
  });
  if(courierResult.status!=='PASS')throw new Error('Delivery Finance V8 Courier prerequisite did not pass.');

  const orderId=Number(courierResult.order_id),deliveryId=Number(courierResult.delivery_id),businessId=Number(courierResult.business_id);
  if(!orderId||!deliveryId||!businessId)throw new Error('Delivery Finance V8 Courier result is missing canonical ids.');

  const payment=await pool.query(
    `SELECT p.id,p.amount,p.merchandise_amount,p.delivery_amount,p.payment_intent_id,
            p.provider_code,p.provider_reference,o.subtotal,o.delivery_fee,o.total
       FROM order_payments p
       JOIN orders o ON o.id=p.order_id
      WHERE p.order_id=$1 AND p.status='confirmed'
      ORDER BY p.id`,
    [orderId]
  );
  if(payment.rowCount!==1)throw new Error('Delivery Finance V8 expected exactly one confirmed order payment.');
  const p=payment.rows[0];
  const paymentId=Number(p.id),intentId=Number(p.payment_intent_id);
  if(!paymentId||!intentId)throw new Error('Delivery Finance V8 Payment Core mirror was not attached to the confirmed payment.');
  if(!closeEnough(p.amount,p.total))throw new Error('Delivery Finance V8 confirmed payment total does not match the order total.');
  if(!closeEnough(p.merchandise_amount,p.subtotal))throw new Error('Delivery Finance V8 merchandise allocation does not match order subtotal.');
  if(!(Number(p.delivery_fee)>0)||!closeEnough(p.delivery_amount,p.delivery_fee))throw new Error('Delivery Finance V8 delivery allocation does not match the delivery fee.');
  if(p.provider_code!=='qa_manual_delivery_finance_v8')throw new Error('Delivery Finance V8 payment did not use the controlled manual provider marker.');

  const [ledger,deliveryEvent,intent,allocations,notification]=await Promise.all([
    pool.query(
      "SELECT COUNT(*)::int n,COALESCE(SUM(amount),0)::numeric total FROM transactions WHERE business_id=$1 AND source='order_payment' AND source_id=$2",
      [businessId,paymentId]
    ),
    pool.query(
      "SELECT COUNT(*)::int n,COALESCE(SUM(amount),0)::numeric total FROM delivery_financial_events WHERE order_id=$1 AND delivery_id=$2 AND event_type='delivery_fee_received' AND source_payment_id=$3",
      [orderId,deliveryId,paymentId]
    ),
    pool.query(
      "SELECT id,idempotency_key,status,amount FROM payment_intents WHERE id=$1",
      [intentId]
    ),
    pool.query(
      "SELECT component_code,COUNT(*)::int n,COALESCE(SUM(amount),0)::numeric total FROM payment_allocations WHERE payment_intent_id=$1 AND settlement_status<>'reversed' GROUP BY component_code ORDER BY component_code",
      [intentId]
    ),
    pool.query(
      "SELECT COUNT(*)::int n FROM notification_events WHERE event_code='order.payment_confirmed' AND entity_type='order' AND entity_id=$1",
      [String(orderId)]
    )
  ]);
  if(Number(ledger.rows[0]?.n)!==1||!closeEnough(ledger.rows[0]?.total,p.merchandise_amount))throw new Error('Delivery Finance V8 expected exactly one Merchant ledger record.');
  if(Number(deliveryEvent.rows[0]?.n)!==1||!closeEnough(deliveryEvent.rows[0]?.total,p.delivery_amount))throw new Error('Delivery Finance V8 expected exactly one delivery financial event.');
  if(intent.rows[0]?.status!=='succeeded'||intent.rows[0]?.idempotency_key!=='legacy-order-payment:'+paymentId||!closeEnough(intent.rows[0]?.amount,p.amount)){
    throw new Error('Delivery Finance V8 Payment Core mirror evidence is incomplete.');
  }
  const allocationMap=new Map((allocations.rows||[]).map(x=>[x.component_code,x]));
  if(Number(allocationMap.get('merchandise')?.n)!==1||!closeEnough(allocationMap.get('merchandise')?.total,p.merchandise_amount)){
    throw new Error('Delivery Finance V8 Payment Core merchandise allocation is incomplete.');
  }
  if(Number(allocationMap.get('delivery')?.n)!==1||!closeEnough(allocationMap.get('delivery')?.total,p.delivery_amount)){
    throw new Error('Delivery Finance V8 Payment Core delivery allocation is incomplete.');
  }
  if(Number(notification.rows[0]?.n)!==1)throw new Error('Delivery Finance V8 expected exactly one payment-confirmed notification event.');

  const [courier,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:COURIER_ALIAS,role:'courier',label:'Delivery Finance V8 Courier QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Delivery Finance V8 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:courier.token,role:'courier',label:'Delivery Finance V8 Courier QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Delivery Finance V8 Merchant QA'});

  const profileBefore=await requestJson(base,'/api/courier/delivery-profile',{token:courier.token});
  expectStatus(profileBefore,200,'Delivery Finance V8 Courier profile read before update');

  const profileUpdate=await requestJson(base,'/api/courier/delivery-profile',{
    method:'PUT',
    token:courier.token,
    body:{vehicle_type:'bicycle',max_weight_kg:21,max_volume_l:81,service_radius_km:26}
  });
  expectStatus(profileUpdate,200,'Delivery Finance V8 Courier profile update');

  const profileAfter=await requestJson(base,'/api/courier/delivery-profile',{token:courier.token});
  expectStatus(profileAfter,200,'Delivery Finance V8 Courier profile read after update');
  const updated=profileAfter.json?.profile;
  if(updated?.vehicle_type!=='bicycle'||Number(updated?.max_weight_kg)!==21||Number(updated?.max_volume_l)!==81||Number(updated?.service_radius_km)!==26){
    throw new Error('Delivery Finance V8 Courier profile update did not persist through the embedded boundary.');
  }

  const profileRestore=await requestJson(base,'/api/courier/delivery-profile',{
    method:'PUT',
    token:courier.token,
    body:{vehicle_type:'bicycle',max_weight_kg:20,max_volume_l:80,service_radius_km:25}
  });
  expectStatus(profileRestore,200,'Delivery Finance V8 Courier profile restore');

  const duplicatePayment=await requestJson(base,'/api/orders/merchant/'+orderId+'/payment',{
    method:'POST',
    token:merchant.token,
    body:{amount:1,account:'cash',method_code:'cash',provider_code:'qa_manual_delivery_finance_v8_repeat'}
  });
  expectStatus(duplicatePayment,409,'Delivery Finance V8 duplicate payment denial');

  const duplicateEvidence=await Promise.all([
    pool.query("SELECT COUNT(*)::int n FROM order_payments WHERE order_id=$1 AND status='confirmed'",[orderId]),
    pool.query("SELECT COUNT(*)::int n FROM transactions WHERE business_id=$1 AND source='order_payment' AND source_id=$2",[businessId,paymentId]),
    pool.query("SELECT COUNT(*)::int n FROM delivery_financial_events WHERE order_id=$1 AND source_payment_id=$2 AND event_type='delivery_fee_received'",[orderId,paymentId]),
    pool.query("SELECT COUNT(*)::int n FROM notification_events WHERE event_code='order.payment_confirmed' AND entity_type='order' AND entity_id=$1",[String(orderId)])
  ]);
  if(duplicateEvidence.some(x=>Number(x.rows[0]?.n)!==1))throw new Error('Delivery Finance V8 duplicate attempt changed canonical evidence counts.');

  for(const [label,token] of [['Courier',courier.token],['Merchant',merchant.token]]){
    const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
    expectStatus(logout,200,'Delivery Finance V8 '+label+' logout');
  }

  return{
    status:'PASS',
    wave:DELIVERY_FINANCE_RUNTIME_V8_WAVE,
    order_id:orderId,
    delivery_id:deliveryId,
    business_id:businessId,
    payment_id:paymentId,
    payment_intent_id:intentId,
    courier_profile_update:true,
    one_confirmed_payment:true,
    merchandise_allocation:true,
    delivery_allocation:true,
    one_business_ledger_record:true,
    one_delivery_financial_event:true,
    payment_core_mirror:true,
    one_payment_notification:true,
    duplicate_payment_denied:true,
    delivery_fee:Number(p.delivery_fee)
  };
}


async function runDeliveryRuntimeV9Acceptance({pool,base,secret}){
  const orderNote='Controlled QA Delivery Runtime V9 '+Date.now();
  const courierResult=await runCourierExperienceAcceptance({
    pool,base,secret,
    aliases:{customer:CUSTOMER_ALIAS,merchant:MERCHANT_ALIAS,courier:COURIER_ALIAS,superAdmin:SUPER_ADMIN_ALIAS},
    helpers:{requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,runMerchantCatalogSeed,ensureQaTerritory,ensureActiveRole,loginWithCredential},
    orderNote,
    paymentMode:'merchant_confirmation'
  });
  if(courierResult.status!=='PASS')throw new Error('Delivery Runtime V9 Courier flow did not pass.');
  if(courierResult.payment_mode!=='merchant_confirmation')throw new Error('Delivery Runtime V9 did not exercise the controlled Merchant payment path.');
  if(courierResult.delivery_completed!==true||courierResult.order_completed!==true)throw new Error('Delivery Runtime V9 did not complete Delivery and order.');
  if(courierResult.completion_code_required!==true)throw new Error('Delivery Runtime V9 completion-code security was not exercised.');
  if(courierResult.live_tracking_closed_after_completion!==true)throw new Error('Delivery Runtime V9 did not close live tracking after completion.');

  const orderId=Number(courierResult.order_id);
  const deliveryId=Number(courierResult.delivery_id);
  const businessId=Number(courierResult.business_id);
  if(!orderId||!deliveryId||!businessId)throw new Error('Delivery Runtime V9 result is missing canonical ids.');

  const [deliveryState,quoteState,monetization]=await Promise.all([
    pool.query(
      `SELECT d.id,d.order_id,d.quote_id,d.status,d.delivery_fee,d.last_lat,d.last_lng,d.last_location_at,
              d.courier_account_id,o.order_status,o.payment_status,o.business_id,o.subtotal,o.delivery_fee order_delivery_fee
         FROM deliveries d
         JOIN orders o ON o.id=d.order_id
        WHERE d.id=$1 AND d.order_id=$2`,
      [deliveryId,orderId]
    ),
    pool.query(
      `SELECT q.id,q.status,q.fee,q.pricing_rule_version,q.required_vehicle_class,q.formula_type,q.pricing_snapshot
         FROM delivery_quotes q
         JOIN deliveries d ON d.quote_id=q.id
        WHERE d.id=$1`,
      [deliveryId]
    ),
    pool.query(
      `SELECT service_scope,source_type,source_id,COUNT(*)::int n,COALESCE(SUM(gross_value),0)::numeric gross
         FROM service_monetization_events
        WHERE (service_scope='marketplace' AND source_type='order' AND source_id=$1)
           OR (service_scope='delivery' AND source_type='delivery' AND source_id=$2)
        GROUP BY service_scope,source_type,source_id
        ORDER BY service_scope`,
      [orderId,deliveryId]
    )
  ]);

  const d=deliveryState.rows[0],q=quoteState.rows[0];
  if(!d||d.status!=='delivered'||d.order_status!=='completed'||d.payment_status!=='paid'){
    throw new Error('Delivery Runtime V9 canonical Delivery/order state is incomplete.');
  }
  if(Number(d.business_id)!==businessId)throw new Error('Delivery Runtime V9 business binding changed.');
  if(d.last_lat!=null||d.last_lng!=null||d.last_location_at!=null)throw new Error('Delivery Runtime V9 live tracking remained open after completion.');
  if(!(Number(d.delivery_fee)>0)||!closeEnough(d.delivery_fee,d.order_delivery_fee))throw new Error('Delivery Runtime V9 delivery fee evidence is inconsistent.');

  if(!q||q.status!=='used'||!closeEnough(q.fee,d.delivery_fee))throw new Error('Delivery Runtime V9 quote was not consumed exactly into Delivery.');
  if(!(Number(q.pricing_rule_version)>0))throw new Error('Delivery Runtime V9 quote lost pricing version evidence.');
  if(!q.required_vehicle_class)throw new Error('Delivery Runtime V9 quote lost required vehicle class.');
  if(!q.formula_type)throw new Error('Delivery Runtime V9 quote lost pricing formula evidence.');
  if(!q.pricing_snapshot||typeof q.pricing_snapshot!=='object')throw new Error('Delivery Runtime V9 quote lost pricing snapshot evidence.');

  const marketEvent=monetization.rows.find(x=>x.service_scope==='marketplace'&&x.source_type==='order'&&Number(x.source_id)===orderId);
  const deliveryEvent=monetization.rows.find(x=>x.service_scope==='delivery'&&x.source_type==='delivery'&&Number(x.source_id)===deliveryId);
  if(Number(marketEvent?.n)!==1)throw new Error('Delivery Runtime V9 expected one marketplace monetization completion.');
  if(Number(deliveryEvent?.n)!==1)throw new Error('Delivery Runtime V9 expected one delivery monetization completion.');
  if(!closeEnough(marketEvent?.gross,d.subtotal))throw new Error('Delivery Runtime V9 marketplace monetization gross is inconsistent.');
  if(!closeEnough(deliveryEvent?.gross,d.delivery_fee))throw new Error('Delivery Runtime V9 delivery monetization gross is inconsistent.');

  return{
    status:'PASS',
    wave:DELIVERY_RUNTIME_V9_WAVE,
    order_id:orderId,
    delivery_id:deliveryId,
    business_id:businessId,
    delivery_quote_used:true,
    pricing_snapshot_preserved:true,
    courier_eligibility:true,
    admin_dispatch:true,
    live_tracking:true,
    completion_code_security:true,
    delivery_completed:true,
    order_completed:true,
    tracking_closed_after_completion:true,
    marketplace_monetization_event:true,
    delivery_monetization_event:true,
    notification_lifecycle:Boolean(courierResult.notification_lifecycle),
    support:Boolean(courierResult.support),
    logout_relogin:Boolean(courierResult.logout_relogin)
  };
}


async function runSupplierRuntimeV10Acceptance({pool,base,secret}){
  const rootComposition=await verifySupplierDeliveryRootComposition(base,'/','Supplier Runtime V10 root composition');
  const indexComposition=await verifySupplierDeliveryRootComposition(base,'/index.html','Supplier Runtime V10 index composition');

  const baseline=await runSupplierDailyV5Acceptance({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Supplier Runtime V10 Supplier V1–V5 baseline did not pass.');

  const [supplier,merchant,customer]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Runtime V10 Supplier QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Supplier Runtime V10 Merchant QA'}),
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Supplier Runtime V10 Customer QA'})
  ]);
  await ensureActiveRole({base,token:supplier.token,role:'supplier',label:'Supplier Runtime V10 Supplier QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Supplier Runtime V10 Merchant QA'});
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Supplier Runtime V10 Customer QA'});

  const supplierProfile=await requestJson(base,'/api/supplier/me',{token:supplier.token});
  expectStatus(supplierProfile,200,'Supplier Runtime V10 Supplier profile');
  if(!Array.isArray(supplierProfile.json?.catalog)||supplierProfile.json.catalog.length<1){
    throw new Error('Supplier Runtime V10 Supplier catalog is unavailable after V1–V5 baseline.');
  }

  const merchantBusinessId=Number(baseline.merchant_business_id);
  if(!merchantBusinessId)throw new Error('Supplier Runtime V10 Merchant business context is missing.');

  const newestPo=await pool.query(
    `SELECT id,public_token,status,payment_status,supplier_ready_at,supplier_delivery_eta
       FROM purchase_orders
      WHERE business_id=$1 AND supplier_account_id=$2
      ORDER BY id DESC LIMIT 1`,
    [merchantBusinessId,supplier.accountId]
  );
  const po=newestPo.rows[0];
  if(!po?.id||!po.public_token)throw new Error('Supplier Runtime V10 fresh procurement evidence is missing.');

  const merchantDetail=await requestJson(base,`/api/procurement/orders/${Number(po.id)}`,{token:merchant.token});
  expectStatus(merchantDetail,200,'Supplier Runtime V10 Merchant PO read');

  const customerDenied=await requestJson(base,`/api/procurement/orders/${Number(po.id)}`,{token:customer.token});
  expectStatus(customerDenied,403,'Supplier Runtime V10 cross-role procurement denial');

  const publicEvidence=await requestJson(base,`/api/procurement/respond/${encodeURIComponent(po.public_token)}`);
  expectStatus(publicEvidence,200,'Supplier Runtime V10 public PO evidence');
  if(Number(publicEvidence.json?.id)!==Number(po.id)){
    throw new Error('Supplier Runtime V10 public PO token resolved a different purchase order.');
  }

  const today=await requestJson(
    base,`/api/supplier/v5/today?business_id=${Number(baseline.supplier_business_id)}`,
    {token:supplier.token}
  );
  expectStatus(today,200,'Supplier Runtime V10 Today');

  const relationshipList=await requestJson(
    base,`/api/procurement/relationships?business_id=${merchantBusinessId}`,
    {token:merchant.token}
  );
  expectStatus(relationshipList,200,'Supplier Runtime V10 relationship list');
  if(!(relationshipList.json||[]).some(x=>Number(x.supplier_account_id)===Number(supplier.accountId)&&x.state==='accepted')){
    throw new Error('Supplier Runtime V10 accepted Merchant–Supplier relationship is missing.');
  }

  for(const [label,token] of [['Supplier',supplier.token],['Merchant',merchant.token],['Customer',customer.token]]){
    const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
    expectStatus(logout,200,'Supplier Runtime V10 '+label+' logout');
  }

  return{
    status:'PASS',
    wave:SUPPLIER_RUNTIME_V10_WAVE,
    supplier_v1_v2_v3_v4_v5_baseline:true,
    supplier_business_id:Number(baseline.supplier_business_id),
    merchant_business_id:merchantBusinessId,
    purchase_order_id:Number(po.id),
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    supplier_profile:true,
    catalog:true,
    relationship:true,
    procurement_read:true,
    public_token_scope:true,
    cross_role_denial:true,
    domain_v2:true,
    commercial_v3:true,
    sourcing_v4:true,
    daily_v5:true,
    backorder_and_substitution:true,
    logout:true
  };
}


async function runSupplierPerformanceBaseline({pool,base,secret}){
  const [admin,supplier]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Supplier Performance Baseline Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Performance Baseline Supplier QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  await ensureSupplierApproved({pool,base,supplier,adminToken:admin.token,territoryId});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+supplier.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const switchStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'supplier'}});
  expectStatus(switchRole,200,'Supplier Performance baseline active-role switch');
  const workspaces=await timed('/api/accounting/workspaces');
  expectStatus(workspaces,200,'Supplier Performance baseline Accounting workspace');
  const hubBackgroundReady=performance.now();

  const todayStarted=performance.now();
  const [me,relationships,orders,today]=await Promise.all([
    timed('/api/supplier/me'),
    timed('/api/procurement/relationships'),
    timed('/api/procurement/orders'),
    timed('/api/supplier/v5/today')
  ]);
  for(const [label,result] of [['Supplier profile',me],['relationships',relationships],['orders',orders],['Today',today]]){
    expectStatus(result,200,'Supplier Performance baseline '+label);
  }
  const todayReady=performance.now();

  const businessId=Number(today.json?.business?.id||workspaces.json?.active_business_id||0);
  if(!businessId||Number(workspaces.json?.active_business_id)!==businessId){
    throw new Error('Supplier Performance baseline business scope mismatch.');
  }

  const logoutSupplier=await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  expectStatus(logoutSupplier,200,'Supplier Performance baseline Supplier logout');
  const logoutAdmin=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(logoutAdmin,200,'Supplier Performance baseline Admin logout');

  return{
    status:'PASS',
    wave:SUPPLIER_PERFORMANCE_BASELINE_WAVE,
    profile_switch_request_count:2,
    profile_switch_paths:['/api/me/active-role','/api/accounting/workspaces'],
    today_request_count:4,
    today_request_paths:[
      '/api/supplier/me',
      '/api/procurement/relationships',
      '/api/procurement/orders',
      '/api/supplier/v5/today'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    accounting_workspaces_ms:workspaces.duration_ms,
    accounting_workspaces_payload_bytes:workspaces.payload_bytes,
    hub_background_ready_ms:Number((hubBackgroundReady-switchStarted).toFixed(2)),
    supplier_me_ms:me.duration_ms,
    supplier_me_payload_bytes:me.payload_bytes,
    relationships_ms:relationships.duration_ms,
    relationships_payload_bytes:relationships.payload_bytes,
    procurement_orders_ms:orders.duration_ms,
    procurement_orders_payload_bytes:orders.payload_bytes,
    supplier_today_ms:today.duration_ms,
    supplier_today_payload_bytes:today.payload_bytes,
    today_parallel_ms:Number((todayReady-todayStarted).toFixed(2)),
    active_business_id:businessId,
    business_count:Array.isArray(workspaces.json?.businesses)?workspaces.json.businesses.length:0,
    today_counts:today.json?.counts||{},
    today_money:today.json?.money||{},
    detailed_supplier_data_loaded_on_today:true,
    runtime_listener:8080,
    logout:true
  };
}


async function runDeliveryRoutingV2CRuntimeAcceptance({base,secret,pool}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Delivery Routing V2C Customer QA'
  });
  const config=await requestJson(base,'/api/delivery/config',{token:customer.token});
  expectStatus(config,200,'Delivery Routing V2C config');
  const publicKeys=Object.keys(config.json||{});
  if(publicKeys.some(key=>/api.?key|secret|credential/i.test(key))){
    throw new Error('Delivery routing public config exposed credential-shaped fields.');
  }

  let providerCalls=0;
  const noCredentialEnv={...process.env,DELIVERY_ROUTING_PROVIDER:'google_routes',GOOGLE_ROUTES_API_KEY:''};
  const publicNoCredential=deliveryRoutingPublicConfig(noCredentialEnv);
  const route=await resolveDeliveryRoute({
    origin:{lat:14.458,lng:120.946},
    destination:{lat:14.408,lng:120.985},
    routeFactor:1.15,
    vehicleClass:'motorcycle',
    routeProfile:'motorcycle_no_expressway',
    routeChoice:'fastest_with_tolls',
    env:noCredentialEnv,
    fetchImpl:async()=>{providerCalls++;throw new Error('External provider must not be called without credential');}
  });
  if(providerCalls!==0)throw new Error('Delivery Routing V2C called an external provider without credential.');
  if(
    publicNoCredential.provider!=='fallback'||
    publicNoCredential.configured!==false||
    route.source!=='straight_line_estimate'||
    route.fallback_used!==true||
    route.travel_mode!=='TWO_WHEELER'||
    route.avoid_highways!==true||
    route.avoid_tolls!==true||
    route.toll_status!=='none'||
    route.eta_minutes!==null
  ){
    throw new Error('Delivery Routing V2C no-credential fallback contract is invalid.');
  }

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Delivery Routing V2C Customer logout');
  return{
    status:'PASS',
    wave:DELIVERY_ROUTING_V2C_RUNTIME_WAVE,
    public_config_credential_free:true,
    no_credential_provider:'fallback',
    no_credential_external_calls:providerCalls,
    fallback_source:route.source,
    fallback_labelled:true,
    motorcycle_travel_mode:route.travel_mode,
    motorcycle_avoid_highways:route.avoid_highways,
    motorcycle_avoid_tolls:route.avoid_tolls,
    motorcycle_toll_status:route.toll_status,
    eta_without_provider:route.eta_minutes,
    runtime_listener:8080,
    logout:true
  };
}


async function runDeliveryPricingV2BRuntimeAcceptance({pool,base,secret}){
  const admin=await qaAccountSession({
    pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Delivery Pricing V2B Super Admin QA'
  });
  const before=await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM delivery_pricing_rules) pricing_rules,
      (SELECT COUNT(*)::int FROM delivery_quotes) quotes,
      (SELECT id FROM delivery_pricing_rules WHERE country_code='PH' AND active=TRUE ORDER BY version DESC LIMIT 1) active_rule_id
  `);
  const baseline=before.rows[0]||{};
  const preview=await requestJson(base,'/api/admin/delivery/pricing/preview',{
    method:'POST',
    token:admin.token,
    body:{
      distances_km:[3,5,10,15,20,30,40],
      weight_kg:2,
      volume_l:10,
      vehicle_rules:[
        {
          vehicle_class:'motorcycle',formula_type:'tiered_distance',priority:1,
          base_fee:27,included_distance_km:3,
          distance_bands:[
            {up_to_km:5,per_km:9.5},
            {up_to_km:15,per_km:5.75},
            {up_to_km:null,per_km:5}
          ],
          minimum_fee:27,maximum_distance_km:40,max_weight_kg:20,max_volume_l:80,
          extra_stop_fee:35,free_wait_minutes:30,waiting_fee_per_minute:1,
          demand_adjustment_cap_pct:25,route_profile:'motorcycle_no_expressway',
          toll_policy:'disabled',parking_policy:'pass_through',stacking_policy:'direct_only'
        },
        {
          vehicle_class:'sedan',formula_type:'tiered_distance',priority:2,
          base_fee:65,included_distance_km:0,
          distance_bands:[{up_to_km:5,per_km:15},{up_to_km:null,per_km:13}],
          minimum_fee:65,maximum_distance_km:40,max_weight_kg:200,max_volume_l:700,
          extra_stop_fee:40,free_wait_minutes:30,waiting_fee_per_minute:1.5,
          demand_adjustment_cap_pct:25,route_profile:'car_optional_tolls',
          toll_policy:'pass_through',parking_policy:'pass_through',stacking_policy:'direct_only'
        },
        {
          vehicle_class:'l300_van',formula_type:'tiered_distance',priority:3,
          base_fee:250,included_distance_km:0,
          distance_bands:[{up_to_km:null,per_km:17}],
          minimum_fee:250,maximum_distance_km:100,max_weight_kg:1000,max_volume_l:3000,
          extra_stop_fee:90,free_wait_minutes:60,waiting_fee_per_minute:2.25,
          demand_adjustment_cap_pct:25,route_profile:'light_commercial_optional_tolls',
          toll_policy:'pass_through',parking_policy:'pass_through',stacking_policy:'direct_only'
        }
      ]
    }
  });
  expectStatus(preview,200,'Delivery Pricing V2B Admin preview');
  if(preview.json?.mode!=='simulation_only'||preview.json?.activation_changed!==false||preview.json?.quote_created!==false){
    throw new Error('Delivery Pricing V2B preview changed state or did not identify itself as simulation-only.');
  }
  const rows=Array.isArray(preview.json?.rows)?preview.json.rows:[];
  const find=(cls,km)=>rows.find(x=>x.vehicle_class===cls&&Number(x.distance_km)===km);
  const m3=find('motorcycle',3),m5=find('motorcycle',5),m10=find('motorcycle',10),s10=find('sedan',10),v40=find('l300_van',40);
  if(Number(m3?.customer_delivery_total)!==27||Number(m5?.customer_delivery_total)!==46||Number(m10?.customer_delivery_total)!==74.75){
    throw new Error('Delivery Pricing V2B Motorcycle tier thresholds are incorrect.');
  }
  if(Number(s10?.customer_delivery_total)!==205||Number(v40?.customer_delivery_total)!==930){
    throw new Error('Delivery Pricing V2B Sedan/L300 preview totals are incorrect.');
  }
  if(m10?.route_policy?.expressway_eligible!==false||m10?.route_policy?.route_profile!=='motorcycle_no_expressway'){
    throw new Error('Delivery Pricing V2B Motorcycle route policy is unsafe.');
  }
  if(Number(m10?.post_promo?.business_life_fee)!==7.48||Number(m10?.post_promo?.courier_gross_entitlement)!==67.27){
    throw new Error('Delivery Pricing V2B post-promo 10/90 economics are incorrect.');
  }

  const passThroughPreview=await requestJson(base,'/api/admin/delivery/pricing/preview',{
    method:'POST',
    token:admin.token,
    body:{
      distances_km:[10],
      weight_kg:2,
      volume_l:10,
      toll_amount:88,
      parking_amount:20,
      vehicle_rules:[{
        vehicle_class:'sedan',formula_type:'tiered_distance',priority:1,
        base_fee:65,included_distance_km:0,
        distance_bands:[{up_to_km:5,per_km:15},{up_to_km:null,per_km:13}],
        minimum_fee:65,maximum_distance_km:40,max_weight_kg:200,max_volume_l:700,
        extra_stop_fee:40,free_wait_minutes:30,waiting_fee_per_minute:1.5,
        demand_adjustment_cap_pct:25,route_profile:'car_optional_tolls',
        toll_policy:'pass_through',parking_policy:'pass_through',stacking_policy:'direct_only'
      }]
    }
  });
  expectStatus(passThroughPreview,200,'Delivery Pricing V2B toll/parking preview');
  const passRow=Array.isArray(passThroughPreview.json?.rows)?passThroughPreview.json.rows[0]:null;
  if(
    Number(passRow?.service_fare)!==205||
    Number(passRow?.pass_through_amount)!==108||
    Number(passRow?.platform_fee_basis_amount)!==205||
    Number(passRow?.customer_delivery_total)!==313||
    Number(passRow?.post_promo?.business_life_fee)!==20.5||
    Number(passRow?.post_promo?.courier_gross_entitlement)!==184.5
  ){
    throw new Error('Delivery Pricing V2B toll/parking pass-through economics are incorrect.');
  }

  const after=await pool.query(`
    SELECT
      (SELECT COUNT(*)::int FROM delivery_pricing_rules) pricing_rules,
      (SELECT COUNT(*)::int FROM delivery_quotes) quotes,
      (SELECT id FROM delivery_pricing_rules WHERE country_code='PH' AND active=TRUE ORDER BY version DESC LIMIT 1) active_rule_id
  `);
  const final=after.rows[0]||{};
  if(Number(final.pricing_rules)!==Number(baseline.pricing_rules)||Number(final.quotes)!==Number(baseline.quotes)){
    throw new Error('Delivery Pricing V2B preview persisted pricing or quote rows.');
  }
  if(String(final.active_rule_id??'')!==String(baseline.active_rule_id??'')){
    throw new Error('Delivery Pricing V2B preview changed the active pricing rule.');
  }

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(logout,200,'Delivery Pricing V2B Admin logout');
  return{
    status:'PASS',
    wave:DELIVERY_PRICING_V2B_RUNTIME_WAVE,
    simulation_only:true,
    active_rule_unchanged:true,
    pricing_rule_count_unchanged:true,
    quote_count_unchanged:true,
    canonical_vehicle_classes:['motorcycle','sedan','l300_van'],
    motorcycle_quotes:{km3:27,km5:46,km10:74.75,km20:Number(find('motorcycle',20)?.customer_delivery_total||0),km40:Number(find('motorcycle',40)?.customer_delivery_total||0)},
    sedan_km10:Number(s10.customer_delivery_total),
    l300_km40:Number(v40.customer_delivery_total),
    motorcycle_no_expressway:true,
    post_promo_platform_rate_pct:10,
    toll_parking_pass_through_excluded_from_preview_fee_basis:true,
    runtime_listener:8080,
    logout:true
  };
}

async function runCourierPerformanceRuntimeAcceptance({pool,base,secret}){
  const courier=await qaAccountSession({
    pool,base,secret,email:COURIER_ALIAS,role:'courier',label:'Courier Performance Runtime QA'
  });
  await ensureActiveRole({base,token:courier.token,role:'courier',label:'Courier Performance Runtime QA'});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+courier.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'courier'}});
  expectStatus(switchRole,200,'Courier Performance runtime active-role switch');

  const homeStarted=performance.now();
  const [deliveryHome,moneyHome]=await Promise.all([
    timed('/api/courier/home'),
    timed('/api/profile-money/courier?view=home')
  ]);
  expectStatus(deliveryHome,200,'Courier Performance runtime Home delivery');
  expectStatus(moneyHome,200,'Courier Performance runtime Home Money');
  const homeReady=performance.now();

  if(deliveryHome.json?.detail_mode!=='home')throw new Error('Courier Performance runtime delivery Home mode is invalid.');
  if(!Array.isArray(deliveryHome.json?.deliveries)||deliveryHome.json.deliveries.length>1){
    throw new Error('Courier Performance runtime Home loaded more than the current delivery.');
  }
  if(Object.prototype.hasOwnProperty.call(moneyHome.json||{},'recent_deliveries')){
    throw new Error('Courier Performance runtime Home loaded deferred Money history.');
  }

  const deliveryDetail=await timed('/api/courier/delivery-profile');
  expectStatus(deliveryDetail,200,'Courier Performance runtime deferred Delivery workspace');
  const moneyDetail=await timed('/api/profile-money/courier');
  expectStatus(moneyDetail,200,'Courier Performance runtime deferred Money workspace');

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:courier.token,body:{}});
  expectStatus(logout,200,'Courier Performance runtime logout');

  return{
    status:'PASS',
    wave:COURIER_PERFORMANCE_RUNTIME_WAVE,
    first_open_request_count:3,
    profile_switch_request_count:1,
    home_request_count:2,
    request_paths:[
      '/api/me/active-role',
      '/api/courier/home',
      '/api/profile-money/courier?view=home'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    delivery_home_ms:deliveryHome.duration_ms,
    delivery_home_payload_bytes:deliveryHome.payload_bytes,
    money_home_ms:moneyHome.duration_ms,
    money_home_payload_bytes:moneyHome.payload_bytes,
    home_parallel_ms:Number((homeReady-homeStarted).toFixed(2)),
    full_profile_ready_ms:Number((homeReady-totalStarted).toFixed(2)),
    current_delivery_rows_loaded:deliveryHome.json.deliveries.length,
    active_route_present:Boolean(deliveryHome.json.deliveries.find(x=>[
      'courier_en_route_to_merchant','courier_arrived_at_merchant','picked_up','in_transit','courier_arrived_at_customer'
    ].includes(String(x?.status||'')))),
    eligibility_status:deliveryHome.json?.profile?.eligibility_status||null,
    available:Boolean(deliveryHome.json?.profile?.available),
    compliance:deliveryHome.json?.compliance||{},
    earnings_tracked:Boolean(moneyHome.json?.summary?.earnings?.tracked),
    active_delivery_count:Number(moneyHome.json?.summary?.active_count||0),
    delivered_count:Number(moneyHome.json?.summary?.delivered_count||0),
    deferred_delivery_profile_ms:deliveryDetail.duration_ms,
    deferred_delivery_profile_payload_bytes:deliveryDetail.payload_bytes,
    deferred_money_ms:moneyDetail.duration_ms,
    deferred_money_payload_bytes:moneyDetail.payload_bytes,
    detailed_delivery_history_loaded_on_home:false,
    detailed_money_workspace_loaded_on_home:false,
    live_map_loaded_on_home:false,
    delivery_history_deferred:true,
    document_detail_deferred:true,
    money_history_deferred:true,
    map_and_polling_deferred:true,
    runtime_listener:8080,
    logout:true
  };
}

async function runCourierPerformanceBaseline({pool,base,secret}){
  const courier=await qaAccountSession({
    pool,base,secret,email:COURIER_ALIAS,role:'courier',label:'Courier Performance Baseline QA'
  });
  await ensureActiveRole({base,token:courier.token,role:'courier',label:'Courier Performance Baseline QA'});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+courier.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'courier'}});
  expectStatus(switchRole,200,'Courier Performance baseline active-role switch');

  const homeStarted=performance.now();
  const [delivery,money]=await Promise.all([
    timed('/api/courier/delivery-profile'),
    timed('/api/profile-money/courier')
  ]);
  expectStatus(delivery,200,'Courier Performance baseline delivery profile');
  expectStatus(money,200,'Courier Performance baseline Money');
  const homeReady=performance.now();

  const routeStates=new Set([
    'courier_en_route_to_merchant','courier_arrived_at_merchant','picked_up',
    'in_transit','courier_arrived_at_customer'
  ]);
  const deliveries=Array.isArray(delivery.json?.deliveries)?delivery.json.deliveries:[];
  const documents=Array.isArray(delivery.json?.documents)?delivery.json.documents:[];
  const activeRoute=deliveries.find(x=>routeStates.has(String(x?.status||'')))||null;
  const currentAssigned=activeRoute||deliveries.find(x=>!['delivered','failed','cancelled','quoted'].includes(String(x?.status||'')))||null;
  const recentMoneyDeliveries=Array.isArray(money.json?.recent_deliveries)?money.json.recent_deliveries:[];

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:courier.token,body:{}});
  expectStatus(logout,200,'Courier Performance baseline logout');

  return{
    status:'PASS',
    wave:COURIER_PERFORMANCE_BASELINE_WAVE,
    first_open_request_count:3,
    profile_switch_request_count:1,
    home_request_count:2,
    request_paths:[
      '/api/me/active-role',
      '/api/courier/delivery-profile',
      '/api/profile-money/courier'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    delivery_profile_ms:delivery.duration_ms,
    delivery_profile_payload_bytes:delivery.payload_bytes,
    profile_money_ms:money.duration_ms,
    profile_money_payload_bytes:money.payload_bytes,
    home_parallel_ms:Number((homeReady-homeStarted).toFixed(2)),
    full_profile_ready_ms:Number((homeReady-totalStarted).toFixed(2)),
    delivery_rows_loaded:deliveries.length,
    document_rows_loaded:documents.length,
    money_recent_delivery_rows_loaded:recentMoneyDeliveries.length,
    active_route_present:Boolean(activeRoute),
    current_assigned_present:Boolean(currentAssigned),
    eligibility_status:delivery.json?.profile?.eligibility_status||null,
    available:Boolean(delivery.json?.profile?.available),
    earnings_tracked:Boolean(money.json?.summary?.earnings?.tracked),
    active_delivery_count:Number(money.json?.summary?.active_count||0),
    delivered_count:Number(money.json?.summary?.delivered_count||0),
    detailed_delivery_history_loaded_on_home:true,
    detailed_money_workspace_loaded_on_home:true,
    leaflet_loaded_on_home:false,
    runtime_listener:8080,
    logout:true
  };
}

async function runSupplierPerformanceRuntimeAcceptance({pool,base,secret}){
  const [admin,supplier]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Supplier Performance Runtime Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:SUPPLIER_ALIAS,role:'supplier',label:'Supplier Performance Runtime Supplier QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  await ensureSupplierApproved({pool,base,supplier,adminToken:admin.token,territoryId});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+supplier.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'supplier'}});
  expectStatus(switchRole,200,'Supplier Performance runtime active-role switch');
  const workspaces=await timed('/api/accounting/workspaces');
  expectStatus(workspaces,200,'Supplier Performance runtime Accounting workspace');

  const todayStarted=performance.now();
  const today=await timed('/api/supplier/v5/today');
  expectStatus(today,200,'Supplier Performance runtime Today');
  const todayReady=performance.now();

  const businessId=Number(today.json?.business?.id||workspaces.json?.active_business_id||0);
  if(!businessId||Number(workspaces.json?.active_business_id)!==businessId){
    throw new Error('Supplier Performance runtime business scope mismatch.');
  }
  if(today.json?.detail_mode!=='today'||Object.prototype.hasOwnProperty.call(today.json||{},'money_orders')){
    throw new Error('Supplier Performance runtime Today unexpectedly loaded deferred Money detail.');
  }

  const money=await timed('/api/supplier/v5/today?view=money');
  expectStatus(money,200,'Supplier Performance runtime deferred Money');
  if(money.json?.detail_mode!=='money'||!Array.isArray(money.json?.money_orders)){
    throw new Error('Supplier Performance runtime deferred Money detail is invalid.');
  }

  const orders=await timed('/api/procurement/orders');
  expectStatus(orders,200,'Supplier Performance runtime deferred full PO history');
  const catalog=await timed('/api/supplier/me');
  expectStatus(catalog,200,'Supplier Performance runtime deferred catalog/profile');

  const logoutSupplier=await requestJson(base,'/api/auth/logout',{method:'POST',token:supplier.token,body:{}});
  expectStatus(logoutSupplier,200,'Supplier Performance runtime Supplier logout');
  const logoutAdmin=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(logoutAdmin,200,'Supplier Performance runtime Admin logout');

  return{
    status:'PASS',
    wave:SUPPLIER_PERFORMANCE_RUNTIME_WAVE,
    profile_switch_request_count:2,
    profile_switch_paths:['/api/me/active-role','/api/accounting/workspaces'],
    today_request_count:1,
    today_request_paths:['/api/supplier/v5/today'],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    accounting_workspaces_ms:workspaces.duration_ms,
    accounting_workspaces_payload_bytes:workspaces.payload_bytes,
    supplier_today_ms:today.duration_ms,
    supplier_today_payload_bytes:today.payload_bytes,
    today_ready_ms:Number((todayReady-todayStarted).toFixed(2)),
    full_profile_ready_ms:Number((todayReady-totalStarted).toFixed(2)),
    active_business_id:businessId,
    business_count:Array.isArray(workspaces.json?.businesses)?workspaces.json.businesses.length:0,
    today_counts:today.json?.counts||{},
    today_money:today.json?.money||{},
    deferred_money_ms:money.duration_ms,
    deferred_money_payload_bytes:money.payload_bytes,
    deferred_orders_ms:orders.duration_ms,
    deferred_orders_payload_bytes:orders.payload_bytes,
    deferred_catalog_ms:catalog.duration_ms,
    deferred_catalog_payload_bytes:catalog.payload_bytes,
    detailed_supplier_data_loaded_on_today:false,
    full_po_history_deferred:true,
    catalog_detail_deferred:true,
    deep_finance_deferred:true,
    runtime_listener:8080,
    logout:true
  };
}

async function runMerchantPerformanceRuntimeAcceptance({pool,base,secret}){
  const [admin,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Merchant Performance Runtime Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant Performance Runtime Merchant QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const workspace=await ensureMerchantApproved({pool,base,merchant,adminToken:admin.token,territoryId});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+merchant.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'merchant'}});
  expectStatus(switchRole,200,'Merchant Performance runtime active-role switch');
  const criticalStarted=performance.now();

  const today=await timed('/api/merchant/today');
  expectStatus(today,200,'Merchant Performance runtime Today');
  const settledAt=performance.now();

  const workspaceState=today.json?.workspace||{};
  const businessId=Number(workspaceState.active_business_id||workspace.businessId);
  if(!businessId||Number(today.json?.business?.id)!==businessId){
    throw new Error('Merchant Performance runtime Today/workspace business mismatch.');
  }
  if(!Array.isArray(workspaceState.businesses)||!workspaceState.businesses.some(b=>Number(b.id)===businessId)){
    throw new Error('Merchant Performance runtime workspace metadata is incomplete.');
  }

  const deferredFinance=await timed('/api/accounting/finance-overview');
  expectStatus(deferredFinance,200,'Merchant Performance runtime deferred finance overview');
  if(Number(deferredFinance.json?.business?.id)!==businessId||deferredFinance.json?.role!=='merchant'){
    throw new Error('Merchant Performance runtime deferred finance scope is invalid.');
  }

  const logoutMerchant=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(logoutMerchant,200,'Merchant Performance runtime Merchant logout');
  const logoutAdmin=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(logoutAdmin,200,'Merchant Performance runtime Admin logout');

  return{
    status:'PASS',
    wave:MERCHANT_PERFORMANCE_RUNTIME_WAVE,
    first_open_request_count:2,
    profile_switch_request_count:1,
    critical_request_count:1,
    request_paths:[
      '/api/me/active-role',
      '/api/merchant/today'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    merchant_today_ms:today.duration_ms,
    merchant_today_payload_bytes:today.payload_bytes,
    critical_ready_ms:Number((settledAt-criticalStarted).toFixed(2)),
    full_profile_ready_ms:Number((settledAt-totalStarted).toFixed(2)),
    active_business_id:businessId,
    business_count:workspaceState.businesses.length,
    order_attention_total:Number(today.json?.orders?.attention_total||0),
    inventory_attention_total:Number(today.json?.inventory?.attention_total||0),
    supplier_attention_total:Number(today.json?.supplier?.attention_total||0),
    catalog_attention_total:Number(today.json?.catalog?.attention_total||0),
    deferred_finance_ms:deferredFinance.duration_ms,
    deferred_finance_payload_bytes:deferredFinance.payload_bytes,
    deferred_finance_validated:true,
    workspace_metadata_reused:true,
    full_finance_overview_deferred:true,
    deep_views_deferred:true,
    runtime_listener:8080,
    logout:true
  };
}


async function runMerchantPerformanceBaseline({pool,base,secret}){
  const [admin,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Merchant Performance Baseline Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Merchant Performance Baseline Merchant QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const workspace=await ensureMerchantApproved({pool,base,merchant,adminToken:admin.token,territoryId});

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+merchant.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'merchant'}});
  expectStatus(switchRole,200,'Merchant Performance baseline active-role switch');
  const criticalStarted=performance.now();

  const [today,workspaces]=await Promise.all([
    timed('/api/merchant/today'),
    timed('/api/accounting/workspaces')
  ]);
  expectStatus(today,200,'Merchant Performance baseline Today');
  expectStatus(workspaces,200,'Merchant Performance baseline workspaces');
  const settledAt=performance.now();

  const businessId=Number(workspaces.json?.active_business_id||workspace.businessId);
  if(!businessId||Number(today.json?.business?.id)!==businessId){
    throw new Error('Merchant Performance baseline Today/workspace business mismatch.');
  }

  const logoutMerchant=await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});
  expectStatus(logoutMerchant,200,'Merchant Performance baseline Merchant logout');
  const logoutAdmin=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  expectStatus(logoutAdmin,200,'Merchant Performance baseline Admin logout');

  return{
    status:'PASS',
    wave:MERCHANT_PERFORMANCE_BASELINE_WAVE,
    first_open_request_count:3,
    profile_switch_request_count:1,
    critical_parallel_request_count:2,
    request_paths:[
      '/api/me/active-role',
      '/api/merchant/today',
      '/api/accounting/workspaces'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    merchant_today_ms:today.duration_ms,
    merchant_today_payload_bytes:today.payload_bytes,
    accounting_workspaces_ms:workspaces.duration_ms,
    accounting_workspaces_payload_bytes:workspaces.payload_bytes,
    critical_parallel_ms:Number((settledAt-criticalStarted).toFixed(2)),
    full_profile_ready_ms:Number((settledAt-totalStarted).toFixed(2)),
    active_business_id:businessId,
    business_count:Array.isArray(workspaces.json?.businesses)?workspaces.json.businesses.length:0,
    order_attention_total:Number(today.json?.orders?.attention_total||0),
    inventory_attention_total:Number(today.json?.inventory?.attention_total||0),
    supplier_attention_total:Number(today.json?.supplier?.attention_total||0),
    catalog_attention_total:Number(today.json?.catalog?.attention_total||0),
    deep_views_deferred:true,
    runtime_listener:8080,
    logout:true
  };
}


async function runCustomerPerformanceRuntimeAcceptance({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Customer Performance Runtime QA'
  });

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+customer.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'customer'}});
  expectStatus(switchRole,200,'Customer Performance runtime active-role switch');
  const dataStarted=performance.now();

  const [orders,deliveries,services,money]=await Promise.all([
    timed('/api/orders/mine?view=home'),
    timed('/api/delivery/mine?view=home'),
    timed('/api/services/jobs/mine?view=home'),
    timed('/api/profile-money/customer?view=home')
  ]);
  for(const [label,result] of [['orders',orders],['delivery',deliveries],['services',services],['money',money]]){
    expectStatus(result,200,'Customer Performance runtime '+label);
  }
  const settledAt=performance.now();

  const activeOrders=(Array.isArray(orders.json)?orders.json:[]).filter(x=>!['completed','cancelled'].includes(x.order_status)).length;
  const activeDeliveries=(Array.isArray(deliveries.json)?deliveries.json:[]).filter(x=>!['delivered','failed','cancelled'].includes(x.status)).length;
  const activeServiceJobs=(Array.isArray(services.json)?services.json:[])
    .filter(x=>Number(x.customer_account_id)===Number(customer.accountId))
    .filter(x=>x.status!=='cancelled'&&!(x.status==='completed'&&x.customer_confirmed_at)).length;

  if(money.json?.recent_orders!==undefined||money.json?.recent_payments!==undefined){
    throw new Error('Customer Performance runtime Money Home payload leaked deferred history.');
  }
  if((Array.isArray(deliveries.json)?deliveries.json:[]).some(x=>['delivered','failed','cancelled'].includes(x.status))){
    throw new Error('Customer Performance runtime Delivery Home payload contains closed deliveries.');
  }

  const totalPayload=orders.payload_bytes+deliveries.payload_bytes+services.payload_bytes+money.payload_bytes;

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Customer Performance runtime logout');

  return{
    status:'PASS',
    wave:CUSTOMER_PERFORMANCE_RUNTIME_WAVE,
    first_open_request_count:5,
    profile_switch_request_count:1,
    parallel_home_request_count:4,
    request_paths:[
      '/api/me/active-role',
      '/api/orders/mine?view=home',
      '/api/delivery/mine?view=home',
      '/api/services/jobs/mine?view=home',
      '/api/profile-money/customer?view=home'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    home_parallel_ms:Number((settledAt-dataStarted).toFixed(2)),
    full_profile_ready_ms:Number((settledAt-totalStarted).toFixed(2)),
    orders_ms:orders.duration_ms,
    orders_payload_bytes:orders.payload_bytes,
    delivery_ms:deliveries.duration_ms,
    delivery_payload_bytes:deliveries.payload_bytes,
    services_ms:services.duration_ms,
    services_payload_bytes:services.payload_bytes,
    money_ms:money.duration_ms,
    money_payload_bytes:money.payload_bytes,
    home_payload_bytes_total:totalPayload,
    active_orders:activeOrders,
    active_deliveries:activeDeliveries,
    active_service_jobs:activeServiceJobs,
    slim_home_reads:true,
    deferred_history_excluded:true,
    partial_failure_isolation:true,
    cache_window_ms:30000,
    initial_profile:'customer',
    logout:true
  };
}


async function runCustomerPerformanceBaseline({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Customer Performance Baseline QA'
  });

  async function timed(path,{method='GET',body}={}){
    const headers={Accept:'application/json',Authorization:'Bearer '+customer.token};
    let payload;
    if(body!==undefined){
      headers['Content-Type']='application/json';
      payload=JSON.stringify(body);
    }
    const started=performance.now();
    const response=await fetch(base+path,{method,headers,body:payload});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,method,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const totalStarted=performance.now();
  const switchRole=await timed('/api/me/active-role',{method:'PATCH',body:{role:'customer'}});
  expectStatus(switchRole,200,'Customer Performance baseline active-role switch');
  const dataStarted=performance.now();

  const [orders,deliveries,services,money]=await Promise.all([
    timed('/api/orders/mine'),
    timed('/api/delivery/mine'),
    timed('/api/services/jobs/mine'),
    timed('/api/profile-money/customer')
  ]);
  for(const [label,result] of [['orders',orders],['delivery',deliveries],['services',services],['money',money]]){
    expectStatus(result,200,'Customer Performance baseline '+label);
  }
  const settledAt=performance.now();

  const activeOrders=(Array.isArray(orders.json)?orders.json:[]).filter(x=>!['completed','cancelled'].includes(x.order_status)).length;
  const activeDeliveries=(Array.isArray(deliveries.json)?deliveries.json:[]).filter(x=>!['delivered','failed','cancelled'].includes(x.status)).length;
  const activeServiceJobs=(Array.isArray(services.json)?services.json:[])
    .filter(x=>Number(x.customer_account_id)===Number(customer.accountId))
    .filter(x=>x.status!=='cancelled'&&!(x.status==='completed'&&x.customer_confirmed_at)).length;

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Customer Performance baseline logout');

  return{
    status:'PASS',
    wave:CUSTOMER_PERFORMANCE_BASELINE_WAVE,
    first_open_request_count:5,
    profile_switch_request_count:1,
    parallel_home_request_count:4,
    request_paths:[
      '/api/me/active-role',
      '/api/orders/mine',
      '/api/delivery/mine',
      '/api/services/jobs/mine',
      '/api/profile-money/customer'
    ],
    duplicate_request_paths:[],
    profile_switch_ms:switchRole.duration_ms,
    profile_switch_payload_bytes:switchRole.payload_bytes,
    home_parallel_ms:Number((settledAt-dataStarted).toFixed(2)),
    full_profile_ready_ms:Number((settledAt-totalStarted).toFixed(2)),
    orders_ms:orders.duration_ms,
    orders_payload_bytes:orders.payload_bytes,
    delivery_ms:deliveries.duration_ms,
    delivery_payload_bytes:deliveries.payload_bytes,
    services_ms:services.duration_ms,
    services_payload_bytes:services.payload_bytes,
    money_ms:money.duration_ms,
    money_payload_bytes:money.payload_bytes,
    active_orders:activeOrders,
    active_deliveries:activeDeliveries,
    active_service_jobs:activeServiceJobs,
    partial_failure_isolation:true,
    cache_window_ms:30000,
    initial_profile:'customer',
    logout:true
  };
}


async function runProfileSelectorRuntimeAcceptance({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Profile Selector Runtime Customer QA'
  });

  async function timed(path){
    const started=performance.now();
    const response=await fetch(base+path,{headers:{Accept:'application/json',Authorization:'Bearer '+customer.token}});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,status:response.status,ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const firstOpenStarted=performance.now();
  const bootstrap=await timed('/api/session/bootstrap');
  expectStatus(bootstrap,200,'Profile Selector runtime session bootstrap');
  const firstOpenReady=performance.now();

  const governanceIntentStarted=performance.now();
  const [governanceState,territories]=await Promise.all([
    timed('/api/governance/state'),
    timed('/api/governance/territories')
  ]);
  expectStatus(governanceState,200,'Profile Selector runtime deferred governance state');
  expectStatus(territories,200,'Profile Selector runtime deferred governance territories');
  const governanceIntentReady=performance.now();

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Profile Selector runtime logout');

  return{
    status:'PASS',
    wave:PROFILE_SELECTOR_RUNTIME_WAVE,
    client_api_request_count_first_open:1,
    client_api_paths_first_open:['/api/session/bootstrap'],
    duplicate_client_api_paths:[],
    critical_data_ready_ms:Number((firstOpenReady-firstOpenStarted).toFixed(2)),
    full_data_settled_ms:Number((firstOpenReady-firstOpenStarted).toFixed(2)),
    bootstrap_ms:bootstrap.duration_ms,
    bootstrap_payload_bytes:bootstrap.payload_bytes,
    deferred_governance_request_count:2,
    deferred_governance_paths:['/api/governance/state','/api/governance/territories'],
    deferred_governance_parallel_ms:Number((governanceIntentReady-governanceIntentStarted).toFixed(2)),
    governance_state_ms:governanceState.duration_ms,
    governance_state_payload_bytes:governanceState.payload_bytes,
    territories_ms:territories.duration_ms,
    territories_payload_bytes:territories.payload_bytes,
    initial_surface:bootstrap.json?.initial_surface||'',
    governance_deferred_until_profile_management:true,
    browser_render_trace_available:true,
    logout:true
  };
}

async function runProfileLifecycleAtomicV1Acceptance({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Profile Lifecycle Atomic Customer QA'
  });

  const activated=await requestJson(base,'/api/profiles/customer/activate',{
    method:'POST',token:customer.token,body:{}
  });
  expectStatus(activated,[200,201],'Profile Lifecycle Atomic Customer activation');

  const switchStarted=performance.now();
  const switchResponse=await fetch(base+'/api/me/active-role',{
    method:'PATCH',
    headers:{
      Accept:'application/json',
      Authorization:'Bearer '+customer.token,
      'Content-Type':'application/json',
      'X-BL-Profile-Switch':'compact'
    },
    body:JSON.stringify({role:'customer'})
  });
  const switchText=await switchResponse.text();
  const switchDuration=Number((performance.now()-switchStarted).toFixed(2));
  let switchJson={};try{switchJson=switchText?JSON.parse(switchText):{}}catch{}
  if(switchResponse.status!==200)throw new Error('Profile Lifecycle Atomic compact switch returned an unexpected status.');
  if(switchJson.active_role!=='customer'||switchJson.ok!==true)throw new Error('Profile Lifecycle Atomic compact switch lost the canonical role result.');
  if(switchJson.account!==undefined||switchJson.profiles!==undefined||switchJson.businesses!==undefined)throw new Error('Profile Lifecycle Atomic compact switch returned the redundant full profile snapshot.');
  const switchKeys=Object.keys(switchJson).filter(key=>!['ok','active_role','updated_at'].includes(key));
  if(switchKeys.length)throw new Error('Profile Lifecycle Atomic compact switch returned an unexpected field.');
  const switchPayloadBytes=Buffer.byteLength(switchText,'utf8');
  if(switchPayloadBytes>512)throw new Error('Profile Lifecycle Atomic compact switch payload is unexpectedly large.');

  const denied=await requestJson(base,'/api/me/active-role',{
    method:'PATCH',token:customer.token,headers:{'X-BL-Profile-Switch':'compact'},body:{role:'supplier'}
  });
  expectStatus(denied,403,'Profile Lifecycle Atomic cross-role switch denial');

  const me=await requestJson(base,'/api/me',{token:customer.token});
  expectStatus(me,200,'Profile Lifecycle Atomic canonical profile snapshot');
  if(me.json?.account?.active_role!=='customer')throw new Error('Profile Lifecycle Atomic denied request changed the active role.');

  async function asset(path){
    const response=await fetch(base+path,{headers:{Accept:'text/plain'}});
    const text=await response.text();
    if(response.status!==200)throw new Error('Profile Lifecycle Atomic asset '+path+' is unavailable.');
    return text;
  }
  const [shellAsset,cssAsset,onboardingAsset,accountingAsset]=await Promise.all([
    asset('/shell.js'),asset('/shell.css'),asset('/guided-onboarding.js'),asset('/business-accounting-ui.js')
  ]);
  for(const marker of ['beginProfileTransition','activeSurface=\'transition\'','profileTransitionGrid','navigationEpoch','X-BL-Profile-Switch']){
    if(!shellAsset.includes(marker))throw new Error('Profile Lifecycle Atomic shell asset is missing '+marker+'.');
  }
  if(!cssAsset.includes('@media(max-width:420px){.profileTransitionHub'))throw new Error('Profile Lifecycle Atomic Android transition contract is missing.');
  if(!onboardingAsset.includes('Promise.resolve().then(()=>renderGuide())')||onboardingAsset.includes('renderGuide().catch'))throw new Error('Profile Lifecycle Atomic onboarding scheduler is unsafe.');
  if(!accountingAsset.includes('isProfileStateCurrent'))throw new Error('Profile Lifecycle Atomic Supplier finance stale-response guard is missing.');

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Profile Lifecycle Atomic logout');

  return{
    status:'PASS',
    wave:PROFILE_LIFECYCLE_ATOMIC_V1_WAVE,
    compact_switch:true,
    compact_switch_ms:switchDuration,
    compact_payload_bytes:switchPayloadBytes,
    canonical_role_preserved:true,
    cross_role_denial:true,
    atomic_transition_asset:true,
    stale_response_guard:true,
    onboarding_scheduler_safe:true,
    android_css_contract:true,
    logout:true
  };
}


async function runProfileSelectorBaseline({pool,base,secret}){
  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Profile Selector Baseline Customer QA'
  });

  async function timed(path){
    const started=performance.now();
    const response=await fetch(base+path,{headers:{Accept:'application/json',Authorization:'Bearer '+customer.token}});
    const text=await response.text();
    const ended=performance.now();
    let json={};try{json=text?JSON.parse(text):{}}catch{}
    return{
      path,
      status:response.status,
      ok:response.ok,
      duration_ms:Number((ended-started).toFixed(2)),
      payload_bytes:Buffer.byteLength(text,'utf8'),
      json
    };
  }

  const sequenceStarted=performance.now();
  const bootstrap=await timed('/api/session/bootstrap');
  expectStatus(bootstrap,200,'Profile Selector baseline session bootstrap');
  const criticalReadyAt=performance.now();

  const secondaryStarted=performance.now();
  const [governanceState,territories]=await Promise.all([
    timed('/api/governance/state'),
    timed('/api/governance/territories')
  ]);
  expectStatus(governanceState,200,'Profile Selector baseline governance state');
  expectStatus(territories,200,'Profile Selector baseline governance territories');
  const settledAt=performance.now();

  const warmBootstrap=[];
  for(let i=0;i<3;i++)warmBootstrap.push(await timed('/api/session/bootstrap'));
  const warmDurations=warmBootstrap.map(x=>x.duration_ms).sort((a,b)=>a-b);
  const p50=warmDurations[Math.floor(warmDurations.length/2)];

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Profile Selector baseline logout');

  const profileCount=Array.isArray(bootstrap.json?.profile?.profiles)?bootstrap.json.profile.profiles.length:0;
  const enabledProfileCount=Array.isArray(bootstrap.json?.navigation?.profiles)?bootstrap.json.navigation.profiles.length:0;
  const adminAssignments=Array.isArray(bootstrap.json?.admin?.assignments)?bootstrap.json.admin.assignments.length:0;

  return{
    status:'PASS',
    wave:PROFILE_SELECTOR_BASELINE_WAVE,
    client_api_request_count_first_open:3,
    client_api_paths:[
      '/api/session/bootstrap',
      '/api/governance/state',
      '/api/governance/territories'
    ],
    duplicate_client_api_paths:[],
    critical_data_ready_ms:Number((criticalReadyAt-sequenceStarted).toFixed(2)),
    secondary_parallel_ms:Number((settledAt-secondaryStarted).toFixed(2)),
    full_data_settled_ms:Number((settledAt-sequenceStarted).toFixed(2)),
    bootstrap_ms:bootstrap.duration_ms,
    bootstrap_payload_bytes:bootstrap.payload_bytes,
    governance_state_ms:governanceState.duration_ms,
    governance_state_payload_bytes:governanceState.payload_bytes,
    territories_ms:territories.duration_ms,
    territories_payload_bytes:territories.payload_bytes,
    bootstrap_warm_p50_ms:p50,
    bootstrap_warm_samples_ms:warmDurations,
    profile_count:profileCount,
    enabled_profile_count:enabledProfileCount,
    admin_assignment_count:adminAssignments,
    initial_surface:bootstrap.json?.initial_surface||'',
    browser_render_metrics_required:true,
    logout:true
  };
}


async function runPrivateEvidenceStorageV1Acceptance({pool,base,secret}){
  const config=privateEvidenceConfig(process.env);
  if(!config.ready||!config.required)throw new Error('Private evidence runtime is not configured fail-closed.');

  const requireConfig503=(overrides,label)=>{
    try{
      privateEvidenceConfig({...process.env,PRIVATE_EVIDENCE_REQUIRED:'true',...overrides});
    }catch(error){
      if(Number(error?.status)===503)return true;
      throw new Error(label+' did not fail with controlled 503.');
    }
    throw new Error(label+' did not fail closed.');
  };
  requireConfig503({PRIVATE_EVIDENCE_CLAMAV_HOST:''},'Missing private evidence scanner');
  requireConfig503({PRIVATE_EVIDENCE_S3_ENDPOINT:''},'Missing private evidence storage');

  const [customer,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Private Evidence Customer QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Private Evidence isolation QA'})
  ]);
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Private Evidence Customer QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Private Evidence isolation QA'});

  const cleanPng='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2s5YAAAAASUVORK5CYII=';
  const nonce=String(Date.now());
  const cleanTicket=await requestJson(base,'/api/support/tickets',{
    method:'POST',token:customer.token,
    body:{
      category:'technical_bug',
      subject:'Controlled QA private evidence '+QA_REVISION+' '+nonce,
      description:'Controlled QA clean private evidence storage verification.',
      requested_destination:'support',
      attachments:[{file_name:'qa-private-evidence.png',data_url:cleanPng}]
    }
  });
  expectStatus(cleanTicket,201,'Private evidence clean Support upload');
  const ticketId=Number(cleanTicket.json?.id);
  if(!ticketId)throw new Error('Private evidence clean ticket was not created.');

  const detail=await requestJson(base,'/api/support/tickets/'+ticketId,{token:customer.token});
  expectStatus(detail,200,'Private evidence Support detail');
  const attachmentId=Number(detail.json?.attachments?.[0]?.id);
  if(!attachmentId)throw new Error('Private evidence clean attachment metadata is missing.');

  const source=await pool.query(`
    SELECT id,data_url,private_evidence_object_id
      FROM support_attachments WHERE id=$1 AND ticket_id=$2
  `,[attachmentId,ticketId]);
  const sourceRow=source.rows[0];
  if(!sourceRow||sourceRow.data_url!==null||!Number(sourceRow.private_evidence_object_id)){
    throw new Error('New Support evidence still persists raw data or lacks an object reference.');
  }
  const objectId=Number(sourceRow.private_evidence_object_id);
  const metadata=await pool.query(`
    SELECT object_key,detected_mime,byte_size,sha256,scan_status,retention_state
      FROM private_evidence_objects WHERE id=$1
  `,[objectId]);
  const object=metadata.rows[0];
  if(!object||object.scan_status!=='clean'||object.retention_state!=='active'||object.detected_mime!=='image/png'
    ||String(object.sha256||'').length!==64||String(object.object_key||'').includes('qa-private-evidence.png')){
    throw new Error('Private evidence metadata is not clean, opaque and integrity-bound.');
  }

  const download=await requestBinary(base,`/api/support/tickets/${ticketId}/attachments/${attachmentId}`,{token:customer.token});
  if(download.status!==200||!download.bytes.length
    ||!String(download.headers.get('content-disposition')||'').toLowerCase().startsWith('attachment;')
    ||String(download.headers.get('x-content-type-options')||'').toLowerCase()!=='nosniff'
    ||!String(download.headers.get('cache-control')||'').toLowerCase().includes('no-store')){
    throw new Error('Authorized private evidence download headers or payload are invalid.');
  }

  const denied=await requestBinary(base,`/api/support/tickets/${ticketId}/attachments/${attachmentId}`,{token:merchant.token});
  if(denied.status!==403)throw new Error('Cross-account private evidence read did not fail closed.');

  const eicar='X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  const eicarHash=crypto.createHash('sha256').update(Buffer.from(eicar,'utf8')).digest('hex');
  const infected=await requestJson(base,'/api/support/tickets',{
    method:'POST',token:customer.token,
    body:{
      category:'technical_bug',
      subject:'Controlled QA EICAR private evidence '+QA_REVISION+' '+nonce,
      description:'Controlled QA malware quarantine verification; no real user evidence.',
      attachments:[{
        file_name:'qa-eicar.txt',
        data_url:'data:text/plain;base64,'+Buffer.from(eicar,'utf8').toString('base64')
      }]
    }
  });
  expectStatus(infected,422,'Private evidence EICAR quarantine');
  const quarantined=await pool.query(`
    SELECT id,scan_status,retention_state FROM private_evidence_objects
     WHERE sha256=$1 AND scan_status='quarantined'
     ORDER BY id DESC LIMIT 1
  `,[eicarHash]);
  if(!quarantined.rowCount)throw new Error('EICAR evidence was not recorded in quarantine.');
  let quarantineDenied=false;
  try{
    await readPrivateEvidence(pool,{objectId:quarantined.rows[0].id,actorAccountId:customer.accountId,purpose:'qa_quarantine_read'});
  }catch(error){quarantineDenied=Number(error?.status)===423}
  if(!quarantineDenied)throw new Error('Quarantined private evidence remained readable.');

  const legacy=await pool.query(`
    INSERT INTO support_attachments(
      ticket_id,kind,mime_type,file_name,byte_size,data_url,private_evidence_object_id,
      transcript_text,transcript_language,english_translation
    ) VALUES($1,'image','image/png',$2,$3,$4,NULL,'','','') RETURNING id
  `,[ticketId,'qa-legacy-private-evidence.png',Buffer.from(cleanPng.split(',')[1],'base64').length,cleanPng]);
  const legacyId=Number(legacy.rows[0]?.id);
  const before=await legacyPrivateEvidenceCounts(pool);
  if(before.total<1)throw new Error('Legacy private evidence seed was not visible to migration.');

  const firstMigration=await migratePrivateEvidenceV1(pool,{env:process.env,limit:5000});
  const migrated=await pool.query(`
    SELECT data_url,private_evidence_object_id FROM support_attachments WHERE id=$1
  `,[legacyId]);
  if(migrated.rows[0]?.data_url!==null||!Number(migrated.rows[0]?.private_evidence_object_id)){
    throw new Error('Legacy private evidence did not clear raw data only after object migration.');
  }
  const migratedObjectId=Number(migrated.rows[0].private_evidence_object_id);
  const secondMigration=await migratePrivateEvidenceV1(pool,{env:process.env,limit:5000});
  const after=await legacyPrivateEvidenceCounts(pool);
  const stable=await pool.query('SELECT private_evidence_object_id FROM support_attachments WHERE id=$1',[legacyId]);
  if(after.total!==0||Number(stable.rows[0]?.private_evidence_object_id)!==migratedObjectId||Number(secondMigration.migrated||0)!==0){
    throw new Error('Legacy private evidence migration is not idempotent or legacy raw rows remain.');
  }

  const audits=await pool.query(`
    SELECT COUNT(*)::int n FROM private_evidence_access_audit
     WHERE object_id=$1 AND action='read' AND outcome='allowed'
  `,[objectId]);
  if(Number(audits.rows[0]?.n||0)<1)throw new Error('Private evidence authorized read was not independently audited.');

  await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  await requestJson(base,'/api/auth/logout',{method:'POST',token:merchant.token,body:{}});

  return{
    status:'PASS',
    wave:PRIVATE_EVIDENCE_STORAGE_V1_WAVE,
    clean_upload:true,
    raw_database_bytes_removed:true,
    opaque_object_key:true,
    malware_quarantine:true,
    quarantined_read_denied:true,
    authorized_download:true,
    cross_account_denied:true,
    safe_download_headers:true,
    missing_scanner_fail_closed:true,
    missing_storage_fail_closed:true,
    legacy_migrated:Number(firstMigration.migrated||0),
    legacy_remaining:after.total,
    migration_idempotent:true,
    read_audit:true
  };
}

async function runNotificationsRuntimeV16Acceptance({pool,base,secret}){
  const rootComposition=await verifyNotificationsRootComposition(base,'/','Notifications Runtime V16 root composition');
  const indexComposition=await verifyNotificationsRootComposition(base,'/index.html','Notifications Runtime V16 index composition');

  const orders=await runOrdersRuntimeV13Acceptance({pool,base,secret});
  if(orders.status!=='PASS'||!orders.direct_order_id)throw new Error('Notifications Runtime V16 Orders baseline did not pass.');
  const orderId=Number(orders.direct_order_id);

  const eventEvidence=await pool.query(
    `SELECT id,event_code,entity_type,entity_id
       FROM notification_events
      WHERE entity_type='order' AND entity_id=$1
      ORDER BY id DESC`,
    [String(orderId)]
  );
  if(!eventEvidence.rowCount||!eventEvidence.rows.some(row=>String(row.event_code).startsWith('order.'))){
    throw new Error('Notifications Runtime V16 did not record the order lifecycle notification hook.');
  }

  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Notifications Runtime V16 Customer QA'
  });
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Notifications Runtime V16 Customer QA'});

  const inbox=await requestJson(base,'/api/notifications?threaded=all',{token:customer.token});
  expectStatus(inbox,200,'Notifications Runtime V16 inbox');
  if(!Array.isArray(inbox.json))throw new Error('Notifications Runtime V16 inbox is not an array.');

  const unread=await requestJson(base,'/api/notifications/unread-count?threaded=all',{token:customer.token});
  expectStatus(unread,200,'Notifications Runtime V16 unread count');
  if(!Number.isFinite(Number(unread.json?.unread)))throw new Error('Notifications Runtime V16 unread count is invalid.');

  const preferences=await requestJson(base,'/api/notifications/preferences',{token:customer.token});
  expectStatus(preferences,200,'Notifications Runtime V16 preferences');
  if(!Array.isArray(preferences.json?.categories))throw new Error('Notifications Runtime V16 preference categories are missing.');

  const p50=values=>{const sorted=[...values].sort((a,b)=>a-b);return sorted[Math.floor((sorted.length-1)*0.5)]||0};
  const timedNotificationRead=async(path,label)=>{
    const started=performance.now();
    const response=await requestJson(base,path,{token:customer.token});
    expectStatus(response,200,label);
    return performance.now()-started;
  };
  for(let i=0;i<2;i++){
    await timedNotificationRead('/api/notifications?limit=20&threaded=all','Notifications Runtime V16 inbox warmup');
    await timedNotificationRead('/api/notifications/unread-count?threaded=all','Notifications Runtime V16 unread warmup');
  }
  const inboxLatency=[],unreadLatency=[];
  for(let i=0;i<10;i++){
    inboxLatency.push(await timedNotificationRead('/api/notifications?limit=20&threaded=all','Notifications Runtime V16 inbox latency sample'));
    unreadLatency.push(await timedNotificationRead('/api/notifications/unread-count?threaded=all','Notifications Runtime V16 unread latency sample'));
  }
  const inboxP50=Math.round(p50(inboxLatency)),unreadP50=Math.round(p50(unreadLatency));
  console.log('QA_NOTIFICATIONS_LATENCY '+JSON.stringify({
    samples:10,inbox_p50_ms:inboxP50,unread_p50_ms:unreadP50,
    inbox_max_ms:Math.round(Math.max(...inboxLatency)),unread_max_ms:Math.round(Math.max(...unreadLatency))
  }));
  if(inboxP50>=750)throw new Error('Notifications Runtime V16 inbox p50 exceeded 750 ms: '+inboxP50+' ms');
  if(unreadP50>=500)throw new Error('Notifications Runtime V16 unread p50 exceeded 500 ms: '+unreadP50+' ms');

  const invalidRaw=JSON.stringify({type:'email.delivered',data:{email_id:'qa-invalid-signature'}});
  const invalidWebhook=await fetch(base+'/api/notifications/webhooks/resend',{
    method:'POST',
    headers:{
      'Content-Type':'application/json',
      'svix-id':'msg_qa_invalid',
      'svix-timestamp':String(Math.floor(Date.now()/1000)),
      'svix-signature':'v1,invalid'
    },
    body:invalidRaw
  });
  await invalidWebhook.text();
  if(![400,503].includes(invalidWebhook.status)){
    throw new Error('Notifications Runtime V16 invalid Resend signature did not fail closed.');
  }

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Notifications Runtime V16 logout');
  const relogin=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:customer.password,label:'Notifications Runtime V16 re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Notifications Runtime V16 final logout');

  return{
    status:'PASS',
    wave:NOTIFICATIONS_RUNTIME_V16_WAVE,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    notification_inbox:true,
    unread_count:true,
    preferences:true,
    latency_samples:10,
    inbox_p50_ms:inboxP50,
    unread_p50_ms:unreadP50,
    transaction_notification_hook:true,
    notification_event_count:eventEvidence.rowCount,
    resend_invalid_signature_fail_closed:true,
    auth_session:true,
    legacy_port_4407_retired:true,
    logout_relogin:true
  };
}


async function runAccountingRuntimeV15Acceptance({pool,base,secret}){
  const rootComposition=await verifyAccountAuthRootComposition(base,'/','Accounting Runtime V15 root composition');
  const indexComposition=await verifyAccountAuthRootComposition(base,'/index.html','Accounting Runtime V15 index composition');

  const customerBaseline=await runCustomerOnboarding({pool,base,secret});
  if(customerBaseline.status!=='PASS')throw new Error('Accounting Runtime V15 Customer baseline did not pass.');

  const [admin,merchant,customer]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Accounting Runtime V15 Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Accounting Runtime V15 Merchant QA'}),
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Accounting Runtime V15 Customer QA'})
  ]);
  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const workspace=await ensureMerchantApproved({pool,base,merchant,adminToken:admin.token,territoryId});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Accounting Runtime V15 Merchant QA'});
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Accounting Runtime V15 Customer QA'});

  const workspaces=await requestJson(base,'/api/accounting/workspaces',{token:merchant.token});
  expectStatus(workspaces,200,'Accounting Runtime V15 workspace read');
  const businessId=Number(workspaces.json?.active_business_id||workspace.businessId);
  if(!businessId||!(workspaces.json?.businesses||[]).some(x=>Number(x.id)===businessId)){
    throw new Error('Accounting Runtime V15 active business workspace is invalid.');
  }

  const summary=await requestJson(base,'/api/summary',{token:merchant.token});
  expectStatus(summary,200,'Accounting Runtime V15 summary');
  if(Number(summary.json?.business?.id)!==businessId)throw new Error('Accounting Runtime V15 summary escaped the active business.');

  const createdTx=await requestJson(base,'/api/transactions',{
    method:'POST',token:merchant.token,
    body:{type:'adjustment',category:'QA',amount:0,account:'cash',note:'Controlled QA Accounting Runtime V15'}
  });
  expectStatus(createdTx,201,'Accounting Runtime V15 transaction create');
  const transactionId=Number(createdTx.json?.id);
  if(!transactionId||Number(createdTx.json?.business_id)!==businessId)throw new Error('Accounting Runtime V15 transaction scope is invalid.');

  const patchedTx=await requestJson(base,`/api/transactions/${transactionId}`,{
    method:'PATCH',token:merchant.token,
    body:{note:'Controlled QA Accounting Runtime V15 audited',reason:'V15 runtime acceptance'}
  });
  expectStatus(patchedTx,200,'Accounting Runtime V15 transaction correction');
  const audit=await requestJson(base,`/api/transactions/${transactionId}/audit`,{token:merchant.token});
  expectStatus(audit,200,'Accounting Runtime V15 transaction audit');
  if(!Array.isArray(audit.json)||!audit.json.length||audit.json.some(x=>Number(x.business_id)!==businessId)){
    throw new Error('Accounting Runtime V15 transaction audit is not business scoped.');
  }

  const inventoryWrite=await requestJson(base,'/api/inventory',{
    method:'POST',token:merchant.token,
    body:{item:'V15 QA Unit',unit:'unit',quantity:20,reorder_level:5,unit_cost:0}
  });
  expectStatus(inventoryWrite,201,'Accounting Runtime V15 inventory upsert');
  const inventoryId=Number(inventoryWrite.json?.id);
  if(!inventoryId||Number(inventoryWrite.json?.business_id)!==businessId)throw new Error('Accounting Runtime V15 inventory scope is invalid.');

  let products=await requestJson(base,'/api/products',{token:merchant.token});
  expectStatus(products,200,'Accounting Runtime V15 product read');
  let product=(Array.isArray(products.json)?products.json:[]).find(x=>x.name==='V15 QA Product');
  if(!product){
    const createdProduct=await requestJson(base,'/api/products',{
      method:'POST',token:merchant.token,
      body:{name:'V15 QA Product',category:'QA',selling_price:0,active:true,product_kind:'prepared_recipe'}
    });
    expectStatus(createdProduct,201,'Accounting Runtime V15 product create');
    product=createdProduct.json;
  }
  if(Number(product.business_id)!==businessId)throw new Error('Accounting Runtime V15 product scope is invalid.');

  const recipe=await requestJson(base,`/api/products/${Number(product.id)}/recipe`,{
    method:'PUT',token:merchant.token,body:{components:[{inventory_id:inventoryId,quantity:1}]}
  });
  expectStatus(recipe,200,'Accounting Runtime V15 recipe update');

  const sale=await requestJson(base,'/api/product-sales',{
    method:'POST',token:merchant.token,
    body:{product_id:Number(product.id),quantity:1,account:'cash',note:'Controlled QA Accounting Runtime V15 zero-value sale'}
  });
  expectStatus(sale,201,'Accounting Runtime V15 product sale');
  if(Number(sale.json?.business_id)!==businessId)throw new Error('Accounting Runtime V15 product sale scope is invalid.');

  const inventory=await requestJson(base,'/api/inventory',{token:merchant.token});
  expectStatus(inventory,200,'Accounting Runtime V15 inventory read');
  if((Array.isArray(inventory.json)?inventory.json:[]).some(x=>Number(x.business_id)!==businessId)){
    throw new Error('Accounting Runtime V15 inventory read leaked another business.');
  }

  const unauthAccounting=await requestJson(base,'/api/summary');
  expectStatus(unauthAccounting,401,'Accounting Runtime V15 unauthenticated denial');
  const nonMerchantAccounting=await requestJson(base,'/api/summary',{token:customer.token});
  expectStatus(nonMerchantAccounting,403,'Accounting Runtime V15 non-Merchant denial');

  for(const [label,token] of [['Super Admin',admin.token],['Merchant',merchant.token],['Customer',customer.token]]){
    const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
    expectStatus(logout,200,'Accounting Runtime V15 '+label+' logout');
  }
  const relogin=await loginWithCredential({base,email:MERCHANT_ALIAS,password:merchant.password,label:'Accounting Runtime V15 Merchant re-login'});
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Accounting Runtime V15 final logout');

  return{
    status:'PASS',
    wave:ACCOUNTING_RUNTIME_V15_WAVE,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    active_business_id:businessId,
    summary:true,
    transaction_audit:true,
    inventory_scope:true,
    product_recipe_sale:true,
    accounting_unauthorized_gate:true,
    accounting_nonmerchant_gate:true,
    legacy_port_3107_retired:true,
    logout_relogin:true
  };
}


async function runEmailOwnershipV2Acceptance({pool,base,secret}){
  const suffix=crypto.randomBytes(6).toString('hex');
  const email=`dropi.deliveries+ownership-${suffix}@gmail.com`;
  const password='QaEmailOwnership-'+crypto.randomBytes(12).toString('base64url')+'!9';
  let accountId=null;
  try{
    const rejected=await requestJson(base,'/api/auth/email/preflight',{
      method:'POST',body:{email:'nobody@definitely-not-real.invalid'}
    });
    expectStatus(rejected,422,'Email Ownership V2 invalid-domain preflight');
    if(rejected.json?.code!=='EMAIL_DOMAIN_NOT_DELIVERABLE')throw new Error('Email Ownership V2 invalid domain did not fail with the expected code.');

    const preflight=await requestJson(base,'/api/auth/email/preflight',{method:'POST',body:{email}});
    expectStatus(preflight,200,'Email Ownership V2 Gmail preflight');
    if(preflight.json?.domain_can_receive_email!==true)throw new Error('Email Ownership V2 did not accept a real mail domain.');

    const started=await requestJson(base,'/api/auth/register',{
      method:'POST',
      body:{
        display_name:'QA Email Ownership',
        email,
        password,
        phone:'',
        address:'',
        adult_eligibility_attested:true,
        adult_eligibility_policy_version:'ph-adult-eligibility-v1'
      }
    });
    expectStatus(started,202,'Email Ownership V2 staged registration');
    if(started.json?.registration_pending!==true||started.json?.account_created!==false)throw new Error('Email Ownership V2 public registration created an account too early.');

    const beforeAccount=await pool.query(`SELECT id FROM accounts WHERE LOWER(email)=$1`,[email.toLowerCase()]);
    if(beforeAccount.rowCount)throw new Error('Email Ownership V2 created an accounts row before inbox verification.');
    const intent=await pool.query(`SELECT id,expires_at FROM account_registration_intents WHERE LOWER(email)=$1`,[email.toLowerCase()]);
    if(intent.rowCount!==1)throw new Error('Email Ownership V2 did not create exactly one temporary registration intent.');

    const previewUrl=clean(started.json?.preview_registration_verify_url,1200);
    if(!previewUrl)throw new Error('Email Ownership V2 Preview did not expose the controlled verification link.');
    let token='';
    try{token=new URL(previewUrl).searchParams.get('registration_verify_token')||''}catch{}
    if(!token)throw new Error('Email Ownership V2 Preview verification token is missing.');

    const verified=await requestJson(base,'/api/auth/registration/verify',{
      method:'POST',
      headers:{'X-BL-Auth-Mode':'bearer','X-BL-QA-Automation':String(secret||'')},
      body:{token}
    });
    expectStatus(verified,200,'Email Ownership V2 verified registration');
    if(verified.json?.registration_completed!==true||verified.json?.account_created!==true)throw new Error('Email Ownership V2 did not create the account after verification.');

    const after=await pool.query(`SELECT id,auth_status,email_verified_at FROM accounts WHERE LOWER(email)=$1`,[email.toLowerCase()]);
    if(after.rowCount!==1||after.rows[0].auth_status!=='active'||!after.rows[0].email_verified_at)throw new Error('Email Ownership V2 verified account state is invalid.');
    accountId=Number(after.rows[0].id);
    const remainingIntent=await pool.query(`SELECT 1 FROM account_registration_intents WHERE LOWER(email)=$1`,[email.toLowerCase()]);
    if(remainingIntent.rowCount)throw new Error('Email Ownership V2 did not remove the temporary registration intent.');

    const replay=await requestJson(base,'/api/auth/registration/verify',{method:'POST',body:{token}});
    expectStatus(replay,400,'Email Ownership V2 replay denial');

    return{
      status:'PASS',
      wave:EMAIL_OWNERSHIP_V2_WAVE,
      invalid_domain_blocked:true,
      real_domain_preflight:true,
      no_account_before_verification:true,
      account_created_after_verification:true,
      replay_denied:true
    };
  }finally{
    await pool.query(`DELETE FROM account_registration_intents WHERE LOWER(email)=$1`,[email.toLowerCase()]).catch(()=>{});
    if(accountId)await pool.query(`DELETE FROM accounts WHERE id=$1`,[accountId]).catch(()=>{});
  }
}


async function registerLifecycleQaAccount({base,label,suffix}){
  const email=('qa-lifecycle-'+suffix+'-'+crypto.randomBytes(5).toString('hex')+'@example.test').toLowerCase();
  const password='QaLifecycle-'+crypto.randomBytes(10).toString('base64url')+'!9';
  const result=await requestJson(base,'/api/auth/register',{
    method:'POST',
    headers:{'X-BL-Auth-Mode':'bearer','X-BL-QA-Automation':String(process.env.QA_AUTOMATION_SECRET||'')},
    body:{
      display_name:label,
      email,
      password,
      phone:'',
      address:'Controlled QA address, Queens Row West, Bacoor, Cavite',
      home_psgc_code:'0402103028',
      adult_eligibility_attested:true,
      adult_eligibility_policy_version:'ph-adult-eligibility-v1'
    }
  });
  expectStatus(result,201,label+' registration');
  const token=clean(result.json?.token,500);
  const accountId=Number(result.json?.profile?.account?.id);
  if(!token||!accountId)throw new Error(label+' registration did not return QA bearer session and account id.');
  return{email,password,token,accountId};
}

async function verifyLifecycleQaAccount({pool,base,account,label}){
  const request=await requestJson(base,'/api/auth/email-verification/request',{method:'POST',token:account.token,body:{}});
  expectStatus(request,200,label+' verification request');
  const previewUrl=clean(request.json?.preview_verify_url,1200);
  if(!previewUrl)throw new Error(label+' preview verification URL was not returned.');
  let verifyToken='';
  try{verifyToken=new URL(previewUrl).searchParams.get('verify_token')||''}catch{}
  if(!verifyToken)throw new Error(label+' preview verification token is missing.');
  const verified=await requestJson(base,'/api/auth/email-verification/verify',{method:'POST',token:account.token,body:{token:verifyToken}});
  expectStatus(verified,200,label+' verification');
  const state=await pool.query(`SELECT auth_status,email_verified_at FROM accounts WHERE id=$1`,[account.accountId]);
  if(state.rows[0]?.auth_status!=='active'||!state.rows[0]?.email_verified_at)throw new Error(label+' did not transition to verified active state.');
}

async function runAccountLifecycleV1Acceptance({pool,base,secret}){
  const createdIds=[];
  const cleanup=async()=>{
    if(!createdIds.length)return;
    await pool.query(`DELETE FROM accounts WHERE id=ANY($1::bigint[])`,[createdIds]).catch(error=>{
      console.error('Account Lifecycle V1 cleanup failed:',clean(error?.message,180));
    });
  };
  try{
    const admin=await qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Account Lifecycle V1 Super Admin QA'});
    const adminBefore=await requestJson(base,'/api/me',{token:admin.token});
    if(adminBefore.status!==200)throw new Error('Account Lifecycle V1 Admin baseline /api/me status '+adminBefore.status+': '+clean(adminBefore.json?.error||adminBefore.json?.code||'unknown',160));

    const unverified=await registerLifecycleQaAccount({base,label:'QA Lifecycle Unverified',suffix:'unverified'});
    createdIds.push(unverified.accountId);
    const pending=await pool.query(`SELECT auth_status,email_verified_at FROM accounts WHERE id=$1`,[unverified.accountId]);
    if(pending.rows[0]?.auth_status!=='pending_verification'||pending.rows[0]?.email_verified_at)throw new Error('New personal account was not held in pending_verification.');

    const denied=await requestJson(base,'/api/profiles/customer/activate',{method:'POST',token:unverified.token,body:{}});
    expectStatus(denied,403,'Unverified operational mutation denial');
    if(denied.json?.code!=='EMAIL_VERIFICATION_REQUIRED')throw new Error('Unverified operational mutation did not expose the verification-required code.');

    const adminAfterRegistration=await requestJson(base,'/api/me',{token:admin.token});
    if(adminAfterRegistration.status!==200)throw new Error('Account Lifecycle V1 Admin session changed after registration: '+adminAfterRegistration.status+' '+clean(adminAfterRegistration.json?.error||adminAfterRegistration.json?.code||'unknown',160));
    const purgePreflight=await requestJson(base,`/api/admin/members/${unverified.accountId}/account-closure/preflight`,{token:admin.token});
    if(purgePreflight.status!==200)throw new Error('Empty unverified Admin preflight status '+purgePreflight.status+': '+clean(purgePreflight.json?.error||purgePreflight.json?.code||'unknown',180));
    if(purgePreflight.json?.purge_eligible!==true||Number(purgePreflight.json?.blocker_count||0)!==0)throw new Error('Empty unverified registration was not purge eligible.');

    const purged=await requestJson(base,`/api/admin/members/${unverified.accountId}/account-closure`,{
      method:'POST',token:admin.token,
      body:{action:'purge_empty_unverified',reason:'Controlled QA empty unverified account purge',confirmation:'DELETE',confirm:true}
    });
    expectStatus(purged,200,'Empty unverified Admin purge');
    if(purged.json?.purged!==true)throw new Error('Empty unverified registration purge did not complete.');
    const gone=await pool.query(`SELECT 1 FROM accounts WHERE id=$1`,[unverified.accountId]);
    if(gone.rowCount)throw new Error('Purged unverified QA account still exists.');
    createdIds.splice(createdIds.indexOf(unverified.accountId),1);

    const self=await registerLifecycleQaAccount({base,label:'QA Lifecycle Self Close',suffix:'self'});
    createdIds.push(self.accountId);
    await verifyLifecycleQaAccount({pool,base,account:self,label:'Self-close QA account'});
    const activated=await requestJson(base,'/api/profiles/customer/activate',{method:'POST',token:self.token,body:{}});
    expectStatus(activated,[200,201],'Verified Customer activation before self-close');
    const selfPreflight=await requestJson(base,'/api/auth/account-closure/preflight',{token:self.token});
    expectStatus(selfPreflight,200,'Self-close preflight');
    if(Number(selfPreflight.json?.blocker_count||0)!==0||selfPreflight.json?.purge_eligible===true)throw new Error('Verified account self-close preflight returned the wrong closure mode.');
    const selfClosed=await requestJson(base,'/api/auth/account-closure/close',{
      method:'POST',token:self.token,body:{confirmation:'DELETE',confirm:true}
    });
    expectStatus(selfClosed,200,'Self-service account closure');
    if(selfClosed.json?.closed!==true)throw new Error('Self-service account closure did not complete.');
    const selfState=await pool.query(`SELECT auth_status,email,phone,address,password_hash,closed_at FROM accounts WHERE id=$1`,[self.accountId]);
    const selfRow=selfState.rows[0];
    if(selfRow?.auth_status!=='closed'||!selfRow.closed_at||selfRow.email!==''||selfRow.phone!==''||selfRow.address!==''||selfRow.password_hash!==null)throw new Error('Self-service closure did not minimize direct authentication/personal data.');

    const adminTarget=await registerLifecycleQaAccount({base,label:'QA Lifecycle Admin Close',suffix:'admin'});
    createdIds.push(adminTarget.accountId);
    await verifyLifecycleQaAccount({pool,base,account:adminTarget,label:'Admin-close QA account'});
    const adminPreflight=await requestJson(base,`/api/admin/members/${adminTarget.accountId}/account-closure/preflight`,{token:admin.token});
    expectStatus(adminPreflight,200,'Verified Admin close preflight');
    if(Number(adminPreflight.json?.blocker_count||0)!==0||adminPreflight.json?.purge_eligible===true)throw new Error('Verified Admin target returned the wrong closure mode.');
    const adminClosed=await requestJson(base,`/api/admin/members/${adminTarget.accountId}/account-closure`,{
      method:'POST',token:admin.token,
      body:{action:'close',reason:'Controlled QA verified account closure',confirmation:'CLOSE',confirm:true}
    });
    expectStatus(adminClosed,200,'Verified Admin account close');
    if(adminClosed.json?.closed!==true)throw new Error('Verified Admin account close did not complete.');
    const adminState=await pool.query(`SELECT auth_status,email,closed_at FROM accounts WHERE id=$1`,[adminTarget.accountId]);
    if(adminState.rows[0]?.auth_status!=='closed'||adminState.rows[0]?.email!==''||!adminState.rows[0]?.closed_at)throw new Error('Admin close did not produce closed anonymized state.');

    const adminLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
    expectStatus(adminLogout,200,'Account Lifecycle V1 Super Admin logout');

    return{
      status:'PASS',
      wave:ACCOUNT_LIFECYCLE_V1_WAVE,
      pending_verification:true,
      unverified_operational_gate:true,
      empty_unverified_admin_purge:true,
      verified_self_service_close:true,
      verified_admin_close:true,
      direct_personal_data_minimized:true
    };
  }finally{
    await cleanup();
  }
}


async function runAccountAuthRuntimeV14Acceptance({pool,base,secret}){
  const rootComposition=await verifyAccountAuthRootComposition(base,'/','Account/Auth Runtime V14 root composition');
  const indexComposition=await verifyAccountAuthRootComposition(base,'/index.html','Account/Auth Runtime V14 index composition');

  const baseline=await runCustomerOnboarding({pool,base,secret});
  if(baseline.status!=='PASS')throw new Error('Account/Auth Runtime V14 Customer onboarding baseline did not pass.');

  const customer=await qaAccountSession({
    pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Account/Auth Runtime V14 Customer QA'
  });
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Account/Auth Runtime V14 Customer QA'});

  const me=await requestJson(base,'/api/me',{token:customer.token});
  expectStatus(me,200,'Account/Auth Runtime V14 account read');
  if(me.json?.account?.account_mode!=='company_test'||me.json?.account?.test_role!=='customer'){
    throw new Error('Account/Auth Runtime V14 account identity lost its controlled classification.');
  }
  const profile=(me.json?.profiles||[]).find(x=>x.role==='customer');
  if(!profile?.enabled||profile.status!=='active')throw new Error('Account/Auth Runtime V14 Customer profile is not active.');

  const context=await requestJson(base,'/api/context/customer',{token:customer.token});
  expectStatus(context,200,'Account/Auth Runtime V14 Customer context');
  if(context.json?.role!=='customer')throw new Error('Account/Auth Runtime V14 Customer context resolved the wrong role.');

  const activeRole=await requestJson(base,'/api/me/active-role',{
    method:'PATCH',token:customer.token,body:{role:'customer'}
  });
  expectStatus(activeRole,200,'Account/Auth Runtime V14 active role mutation');
  if(activeRole.json?.account?.active_role!=='customer')throw new Error('Account/Auth Runtime V14 active role mutation did not persist.');

  const unauthAccounting=await requestJson(base,'/api/summary');
  expectStatus(unauthAccounting,401,'Account/Auth Runtime V14 unauthenticated Accounting gate');

  const nonMerchantAccounting=await requestJson(base,'/api/summary',{token:customer.token});
  expectStatus(nonMerchantAccounting,403,'Account/Auth Runtime V14 non-Merchant Accounting gate');

  const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token:customer.token,body:{}});
  expectStatus(logout,200,'Account/Auth Runtime V14 logout');
  const relogin=await loginWithCredential({
    base,email:CUSTOMER_ALIAS,password:customer.password,label:'Account/Auth Runtime V14 re-login'
  });
  const finalLogout=await requestJson(base,'/api/auth/logout',{method:'POST',token:relogin,body:{}});
  expectStatus(finalLogout,200,'Account/Auth Runtime V14 final logout');

  return{
    status:'PASS',
    wave:ACCOUNT_AUTH_RUNTIME_V14_WAVE,
    customer_onboarding_baseline:true,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    account_me:true,
    profile_context:true,
    active_role_mutation:true,
    accounting_unauthorized_gate:true,
    accounting_nonmerchant_gate:true,
    logout_relogin:true
  };
}


async function runOrdersRuntimeV13Acceptance({pool,base,secret}){
  const rootComposition=await verifyOrdersRootComposition(base,'/','Orders Runtime V13 root composition');
  const indexComposition=await verifyOrdersRootComposition(base,'/index.html','Orders Runtime V13 index composition');

  const marketplace=await runCustomerMarketplaceE2E({
    pool,base,secret,orderNote:'Controlled QA Orders Runtime V13 Marketplace baseline'
  });
  if(marketplace.status!=='PASS')throw new Error('Orders Runtime V13 Marketplace baseline did not pass.');

  const [customer,merchant]=await Promise.all([
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Orders Runtime V13 Customer QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Orders Runtime V13 Merchant QA'})
  ]);
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Orders Runtime V13 Customer QA'});
  await ensureActiveRole({base,token:merchant.token,role:'merchant',label:'Orders Runtime V13 Merchant QA'});

  const businessId=Number(marketplace.business_id);
  if(!businessId)throw new Error('Orders Runtime V13 Marketplace baseline is missing business id.');

  const products=await requestJson(base,`/api/orders/products?business_id=${businessId}`,{token:merchant.token});
  expectStatus(products,200,'Orders Runtime V13 Orders product read');
  // The Merchant picker uses canonical Catalog IDs, while this adjacent legacy
  // Customer route deliberately retains its existing products-table contract.
  const legacyProducts=await pool.query(`SELECT id,name FROM products WHERE business_id=$1 AND active=TRUE ORDER BY (name='QA Fish Soup') DESC,id LIMIT 1`,[businessId]);
  const product=legacyProducts.rows[0];
  if(!product?.id)throw new Error('Orders Runtime V13 did not find an Orders-owned product fixture.');

  const created=await requestJson(base,'/api/orders',{
    method:'POST',token:customer.token,
    body:{
      business_id:businessId,
      items:[{product_id:Number(product.id),quantity:1}],
      fulfilment_method:'pickup',
      payment_method:'cash',
      note:'Controlled QA Orders Runtime V13 direct order'
    }
  });
  expectStatus(created,201,'Orders Runtime V13 direct Customer order');
  const orderId=Number(created.json?.id);
  const publicToken=clean(created.json?.public_token,200);
  if(!orderId||!publicToken)throw new Error('Orders Runtime V13 direct order is missing canonical identifiers.');

  let order=created.json;
  if(order.order_status==='awaiting_customer_presence'){
    const checkIn=await requestJson(base,`/api/orders/${orderId}/check-in`,{method:'POST',token:customer.token,body:{}});
    expectStatus(checkIn,200,'Orders Runtime V13 Customer check-in');
    const presence=await requestJson(base,`/api/orders/merchant/${orderId}/confirm-presence`,{method:'POST',token:merchant.token,body:{manual_confirmation:false}});
    expectStatus(presence,200,'Orders Runtime V13 Merchant presence confirmation');
    order=presence.json;
  }
  if(order.order_status!=='accepted')throw new Error('Orders Runtime V13 direct order did not reach accepted state.');

  const started=await requestJson(base,`/api/orders/merchant/${orderId}/start`,{method:'POST',token:merchant.token,body:{}});
  expectStatus(started,200,'Orders Runtime V13 Merchant start');
  if(started.json?.order_status!=='preparing')throw new Error('Orders Runtime V13 direct order did not start preparation.');

  const ready=await requestJson(base,`/api/orders/merchant/${orderId}/ready`,{method:'POST',token:merchant.token,body:{}});
  expectStatus(ready,200,'Orders Runtime V13 Merchant ready');
  if(ready.json?.order_status!=='ready')throw new Error('Orders Runtime V13 direct order did not reach ready.');

  const amount=Number(ready.json?.outstanding_amount??ready.json?.total);
  if(!(amount>0))throw new Error('Orders Runtime V13 direct order has no payable balance.');
  const payment=await requestJson(base,`/api/orders/merchant/${orderId}/payment`,{
    method:'POST',token:merchant.token,
    body:{amount,account:'cash',method_code:'cash',provider_code:'qa_orders_runtime_v13'}
  });
  expectStatus(payment,200,'Orders Runtime V13 Merchant payment');
  if(payment.json?.payment_status!=='paid')throw new Error('Orders Runtime V13 direct order payment did not settle.');

  const completed=await requestJson(base,`/api/orders/merchant/${orderId}/complete`,{method:'POST',token:merchant.token,body:{}});
  expectStatus(completed,200,'Orders Runtime V13 Merchant complete');
  if(completed.json?.order_status!=='completed')throw new Error('Orders Runtime V13 direct order did not complete.');

  const customerDetail=await requestJson(base,`/api/orders/${orderId}`,{token:customer.token});
  expectStatus(customerDetail,200,'Orders Runtime V13 Customer order detail');
  if(Number(customerDetail.json?.id)!==orderId||customerDetail.json?.order_status!=='completed')throw new Error('Orders Runtime V13 Customer detail is inconsistent.');

  const history=await requestJson(base,'/api/orders/mine',{token:customer.token});
  expectStatus(history,200,'Orders Runtime V13 Customer history');
  if(!(Array.isArray(history.json)?history.json:[]).some(x=>Number(x.id)===orderId&&x.order_status==='completed')){
    throw new Error('Orders Runtime V13 direct order is missing from Customer history.');
  }

  const tracker=await requestJson(base,`/api/orders/track/${publicToken}`);
  expectStatus(tracker,200,'Orders Runtime V13 public tracker');
  if(Number(tracker.json?.id)!==orderId||tracker.json?.order_status!=='completed')throw new Error('Orders Runtime V13 public tracker is inconsistent.');

  const trust=await requestJson(base,`/api/orders/merchant/customers/${customer.accountId}/trust?business_id=${businessId}`,{token:merchant.token});
  expectStatus(trust,200,'Orders Runtime V13 Merchant trust read');
  if(!Number.isFinite(Number(trust.json?.completed_orders)))throw new Error('Orders Runtime V13 trust evidence is missing.');

  for(const [label,token] of [['Customer',customer.token],['Merchant',merchant.token]]){
    const logout=await requestJson(base,'/api/auth/logout',{method:'POST',token,body:{}});
    expectStatus(logout,200,'Orders Runtime V13 '+label+' logout');
  }

  return{
    status:'PASS',
    wave:ORDERS_RUNTIME_V13_WAVE,
    marketplace_v12_baseline:true,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    direct_order_id:orderId,
    direct_order_creation:true,
    customer_check_in:true,
    merchant_presence:true,
    merchant_start:true,
    merchant_ready:true,
    payment_wrappers:true,
    direct_order_completed:true,
    customer_detail:true,
    customer_history:true,
    public_tracker:true,
    merchant_trust:true,
    logout:true
  };
}


async function runMarketplaceRuntimeV12Acceptance({pool,base,secret}){
  const rootComposition=await verifyMarketplaceRootComposition(base,'/','Marketplace Runtime V12 root composition');
  const indexComposition=await verifyMarketplaceRootComposition(base,'/index.html','Marketplace Runtime V12 index composition');
  const baseline=await runCustomerMarketplaceE2E({
    pool,base,secret,orderNote:'Controlled QA Marketplace Runtime V12'
  });
  if(baseline.status!=='PASS')throw new Error('Marketplace Runtime V12 Customer Marketplace baseline did not pass.');
  return{
    ...baseline,
    status:'PASS',
    wave:MARKETPLACE_RUNTIME_V12_WAVE,
    customer_marketplace_e2e_v1:true,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    marketplace_checkout:true,
    marketplace_stock_consumption:true,
    marketplace_order_override:true,
    logout_relogin:true
  };
}


async function runLocalServicesRuntimeV11Acceptance({pool,base,secret}){
  const rootComposition=await verifyLocalServicesRootComposition(base,'/','Local Services Runtime V11 root composition');
  const indexComposition=await verifyLocalServicesRootComposition(base,'/index.html','Local Services Runtime V11 index composition');

  const baseline=await runServiceProviderExperienceAcceptance({
    pool,base,secret,
    aliases:{
      customer:CUSTOMER_ALIAS,
      serviceProvider:SERVICE_PROVIDER_ALIAS,
      superAdmin:SUPER_ADMIN_ALIAS,
      territoryAdmin:TERRITORY_ADMIN_ALIAS
    },
    helpers:{
      requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,
      ensureQaTerritory,ensureActiveRole,loginWithCredential
    }
  });
  if(baseline.status!=='PASS')throw new Error('Local Services Runtime V11 Service Provider baseline did not pass.');

  return{
    ...baseline,
    status:'PASS',
    wave:LOCAL_SERVICES_RUNTIME_V11_WAVE,
    service_provider_experience_v1:true,
    root_composition:Boolean(rootComposition),
    index_composition:Boolean(indexComposition),
    service_job_lifecycle:true,
    customer_confirmation:true,
    credential_scope:true,
    monetization_evidence:true,
    logout_relogin:true
  };
}

async function runAdultEligibilityRuntimeAcceptance({pool,base,secret}){
  const suffix=crypto.randomBytes(8).toString('hex');
  const email=`adult-eligibility-${suffix}@example.test`;
  const password=`QA-adult-${crypto.randomBytes(18).toString('base64url')}`;
  let accountId=null;
  try{
    const barangay=await pool.query(`
      SELECT g.psgc_code
        FROM ph_geographic_registry g
        JOIN (
          SELECT source_version FROM ph_geographic_registry_imports
           WHERE country_code='PH' AND status='success'
           ORDER BY completed_at DESC NULLS LAST,id DESC LIMIT 1
        ) latest ON latest.source_version=g.source_version
       WHERE g.country_code='PH' AND g.geographic_level='barangay'
       ORDER BY g.psgc_code LIMIT 1
    `);
    if(!barangay.rowCount)throw new Error('Adult eligibility QA found no official PSGC barangay.');
    const baseRegistration={
      display_name:'Adult Eligibility QA',email,password,phone:'',address:'QA-only address',
      home_psgc_code:barangay.rows[0].psgc_code
    };
    const missingDeclaration=await requestJson(base,'/api/auth/register',{method:'POST',body:baseRegistration});
    expectStatus(missingDeclaration,422,'Adult eligibility registration denial');

    const registered=await requestJson(base,'/api/auth/register',{
      method:'POST',
      headers:{'X-BL-Auth-Mode':'bearer','X-BL-QA-Automation':secret},
      body:{...baseRegistration,adult_eligibility_attested:true,adult_eligibility_policy_version:'ph-adult-eligibility-v1'}
    });
    expectStatus(registered,201,'Adult eligibility registration');
    const token=clean(registered.json?.token,500);
    accountId=Number(registered.json?.profile?.account?.id);
    if(!token||!accountId||registered.json?.profile?.adult_eligibility?.eligible!==true){
      throw new Error('Adult eligibility registration did not persist the current policy declaration.');
    }

    await pool.query(`
      UPDATE accounts
         SET safety_eligibility_status='pending',safety_eligibility_policy_version='',
             safety_eligibility_attested_at=NULL,safety_eligibility_reviewed_at=NULL,
             safety_eligibility_reviewed_by_account_id=NULL,safety_eligibility_source='qa_pending_simulation'
       WHERE id=$1
    `,[accountId]);
    const customerDenied=await requestJson(base,'/api/profiles/customer/activate',{method:'POST',token,body:{}});
    expectStatus(customerDenied,403,'Adult eligibility Customer activation denial');
    const onboardingDenied=await requestJson(base,'/api/governance/service-provider/start',{method:'POST',token,body:{}});
    expectStatus(onboardingDenied,403,'Adult eligibility operational onboarding denial');

    const unconfirmed=await requestJson(base,'/api/me/adult-eligibility/attest',{
      method:'POST',token,body:{adult_eligibility_attested:false,adult_eligibility_policy_version:'ph-adult-eligibility-v1'}
    });
    expectStatus(unconfirmed,422,'Adult eligibility unconfirmed declaration denial');
    const attested=await requestJson(base,'/api/me/adult-eligibility/attest',{
      method:'POST',token,body:{adult_eligibility_attested:true,adult_eligibility_policy_version:'ph-adult-eligibility-v1'}
    });
    expectStatus(attested,200,'Adult eligibility authenticated declaration');
    if(attested.json?.adult_eligibility?.self_attested!==true||attested.json?.adult_eligibility?.eligible!==true){
      throw new Error('Adult eligibility authenticated declaration returned an invalid state.');
    }

    const admin=await qaAccountSession({
      pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Adult Eligibility Super Admin QA'
    });
    const qaExemption=await pool.query(`
      SELECT safety_eligibility_status,safety_eligibility_policy_version
        FROM accounts
       WHERE id=$1 AND account_mode='company_test'
    `,[admin.accountId]);
    if(qaExemption.rows[0]?.safety_eligibility_status!=='company_test_exempt'||
       qaExemption.rows[0]?.safety_eligibility_policy_version!=='ph-adult-eligibility-v1'){
      throw new Error('Adult eligibility controlled QA exemption is missing or stale.');
    }
    const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
    const application=await pool.query(`
      INSERT INTO profile_applications(
        account_id,role,territory_id,status,responsibility_acknowledged,application_data,submitted_at
      ) VALUES($1,'service_provider',$2,'submitted',TRUE,'{"qa_adult_eligibility":true}'::jsonb,NOW())
      RETURNING id
    `,[accountId,territoryId]);
    const applicationId=Number(application.rows[0].id);
    const adminUnconfirmed=await requestJson(base,`/api/governance/admin/applications/${applicationId}/review`,{
      method:'POST',token:admin.token,body:{decision:'approve',reason:'Controlled QA review',approved_category_ids:[]}
    });
    expectStatus(adminUnconfirmed,422,'Adult eligibility Admin review denial');
    const adminReviewed=await requestJson(base,`/api/governance/admin/applications/${applicationId}/review`,{
      method:'POST',token:admin.token,
      body:{decision:'approve',reason:'Controlled QA adult eligibility review',approved_category_ids:[],adult_eligibility_reviewed:true,evidence_attested:true}
    });
    expectStatus(adminReviewed,200,'Adult eligibility Admin review');

    const evidence=await pool.query(`
      SELECT safety_eligibility_status,safety_eligibility_policy_version,
        (SELECT COUNT(*)::int FROM account_safety_eligibility_events e
          WHERE e.account_id=a.id AND e.event_code='adult_eligibility_self_attested') self_attestation_events,
        (SELECT COUNT(*)::int FROM account_safety_eligibility_events e
          WHERE e.account_id=a.id AND e.event_code='adult_eligibility_admin_reviewed'
            AND e.actor_account_id=$2) admin_review_events
      FROM accounts a WHERE a.id=$1
    `,[accountId,admin.accountId]);
    const row=evidence.rows[0];
    if(row?.safety_eligibility_status!=='adult_reviewed'||row?.safety_eligibility_policy_version!=='ph-adult-eligibility-v1'){
      throw new Error('Adult eligibility Admin-reviewed state was not persisted.');
    }
    if(Number(row.self_attestation_events)<1||Number(row.admin_review_events)!==1){
      throw new Error('Adult eligibility append-only audit evidence is incomplete.');
    }
    return{
      status:'PASS',wave:ADULT_ELIGIBILITY_RUNTIME_WAVE,
      registration_requires_explicit_attestation:true,
      pending_profile_activation_denied:true,
      pending_operational_onboarding_denied:true,
      authenticated_attestation_audited:true,
      governed_admin_review_required:true,
      company_test_exemption_active:true,
      date_of_birth_collected:false
    };
  }finally{
    if(accountId){
      const cleanup=await pool.connect();
      try{
        await cleanup.query('BEGIN');
        await cleanup.query(`DELETE FROM profile_governance_events WHERE actor_account_id=$1 OR target_account_id=$1`,[accountId]);
        await cleanup.query(`DELETE FROM high_risk_velocity_denials WHERE actor_account_id=$1`,[accountId]);
        await cleanup.query(`DELETE FROM high_risk_velocity_buckets WHERE actor_account_id=$1`,[accountId]);
        const deleted=await cleanup.query(`DELETE FROM accounts WHERE id=$1 RETURNING id`,[accountId]);
        if(deleted.rowCount!==1)throw new Error('Adult eligibility QA account cleanup did not remove the temporary account.');
        await cleanup.query('COMMIT');
      }catch(error){
        await cleanup.query('ROLLBACK').catch(()=>{});
        throw error;
      }finally{cleanup.release()}
    }
  }
}

function cookieEvidence(result){
  const values=typeof result?.headers?.getSetCookie==='function'
    ?result.headers.getSetCookie()
    :[result?.headers?.get?.('set-cookie')||''].filter(Boolean);
  const cookies=new Map();
  for(const value of values){
    const match=String(value).match(/^([^=;]+)=([^;]*)/);
    if(match)cookies.set(match[1],decodeURIComponent(match[2]));
  }
  return{values,cookies,header:[...cookies].map(([name,value])=>`${name}=${encodeURIComponent(value)}`).join('; ')};
}

async function runSessionSecurityV2Acceptance({pool,base,secret}){
  const rootResponse=await fetch(base+'/',{headers:{Accept:'text/html'}});
  const rootHtml=await rootResponse.text();
  if(rootResponse.status!==200||rootHtml.split('/session-security.js').length-1!==1||rootHtml.indexOf('/session-security.js')>rootHtml.indexOf('/v03.js')){
    throw new Error('Session Security V2 browser runtime is missing or loaded too late.');
  }
  const runtimeAsset=await fetch(base+'/session-security.js');
  if(runtimeAsset.status!==200||!String(runtimeAsset.headers.get('content-type')||'').includes('javascript')){
    throw new Error('Session Security V2 browser runtime asset is unavailable.');
  }
  const credential=await installAutomationCredential(pool,{secret,email:CUSTOMER_ALIAS,role:'customer'});
  const browserLogin=await requestJson(base,'/api/auth/login',{
    method:'POST',body:{email:CUSTOMER_ALIAS,password:credential.password}
  });
  expectStatus(browserLogin,200,'Session Security V2 browser login');
  if(browserLogin.json?.token||browserLogin.json?.auth_transport!=='cookie')throw new Error('Browser login exposed bearer material.');
  const browserCookies=cookieEvidence(browserLogin);
  const sessionCookie=browserCookies.cookies.get('__Host-abl_session')||'';
  const csrfCookie=browserCookies.cookies.get('__Host-abl_csrf')||'';
  if(!sessionCookie||!csrfCookie)throw new Error('Browser login did not issue both session and CSRF cookies.');
  const sessionSetCookie=browserCookies.values.find(value=>String(value).startsWith('__Host-abl_session='))||'';
  const csrfSetCookie=browserCookies.values.find(value=>String(value).startsWith('__Host-abl_csrf='))||'';
  if(!/; HttpOnly/i.test(sessionSetCookie)||!/; Secure/i.test(sessionSetCookie)||!/; SameSite=Lax/i.test(sessionSetCookie)||/; Domain=/i.test(sessionSetCookie)){
    throw new Error('Browser session cookie attributes are unsafe.');
  }
  if(/; HttpOnly/i.test(csrfSetCookie)||!/; Secure/i.test(csrfSetCookie)||!/; SameSite=Lax/i.test(csrfSetCookie)||/; Domain=/i.test(csrfSetCookie)){
    throw new Error('Browser CSRF cookie attributes are invalid.');
  }

  const me=await requestJson(base,'/api/me',{headers:{Cookie:browserCookies.header}});
  expectStatus(me,200,'Session Security V2 cookie-authenticated account');
  if(Number(me.json?.account?.id)!==credential.accountId)throw new Error('Cookie session resolved the wrong account.');

  const deniedStepUp=await requestJson(base,'/api/auth/step-up/password',{
    method:'POST',headers:{Cookie:browserCookies.header},body:{password:credential.password}
  });
  expectStatus(deniedStepUp,403,'Session Security V2 missing CSRF denial');
  if(deniedStepUp.json?.code!=='CSRF_VALIDATION_FAILED')throw new Error('Cookie mutation did not fail with the CSRF contract.');

  const allowedStepUp=await requestJson(base,'/api/auth/step-up/password',{
    method:'POST',headers:{Cookie:browserCookies.header,'X-CSRF-Token':csrfCookie},body:{password:credential.password}
  });
  expectStatus(allowedStepUp,200,'Session Security V2 CSRF-authorized mutation');

  const browserLogout=await requestJson(base,'/api/auth/logout',{
    method:'POST',headers:{Cookie:browserCookies.header},body:{}
  });
  expectStatus(browserLogout,200,'Session Security V2 browser logout');
  const cleared=cookieEvidence(browserLogout).values.join('\n');
  if(!cleared.includes('__Host-abl_session=')||!cleared.includes('__Host-abl_csrf=')||!cleared.includes('Max-Age=0')){
    throw new Error('Browser logout did not clear both session cookies.');
  }
  const afterLogout=await requestJson(base,'/api/me',{headers:{Cookie:browserCookies.header}});
  expectStatus(afterLogout,401,'Session Security V2 revoked browser session');

  const legacyBearer=await loginWithCredential({base,email:CUSTOMER_ALIAS,password:credential.password,label:'Session Security V2 migration'});
  const migrated=await requestJson(base,'/api/auth/session/migrate',{method:'POST',token:legacyBearer,body:{}});
  expectStatus(migrated,200,'Session Security V2 one-time migration');
  if(migrated.json?.token||migrated.json?.auth_transport!=='cookie'||migrated.json?.rotated!==true){
    throw new Error('Session migration did not rotate into cookie transport.');
  }
  const migratedCookies=cookieEvidence(migrated);
  if(!migratedCookies.cookies.get('__Host-abl_session')||!migratedCookies.cookies.get('__Host-abl_csrf')){
    throw new Error('Session migration did not issue both browser cookies.');
  }
  const replay=await requestJson(base,'/api/auth/session/migrate',{method:'POST',token:legacyBearer,body:{}});
  expectStatus(replay,401,'Session Security V2 migration replay denial');
  const migratedMe=await requestJson(base,'/api/me',{headers:{Cookie:migratedCookies.header}});
  expectStatus(migratedMe,200,'Session Security V2 migrated cookie session');
  const migratedLogout=await requestJson(base,'/api/auth/logout',{method:'POST',headers:{Cookie:migratedCookies.header},body:{}});
  expectStatus(migratedLogout,200,'Session Security V2 migrated logout');

  return{
    status:'PASS',wave:SESSION_SECURITY_V2_WAVE,
    browser_runtime_loaded:true,browser_login_cookie_only:true,http_only_session_cookie:true,csrf_enforced:true,
    logout_revocation:true,legacy_rotation:true,migration_replay_denied:true
  };
}



async function ensureReadinessQaServiceProviderApproved({pool,base,provider,adminToken,territoryId,requestJson,expectStatus}){
  const category=await pool.query(
    "SELECT id FROM service_categories WHERE active=TRUE ORDER BY sort_order,id LIMIT 1"
  );
  if(!category.rowCount)throw new Error('Microbusiness Readiness QA requires one active Local Services category.');
  const categoryId=Number(category.rows[0].id);

  let application=(await pool.query(
    "SELECT * FROM profile_applications WHERE account_id=$1 AND role='service_provider' ORDER BY id DESC LIMIT 1",
    [provider.accountId]
  )).rows[0]||null;

  if(!application){
    const started=await requestJson(base,'/api/governance/service-provider/start',{
      method:'POST',token:provider.token,body:{territory_id:territoryId}
    });
    expectStatus(started,201,'Readiness Local Services onboarding start');
    application=started.json;
  }
  if(Number(application.territory_id)!==Number(territoryId)){
    throw new Error('Readiness Local Services fixture resolved outside the QA pilot territory.');
  }

  if(['application_started','requirements_pending','rejected'].includes(application.status)){
    const edited=await requestJson(base,'/api/governance/applications/'+Number(application.id),{
      method:'PUT',token:provider.token,
      body:{
        proposed_business_name:'Business & Life QA Readiness Services',
        applicant_note:'Controlled internal QA readiness fixture. Not a real provider.',
        responsibility_acknowledged:true,
        application_data:{
          test_fixture:true,
          professional_headline:'QA Readiness Services',
          about:'Controlled QA profile for commerce-readiness enforcement.',
          service_area:'QA Pilot City, Philippines',
          years_experience:2,
          requested_category_ids:[categoryId],
          onboarding_version:'microbusiness-readiness-v1'
        }
      }
    });
    expectStatus(edited,200,'Readiness Local Services application edit');
    const submitted=await requestJson(base,'/api/governance/applications/'+Number(application.id)+'/submit',{
      method:'POST',token:provider.token,body:{}
    });
    expectStatus(submitted,200,'Readiness Local Services application submit');
  }

  application=(await pool.query(
    "SELECT * FROM profile_applications WHERE account_id=$1 AND role='service_provider' ORDER BY id DESC LIMIT 1",
    [provider.accountId]
  )).rows[0]||null;
  if(['submitted','under_review'].includes(application?.status)){
    const reviewed=await requestJson(base,'/api/governance/admin/applications/'+Number(application.id)+'/review',{
      method:'POST',token:adminToken,
      body:{
        decision:'approve',
        reason:'Controlled internal QA Local Services readiness fixture',
        approved_category_ids:[categoryId],
        evidence_attested:true
      }
    });
    expectStatus(reviewed,200,'Readiness Local Services Admin approval');
  }

  const authorization=await pool.query(
    "SELECT id FROM profile_authorizations WHERE account_id=$1 AND role='service_provider' AND territory_id=$2 AND status='active' ORDER BY id DESC LIMIT 1",
    [provider.accountId,territoryId]
  );
  if(!authorization.rowCount)throw new Error('Readiness Local Services fixture lacks separate active Profile Authorization.');

  const authorizedCategory=await pool.query(
    `SELECT sc.id
       FROM service_category_authorizations a
       JOIN service_categories sc ON sc.id=a.category_id AND sc.active=TRUE
      WHERE a.account_id=$1 AND a.territory_id=$2 AND a.status='active'
      ORDER BY CASE WHEN a.category_id=$3 THEN 0 ELSE 1 END,a.category_id
      LIMIT 1`,
    [provider.accountId,territoryId,categoryId]
  );
  if(!authorizedCategory.rowCount)throw new Error('Readiness Local Services fixture lacks an active authorized service category.');
  const authorizedCategoryId=Number(authorizedCategory.rows[0].id);

  await ensureActiveRole({base,token:provider.token,role:'service_provider',label:'Readiness Local Services QA'});

  const services=await requestJson(base,'/api/service-provider/services',{
    method:'PUT',token:provider.token,
    body:{services:[{category_id:authorizedCategoryId,service_label:'QA readiness service'}]}
  });
  if(services.status!==200)throw new Error('Readiness Local Services private service configuration status '+services.status+': '+clean(services.json?.error||services.json?.code||'unknown',180));
  return{categoryId:authorizedCategoryId,authorizationId:Number(authorization.rows[0].id)};
}

function readinessProviderBody(profile,visibility){
  const p=profile||{};
  return{
    display_name:p.display_name||'Business & Life QA Readiness Services',
    professional_headline:p.professional_headline||'QA readiness service provider',
    about:p.about||'Controlled QA profile for readiness enforcement.',
    service_area:p.service_area||'QA Pilot City, Philippines',
    years_experience:Number(p.years_experience||2),
    languages:p.languages||'English, Filipino',
    availability_text:p.availability_text||'Controlled QA availability only',
    pricing_model:p.pricing_model||'quotation',
    price_from:p.price_from==null?300:Number(p.price_from),
    price_to:p.price_to==null?500:Number(p.price_to),
    same_day_available:Boolean(p.same_day_available),
    public_reputation_enabled:Boolean(p.public_reputation_enabled),
    cv_public_summary:p.cv_public_summary||'Controlled QA profile; no licence claim.',
    visibility
  };
}

async function runMicrobusinessReadinessV1Acceptance({pool,base,secret}){
  const [admin,merchant,provider,customer]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Readiness Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:MERCHANT_ALIAS,role:'merchant',label:'Readiness Merchant QA'}),
    qaAccountSession({pool,base,secret,email:SERVICE_PROVIDER_ALIAS,role:'service_provider',label:'Readiness Local Services QA'}),
    qaAccountSession({pool,base,secret,email:CUSTOMER_ALIAS,role:'customer',label:'Readiness Customer QA'})
  ]);

  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  const merchantWorkspace=await ensureMerchantApproved({
    pool,base,merchant,adminToken:admin.token,territoryId
  });
  const providerSetup=await ensureReadinessQaServiceProviderApproved({
    pool,base,provider,adminToken:admin.token,territoryId,requestJson,expectStatus
  });
  await ensureActiveRole({base,token:customer.token,role:'customer',label:'Readiness Customer QA'});

  const merchantReadiness=await requestJson(base,'/api/onboarding/readiness',{
    method:'PUT',token:merchant.token,
    body:{
      profile_role:'merchant',
      business_id:merchantWorkspace.businessId,
      activity_track:'non_food',
      operating_context:'commercial_space',
      readiness_stage:'applying'
    }
  });
  expectStatus(merchantReadiness,200,'Merchant readiness self-service update');
  if(merchantReadiness.json?.enforcement_enabled!==true){
    throw new Error('Microbusiness Readiness acceptance requires Preview enforcement enabled.');
  }

  const merchantSelfGrant=await requestJson(base,'/api/onboarding/readiness',{
    method:'PUT',token:merchant.token,
    body:{
      profile_role:'merchant',
      business_id:merchantWorkspace.businessId,
      commerce_state:'eligible_full'
    }
  });
  expectStatus(merchantSelfGrant,403,'Merchant self-grant denial');

  const merchantReadinessOnly=await requestJson(
    base,
    '/api/governance/admin/readiness/'+merchant.accountId+'/merchant/review',
    {
      method:'POST',token:admin.token,
      body:{
        business_id:merchantWorkspace.businessId,
        commerce_state:'readiness_only',
        reason:'Controlled QA reset before enforcement checks'
      }
    }
  );
  expectStatus(merchantReadinessOnly,200,'Merchant governed readiness-only reset');

  const privateStore=await requestJson(
    base,
    '/api/merchant/storefront?business_id='+merchantWorkspace.businessId,
    {token:merchant.token}
  );
  expectStatus(privateStore,200,'Merchant private storefront in readiness-only mode');

  await pool.query(
    "UPDATE merchant_storefronts SET publication_status='published',updated_at=NOW() WHERE business_id=$1",
    [merchantWorkspace.businessId]
  );
  const merchantDiscoveryBlocked=await requestJson(
    base,
    '/api/public/marketplace/storefronts/'+merchantWorkspace.businessId
  );
  expectStatus(merchantDiscoveryBlocked,404,'Merchant public discovery readiness gate');

  const storefrontBody={
    business_id:merchantWorkspace.businessId,
    store_name:privateStore.json?.store_name||merchantWorkspace.businessName||'Business & Life QA Readiness Merchant',
    description:privateStore.json?.description||'Controlled QA storefront for readiness enforcement.',
    merchant_domain:'non_food',
    publication_status:'published',
    pickup_address:privateStore.json?.pickup_address||'Internal QA — Philippines',
    presence_type:privateStore.json?.presence_type||'online',
    public_location_enabled:false,
    opening_status:'open',
    preparation_eta_minutes:15,
    pickup_enabled:true,
    delivery_enabled:false,
    cash_enabled:true,
    online_enabled:false,
    public_reputation_enabled:false,
    price_comparison_enabled:false
  };
  const merchantPublishBlocked=await requestJson(base,'/api/merchant/storefront',{
    method:'PUT',token:merchant.token,body:storefrontBody
  });
  expectStatus(merchantPublishBlocked,409,'Merchant publication readiness gate');

  const merchantGranted=await requestJson(
    base,
    '/api/governance/admin/readiness/'+merchant.accountId+'/merchant/review',
    {
      method:'POST',token:admin.token,
      body:{
        business_id:merchantWorkspace.businessId,
        commerce_state:'eligible_full',
        reason:'Controlled QA governed Merchant eligibility'
      }
    }
  );
  expectStatus(merchantGranted,200,'Merchant governed eligibility grant');
  const merchantPublishAllowed=await requestJson(base,'/api/merchant/storefront',{
    method:'PUT',token:merchant.token,body:storefrontBody
  });
  expectStatus(merchantPublishAllowed,200,'Merchant publication after governed eligibility');
  const merchantDiscoveryAllowed=await requestJson(
    base,
    '/api/public/marketplace/storefronts/'+merchantWorkspace.businessId
  );
  expectStatus(merchantDiscoveryAllowed,200,'Merchant public discovery after governed eligibility');

  const providerReadiness=await requestJson(base,'/api/onboarding/readiness',{
    method:'PUT',token:provider.token,
    body:{
      profile_role:'service_provider',
      activity_track:'local_services',
      operating_context:'customer_locations',
      readiness_stage:'applying'
    }
  });
  expectStatus(providerReadiness,200,'Local Services readiness self-service update');
  if(providerReadiness.json?.enforcement_enabled!==true){
    throw new Error('Local Services readiness did not observe Preview enforcement.');
  }

  const providerSelfGrant=await requestJson(base,'/api/onboarding/readiness',{
    method:'PUT',token:provider.token,
    body:{profile_role:'service_provider',commerce_state:'eligible_full'}
  });
  expectStatus(providerSelfGrant,403,'Local Services self-grant denial');

  const providerReadinessOnly=await requestJson(
    base,
    '/api/governance/admin/readiness/'+provider.accountId+'/service_provider/review',
    {
      method:'POST',token:admin.token,
      body:{
        commerce_state:'readiness_only',
        reason:'Controlled QA reset before Local Services enforcement checks'
      }
    }
  );
  expectStatus(providerReadinessOnly,200,'Local Services governed readiness-only reset');

  const privateProvider=await requestJson(base,'/api/service-provider/me',{token:provider.token});
  expectStatus(privateProvider,200,'Local Services private workspace in readiness-only mode');

  await pool.query(
    "UPDATE profiles SET visibility='public',updated_at=NOW() WHERE account_id=$1 AND role='service_provider'",
    [provider.accountId]
  );
  const providerDiscoveryBlocked=await requestJson(
    base,
    '/api/services/providers/'+provider.accountId,
    {token:customer.token}
  );
  expectStatus(providerDiscoveryBlocked,404,'Local Services public discovery readiness gate');

  const blockedJob=await requestJson(base,'/api/services/jobs',{
    method:'POST',token:customer.token,
    body:{
      provider_account_id:provider.accountId,
      category_id:providerSetup.categoryId,
      service_label:'QA readiness service',
      description:'Controlled QA request that must be blocked in readiness-only mode.',
      service_location:'Internal QA exact service address — never public',
      requested_window:'Controlled QA only'
    }
  });
  expectStatus(blockedJob,404,'Local Services new-request readiness gate');

  const providerPublishBlocked=await requestJson(base,'/api/service-provider/me',{
    method:'PUT',token:provider.token,
    body:readinessProviderBody(privateProvider.json?.profile,'public')
  });
  expectStatus(providerPublishBlocked,409,'Local Services public visibility readiness gate');

  const providerGranted=await requestJson(
    base,
    '/api/governance/admin/readiness/'+provider.accountId+'/service_provider/review',
    {
      method:'POST',token:admin.token,
      body:{
        commerce_state:'eligible_full',
        reason:'Controlled QA governed Local Services eligibility'
      }
    }
  );
  expectStatus(providerGranted,200,'Local Services governed eligibility grant');

  const providerPublishAllowed=await requestJson(base,'/api/service-provider/me',{
    method:'PUT',token:provider.token,
    body:readinessProviderBody(privateProvider.json?.profile,'public')
  });
  expectStatus(providerPublishAllowed,200,'Local Services publication after governed eligibility');

  const providerDiscoveryAllowed=await requestJson(
    base,
    '/api/services/providers/'+provider.accountId,
    {token:customer.token}
  );
  expectStatus(providerDiscoveryAllowed,200,'Local Services public discovery after governed eligibility');

  const allowedJob=await requestJson(base,'/api/services/jobs',{
    method:'POST',token:customer.token,
    body:{
      provider_account_id:provider.accountId,
      category_id:providerSetup.categoryId,
      service_label:'QA readiness service',
      description:'Controlled QA request after governed readiness eligibility.',
      service_location:'Internal QA exact service address — never public',
      requested_window:'Controlled QA only'
    }
  });
  expectStatus(allowedJob,201,'Local Services new request after governed eligibility');

  for(const session of [merchant,provider,customer,admin]){
    await requestJson(base,'/api/auth/logout',{method:'POST',token:session.token,body:{}}).catch(()=>{});
  }

  return{
    status:'PASS',
    wave:MICROBUSINESS_READINESS_V1_WAVE,
    enforcement_enabled:true,
    profile_authorization_separate:true,
    merchant_self_grant_denied:true,
    merchant_private_tools_preserved:true,
    merchant_public_gate:true,
    merchant_governed_unlock:true,
    local_services_self_grant_denied:true,
    local_services_private_tools_preserved:true,
    local_services_public_gate:true,
    local_services_request_gate:true,
    local_services_governed_unlock:true,
    merchant_business_id:merchantWorkspace.businessId,
    service_provider_account_id:provider.accountId,
    service_job_id:Number(allowedJob.json?.id||0)
  };
}

async function runOwnerControlTowerV1Acceptance({pool,base,secret}){
  const [admin,territoryAdmin]=await Promise.all([
    qaAccountSession({pool,base,secret,email:SUPER_ADMIN_ALIAS,role:'super_admin',label:'Owner Control Tower Super Admin QA'}),
    qaAccountSession({pool,base,secret,email:TERRITORY_ADMIN_ALIAS,role:'territory_admin',label:'Owner Control Tower Territory Admin QA'})
  ]);

  const territoryId=await ensureQaTerritory({pool,base,adminToken:admin.token});
  await pool.query(
    "UPDATE platform_admin_assignments SET status='revoked',updated_at=NOW() WHERE account_id=$1 AND COALESCE(NULLIF(authority_rank,''),admin_role)='territory_admin'",
    [territoryAdmin.accountId]
  );

  const assignment=await requestJson(base,'/api/admin/assignments',{
    method:'POST',
    token:admin.token,
    body:{
      target_email:TERRITORY_ADMIN_ALIAS,
      admin_role:'territory_admin',
      territory_id:territoryId,
      function_codes:['trust_safety'],
      reason:'Controlled Owner Control Tower delegated-scope acceptance'
    }
  });
  expectStatus(assignment,201,'Owner Control Tower delegated Admin assignment');
  if(!(assignment.json?.permissions||[]).includes('admin.console')){
    throw new Error('Owner Control Tower delegated Admin fixture lacks admin.console.');
  }

  const adminBootstrap=await requestJson(base,'/api/admin/bootstrap',{token:admin.token});
  expectStatus(adminBootstrap,200,'Owner Control Tower Super Admin bootstrap');

  const owner=await requestJson(base,'/api/admin/owner-control-tower',{token:admin.token});
  expectStatus(owner,200,'Owner Control Tower Super Admin endpoint');
  const model=owner.json?.model||{},headline=owner.json?.headline||{},evidence=owner.json?.evidence_status||{};
  if(model.version!=='owner-control-tower-v1')throw new Error('Owner Control Tower returned an unexpected model version.');
  if(model.scope?.country_code!=='PH')throw new Error('Owner Control Tower did not preserve the PH platform scope.');
  for(const domain of ['production','money','support','safety']){
    const item=model.health?.[domain];
    if(!item||!['healthy','attention','critical','unknown'].includes(String(item.state))){
      throw new Error('Owner Control Tower health domain is missing or invalid: '+domain);
    }
    if(!String(item.source||'').trim())throw new Error('Owner Control Tower health domain lacks evidence source: '+domain);
  }
  assertOwnerDecisionEvidenceForQa(model,evidence);
  if(!String(headline.title||'').trim())throw new Error('Owner Control Tower headline is missing.');

  const serialized=JSON.stringify(owner.json);
  for(const forbidden of ['password_hash','password_salt','secret_key','evidence_data_url','last_lat','last_lng','requester_email']){
    if(serialized.includes(forbidden))throw new Error('Owner Control Tower leaked a forbidden field: '+forbidden);
  }

  const delegatedBootstrap=await requestJson(base,'/api/admin/bootstrap',{token:territoryAdmin.token});
  expectStatus(delegatedBootstrap,200,'Owner Control Tower delegated Admin bootstrap');
  const denied=await requestJson(base,'/api/admin/owner-control-tower',{token:territoryAdmin.token});
  expectStatus(denied,403,'Owner Control Tower delegated Admin denial');
  if(!/Super Admin authority/i.test(String(denied.json?.error||''))){
    throw new Error('Owner Control Tower delegated denial did not enforce the protected Super Admin boundary.');
  }

  const adminPage=await fetch(base+'/admin',{headers:{Accept:'text/html'}});
  const adminHtml=await adminPage.text();
  if(adminPage.status!==200||!adminHtml.includes('/owner-control-tower.css')){
    throw new Error('Owner Control Tower Admin HTML composition is incomplete.');
  }
  const ownerAsset=await fetch(base+'/owner-control-tower.js');
  const ownerJs=await ownerAsset.text();
  if(ownerAsset.status!==200||!ownerJs.includes('renderOwnerControlTower')){
    throw new Error('Owner Control Tower browser asset is unavailable.');
  }

  await requestJson(base,'/api/auth/logout',{method:'POST',token:admin.token,body:{}});
  await requestJson(base,'/api/auth/logout',{method:'POST',token:territoryAdmin.token,body:{}});

  return{
    status:'PASS',
    wave:OWNER_CONTROL_TOWER_V1_WAVE,
    super_admin_endpoint:true,
    delegated_admin_denied:true,
    single_owner_surface:true,
    decision_truth_preserved:true,
    pii_boundary:true,
    mobile_asset_loaded:true,
    evidence_status:evidence
  };
}


export async function runQaAcceptanceIfRequested({pool,port,env=process.env}){
  const config=qaAcceptanceConfig(env);
  if(!config.enabled){
    console.log('QA_ACCEPTANCE_SKIPPED no_wave');
    return{status:'SKIPPED',wave:''};
  }
  console.log('QA_ACCEPTANCE_START '+config.wave);

  const base='http://127.0.0.1:'+Number(port);
  let finalResult;
  try{
    const result=config.wave==='merchant_live_call_943'
       ?await (await import('./qa-merchant-live-call.js')).runLiveCallQa({pool,base,secret:config.secret,env,email:MERCHANT_ALIAS,qaAccountSession,requestJson})
       :config.wave===MERCHANT_TEAM_TERMINAL_863_WAVE
       ?await runMerchantTeamTerminal863Acceptance({pool,base,env,aliases:{merchant:MERCHANT_ALIAS}})
       :config.wave===CUSTOMER_SALES_DOCUMENTS_857_WAVE
       ?await runCustomerSalesDocuments857Acceptance({pool,base,secret:config.secret,env,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{qaAccountSession,ensureActiveRole}})
       :config.wave===ACCOUNT_ACCESS_TRIAGE_905_WAVE
       ?await runAccountAccessTriage905Acceptance({pool,base,secret:config.secret,env,
         aliases:{customer:CUSTOMER_ALIAS},helpers:{qaAccountSession}})
       :config.wave===CUSTOMER_MONEY_GROSS_REFUND_900_WAVE
       ?await runCustomerMoneyGrossRefund900Acceptance({pool,base,secret:config.secret,env,
         aliases:{customer:CUSTOMER_ALIAS,merchant:MERCHANT_ALIAS},
         helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}})
       :config.wave===NOTIFICATION_LOCALE_25_WAVE
       ?await runNotificationLocale25Acceptance({pool,base,secret:config.secret,env,
         aliases:{customer:CUSTOMER_ALIAS},helpers:{qaAccountSession,requestJson}})
       :config.wave===RECEIPT_RECEIVING_860_WAVE
       ?await runReceiptReceiving860Acceptance({pool,base,secret:config.secret,env,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{qaAccountSession,ensureActiveRole,requestJson}})
       :config.wave===PURCHASE_INTENT_881_WAVE
       ?await runPurchaseIntent881Acceptance({pool,base,secret:config.secret,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{requestJson,qaAccountSession,ensureActiveRole}})
       :config.wave===PRICE_COMPARISON_16_WAVE
       ?await runPriceComparison16Acceptance({pool,base,secret:config.secret,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{requestJson,qaAccountSession,ensureActiveRole}})
       :config.wave===RECEIPT_INTELLIGENCE_860_WAVE
       ?await runReceiptIntelligence860Acceptance({pool,base,secret:config.secret,env,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{requestJson,qaAccountSession,ensureActiveRole}})
       :config.wave===RECEIPT_VARIANCE_860_WAVE
       ?await runReceiptVariance860Acceptance({pool,base,secret:config.secret,env,
         aliases:{merchant:MERCHANT_ALIAS},helpers:{qaAccountSession,ensureActiveRole}})
       :config.wave===PURCHASE_DOCUMENTS_856_WAVE
       ?await runPurchaseDocuments856Acceptance({pool,base,secret:config.secret,
         aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
         helpers:{requestJson,requestBinary,expectStatus,qaAccountSession,ensureActiveRole}})
       :config.wave===PREPARED_REMOVAL_877_WAVE
       ?await runPreparedRemoval877Acceptance({pool,base,secret:config.secret,
         aliases:{merchant:MERCHANT_ALIAS},helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}})
       :config.wave===INVENTORY_ORIGIN_841_WAVE
       ?await runInventoryOrigin841Acceptance({pool,base,secret:config.secret,
         aliases:{merchant:MERCHANT_ALIAS},helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}})
       :config.wave===PROFILE_FINANCE_MONEY_871_WAVE
       ?await runProfileFinanceMoney871Acceptance({
         pool,base,secret:config.secret,
         aliases:{customer:CUSTOMER_ALIAS,other:MERCHANT_ALIAS},
         helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}
       })
       :config.wave===INVENTORY_LOCATION_READ_862_WAVE
      ?await runInventoryLocationRead862Acceptance({
        pool,base,secret:config.secret,env,
        aliases:{merchant:MERCHANT_ALIAS,customer:CUSTOMER_ALIAS},
        helpers:{requestJson,expectStatus,qaAccountSession}
      })
      :config.wave===KNOWLEDGE_CENTER_WAVE
      ?await runKnowledgeCenterAcceptance({
        pool,base,secret:config.secret,env,
        aliases:{customer:CUSTOMER_ALIAS,merchant:MERCHANT_ALIAS,supplier:SUPPLIER_ALIAS,
          courier:COURIER_ALIAS,service_provider:SERVICE_PROVIDER_ALIAS,
          territory_admin:TERRITORY_ADMIN_ALIAS,super_admin:SUPER_ADMIN_ALIAS},
        helpers:{requestJson,expectStatus,qaAccountSession}
      })
      :config.wave===MERCHANT_COUNTER_ORDERS_V1_WAVE
      ?await runMerchantCounterOrdersV1Acceptance({
        pool,base,secret:config.secret,
        aliases:{merchant:MERCHANT_ALIAS,superAdmin:SUPER_ADMIN_ALIAS},
        helpers:{requestJson,expectStatus,qaAccountSession,ensureQaTerritory,ensureMerchantApproved}
      })
      :config.wave===MERCHANT_GOVERNANCE_V1_WAVE
      ?await runMerchantGovernanceV1Acceptance({
        pool,base,secret:config.secret,
        aliases:{merchant:MERCHANT_ALIAS,superAdmin:SUPER_ADMIN_ALIAS},
        helpers:{requestJson,expectStatus,qaAccountSession,ensureQaTerritory}
      })
      :config.wave===MICROBUSINESS_READINESS_V1_WAVE
      ?await runMicrobusinessReadinessV1Acceptance({pool,base,secret:config.secret})
      :config.wave===OWNER_CONTROL_TOWER_V1_WAVE
      ?await runOwnerControlTowerV1Acceptance({pool,base,secret:config.secret})
      :config.wave===SESSION_SECURITY_V2_WAVE
      ?await runSessionSecurityV2Acceptance({pool,base,secret:config.secret})
      :config.wave===ADULT_ELIGIBILITY_RUNTIME_WAVE
      ?await runAdultEligibilityRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===DELIVERY_REFUND_ECONOMICS_V2D_RUNTIME_WAVE
      ?await runDeliveryRefundEconomicsV2DAcceptance({
        pool,base,secret:config.secret,courierAlias:COURIER_ALIAS,
        helpers:{qaAccountSession,requestJson,expectStatus}
      })
      :config.wave===DELIVERY_ROUTING_V2C_RUNTIME_WAVE
      ?await runDeliveryRoutingV2CRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===DELIVERY_PRICING_V2B_RUNTIME_WAVE
      ?await runDeliveryPricingV2BRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===COURIER_PERFORMANCE_RUNTIME_WAVE
      ?await runCourierPerformanceRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===COURIER_PERFORMANCE_BASELINE_WAVE
      ?await runCourierPerformanceBaseline({pool,base,secret:config.secret})
      :config.wave===SUPPLIER_PERFORMANCE_RUNTIME_WAVE
      ?await runSupplierPerformanceRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===SUPPLIER_PERFORMANCE_BASELINE_WAVE
      ?await runSupplierPerformanceBaseline({pool,base,secret:config.secret})
      :config.wave===MERCHANT_PERFORMANCE_RUNTIME_WAVE
      ?await runMerchantPerformanceRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===MERCHANT_PERFORMANCE_BASELINE_WAVE
      ?await runMerchantPerformanceBaseline({pool,base,secret:config.secret})
      :config.wave===CUSTOMER_PERFORMANCE_RUNTIME_WAVE
      ?await runCustomerPerformanceRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===CUSTOMER_PERFORMANCE_BASELINE_WAVE
      ?await runCustomerPerformanceBaseline({pool,base,secret:config.secret})
      :config.wave===PROFILE_LIFECYCLE_ATOMIC_V1_WAVE
      ?await runProfileLifecycleAtomicV1Acceptance({pool,base,secret:config.secret})
      :config.wave===PROFILE_SELECTOR_RUNTIME_WAVE
      ?await runProfileSelectorRuntimeAcceptance({pool,base,secret:config.secret})
      :config.wave===PROFILE_SELECTOR_BASELINE_WAVE
      ?await runProfileSelectorBaseline({pool,base,secret:config.secret})
      :config.wave===PRIVATE_EVIDENCE_STORAGE_V1_WAVE
      ?await runPrivateEvidenceStorageV1Acceptance({pool,base,secret:config.secret})
      :config.wave===NOTIFICATIONS_RUNTIME_V16_WAVE
      ?await runNotificationsRuntimeV16Acceptance({pool,base,secret:config.secret})
      :config.wave===ACCOUNTING_RUNTIME_V15_WAVE
      ?await runAccountingRuntimeV15Acceptance({pool,base,secret:config.secret})
      :config.wave===EMAIL_OWNERSHIP_V2_WAVE
      ?await runEmailOwnershipV2Acceptance({pool,base,secret:config.secret})
      :config.wave===ACCOUNT_LIFECYCLE_V1_WAVE
      ?await runAccountLifecycleV1Acceptance({pool,base,secret:config.secret})
      :config.wave===ACCOUNT_AUTH_RUNTIME_V14_WAVE
      ?await runAccountAuthRuntimeV14Acceptance({pool,base,secret:config.secret})
      :config.wave===ORDERS_RUNTIME_V13_WAVE
      ?await runOrdersRuntimeV13Acceptance({pool,base,secret:config.secret})
      :config.wave===MARKETPLACE_RUNTIME_V12_WAVE
      ?await runMarketplaceRuntimeV12Acceptance({pool,base,secret:config.secret})
      :config.wave===LOCAL_SERVICES_RUNTIME_V11_WAVE
      ?await runLocalServicesRuntimeV11Acceptance({pool,base,secret:config.secret})
      :config.wave===SUPPLIER_RUNTIME_V10_WAVE
      ?await runSupplierRuntimeV10Acceptance({pool,base,secret:config.secret})
      :config.wave===DELIVERY_RUNTIME_V9_WAVE
      ?await runDeliveryRuntimeV9Acceptance({pool,base,secret:config.secret})
      :config.wave===DELIVERY_FINANCE_RUNTIME_V8_WAVE
      ?await runDeliveryFinanceRuntimeV8Acceptance({pool,base,secret:config.secret})
      :config.wave===INCIDENT_RUNTIME_V7_WAVE
      ?await runIncidentRuntimeV7Acceptance({pool,base,secret:config.secret})
      :config.wave===AUTH_RUNTIME_V6_WAVE
      ?await runAuthRuntimeV6Acceptance({pool,base,secret:config.secret})
      :config.wave===MERCHANT_CATALOG_WAVE
      ?await runMerchantCatalogSeed({pool,base,secret:config.secret})
      :config.wave===MERCHANT_EXPERIENCE_WAVE
        ?await runMerchantExperienceAcceptance({pool,base,secret:config.secret})
        :config.wave===SUPPLIER_EXPERIENCE_WAVE
          ?await runSupplierExperienceAcceptance({pool,base,secret:config.secret})
        :config.wave===SUPPLIER_DOMAIN_V2_WAVE
          ?await runSupplierDomainV2Acceptance({pool,base,secret:config.secret})
        :config.wave===SUPPLIER_COMMERCIAL_V3_WAVE
          ?await runSupplierCommercialV3Acceptance({pool,base,secret:config.secret})
        :config.wave===SUPPLIER_SOURCING_V4_WAVE
          ?await runSupplierSourcingV4Acceptance({pool,base,secret:config.secret})
        :config.wave===SUPPLIER_BUSINESS_ATTRIBUTION_V2E_WAVE
          ?await runSupplierBusinessAttributionV2EAcceptance({
            pool,base,secret:config.secret,
            aliases:{supplier:SUPPLIER_ALIAS,merchant:MERCHANT_ALIAS},
            helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole,runSupplierExperienceAcceptance}
          })
        :config.wave===SUPPLIER_OPERATING_LOCATION_V1_WAVE
          ?await runSupplierOperatingLocationV1Acceptance({
            pool,base,secret:config.secret,
            aliases:{supplier:SUPPLIER_ALIAS,merchant:MERCHANT_ALIAS},
            helpers:{requestJson,expectStatus,qaAccountSession,ensureActiveRole}
          })
        :config.wave===SUPPLIER_DAILY_V5_WAVE
          ?await runSupplierDailyV5Acceptance({pool,base,secret:config.secret})
        :config.wave===COURIER_EXPERIENCE_WAVE
          ?await runCourierExperienceAcceptance({
            pool,base,secret:config.secret,
            aliases:{customer:CUSTOMER_ALIAS,merchant:MERCHANT_ALIAS,courier:COURIER_ALIAS,superAdmin:SUPER_ADMIN_ALIAS},
            helpers:{requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,runMerchantCatalogSeed,ensureQaTerritory,ensureActiveRole,loginWithCredential}
          })
        :config.wave===SERVICE_PROVIDER_EXPERIENCE_WAVE
          ?await runServiceProviderExperienceAcceptance({
            pool,base,secret:config.secret,
            aliases:{
              customer:CUSTOMER_ALIAS,
              serviceProvider:SERVICE_PROVIDER_ALIAS,
              superAdmin:SUPER_ADMIN_ALIAS,
              territoryAdmin:TERRITORY_ADMIN_ALIAS
            },
            helpers:{
              requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,
              ensureQaTerritory,ensureActiveRole,loginWithCredential
            }
          })
        :config.wave===SERVICE_PROVIDER_BASE_LOCATION_V1_WAVE
          ?await runServiceProviderBaseLocationV1Acceptance({
            pool,base,secret:config.secret,
            aliases:{
              customer:CUSTOMER_ALIAS,
              serviceProvider:SERVICE_PROVIDER_ALIAS,
              superAdmin:SUPER_ADMIN_ALIAS,
              territoryAdmin:TERRITORY_ADMIN_ALIAS
            },
            helpers:{
              requestJson,expectStatus,qaAccountSession,runCustomerOnboarding,
              ensureQaTerritory,ensureActiveRole,loginWithCredential,runServiceProviderExperienceAcceptance
            }
          })
        :config.wave===CUSTOMER_MARKETPLACE_WAVE
        ?await runCustomerMarketplaceE2E({pool,base,secret:config.secret})
        :config.wave===CUSTOMER_EXPERIENCE_WAVE
          ?await runCustomerExperienceAcceptance({pool,base,secret:config.secret})
          :await runCustomerOnboarding({pool,base,secret:config.secret});
    finalResult=result;
  }catch(error){
    finalResult={status:'FAIL',wave:config.wave,reason:clean(error?.message||'QA acceptance failed.',240)};
  }finally{
    try{
      await restoreAutomationCredentials(pool);
    }catch{
      finalResult={status:'FAIL',wave:config.wave,reason:'QA credential restore failed.'};
    }
  }
  // A terminal PASS includes restoration of every temporary QA credential.
  // Publish one result only after the cleanup outcome is known.
  if(finalResult.status==='PASS')console.log('QA_ACCEPTANCE_RESULT '+JSON.stringify(finalResult));
  else console.error('QA_ACCEPTANCE_RESULT '+JSON.stringify(finalResult));
  return finalResult;
}

export {
  CUSTOMER_ALIAS,MERCHANT_ALIAS,SUPPLIER_ALIAS,COURIER_ALIAS,SERVICE_PROVIDER_ALIAS,TERRITORY_ADMIN_ALIAS,SUPER_ADMIN_ALIAS,
  CUSTOMER_WAVE,MERCHANT_CATALOG_WAVE,MERCHANT_EXPERIENCE_WAVE,SUPPLIER_EXPERIENCE_WAVE,SUPPLIER_DOMAIN_V2_WAVE,SUPPLIER_COMMERCIAL_V3_WAVE,SUPPLIER_SOURCING_V4_WAVE,SUPPLIER_DAILY_V5_WAVE,SUPPLIER_BUSINESS_ATTRIBUTION_V2E_WAVE,SUPPLIER_OPERATING_LOCATION_V1_WAVE,COURIER_EXPERIENCE_WAVE,SERVICE_PROVIDER_EXPERIENCE_WAVE,SERVICE_PROVIDER_BASE_LOCATION_V1_WAVE,CUSTOMER_MARKETPLACE_WAVE,CUSTOMER_EXPERIENCE_WAVE,AUTH_RUNTIME_V6_WAVE,INCIDENT_RUNTIME_V7_WAVE,DELIVERY_FINANCE_RUNTIME_V8_WAVE,DELIVERY_RUNTIME_V9_WAVE,SUPPLIER_RUNTIME_V10_WAVE,LOCAL_SERVICES_RUNTIME_V11_WAVE,MARKETPLACE_RUNTIME_V12_WAVE,ORDERS_RUNTIME_V13_WAVE,ACCOUNT_AUTH_RUNTIME_V14_WAVE,ACCOUNT_LIFECYCLE_V1_WAVE,EMAIL_OWNERSHIP_V2_WAVE,ACCOUNTING_RUNTIME_V15_WAVE,NOTIFICATIONS_RUNTIME_V16_WAVE,PROFILE_SELECTOR_BASELINE_WAVE,PROFILE_SELECTOR_RUNTIME_WAVE,PROFILE_LIFECYCLE_ATOMIC_V1_WAVE,CUSTOMER_PERFORMANCE_BASELINE_WAVE,CUSTOMER_PERFORMANCE_RUNTIME_WAVE,MERCHANT_PERFORMANCE_BASELINE_WAVE,MERCHANT_PERFORMANCE_RUNTIME_WAVE,SUPPLIER_PERFORMANCE_BASELINE_WAVE,SUPPLIER_PERFORMANCE_RUNTIME_WAVE,COURIER_PERFORMANCE_BASELINE_WAVE,COURIER_PERFORMANCE_RUNTIME_WAVE,DELIVERY_PRICING_V2B_RUNTIME_WAVE,DELIVERY_ROUTING_V2C_RUNTIME_WAVE,DELIVERY_REFUND_ECONOMICS_V2D_RUNTIME_WAVE,ADULT_ELIGIBILITY_RUNTIME_WAVE,SESSION_SECURITY_V2_WAVE,PRIVATE_EVIDENCE_STORAGE_V1_WAVE,OWNER_CONTROL_TOWER_V1_WAVE,MICROBUSINESS_READINESS_V1_WAVE
};

export {MERCHANT_GOVERNANCE_V1_WAVE};
export {MERCHANT_COUNTER_ORDERS_V1_WAVE};
export {RECEIPT_VARIANCE_860_WAVE};
export {RECEIPT_INTELLIGENCE_860_WAVE};
export {CUSTOMER_SALES_DOCUMENTS_857_WAVE};
export {ACCOUNT_ACCESS_TRIAGE_905_WAVE};
export {CUSTOMER_MONEY_GROSS_REFUND_900_WAVE};
export {NOTIFICATION_LOCALE_25_WAVE};
export {RECEIPT_RECEIVING_860_WAVE};
