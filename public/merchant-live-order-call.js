const path = '/api/orders/merchant/live-call';
const php = cents => new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(cents/100);
export function bindLiveCall({panel,businessId,current,canStart,apply,api}) {
  const button = panel.querySelector('[data-start]'), stop = panel.querySelector('[data-stop]');
  const mute = panel.querySelector('[data-mute]'), review = panel.querySelector('[data-review]');
  const status = panel.querySelector('[role=status]'), summary = panel.querySelector('[data-summary]');
  const provider=panel.querySelector('[data-provider]'),connectionArea=panel.querySelector('[data-connection]');
  const form=panel.querySelector('[data-connect]'),disconnect=panel.querySelector('[data-disconnect]');
  const billing=panel.querySelector('[data-billing]'),connectionName=panel.querySelector('[data-connection-name]');
  const wallet=panel.querySelector('[data-credit-summary]'),topup=panel.querySelector('[data-topup]');
  let connection=null,platformEnabled=false,ownedAvailable=false,saving=false,credit=null,offer=null,grant=false,quoteKey=null;
  const dollars=n=>new Intl.NumberFormat('en-PH',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:6}).format(n);
  function refreshCredit(){
    if(!wallet||!credit)return;
    wallet.hidden=external();
    panel.querySelector('[data-balance]').textContent='Available voice credit: '+dollars(credit.balance_usd)+
      (credit.held_usd?' · Reserved: '+dollars(credit.held_usd):'');
    panel.querySelector('[data-cost]').textContent=credit.last_call_usd==null?'':('Last platform call: '+dollars(credit.last_call_usd)+' confirmed'+(credit.last_call_pending?' · Additional usage pending':''));
    topup.hidden=!offer;topup.querySelector('button').disabled=saving||!!run;
    if(offer){
      const pesos=Number(topup.elements.pesos.value);
      panel.querySelector('[data-exchange]').textContent='Prepaid credit at PHP '+(offer.fxMicros/1e6)+' per USD. '+
        (pesos>=1?'Credit for this amount: '+dollars(Math.floor(pesos*1e15/offer.fxMicros)/1e9)+'. ':'')+'PayMongo confirms payment before credit becomes available.';
    }
  }
  const external=()=>provider?.value==='elevenlabs';
  const callable=()=>external()?Boolean(ownedAvailable && connection):platformEnabled;
  const refresh=()=>{
    if(!provider)return;
    const own=external();
    provider.disabled=!!run||saving;
    button.disabled=!!run||saving||!callable();
    connectionArea.hidden=!own;
    billing.textContent=own
      ? 'Starting a call shares microphone audio, product names and order details with your ElevenLabs agent. ElevenLabs bills your account under your plan. Business & Life credits used: 0.'
      : (grant?'Isolated Preview funded call. Microphone audio, product names and order details go to OpenAI.':
        'OpenAI processes microphone audio, product names and order details. Your business pays the measured model usage from its prepaid balance.'+
        (credit?' Up to '+dollars(credit.minimum_usd)+' is reserved per response until usage is confirmed.':'')+
        (!platformEnabled&&!offer?' Top-ups are currently unavailable. You can connect your own agent or enter the order below.':''));
    connectionName.textContent=connection?'Connected to '+connection.agent_name:ownedAvailable?'Connect your private ElevenLabs agent for this business.':'Agent connections are temporarily unavailable.';
    form.hidden=!!connection||!ownedAvailable;
    form.querySelector('button').disabled=saving;
    refreshCredit();
    disconnect.hidden=!connection;
    disconnect.disabled=saving||!!run;
  };
  if(provider){
    panel.querySelector('[data-tool]').value=JSON.stringify({type:'client',name:'set_pickup_draft',
      description:'Propose the complete unpaid pickup order after each change. Speak the returned PHP total. Only the merchant can save the order.',
      expects_response:true,parameters:{type:'object',required:['order_json'],properties:{order_json:{type:'string',
        description:'Full order as JSON: {"customer_name":"Ana","items":[{"product_name":"Soup","quantity":2,"variant_name":null,"modifier_names":[]}]}. Use names from the supplied catalog.'}}}},null,2);
  }
  let run = null, signed = null, lifetime = 0, expiry = null;
  const message = words => { status.textContent = words; };
  function clearDraft() {
    clearTimeout(expiry); signed=null; review.hidden=true; summary.textContent='';
  }
  function stopAudio(active) {
    for (const clip of active.clips) { try { clip.stop(); } catch {} }
    active.clips.clear(); active.next=0;
  }
  let sync=0;
  function hangup(words) {
    lifetime++;
    const active=run; run=null;
    if (active) {
      clearInterval(active.check);
      active.capture?.disconnect();
      active.mic?.getTracks().forEach(track=>track.stop());
      stopAudio(active);
      active.audio?.close().catch(()=>{});
      if (active.socket?.readyState === WebSocket.OPEN) active.socket.send(JSON.stringify({type:'end'}));
      active.socket?.close();
    }
    stop.hidden=true; mute.hidden=true; button.disabled=false;refresh();
    if(words)message(words);
    if(active && !external() && panel.isConnected && current())void loadStatus(false);
  }
  const visible = () => panel.isConnected && !document.hidden && current();
  async function start() {
    if(run || saving || !callable() || !visible())return;
    if(!canStart()){message('Start with an empty counter order, or finish the current order first.');return;}
    clearDraft();
    if(!navigator.mediaDevices?.getUserMedia || !window.AudioContext){message('This browser cannot open the microphone. Use the counter form.');return;}
    const seq=++lifetime, active={clips:new Set(),next:0,item:null,first:0,ready:false};
    run=active;refresh();button.disabled=true;stop.hidden=false;message('Opening microphone…');
    const valid=()=>lifetime===seq && visible();
    try {
      // Resume audio inside the user gesture, before awaiting Android permission.
      active.audio=new AudioContext({sampleRate:external()?16000:24000});
      active.outputRate=24000;
      await active.audio.resume();
      if(!valid())return;
      const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
      if(!valid()){mic.getTracks().forEach(t=>t.stop());return;}
      active.mic=mic;
      mic.getAudioTracks()[0].onended=()=>{if(valid())hangup('Microphone disconnected.');};
      await active.audio.audioWorklet.addModule('/merchant-live-call-capture.js');
      if(!valid())return;
      const data=await api(path,{method:'POST',body:JSON.stringify({business_id:businessId,consent:true,provider:external()?'elevenlabs':'platform',connection_id:external()?connection.connection_id:null})});
      if(!valid())return;
      if(typeof data.ticket!=='string')throw new Error();
      const url=new URL(path,location.href);url.protocol=url.protocol==='https:'?'wss:':'ws:';
      const socket=new WebSocket(url);active.socket=socket;socket.binaryType='arraybuffer';
      socket.onopen=()=>{if(valid())socket.send(data.ticket);};
      socket.onmessage=event=>{
        if(!valid()){if(run===active)hangup();return;}
        try{
          if(event.data instanceof ArrayBuffer){
            const samples=new Int16Array(event.data), audio=active.audio;
            const buf=audio.createBuffer(1,samples.length,active.outputRate), channel=buf.getChannelData(0);
            for(let i=0;i<samples.length;i++)channel[i]=samples[i]/32768;
            const clip=audio.createBufferSource();clip.buffer=buf;clip.connect(audio.destination);
            const when=Math.max(audio.currentTime,active.next);
            if(active.first===null)active.first=when;
            active.next=when+buf.duration;active.clips.add(clip);clip.onended=()=>active.clips.delete(clip);clip.start(when);
            return;
          }
          const m=JSON.parse(event.data);
          if(m.type==='ready'){
            if(active.ready)return;active.ready=true;active.outputRate=m.outputRate||24000;
            const audio=active.audio, input=audio.createMediaStreamSource(mic);
            const capture=new AudioWorkletNode(audio,'counter-microphone');active.capture=capture;
            const silent=audio.createGain();silent.gain.value=0;input.connect(capture).connect(silent).connect(audio.destination);
            capture.port.onmessage=e=>{if(valid() && mute.getAttribute('aria-pressed')!=='true' && socket.readyState===WebSocket.OPEN){
              if(socket.bufferedAmount>192000){hangup('Connection interrupted.');return;}socket.send(e.data);
            }};
            mute.hidden=false;mute.setAttribute('aria-pressed','false');mute.textContent='Mute';
            message('Listening. Say the customer name, products and quantities in English or Filipino.');
          } else if(m.type==='audio'){
            active.item=m.item;active.first=null;
          } else if(m.type==='interrupt'){
            clearDraft();
            if(active.item && m.item===active.item && active.clips.size && active.first!==null){
              const seconds=Math.max(0,Math.min(active.audio.currentTime,active.next)-active.first);
              socket.send(JSON.stringify({type:'played',item:active.item,ms:Math.floor(seconds*1000)}));
            }
            stopAudio(active);active.item=null;
          } else if(m.type==='draft'){
            clearDraft();
            if(m.clarify){message(m.question||'Please clarify the order.');return;}
            if(m.signed?.quote?.business_id!==businessId){message('No items yet. Say what you want to add.');return;}
            const q=m.signed.quote; signed=m.signed;
            summary.textContent=[q.customer_name,...q.line_items.map(l=>{
              const key=[l.source_kind,l.product_id,l.variant_id||0,l.modifier_option_ids.join(',')].join(':');
              const label=m.labels?.find(row=>row.key===key);
              return l.quantity+' × '+l.name+[label?.variant,...(label?.options||[])].filter(Boolean).map(v=>' · '+v).join('');
            }),
              php(q.total_centavos),'Pickup · Cash · Unpaid'].join(' • ');
            review.hidden=false;message('You can correct the order aloud or review it for confirmation.');
            expiry=setTimeout(()=>{clearDraft();message('The quote expired. Ask for the current total again.');},Math.max(0,Date.parse(q.expires_at)-Date.now()));
          } else if(m.type==='caption'){message(m.text);
          } else if(m.type==='ended'||m.type==='error')hangup(m.message);
        }catch{hangup('Voice connection interrupted.');}
      };
      socket.onerror=()=>{if(valid())hangup('Voice connection unavailable.');};
      socket.onclose=()=>{if(valid())hangup('Call ended. Review the current draft.');};
    } catch (e) {
      if(valid())hangup(e?.name==='NotAllowedError'?'Microphone permission was denied. Allow it in your browser or enter the order below.':'Could not start the live call. You can enter the order below.');
    } finally { if(run===active && !valid())hangup(); }
  }
  button.onclick=start; stop.onclick=()=>hangup('Call ended.');
  mute.onclick=()=>{const track=run?.mic?.getAudioTracks()[0];if(!track)return;track.enabled=!track.enabled;mute.setAttribute('aria-pressed',String(!track.enabled));mute.textContent=track.enabled?'Mute':'Unmute';};
  review.onclick=()=>{
    if(!signed || !visible())return;
    if(!canStart()){hangup();clearDraft();message('The counter order has changed. Check its items.');return;}
    if(Date.parse(signed.quote.expires_at)<=Date.now()){clearDraft();message('This quote expired. Start a new call.');return;}
    const result=signed;hangup();clearDraft();apply(result);message('Review the counter form and tap Create order to confirm.');
  };
  const dispose=()=>{hangup();clearDraft();document.removeEventListener('visibilitychange',hide);window.removeEventListener('pagehide',dispose);observer.disconnect();};
  const hide=()=>{if(document.hidden && run)hangup('Call ended.');};
  const observer=new MutationObserver(()=>{if(!panel.isConnected||!current())dispose();});observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',dispose);
  async function changeConnection(action){
    if(saving||run||!visible()||!external())return;
    saving=true;refresh();message(action==='connect'?'Checking your ElevenLabs agent…':'Disconnecting…');
    try{
      const payload={action,business_id:businessId,connection_id:connection?.connection_id};
      if(action==='connect'){
        payload.agent_id=form.elements.agent.value.trim();payload.credential=form.elements.credential.value.trim();
        form.elements.credential.value='';
      }
      const result=await api(path+'/connection',{method:'POST',body:JSON.stringify(payload)});
      if(panel.isConnected&&current()){
        connection=result.connection;form.reset();clearDraft();
        message(connection?'Your agent is connected.':'Your agent has been disconnected.');
      }
    }catch(e){if(panel.isConnected&&current())message(e.message||'Connection unavailable.');}
    finally{saving=false;refresh();}
  }
  if(provider){
    form.onsubmit=e=>{e.preventDefault();void changeConnection('connect');};
    disconnect.onclick=()=>void changeConnection('disconnect');
    provider.onchange=()=>{hangup();clearDraft();form.reset();message('');refresh();};
  }
  async function loadStatus(selectInitial){
    const sequence=++sync;
    try{
      const data=await api(path+'?business_id='+businessId);
      if(sequence!==sync||!panel.isConnected||!current()||(!data.eligible&&!data.enabled))return;
      platformEnabled=data.enabled===true;ownedAvailable=data.owned_available===true;connection=data.connection||null;
      credit=data.credit||null;offer=data.offer||null;grant=data.preview_grant===true;
      if(selectInitial&&provider&&connection)provider.value='elevenlabs';
      refresh();if(!provider)button.disabled=!platformEnabled;
      panel.hidden=false;
    }catch{}
  }
  if(topup){
    topup.oninput=()=>{quoteKey=null;refreshCredit();};
    topup.onsubmit=async e=>{
      e.preventDefault();
      if(saving||run||external()||!offer||!visible())return;
      const amount=Math.round(Number(topup.elements.pesos.value)*100);
      if(!Number.isInteger(amount)||amount<100||amount>10000000)return;
      quoteKey??=crypto.randomUUID();saving=true;refresh();
      try{
        const data=await api(path+'/credit',{method:'POST',body:JSON.stringify({business_id:businessId,amount_centavos:amount,
          request_key:quoteKey,fx_micros:offer.fxMicros})});
        if(!visible())return;
        const checkout=await api('/api/payments/paymongo/checkout/'+encodeURIComponent(data.intent),{method:'POST',body:'{}'});
        if(!visible())return;
        if(checkout.already_paid){quoteKey=null;await loadStatus(false);message('Payment confirmed. Your balance has been refreshed.');return;}
        const url=new URL(checkout.checkout_url);
        if(url.origin!=='https://checkout.paymongo.com')throw Error('Checkout is unavailable.');
        window.location.assign(url.href);
      }catch(error){if(visible())message(error.message||'Checkout unavailable.');}
      finally{saving=false;refresh();}
    };
  }
  void loadStatus(true);
  return dispose;
}
