(() => {
  'use strict';
  const el=id=>document.getElementById(id);
  const api='/api/owner-phone-check';
  const money=n=>new Intl.NumberFormat('ro-RO',{style:'currency',currency:'PHP'}).format(n);
  const portions=n=>new Intl.NumberFormat('ro-RO',{maximumFractionDigits:4}).format(n);
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  let run,bid,line,ai,aiDraft,phase,version=0,recognizer,processing=false;
  const stamp=()=>({version,run,bid});
  const current=s=>s.version===version;
  const path=(route,s)=>api+'/'+route+'?'+new URLSearchParams({run:s.run,...(s.bid?{business:s.bid}:{})});
  async function request(url,body){
    const res=await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(30000),
      ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
    if(!res.ok)throw Object.assign(new Error('request'),{status:res.status});
    return res.status===204?null:res.json();
  }
  async function report(s,outcome){
    try{await request(api+'/result',{run:s.run,outcome});
      if(current(s))el('report').textContent='Rezultatul tehnic a fost transmis. Referință '+s.run.slice(0,8)+'.';
    }catch{if(current(s))el('report').textContent='Rezultatul vocal nu a putut fi transmis. Poți repeta proba.'}
  }
  function stop(){
    if(recognizer){const rec=recognizer;recognizer=null;rec.onend=rec.onerror=rec.onresult=null;rec.abort()}
    el('stop').hidden=true;el('speak').disabled=false;
  }
  function voicePrompt(){
    if(!line)return;
    const fil=el('language').value==='fil-PH';
    const name=[line.name,line.variant_name,...(line.modifier_names||[])].filter(Boolean).join(' ');
    const words=ai&&phase==='add'?(fil?'Magdagdag ng isang '+name:'Add one '+name):(fil?'Gawing dalawa':'Make that two');
    el('prompt').textContent='Spune „'+words+'”.';
  }
  async function prepareVoice(s){
    const state=await request(path('draft',s));
    if(!current(s))return;line=state.line;
    if(!line){el('voiceInfo').textContent='Catalogul nu conține un produs disponibil pentru această probă.';return report(s,'no_product')}
    if(!Recognition){el('voiceInfo').textContent='Recunoașterea vocală nu este disponibilă în acest browser. Deschide linkul în Chrome pe Android.';return report(s,'unsupported')}
    let capability;
    try{capability=await request('/api/orders/voice/capabilities?business_id='+s.bid)}catch{}
    if(!current(s))return;
    ai=capability?.enabled===true&&Number(capability.business_id)===s.bid;
    phase=ai?'add':'correct';
    el('voiceInfo').textContent=ai?'Asistentul Merchant va pregăti o ciornă din prima comandă vocală. A doua comandă îi va corecta cantitatea.':'Asistentul conversațional nu este disponibil în această sesiune. Proba ghidată verifică microfonul și schimbarea cantității folosind regulile Merchant pentru ciorne.';
    el('draft').textContent=ai?'Ciornă goală.':'Ciornă de pornire: 1 × '+line.name+(line.variant_name?' · '+line.variant_name:'');
    voicePrompt();el('voiceControls').hidden=false;
  }
  function displaySales(data){
    const s=data.sales;
    el('business').replaceChildren(...data.workspaces.map(b=>new Option(b.name,String(b.id),false,Number(b.id)===bid)));
    el('businessLabel').hidden=false;el('business').disabled=data.workspaces.length<2;
    el('salesState').textContent=s.result==='match'?'Istoricul și Merchant Today coincid.':s.result==='empty'?'Nu există vânzări Quick Sale în această afacere. Verificarea cu o vânzare existentă rămâne deschisă.':'Istoricul, totalurile sau încasările diferă. Diferența a fost semnalată.';
    el('historyTotal').textContent=portions(s.portions)+' porții · '+money(s.amount);
    el('todayTotal').textContent=portions(s.todayPortions)+' porții · '+money(s.todayAmount);
    el('completed').textContent=money(s.completed);el('cash').textContent=money(s.cash);
    el('rows').replaceChildren(...s.rows.map(r=>{const li=document.createElement('li');li.textContent=portions(r.quantity)+' × '+r.name+' · '+money(r.revenue);return li}));
    el('figures').hidden=false;
  }
  async function load(wanted){
    window.OwnerMerchantScreens.cancel();
    stop();version++;processing=false;el('language').disabled=false;bid=wanted;run=crypto.randomUUID();line=null;aiDraft=null;phase='loading';
    const s=stamp();el('voiceControls').hidden=el('figures').hidden=true;el('heard').textContent=el('draft').textContent=el('report').textContent='';
    el('salesState').textContent='Citesc istoricul și totalurile…';el('voiceInfo').textContent='Pregătesc proba vocală…';
    try{
      const data=await request(path('sales',s));if(!current(s))return;
      bid=Number(data.business.id);displaySales(data);
      void window.OwnerMerchantScreens.start(data,s.run);
      el('report').textContent='Rezultatul comparației a fost transmis. Referință '+run.slice(0,8)+'.';
    }catch(e){if(!current(s))return;
      el('salesState').textContent=e.status===401?'Sesiunea a expirat. Redeschide linkul și autentifică-te.':e.status===403?'Contul nu are un spațiu Merchant autorizat pentru această verificare.':'Nu am putut citi datele. Apasă „Recitește datele”.';
      el('voiceInfo').textContent='Proba așteaptă identificarea afacerii.';return;
    }
    const voice=stamp();
    try{await prepareVoice(voice)}catch{if(current(voice)){el('voiceInfo').textContent='Catalogul nu a putut fi citit. Reîncearcă.';await report(voice,'draft_error')}}
  }
  async function recognized(text,s){
    if(!current(s))return;
    processing=true;el('language').disabled=true;el('heard').textContent='Telefonul a recunoscut: '+text;el('speak').disabled=true;
    try{
      let revised;
      if(ai){
        const result=await request('/api/orders/voice/turn',{business_id:s.bid,consent:true,transcript:text,previous_draft:aiDraft});
        if(!current(s))return;
        if(result.creates_orders!==false||Number(result.draft?.business_id)!==s.bid)throw Error('scope');
        const wanted=phase==='add'?1:2,rows=result.draft.lines;
        if(result.needs_clarification||rows?.length!==1||rows[0].line_key!==line.line_key||rows[0].quantity!==wanted){
          el('voiceInfo').textContent=result.question||'Ciorna nu corespunde instrucțiunii. Repetă comanda afișată.';return await report(s,'assistant_unresolved');
        }
        aiDraft=result.draft;revised=rows[0];
      }else{
        const normalized=text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,' ').trim().replace(/\s+/g,' ');
        if(!/^(?:make (?:that|it) (?:two|2)|gawing (?:dalawa|2))$/.test(normalized)){
          el('voiceInfo').textContent='Telefonul a auzit altă formulare. Repetă comanda afișată.';return await report(s,'unrecognized');
        }
        const data=await request(path('guided',s),{quantity:2,line:line.line_key});if(!current(s))return;
        if(!data.corrected||data.line?.line_key!==line.line_key||data.line.quantity!==2)throw Error('draft');
        revised=data.line;
      }
      el('draft').textContent='Ciornă: '+revised.quantity+' × '+revised.name+(revised.variant_name?' · '+revised.variant_name:'');
      if(phase==='add'){phase='correct';voicePrompt();el('voiceInfo').textContent='Prima comandă a pregătit o porție. Pornește microfonul pentru corecție.';return}
      phase='done';el('prompt').textContent='';el('voiceInfo').textContent=ai?'Asistentul a corectat ciorna de la o porție la două.':'Telefonul a recunoscut comanda, iar cantitatea din ciorna ghidată a trecut de la o porție la două. Interpretarea conversațională rămâne neverificată.';
      await report(s,ai?'assistant_corrected':'guided_only');
    }catch{if(current(s)){el('voiceInfo').textContent='Corecția nu a putut fi aplicată. Reîncearcă.';await report(s,ai?'assistant_unavailable':'draft_error')}}
    finally{if(current(s)){processing=false;el('language').disabled=false;el('speak').disabled=phase==='done'}}
  }
  el('speak').onclick=()=>{
    if(!Recognition||recognizer||processing||!line||!['add','correct'].includes(phase))return;
    const s=stamp(),rec=new Recognition();recognizer=rec;
    rec.lang=el('language').value;rec.continuous=false;rec.interimResults=false;
    const release=()=>{recognizer=null;el('stop').hidden=true;el('speak').disabled=false};
    rec.onresult=e=>{
      if(!current(s)||recognizer!==rec)return;
      const text=String(e.results?.[0]?.[0]?.transcript||'').trim().slice(0,1200);
      if(!text)return;
      stop();void recognized(text,s);
    };
    rec.onerror=e=>{if(!current(s)||recognizer!==rec)return;release();
      const code=e.error==='not-allowed'||e.error==='service-not-allowed'?'permission_denied':e.error==='no-speech'?'no_speech':'recognition_error';
      el('voiceInfo').textContent=code==='permission_denied'?'Chrome nu a primit permisiunea pentru microfon. Permite accesul și încearcă din nou.':'Nu s-a obținut o comandă vocală. Încearcă din nou.';void report(s,code);
    };
    rec.onend=()=>{if(recognizer===rec){release();el('voiceInfo').textContent='Microfonul s-a oprit. Poți repeta comanda.';void report(s,'no_speech')}};
    try{rec.start();el('speak').disabled=true;el('stop').hidden=false;el('voiceInfo').textContent='Te ascult…'}
    catch{release();el('voiceInfo').textContent='Microfonul nu a pornit. Încearcă din nou.';void report(s,'recognition_error')}
  };
  el('language').onchange=()=>{stop();voicePrompt();el('speak').disabled=phase==='done'};
  el('stop').onclick=()=>{stop();el('voiceInfo').textContent='Microfon oprit.'};
  el('business').onchange=()=>void load(Number(el('business').value));
  el('refresh').onclick=()=>void load(bid);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&recognizer)stop()});
  window.addEventListener('pagehide',()=>{version++;stop();window.OwnerMerchantScreens.cancel()});
  window.addEventListener('pageshow',e=>{if(e.persisted)void load()});
  void load();
})();
