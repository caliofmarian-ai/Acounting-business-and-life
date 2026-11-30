import assert from 'node:assert/strict';
import test from 'node:test';
import {assertNotificationLocale25Safety,restoreNotificationLocale25,runNotificationLocale25Acceptance} from '../qa-notification-locale-25.js';

const safe={RAILWAY_SERVICE_NAME:'accounting-preview',APP_ENV:'qa',
  DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1/business_qa',
  PAYMONGO_MODE:'test',PAYMONGO_LIVE_ENABLED:'false',AUTH_EMAIL_PROVIDER:'disabled'};
const base='http://127.0.0.1:8080';

test('notification locale QA requires the existing isolated Preview and disabled email before any access',async()=>{
  assert.equal(assertNotificationLocale25Safety({base,env:safe}).databaseName,'business_qa');
  for(const change of [{RAILWAY_SERVICE_NAME:'accounting-business-life'},{APP_ENV:'production'},
    {DATABASE_URL:'postgresql://fixture:fixture@127.0.0.1/business'},{PAYMONGO_MODE:'live'},
    {PAYMONGO_LIVE_ENABLED:'true'},{AUTH_EMAIL_PROVIDER:'resend'},{AUTH_EMAIL_PROVIDER:''}]){
    let accessed=false;
    await assert.rejects(runNotificationLocale25Acceptance({base,env:{...safe,...change},pool:{query(){accessed=true}},helpers:{}}));
    assert.equal(accessed,false);
  }
});

test('notification locale QA rejects public, disguised and non-root loopback origins',()=>{
  for(const origin of ['https://caliof.com','https://preview.caliof.com','http://localhost:8080',
    'https://127.0.0.1:8080','http://127.0.0.1.example.test','http://127.0.0.1:8080/api',
    'http://127.0.0.1:8080?target=other','http://user:pass@127.0.0.1:8080'])
    assert.throws(()=>assertNotificationLocale25Safety({base:origin,env:safe}));
});

test('restoration is bounded to the original existing customer and fails on unexpected classification or drift',async()=>{
  let calls=0;
  const pool={async query(sql,values){calls++;assert.match(sql,/account_mode='company_test' AND test_role='customer'/);
    assert.match(sql,/preferred_locale=ANY/);assert.deepEqual(values,['fil-PH',12,['en-PH','fil-PH']]);
    return{rowCount:1,rows:[{preferred_locale:'fil-PH'}]};}};
  await restoreNotificationLocale25({pool,accountId:12,preferredLocale:'fil-PH'});assert.equal(calls,1);
  for(const change of [{accountId:0},{accountId:NaN},{preferredLocale:'unsupported'}])
    await assert.rejects(restoreNotificationLocale25({pool,accountId:12,preferredLocale:'fil-PH',...change}),/scope/);
  assert.equal(calls,1);
  for(const result of [{rowCount:0,rows:[]},{rowCount:1,rows:[{preferred_locale:'en-PH'}]}])
    await assert.rejects(restoreNotificationLocale25({pool:{query:async()=>result},accountId:12,preferredLocale:'fil-PH'}),/not confirmed/);
});

test('a runtime failure still restores the original locale and logs out only the created QA session',async()=>{
  const previous=process.env.AUTH_EMAIL_PROVIDER;process.env.AUTH_EMAIL_PROVIDER='disabled';
  const requests=[],writes=[];
  const pool={async query(sql,values){
    if(sql.includes('current_database'))return{rows:[{name:'business_qa'}]};
    if(sql.includes('LOWER(email)'))return{rowCount:1,rows:[{id:12,preferred_locale:'fil-PH',email_verified_at:new Date()}]};
    if(sql.startsWith('UPDATE accounts')){writes.push(values);return{rowCount:1,rows:[{preferred_locale:'fil-PH'}]};}
    return{rowCount:1,rows:[]};
  }};
  try{
    await assert.rejects(runNotificationLocale25Acceptance({pool,base,env:safe,secret:'synthetic-acceptance-secret-long-enough',
      aliases:{customer:'fixture@example.test'},helpers:{
        qaAccountSession:async()=>({accountId:12,token:'synthetic-own-session'}),
        requestJson:async(_base,path,options={})=>{
          requests.push({path,...options});
          if(path==='/api/auth/logout')return{status:200,json:{ok:true}};
          if(options.token)return{status:401,json:{error:'Unauthorized'}};
          throw new Error('Synthetic acceptance failure');
        }
      }}),/Synthetic acceptance failure/);
    assert.deepEqual(writes,[['fil-PH',12,['en-PH','fil-PH']]]);
    assert.ok(requests.some(r=>r.path==='/api/auth/logout'&&r.token==='synthetic-own-session'));
  }finally{if(previous===undefined)delete process.env.AUTH_EMAIL_PROVIDER;else process.env.AUTH_EMAIL_PROVIDER=previous;}
});
