import WebSocket from 'ws';
import {pcmRate} from './merchant-owned-voice.js';
import {liveOrderRequestKey} from './merchant-counter-order-intent-910.js';

function draftTurn(parameters) {
  if(typeof parameters?.order_json!=='string'||parameters.order_json.length>6000)throw Error();
  const order=JSON.parse(parameters.order_json);
  if(!Array.isArray(order.items)||!order.items.length||order.items.length>15 ||
      (order.customer_name!=null && (typeof order.customer_name!=='string'||order.customer_name.length>120)))throw Error();
  const operations=[];
  if(order.customer_name)operations.push({action:'set_customer',customer_name:order.customer_name});
  for(const item of order.items){
    if(typeof item?.product_name!=='string'||!item.product_name.trim()||item.product_name.length>180||
      !Number.isInteger(item.quantity)||item.quantity<1||item.quantity>999||
      (item.variant_name!=null&&typeof item.variant_name!=='string')||
      (item.modifier_names!=null&&(!Array.isArray(item.modifier_names)||item.modifier_names.some(n=>typeof n!=='string'))))throw Error();
    operations.push({action:'add',product_name:item.product_name,quantity:item.quantity,variant_name:item.variant_name||null,
      modifier_names:item.modifier_names||[],line_reference:null});
  }
  return {operations};
}

export function bridgeOwnedVoice(client,up,auth) {
  const send=(socket,event)=>{if(socket.readyState===WebSocket.OPEN)socket.send(JSON.stringify(event));};
  let ended=false,ready=false,outputRate=0,bytes=0,lastInterruption=-1,toolBusy=false;
  const results=new Map();
  const deadline=setTimeout(()=>end('Call ended. Review the current draft.'),75000);
  const check=setInterval(()=>auth.validate().catch(()=>end('Merchant connection changed.')),10000);
  function end(message) {
    if(ended)return;
    ended=true;clearTimeout(deadline);clearInterval(check);
    send(client,{type:'ended',message});
    if(up.readyState===WebSocket.CONNECTING)up.terminate();else up.close();
    client.close();
  }
  up.on('open',()=>send(up,{type:'conversation_initiation_client_data'}));
  async function handleTool(call) {
    const id=call?.tool_call_id;
    if(typeof id!=='string'||!id||id.length>200)return end('Invalid agent tool reference.');
    if(results.has(id)){
      const cached=results.get(id);
      if(!cached)return;
      try{await auth.validate();}catch{return end('Merchant connection changed.');}
      if(!ended)send(up,cached);
      return;
    }
    if(results.size>=30)return end('Call limit reached. Review the draft.');
    results.set(id,null);
    const reply=(value,is_error)=>{
      const result={type:'client_tool_result',tool_call_id:id,result:JSON.stringify(value),is_error};
      results.set(id,result);if(!ended)send(up,result);
    };
    const catalogSearch=call.tool_name==='find_catalog_items';
    if(!catalogSearch&&call.tool_name!=='set_pickup_draft')return reply({message:'This action is unavailable.'},true);
    if(toolBusy)return reply({message:'Wait for the current request to finish.'},true);
    toolBusy=true;
    try {
      await auth.validate();
      if(ended)return;
      if(catalogSearch){
        const query=call.parameters?.query;
        if(typeof query!=='string'||query.length>100)return reply({message:'Supply a product name of up to 100 characters.'},true);
        const products=await auth.readCatalog();
        await auth.validate();
        if(ended)return;
        const needle=query.trim().toLowerCase();
        const matches=products.filter(p=>p.active!==false&&p.available===true&&p.name.toLowerCase().includes(needle));
        const items=matches.slice(0,8).map(p=>({name:p.name,base_price_php:p.selling_price==null?null:Number(p.selling_price)}));
        return reply({items,more:matches.length>items.length,note:'Base prices in PHP. Check the draft total for selected variants and extras.'},false);
      }
      const updated=await auth.apply(null,draftTurn(call.parameters));
      await auth.validate();
      if(ended)return;
      const signed=updated.signed;
      if(signed)signed.key=liveOrderRequestKey(signed.signature);
      send(client,{type:'draft',signed,clarify:updated.needs_clarification,question:updated.question,
        labels:updated.draft.lines.map(row=>({key:row.line_key,variant:row.variant_name,options:row.modifier_names}))});
      if(!signed)return reply({question:updated.question||'Clarify the items and submit the full order again.'},true);
      return reply({customer:signed.quote.customer_name,items:updated.draft.lines.map(row=>({name:row.name,quantity:row.quantity,variant:row.variant_name,options:row.modifier_names})),
        total_php:signed.quote.total_centavos/100,status:'Unpaid pickup draft. The merchant must tap Create order.'},false);
    } catch {
      if(catalogSearch)return reply({message:'The current catalog could not be read.'},true);
      send(client,{type:'draft',signed:null,clarify:true,question:'Please repeat the full order with the product names and quantities.'});
      reply({message:'Order could not be verified. Ask for clarification.'},true);
    }finally{toolBusy=false;}
  }
  up.on('message',async raw=>{
    if(ended)return;
    try{
      const e=JSON.parse(raw);
      if(e.type==='ping')return send(up,{type:'pong',event_id:e.ping_event.event_id});
      if(e.type==='conversation_initiation_metadata'&&!ready){
        const meta=e.conversation_initiation_metadata_event;
        outputRate=pcmRate(meta.agent_output_audio_format);
        if(!outputRate||meta.user_input_audio_format!=='pcm_16000')return end('Use PCM 16 kHz microphone input and PCM output on your agent.');
        ready=true;
        send(up,{type:'contextual_update',text:'For this session, propose the whole unpaid pickup order with set_pickup_draft after each change. Read back the verified PHP total. Only the merchant can save. If find_catalog_items is configured, use it for current product availability and base prices. Available catalog names, variants and options: '+JSON.stringify(auth.catalog)});
        return send(client,{type:'ready',outputRate});
      }
      if(!ready)return;
      if(e.type==='audio'){
        if(e.audio_event.event_id<=lastInterruption)return;
        const frame=Buffer.from(e.audio_event.audio_base_64,'base64');
        if(frame.length%2||client.bufferedAmount>512000)return end('Speaker connection interrupted.');
        if(frame.length && client.readyState===WebSocket.OPEN)client.send(frame);
      }else if(e.type==='interruption'){
        lastInterruption=Math.max(lastInterruption,e.interruption_event.event_id);
        send(client,{type:'interrupt'});
      }else if(e.type==='agent_response'){
        send(client,{type:'caption',text:String(e.agent_response_event.agent_response).slice(0,1600)});
      }else if(e.type==='client_tool_call')await handleTool(e.client_tool_call);
    }catch{end('Agent connection interrupted.');}
  });
  client.on('message',(data,binary)=>{
    if(ended)return;
    if(!binary){try{if(JSON.parse(data).type==='end')end('Call ended.');}catch{end('Call ended.');}return;}
    if(!ready)return;
    bytes+=data.length;
    if(bytes>16000*2*75||data.length>9600||data.length%2||up.bufferedAmount>192000)return end('Microphone connection interrupted.');
    send(up,{user_audio_chunk:data.toString('base64')});
  });
  up.on('error',()=>end('Your ElevenLabs agent is unavailable. Check its connection and plan.'));
  up.on('close',()=>end('Your ElevenLabs call ended.'));
  client.on('error',()=>end('Call interrupted.'));
  client.on('close',()=>end('Call ended.'));
}
