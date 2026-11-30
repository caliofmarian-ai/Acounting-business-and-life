import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {setTimeout as wait} from 'node:timers/promises';
import WebSocket from 'ws';
import {validateRuntimeSafety} from './runtime-safety.js';

// Offline-generated speech fixtures, fed at microphone speed over the real bidirectional audio transport.
async function speak(socket,name){
  const pcm=gunzipSync(await readFile(new URL('./tests/fixtures/merchant-live-call/'+name+'.s16le.gz',import.meta.url)));
  const out=Buffer.alloc(pcm.length*2+48000);
  for(let i=0;i<pcm.length;i+=2){
    const sample=pcm.readInt16LE(i), next=pcm.readInt16LE(Math.min(i+2,pcm.length-2));
    out.writeInt16LE(sample,i*2);out.writeInt16LE(Math.round((sample+next)/2),i*2+2);
  }
  for(let i=0;i<out.length;i+=3840){
    if(socket.readyState!==WebSocket.OPEN)throw Error('QA audio transport closed.');
    socket.send(out.subarray(i,i+3840));await wait(80);
  }
}

export async function runLiveCallQa({pool,base,secret,env,email,qaAccountSession,requestJson}){
  const runtime=validateRuntimeSafety(env);
  assert(runtime.previewService && runtime.appEnvironment==='qa' && /(?:_qa|_test)$/.test(runtime.databaseName));
  const bid=Number(env.ORDER_LIVE_CALL_BUSINESS_ID);
  assert(Number.isSafeInteger(bid)&&bid>0);
  const business=await pool.query('SELECT name,currency_code FROM businesses WHERE id=$1',[bid]);
  assert(business.rows[0]?.name==='Business & Life QA Fish Kitchen'&&business.rows[0].currency_code==='PHP','QA business mismatch.');
  const merchant=await qaAccountSession({pool,base,secret,email,role:'merchant',label:'Live order QA'});
  let socket;
  try {
    const call=(path,options={})=>requestJson(base,path,{...options,token:merchant.token});
    const products=await call('/api/orders/products?business_id='+bid);
    assert(products.status===200);const menu=products.json;
    const soup=menu.find(p=>p.name==='QA Fish Soup' && p.available && Number(p.selling_price)===35);
    const juice=menu.find(p=>p.name==='QA Bottled Juice' && p.available && Number(p.selling_price)===30);
    assert(soup&&juice,'QA fixture catalog changed.');
    const path='/api/orders/merchant/live-call';
    const start=await call(path,{method:'POST',body:{business_id:bid,consent:true}});
    assert(start.status===200&&typeof start.json.ticket==='string','QA voice ticket unavailable.');
    const endpoint=new URL(path,base);endpoint.protocol='ws:';
    socket=new WebSocket(endpoint,{origin:new URL(base).origin});
    let failure,ready=false,quote,audioBytes=0,audioAtQuote=0,caption='',ended=false,clarification=false,reason='',clarified=false;
    socket.on('error',()=>{failure='QA audio connection failed.';});
    socket.on('close',()=>{ended=true;});
    socket.on('open',()=>socket.send(start.json.ticket));
    socket.on('message',(data,binary)=>{
      if(binary){audioBytes+=data.length;return;}
      const e=JSON.parse(data);
      if(e.type==='ready')ready=true;
      if(e.type==='caption')caption=e.text;
      if(e.type==='draft'){
        clarification=Boolean(e.clarify);
        reason=/^[A-Z_]{1,60}$/.test(e.reason||'')?e.reason:'unspecified';
        quote=clarification?null:e.signed;
        audioAtQuote=audioBytes;
        caption='';
      }
      if(e.type==='ended'||e.type==='error')failure='QA call stopped before all expected results.';
    });
    async function until(check,label,ms=16000){
      const deadline=Date.now()+ms;
      while(!check()&&Date.now()<deadline&&!failure&&!ended)await wait(100);
      assert(check(),failure||('Missing '+(typeof label==='function'?label():label)));
    }
    await until(()=>ready,'live provider session');
    await speak(socket,'open');
    const mismatch=(quantity,total)=>{
      const q=quote?.quote;
      if(!q)return 'verified draft';
      if(q.business_id!==bid||q.currency_code!=='PHP'||q.payment_status!=='unpaid'||q.fulfilment_method!=='pickup')return 'business or order terms';
      if(!/^ann?a$/i.test(q.customer_name))return 'fixture customer';
      if(q.line_items.length!==2)return 'number of items';
      if(!q.line_items.some(l=>l.name===soup.name&&l.quantity===quantity))return 'soup quantity';
      if(!q.line_items.some(l=>l.name===juice.name&&l.quantity===1))return 'juice quantity';
      return q.total_centavos===total?'':'peso total';
    };
    // Let the first readback finish as a listener would. Barge-in is exercised separately.
    async function hearOrder(quantity,total,amountWords,stage){
      let deadline=Date.now()+22_000;
      const remaining=()=>Math.max(0,deadline-Date.now());
      const asked=()=>clarification||(/\?\s*$/.test(caption)&&Boolean(mismatch(quantity,total)));
      await until(()=>!mismatch(quantity,total)||asked(),()=>stage+' '+mismatch(quantity,total),remaining());
      if(asked()){
        assert(!clarified,stage+' requires another clarification: '+reason);
        await until(()=>audioBytes>audioAtQuote+2400&&Boolean(caption),stage+' audible clarification',remaining());
        console.log('QA_LIVE_ORDER_CHECK '+stage+'_clarification_'+reason);
        clarified=true;
        clarification=false;
        await speak(socket,stage==='first'?'clarify-open':'correct');
        deadline=Date.now()+22_000;
      }
      await until(()=>!mismatch(quantity,total),()=>stage+' '+mismatch(quantity,total)+' (clarification: '+clarification+', reason: '+reason+')',remaining());
      await until(()=>audioBytes>audioAtQuote+2400,stage+' speaker audio after catalog validation',remaining());
      await until(()=>amountWords.test(caption),stage+' spoken peso total',remaining());
      console.log('QA_LIVE_ORDER_CHECK '+stage+'_catalog_audio_and_total_verified');
    }
    await hearOrder(1,6500,/\b(?:65|sixty[-\s]+five)\b/i,'first');
    caption='';
    await speak(socket,'correct');
    await hearOrder(2,10000,/\b(?:100|(?:one |a )?hundred)\b/i,'corrected');
    socket.close();const q=quote.quote;
    const options={method:'POST',headers:{'Idempotency-Key':quote.key},body:{business_id:bid,customer_name:q.customer_name,
      items:q.line_items.map(({source_kind,product_id,variant_id,modifier_option_ids,quantity})=>({source_kind,product_id,variant_id,modifier_option_ids,quantity})),
      fulfilment_method:'pickup',payment_method:'cash',counter_presence:true,live_order_quote:JSON.stringify(quote)}};
    const endpointCreate='/api/orders/merchant/create-intent';
    const first=await call(endpointCreate,options);assert(first.status===201,'Confirmed order was not acknowledged.');
    const id=first.json.id;
    assert(Number.isSafeInteger(Number(id))&&Number(first.json.total)===100&&first.json.payment_status==='unpaid'&&Number(first.json.paid_amount)===0);
    const reservations=async()=>(await pool.query('SELECT stock_kind,stock_ref_id,quantity_reserved FROM order_stock_reservations WHERE order_id=$1 AND business_id=$2 ORDER BY stock_kind,stock_ref_id',[id,bid])).rows;
    const before=await reservations();
    const replay=await call(endpointCreate,options);assert(replay.status===200&&String(replay.json.id)===String(id)&&replay.json.counter_intent?.replayed===true,'Confirmation replay changed the order.');
    const history=await call('/api/orders/merchant/list?business_id='+bid);
    assert(history.status===200&&history.json.filter(o=>Number(o.id)===Number(id)).length===1,'Order missing from history.');
    const after=await reservations();assert(before.length>0&&JSON.stringify(before)===JSON.stringify(after),'Reservation changed on replay.');
    return {status:'PASS',wave:'merchant_live_call_943',live_provider:true,input:'synthetic speech streamed as PCM',speaker_audio_received:true,first_total_php:65,corrected_total_php:100,
      unpaid:true,order_persisted:true,same_order_on_replay:true,reservation_rows_unchanged:true,physical_android:false};
  }finally{socket?.close();await requestJson(base,'/api/auth/logout',{token:merchant.token,method:'POST',body:{}}).catch(()=>{});}
}
