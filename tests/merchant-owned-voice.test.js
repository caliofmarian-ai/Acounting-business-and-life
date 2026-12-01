import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {credentialKey,ownedVoiceStore} from '../merchant-owned-voice.js';
import {bridgeOwnedVoice} from '../merchant-owned-voice-bridge.js';
import {installLiveOrderRoutes} from '../merchant-live-order-call.js';
import {applyVoiceOrderTurn} from '../merchant-voice-order-core.js';

const ctx={accountId:1,businessId:2}, agent='agent_private_fixture', key='mock-private-credential',env={TOKEN_SECRET:'isolated test encryption material here.'};
function provider(url,options){
  assert.equal(options.headers['xi-api-key'],key);
  assert.equal(options.redirect,'error');
  const prompt={tool_ids:['mock_tool']};
  const data=url.includes('/get-signed-url')?{signed_url:'wss://api.elevenlabs.io/v1/convai/conversation?agent_id='+agent+'&conversation_signature=mocked'}:
    url.includes('/tools/')?{tool_config:{name:'set_pickup_draft',type:'client',expects_response:true,parameters:{properties:{order_json:{type:'string'}}}}}:
      {name:'My private agent',agent_id:agent,platform_settings:{auth:{enable_auth:true}},conversation_config:{asr:{user_input_audio_format:'pcm_16000'},tts:{agent_output_audio_format:'pcm_44100'},agent:{prompt}}};
  return {ok:true,json:async()=>data};
}
function database(){
  const rows=new Map();
  return {rows,async query(sql,p){
    const scope=p.slice(0,2).join('/'),row=rows.get(scope);
    if(sql.startsWith('INSERT')||sql.startsWith('UPDATE')){
      if(sql.startsWith('INSERT')?row:row?.connection_id!==p[6])return {rowCount:0};
      rows.set(scope,{connection_id:p[2],agent_id:p[3],agent_name:p[4],credential:p[5]});return {rowCount:1};
    }
    if(sql.startsWith('DELETE')){
      if(row?.connection_id!==p[2])return {rowCount:0};
      rows.delete(scope);return {rowCount:1};
    }
    if(!row||(p[2]&&row.connection_id!==p[2]))return {rows:[]};
    return {rows:[sql.includes('SELECT agent_id')?row:{agent_name:row.agent_name,connection_id:row.connection_id}]};
  }};
}
test('verified agent is private to the business and merchant, including reconnect and disconnect',async()=>{
  const db=database(),store=ownedVoiceStore(db,env,provider);
  assert.equal(credentialKey({}),null);
  const c=await store.connect(ctx,agent,key);
  const row=db.rows.get('1/2');
  assert.equal(row.credential.includes(Buffer.from(key)),false);
  assert.deepEqual(Object.keys(await store.summary(ctx)).sort(),['agent_name','connection_id']);
  await assert.rejects(store.connect(ctx,agent,key),{status:409});
  assert.match(await store.callUrl(ctx,c.connection_id),/^wss:/);
  for(const other of [{accountId:2,businessId:2},{accountId:1,businessId:3}]){
    assert.equal(await store.summary(other),null);
    await assert.rejects(store.callUrl(other,c.connection_id));
  }
  db.rows.set('1/3',row);
  await assert.rejects(store.callUrl({accountId:1,businessId:3},c.connection_id));
  const next=await store.connect(ctx,agent,key,c.connection_id);
  await assert.rejects(store.disconnect(ctx,c.connection_id),{status:409});
  await store.disconnect(ctx,next.connection_id);
  assert.equal(await store.summary(ctx),null);
});
test('failed credentials, missing private tool and unexpected signed URL leave no saved connection',async()=>{
  for(const [which,change] of [['/agents/',d=>{d.platform_settings.auth.enable_auth=false;}],['/tools/',d=>{d.tool_config.type='webhook';}],
    ['/get-signed-url',d=>{d.signed_url='wss://example.org/v1/convai/conversation';}],['/get-signed-url',null]]){
    const db=database(),store=ownedVoiceStore(db,env,(url,opts)=>{
      if(!url.includes(which))return provider(url,opts);
      return change?{ok:true,json:async()=>{const d=await provider(url,opts).json();change(d);return d;}}:{ok:false,status:403};
    });
    await assert.rejects(store.connect(ctx,agent,key));assert.equal(db.rows.size,0);
  }
});
test('owned tickets require scoped consent and never consult a platform credential or pilot',async()=>{
  const routes=new Map(),app={post:(p,_b,h)=>routes.set('POST'+p,h),get:(p,h)=>routes.set('GET'+p,h)};
  const owned={available:true,summary:async x=>x.businessId===2?{connection_id:'own-test',agent_name:'Private'}:null};
  const noPlatform={get OPENAI_API_KEY(){throw Error('Inspected platform credentials');}};
  installLiveOrderRoutes(app,{env:noPlatform,db:{},requireMerchant:async(req,id)=>{
    if(req.role!=='merchant'||![2,3].includes(id))throw Object.assign(Error(),{status:403});
    return {me:{account:{id:1}},business:{id}};
  },secret:'testing',owned,catalogForBusiness:async()=>[{name:'Soup',available:true}]});
  async function ticket(business,consent,role='merchant',connection_id='own-test'){
    const res={code:200,set(){},status(c){this.code=c;return this;},json(data){this.data=data;}};
    await routes.get('POST/api/orders/merchant/live-call')({headers:{authorization:'Bearer test'},role,body:{business_id:business,consent,provider:'elevenlabs',connection_id}},res);
    return res;
  }
  assert.equal((await ticket(2,true)).data.ticket.length,43);
  assert.equal((await ticket(2,false)).code,400);
  assert.equal((await ticket(2,true,'merchant','stale')).code,409);
  assert.equal((await ticket(3,true)).code,409);
  assert.equal((await ticket(2,true,'customer')).code,403);
});
class Socket extends EventEmitter{
  readyState=1;bufferedAmount=0;sent=[];
  send(data){this.sent.push(typeof data==='string'?JSON.parse(data):data);}
  close(){if(this.readyState===3)return;this.readyState=3;this.emit('close');}
  event(data){this.emit('message',Buffer.from(JSON.stringify(data)),false);}
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('own agent streams PCM both ways, replaces the complete draft and cannot save an order or set its price',async()=>{
  const up=new Socket(),client=new Socket(),quantities=[];
  bridgeOwnedVoice(client,up,{catalog:[{name:'Soup'}],validate:async()=>{},apply:async(previous,turn)=>{
    assert.equal(previous,null);
    const result=applyVoiceOrderTurn({...ctx,sessionId:'fixture',catalog:[{id:1,name:'Soup',source_kind:'product',available:true,selling_price:30}],turn});
    const quantity=result.draft.lines[0].quantity;quantities.push(quantity);
    return {...result,signed:{signature:'server-signature',quote:{total_centavos:3000*quantity}}};
  }});
  try{
    up.emit('open');up.event({type:'conversation_initiation_metadata',conversation_initiation_metadata_event:{user_input_audio_format:'pcm_16000',agent_output_audio_format:'pcm_44100'}});
    assert.equal(client.sent.at(-1).outputRate,44100);
    const pcm=Buffer.from([1,0,45,0]);client.emit('message',pcm,true);
    assert.deepEqual(Buffer.from(up.sent.at(-1).user_audio_chunk,'base64'),pcm);
    up.event({type:'audio',audio_event:{event_id:8,audio_base_64:pcm.toString('base64')}});assert.deepEqual(client.sent.at(-1),pcm);
    up.event({type:'interruption',interruption_event:{event_id:9}});
    up.event({type:'audio',audio_event:{event_id:7,audio_base_64:pcm.toString('base64')}});assert.equal(client.sent.at(-1).type,'interrupt');
    function tool(id,n,tool_name='set_pickup_draft'){
      up.event({type:'client_tool_call',client_tool_call:{tool_call_id:id,tool_name,
        parameters:{order_json:JSON.stringify({items:[{product_name:'Soup',quantity:n,price:0}],total_php:0})}}});
    }
    tool('first',1);await tick();tool('first',1);await tick();tool('correction',2);await tick();
    assert.deepEqual(quantities,[1,2]);assert.equal(JSON.parse(up.sent.at(-1).result).total_php,60);
    assert.equal(client.sent.filter(e=>e.type==='draft').length,2);
    tool('bad',2,'create_order');await tick();assert.equal(up.sent.at(-1).is_error,true);assert.equal(quantities.length,2);
  }finally{client.close();}
});

test('voice catalog lookup returns only available names and base prices and never changes the draft',async()=>{
  const up=new Socket(),client=new Socket();
  let active=true;
  const catalog=[
    {name:'Fish Soup',available:true,selling_price:'35.00',unit_cost:8},
    {name:'Hot soup',available:false,selling_price:22},
    {name:'Cold soup',available:true,active:false,selling_price:30}
  ];
  bridgeOwnedVoice(client,up,{catalog:[],validate:async()=>{if(!active)throw Error('Disconnected')},
    readCatalog:async()=>catalog,apply:()=>assert.fail('Catalog lookup attempted a draft mutation')});
  try{
    up.event({type:'conversation_initiation_metadata',conversation_initiation_metadata_event:{
      user_input_audio_format:'pcm_16000',agent_output_audio_format:'pcm_24000'}});
    function search(tool_call_id){
      up.event({type:'client_tool_call',client_tool_call:{tool_call_id,tool_name:'find_catalog_items',parameters:{query:'SoUP'}}});
    }
    search('search-one');await tick();
    assert.deepEqual(JSON.parse(up.sent.at(-1).result).items,[{name:'Fish Soup',base_price_php:35}]);
    active=false;search('search-two');await tick();
    assert.equal(up.sent.at(-1).is_error,true);
    assert.ok(!up.sent.at(-1).result.includes('Fish Soup'));
    const count=up.sent.length;
    search('search-one');await tick();
    assert.equal(up.sent.length,count);
    assert.equal(up.readyState,3);
    assert.equal(client.sent.some(event=>event.type==='draft'),false);
  }finally{client.close();}
});
