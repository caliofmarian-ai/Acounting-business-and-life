const path = '/api/orders/merchant/live-call';
const php = cents => new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP'}).format(cents/100);
export function bindLiveCall({panel,businessId,current,canStart,apply,api}) {
  const button = panel.querySelector('[data-start]'), stop = panel.querySelector('[data-stop]');
  const mute = panel.querySelector('[data-mute]'), review = panel.querySelector('[data-review]');
  const status = panel.querySelector('[role=status]'), summary = panel.querySelector('[data-summary]');
  let run = null, signed = null, lifetime = 0, expiry = null;
  const message = words => { status.textContent = words; };
  function clearDraft() {
    clearTimeout(expiry); signed=null; review.hidden=true; summary.textContent='';
  }
  function stopAudio(active) {
    for (const clip of active.clips) { try { clip.stop(); } catch {} }
    active.clips.clear(); active.next=0;
  }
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
    stop.hidden=true; mute.hidden=true; button.disabled=false;
    if(words)message(words);
  }
  const visible = () => panel.isConnected && !document.hidden && current();
  async function start() {
    if(run || !visible())return;
    if(!canStart()){message('Start with an empty counter order, or finish the current order first.');return;}
    clearDraft();
    if(!navigator.mediaDevices?.getUserMedia || !window.AudioContext){message('This browser cannot open the microphone. Use the counter form.');return;}
    const seq=++lifetime, active={clips:new Set(),next:0,item:null,first:0,ready:false};
    run=active;button.disabled=true;stop.hidden=false;message('Opening microphone…');
    const valid=()=>lifetime===seq && visible();
    try {
      // Resume audio inside the user gesture, before awaiting Android permission.
      active.audio=new AudioContext({sampleRate:24000});
      await active.audio.resume();
      if(!valid())return;
      const mic=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
      if(!valid()){mic.getTracks().forEach(t=>t.stop());return;}
      active.mic=mic;
      mic.getAudioTracks()[0].onended=()=>{if(valid())hangup('Microphone disconnected.');};
      await active.audio.audioWorklet.addModule('/merchant-live-call-capture.js');
      if(!valid())return;
      const data=await api(path,{method:'POST',body:JSON.stringify({business_id:businessId,consent:true})});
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
            const buf=audio.createBuffer(1,samples.length,24000), channel=buf.getChannelData(0);
            for(let i=0;i<samples.length;i++)channel[i]=samples[i]/32768;
            const clip=audio.createBufferSource();clip.buffer=buf;clip.connect(audio.destination);
            const when=Math.max(audio.currentTime,active.next);
            if(active.first===null)active.first=when;
            active.next=when+buf.duration;active.clips.add(clip);clip.onended=()=>active.clips.delete(clip);clip.start(when);
            return;
          }
          const m=JSON.parse(event.data);
          if(m.type==='ready'){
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
  const hide=()=>{if(document.hidden)dispose();};
  const observer=new MutationObserver(()=>{if(!visible())dispose();});observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('visibilitychange',hide);window.addEventListener('pagehide',dispose);
  void api(path+'?business_id='+businessId).then(data=>{if(visible() && data.enabled===true)panel.hidden=false;}).catch(()=>{});
  return dispose;
}
