import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {hashOperatorPin} from '../merchant-team-operators.js';
import {installMerchantTeamTerminalRoutes,staffOrderCatalog} from '../merchant-team-terminal-routes.js';
import {TERMINAL_COOKIE,terminalCsrf} from '../merchant-team-terminal-core.js';
const secret='test-terminal-session-secret-very-long-for-HMAC';
const token=crypto.randomBytes(36).toString('base64url');
const workerId='12ada236-d4ae-4d4f-8410-c2f2b7cbacfa';
const current=new Date('2026-10-31T10:00:00Z');
function rig({terminal=true,ai=true,create=false,role='order_operator',sessionActive=()=>true,
  catalogLoader=null,ordersLoader=null,queryOverride=null}={}){
 const handlers=new Map(),routes=[];
 const method=verb=>(path,...args)=>{handlers.set(`${verb} ${path}`,args.at(-1));routes.push(`${verb} ${path}`)};
 const app={get:method('GET'),post:method('POST')};
 const calls=[];let sessionEnded=false;
 const db={async connect(){return{query:db.query.bind(db),release(){}}},async query(sql,args=[]){
   calls.push({sql,args});
   const text=String(sql);
   if(queryOverride){const result=await queryOverride(text,args);if(result!==undefined)return result;}
   if(text==='SELECT clock_timestamp() AS terminal_now')return{rows:[{terminal_now:current}],rowCount:1};
   if(text.includes('FROM merchant_team_terminal_sessions s')){
     if(sessionEnded||!sessionActive())return{rows:[],rowCount:0};
     return{rows:[{
     session_id:'b46c7223-4d08-4dfa-8aa4-f8667e5a1c21',business_id:7,owner_account_id:31,
     operator_id:workerId,display_name:'Mother',role,is_active:true,operator_revoked:null,
     session_revoked:null,session_expires_at:new Date('2026-10-31T18:00:00Z'),operator_expires_at:null
   }],rowCount:1};
   }
   if(text.startsWith('UPDATE merchant_team_terminal_sessions SET revoked_at')){
     if(sessionEnded)return{rows:[],rowCount:0};
     sessionEnded=true;
     return{rows:[{id:'b46c7223-4d08-4dfa-8aa4-f8667e5a1c21',business_id:7,
       owner_account_id:31,operator_id:workerId}],rowCount:1};
   }
   return{rows:[],rowCount:0};
 }};
 const config={MERCHANT_TEAM_ENABLED:'1',MERCHANT_TEAM_TERMINAL_ENABLED:terminal?'1':'0',
   ORDER_VOICE_AI_ENABLED:ai?'1':'0',MERCHANT_TEAM_ORDER_CREATE_ENABLED:create?'1':'0'};
 installMerchantTeamTerminalRoutes(app,{db,env:config,requireMerchant:async()=>{throw Object.assign(new Error('Forbidden'),{status:403})},
   secret,pepper:'pin-pepper-for-testing-must-be-long',tokenSecret:'owner-secret-for-testing-must-be-long',now:()=>current,
   catalogForBusiness:async id=>{calls.push({catalog:id});return catalogLoader?
     catalogLoader(id):[{id:10,name:'Adobo',source_kind:'marketplace_product',selling_price:129,unit_cost:83,inventory_id:981,active:true,available:true}]},
   listOrdersForBusiness:async id=>{calls.push({orders:id});return ordersLoader?
     ordersLoader(id):[{id:1,order_number:'BL-1',order_status:'preparing',payment_status:'unpaid',total:'129',customer_contact:'private-email'}]},
   interpretTurn:async()=>({operations:[{action:'readback'}]}),
   applyTurn:({businessId,sessionId,previousDraft})=>({draft:previousDraft||{business_id:businessId,session_id:sessionId,lines:[]}}),
   chargeAiQuota:async()=>{},quoteForDraft:async args=>{
     calls.push({quote:args});return{status:'quote_only',quote:{total_centavos:12900}};
   }
 });
 const request=async(verb,path,{body={},cookie=`${TERMINAL_COOKIE}=${token}`,headers={},ablSessionToken=null}={})=>{
   let status=200,data=null,html=null,ended=false,headersOut={};
   const res={headersSent:false,set(k,v){headersOut[k]=v;return this},status(x){status=x;return this},
     json(x){data=x;this.headersSent=true;return this},type(){return this},send(x){html=x;this.headersSent=true;return this},end(){ended=true;this.headersSent=true;return this}};
   const fn=handlers.get(`${verb} ${path}`);if(!fn)throw Error('No handler '+verb+' '+path);
   const req={method:verb,path,headers:{cookie,...headers},body,query:{},params:{},...(ablSessionToken==null?{}:{ablSessionToken})};
   await fn(req,res);return{status,data,headers:headersOut,html,ended};
 };
 return{request,routes,calls};
}

test('independent staff portal exposes only scoped catalog/orders/voice, no Money or account impersonation',()=>{
 const {routes}=rig();
 for(const path of ['GET /operator','POST /api/orders/operator/pair/start',
 'GET /api/orders/operator/session','GET /api/orders/operator/catalog',
 'GET /api/orders/operator/orders','POST /api/orders/operator/voice/turn','POST /api/orders/operator/voice/quote'])assert.ok(routes.includes(path));
 assert.equal(routes.some(x=>/money|payment|refund|admin|account\/session/.test(x)),false);
 assert.equal(routes.some(x=>x.endsWith('/create')),false);
});
test('worker does not need a main Merchant owner session to inspect only the Catalog',async()=>{
 const {request,calls}=rig();const r=await request('GET','/api/orders/operator/catalog');
 assert.equal(r.status,200);assert.equal(r.data.business_id,7);
 assert.equal(r.data.products[0].name,'Adobo');
 assert.equal(JSON.stringify(r.data).includes('unit_cost'),false);
 assert.equal(JSON.stringify(r.data).includes('inventory_id'),false);
 assert.ok(calls.some(x=>x.catalog===7));
});
test('owner cookie present on the staff terminal blocks all restricted worker reads',async()=>{
 const {request}=rig();const r=await request('GET','/api/orders/operator/catalog',{
  cookie:`${TERMINAL_COOKIE}=${token}; __Host-abl_session=owner-auth-cookie`});
 assert.equal(r.status,409);assert.equal(r.data.code,'OPERATOR_OWNER_SESSION');
});
test('all restricted staff endpoints reject simultaneous account bearer and operator cookie before data access',async()=>{
 const {request,calls}=rig();
 const routes=[
  ['GET','/api/orders/operator/session'],
  ['GET','/api/orders/operator/catalog'],
  ['GET','/api/orders/operator/orders'],
  ['POST','/api/orders/operator/voice/turn'],
  ['POST','/api/orders/operator/voice/quote'],
  ['POST','/api/orders/operator/quote'],
  ['POST','/api/orders/operator/pair/operators'],
  ['POST','/api/orders/operator/pair/start'],
  ['POST','/api/orders/operator/logout']
 ];
 for(const [verb,path] of routes){
   const r=await request(verb,path,{headers:{authorization:'Bearer synthetic-owner-session'}});
   assert.equal(r.status,409,path);
   assert.equal(r.data.code,'OPERATOR_OWNER_SESSION',path);
 }
 const caseInsensitive=await request('GET','/api/orders/operator/catalog',{
   headers:{Authorization:'Bearer synthetic-owner-session'}});
 assert.equal(caseInsensitive.status,409);
 assert.equal(caseInsensitive.data.code,'OPERATOR_OWNER_SESSION');
 assert.equal(calls.length,0,'no private DB query or business Catalog read after mixed credentials');
});
test('resolved canonical account session token also blocks a staff terminal request',async()=>{
 const {request,calls}=rig();
 const r=await request('GET','/api/orders/operator/session',{ablSessionToken:'synthetic-owner-token'});
 assert.equal(r.status,409);
 assert.equal(r.data.code,'OPERATOR_OWNER_SESSION');
 assert.equal(calls.length,0);
});
test('owner-only pairing still reaches the existing owner authorization path, not the staff guard',async()=>{
 const {request}=rig();
 const r=await request('POST','/api/orders/team/terminal/pair',{
   body:{business_id:7},headers:{authorization:'Bearer synthetic-owner-session'}});
 assert.equal(r.status,403,'the test owner authorization stub denies this request');
 assert.notEqual(r.data.code,'OPERATOR_OWNER_SESSION');
});

test('a worker without staff cookie is denied, even without an account cookie',async()=>{
 const {request}=rig();const r=await request('GET','/api/orders/operator/session',{cookie:''});
 assert.equal(r.status,401);assert.equal(r.data.code,'OPERATOR_SESSION_REQUIRED');
});
test('staff session returns a CSRF secret but no account token or Money permissions',async()=>{
 const {request}=rig();const r=await request('GET','/api/orders/operator/session');
 assert.equal(r.status,200);assert.equal(r.data.active,true);
 assert.equal(r.data.operator.name,'Mother');assert.equal(r.data.capabilities.money,false);
 assert.equal(r.data.capabilities.order_create,false);
 assert.match(r.data.csrf_token,/^[a-f0-9]{64}$/);
 assert.equal(JSON.stringify(r.data).includes('test-terminal-session-secret'),false);
 assert.equal(r.data.session_id,'b46c7223-4d08-4dfa-8aa4-f8667e5a1c21');
 assert.match(r.data.draft_session_id,/^[a-f0-9]{48}$/);
});
test('session reports provider and posting capabilities from separate flags and operator permissions',async()=>{
 const {request}=rig({ai:false,create:true});
 const r=await request('GET','/api/orders/operator/session');
 assert.equal(r.status,200);assert.equal(r.data.capabilities.ai_draft,false);
 assert.equal(r.data.capabilities.voice_draft,true);assert.equal(r.data.capabilities.order_create,true);
 const helper=await rig({role:'stock_helper',ai:true,create:true}).request('GET','/api/orders/operator/session');
 assert.equal(helper.data.capabilities.ai_draft,false);assert.equal(helper.data.capabilities.order_create,false);
});
test('manual Catalog quote works with AI disabled, requires CSRF, and labels its source without consent',async()=>{
 const {request,calls}=rig({ai:false});
 const body={draft:{business_id:7,lines:[]}};
 const denied=await request('POST','/api/orders/operator/quote',{body});
 assert.equal(denied.status,403);assert.equal(denied.data.code,'OPERATOR_CSRF_REQUIRED');
 const result=await request('POST','/api/orders/operator/quote',{
   body,headers:{'x-team-csrf-token':terminalCsrf(secret,token)}});
 assert.equal(result.status,200);assert.equal(result.data.creates_orders,false);
 assert.equal(calls.filter(x=>x.quote).length,1);
 assert.equal(calls.find(x=>x.quote).quote.source,'manual_counter');
 const voice=await request('POST','/api/orders/operator/voice/quote',{
   body,headers:{'x-team-csrf-token':terminalCsrf(secret,token)}});
 assert.equal(voice.status,400,'voice quotes retain the explicit consent boundary');
});
test('every staff AI write requires same-session CSRF and separate affirmative consent',async()=>{
 const {request}=rig();const fail=await request('POST','/api/orders/operator/voice/turn',{
  body:{transcript:'three adobo',consent:true}});
 assert.equal(fail.status,403);assert.equal(fail.data.code,'OPERATOR_CSRF_REQUIRED');
 const denied=await request('POST','/api/orders/operator/voice/turn',{
  headers:{'x-team-csrf-token':terminalCsrf(secret,token)},body:{transcript:'three adobo',consent:false}});
 assert.equal(denied.status,400);assert.equal(denied.data.code,'ORDER_VOICE_BAD_REQUEST');
 const ok=await request('POST','/api/orders/operator/voice/turn',{
  headers:{'x-team-csrf-token':terminalCsrf(secret,token)},body:{transcript:'three adobo',consent:true}});
 assert.equal(ok.status,200);assert.equal(ok.data.creates_orders,false);
 assert.equal(ok.data.operator_id,workerId);
});
test('stock helper cannot use voice assistant despite belonging to same business',async()=>{
 const {request}=rig({role:'stock_helper'});const r=await request('GET','/api/orders/operator/catalog');
 assert.equal(r.status,403);assert.equal(r.data.code,'OPERATOR_PERMISSION_DENIED');
});
test('employee Orders projection excludes contacts, payment methods and internal accounting',async()=>{
 const {request}=rig();const r=await request('GET','/api/orders/operator/orders');
 assert.equal(r.status,200);assert.equal(r.data.orders[0].total,129);
 assert.equal(JSON.stringify(r.data).includes('private-email'),false);
 assert.equal(r.data.orders[0].payment_status,'unpaid');
});
test('staff portal stays hidden when the operator terminal release flag is off',async()=>{
 const {request}=rig({terminal:false});const r=await request('GET','/operator',{cookie:''});
 assert.equal(r.status,404);
});

test('staff Catalog exposes sellable options but never supplier costs or private stock identifiers',()=>{
 const [product]=staffOrderCatalog([{id:10,source_kind:'marketplace_product',name:'Tea',selling_price:25,available:true,
  unit_cost:17,inventory_id:9,business_id:7,variants:[{id:2,variant_key:'large',price_override:30,in_stock:true,unit_cost:12}],
  modifier_groups:[{id:4,name:'Milk',min_select:0,max_select:1,options:[{id:5,name:'Oat milk',price_delta:3,private_cost:9}]}]}]);
 assert.equal(product.variants[0].price_override,30);
 assert.equal(product.modifier_groups[0].options[0].name,'Oat milk');
 assert.doesNotMatch(JSON.stringify(product),/unit_cost|inventory_id|private_cost|business_id/);
});
test('revoking an operator during a pending Catalog read suppresses the late private result',async()=>{
 let active=true,entered,release;
 const started=new Promise(resolve=>{entered=resolve});
 const gate=new Promise(resolve=>{release=resolve});
 const {request,calls}=rig({sessionActive:()=>active,catalogLoader:async()=>{
   entered();await gate;
   return[{id:10,name:'private-product-after-revocation',selling_price:129,active:true,available:true}];
 }});
 const pending=request('GET','/api/orders/operator/catalog');
 await started;
 active=false;
 release();
 const r=await pending;
 assert.equal(r.status,401);
 assert.equal(r.data.code,'OPERATOR_SESSION_REQUIRED');
 assert.doesNotMatch(JSON.stringify(r.data),/private-product-after-revocation/);
 assert.equal(calls.filter(x=>String(x.sql||'').includes('FROM merchant_team_terminal_sessions s')).length,2,
   'the second authorization check follows the awaited Catalog read');
});
test('revoking an operator during a pending Orders read suppresses the late private result',async()=>{
 let active=true,entered,release;
 const started=new Promise(resolve=>{entered=resolve});
 const gate=new Promise(resolve=>{release=resolve});
 const {request,calls}=rig({sessionActive:()=>active,ordersLoader:async()=>{
   entered();await gate;
   return[{id:22,order_number:'private-order-after-revocation',order_status:'preparing',total:129}];
 }});
 const pending=request('GET','/api/orders/operator/orders');
 await started;
 active=false;
 release();
 const r=await pending;
 assert.equal(r.status,401);
 assert.equal(r.data.code,'OPERATOR_SESSION_REQUIRED');
 assert.doesNotMatch(JSON.stringify(r.data),/private-order-after-revocation/);
 assert.equal(calls.filter(x=>String(x.sql||'').includes('FROM merchant_team_terminal_sessions s')).length,2,
   'the second authorization check follows the awaited Orders read');
});

test('explicit logout releases a revoked or expired shift with valid CSRF and is idempotent',async()=>{
 for(const active of [true,false]){
   const {request,calls}=rig({sessionActive:()=>active});
   const options={headers:{'x-team-csrf-token':terminalCsrf(secret,token)}};
   const first=await request('POST','/api/orders/operator/logout',options);
   const second=await request('POST','/api/orders/operator/logout',options);
   for(const result of [first,second]){
     assert.equal(result.status,200);assert.deepEqual(result.data,{ended:true});
     assert.equal(result.headers['Set-Cookie'],undefined,
       'a delayed logout response must not erase a replacement shift cookie from another tab');
   }
   assert.equal(calls.filter(x=>String(x.sql||'').includes('FROM merchant_team_terminal_sessions s')).length,0,
     'ending a token must not depend on its continuing read permission');
   assert.equal(calls.filter(x=>String(x.sql||'').includes("'terminal.ended'")).length,1);
 }
});
test('logout never clears a cookie or writes to the database for missing or foreign CSRF',async()=>{
 const {request,calls}=rig({sessionActive:()=>false});
 for(const headers of [{},{'x-team-csrf-token':terminalCsrf(secret,'b'.repeat(48))}]){
   const result=await request('POST','/api/orders/operator/logout',{headers});
   assert.equal(result.status,403);assert.equal(result.data.code,'OPERATOR_CSRF_REQUIRED');
   assert.equal(result.headers['Set-Cookie'],undefined);
 }
 assert.equal(calls.length,0);
});
test('passive session rejection never clears a potentially newer shift cookie',async()=>{
 const {request}=rig({sessionActive:()=>false});
 const result=await request('GET','/api/orders/operator/session');
 assert.equal(result.status,401);assert.equal(result.data.code,'OPERATOR_SESSION_REQUIRED');
 assert.equal(result.headers['Set-Cookie'],undefined);
 assert.deepEqual(Object.keys(result.data).sort(),['code','error']);
});
test('pairing refuses an active old shift before consuming another pairing code',async()=>{
 const {request,calls}=rig();
 const result=await request('POST','/api/orders/operator/pair/start',{
   body:{pair_code:'b'.repeat(48),operator_id:workerId,pin:'694273'}});
 assert.equal(result.status,409);assert.equal(result.data.code,'OPERATOR_SESSION_ACTIVE');
 assert.equal(result.headers['Set-Cookie'],undefined);
 assert.equal(calls.filter(x=>String(x.sql||'').includes('merchant_team_terminal_pairs')).length,0);
});
test('reload after revocation permits fresh pairing and PIN to replace only the invalid cookie',async()=>{
 const hashed=await hashOperatorPin('694273',{pepper:'pin-pepper-for-testing-must-be-long'});
 const pair={id:'08b8c41d-a2bc-4b46-a4cc-9be4a45a5919',business_id:7,owner_account_id:31,
   expires_at:new Date(current.getTime()+600_000),attempt_count:0,consumed_at:null,revoked_at:null};
 const {request,calls}=rig({sessionActive:()=>false,queryOverride:async(text)=>{
   if(text.includes('SELECT * FROM merchant_team_terminal_pairs'))return{rows:[pair],rowCount:1};
   if(text.includes('FROM accounts a')&&text.includes('JOIN profiles'))return{rows:[{id:31}],rowCount:1};
   if(text.includes('SELECT * FROM merchant_team_operators'))return{rows:[{id:workerId,
     is_active:true,role:'order_operator',display_name:'Replacement operator',pin_salt:hashed.salt,pin_hash:hashed.hash}],rowCount:1};
 }});
 const result=await request('POST','/api/orders/operator/pair/start',{
   body:{pair_code:'b'.repeat(48),operator_id:workerId,pin:'694273'}});
 assert.equal(result.status,200);assert.equal(result.data.signed_in,true);
 assert.equal(result.data.operator.id,workerId);
 assert.match(result.headers['Set-Cookie'],/^__Host-abl_operator=[A-Za-z0-9_-]{48};/);
 assert.ok(!result.headers['Set-Cookie'].startsWith(`${TERMINAL_COOKIE}=${token};`));
 assert.equal(calls.filter(x=>String(x.sql||'').includes('INSERT INTO merchant_team_terminal_sessions')).length,1);
});
test('a logout response delivered after a new pairing cannot erase the replacement cookie',async()=>{
 const hashed=await hashOperatorPin('694273',{pepper:'pin-pepper-for-testing-must-be-long'});
 const pair={id:'08b8c41d-a2bc-4b46-a4cc-9be4a45a5919',business_id:7,owner_account_id:31,
   expires_at:new Date(current.getTime()+600_000),attempt_count:0,consumed_at:null,revoked_at:null};
 const {request}=rig({queryOverride:async text=>{
   if(text.includes('SELECT * FROM merchant_team_terminal_pairs'))return{rows:[pair],rowCount:1};
   if(text.includes('FROM accounts a')&&text.includes('JOIN profiles'))return{rows:[{id:31}],rowCount:1};
   if(text.includes('SELECT * FROM merchant_team_operators'))return{rows:[{id:workerId,
     is_active:true,role:'order_operator',display_name:'Next shift',pin_salt:hashed.salt,pin_hash:hashed.hash}],rowCount:1};
 }});
 let ready,release;
 const ended=new Promise(resolve=>{ready=resolve}),delivery=new Promise(resolve=>{release=resolve});
 const delayed=request('POST','/api/orders/operator/logout',{
   headers:{'x-team-csrf-token':terminalCsrf(secret,token)}
 }).then(async response=>{ready();await delivery;return response});
 await ended; // Revocation committed, but this tab has not received its response.
 const next=await request('POST','/api/orders/operator/pair/start',{
   body:{pair_code:'b'.repeat(48),operator_id:workerId,pin:'694273'}});
 release();
 const late=await delayed;
 assert.equal(next.status,200);assert.equal(late.status,200);
 assert.match(next.headers['Set-Cookie'],/^__Host-abl_operator=[A-Za-z0-9_-]{48};/);
 assert.equal(late.headers['Set-Cookie'],undefined,
   'a response carries no browser cookie mutation once its old token has ended');
 let browserCookie=next.headers['Set-Cookie'].split(';')[0];
 if(late.headers['Set-Cookie'])browserCookie=late.headers['Set-Cookie'].split(';')[0];
 assert.equal(browserCookie,next.headers['Set-Cookie'].split(';')[0]);
});
test('pairing cannot interpret an authorization-store outage as an expired shift',async()=>{
 const {request,calls}=rig({queryOverride:async(text)=>{
   if(text.includes('FROM merchant_team_terminal_sessions s'))throw new Error('Synthetic authorization store unavailable');
 }});
 const result=await request('POST','/api/orders/operator/pair/start',{
   body:{pair_code:'b'.repeat(48),operator_id:workerId,pin:'694273'}});
 assert.equal(result.status,503);assert.equal(result.headers['Set-Cookie'],undefined);
 assert.equal(calls.length,1);
 assert.doesNotMatch(JSON.stringify(result.data),/Synthetic authorization store/);
});
