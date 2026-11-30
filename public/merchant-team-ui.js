/** Merchant #863: business-scoped operator shifts on the existing Orders page.
 * This is NOT an account login. Token lives only in this tab's JS memory.
 * Owner signs into the main account on an authorized device; employees never
 * see/enter that password to start their own limited assistant shift.
 */
(()=>{
  'use strict';
  const state={businessId:null,shift:null,operators:[],message:'',busy:false,epoch:0,open:false,terminalEnabled:false,legacyShiftAllowed:false,pairUrl:'',manageOpen:false,owner:null,root:null,form:null,operation:null};
  const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  const roleName={manager:'Manager',order_operator:'Order operator',stock_helper:'Stock helper',temporary:'Temporary replacement'};
  const workspace=()=>document.getElementById('ordersWorkspace');
  const visible=()=>Boolean(workspace()&&!workspace().classList.contains('hidden')&&workspace().querySelector('#counterOrderForm'));
  // The opaque session marker stays in memory. Business ID alone cannot reject
  // A -> B -> A navigation or a replacement owner session on the same business.
  function ownerIdentity(){
    const profile=window.BusinessLifeProfileState;
    return {accountId:Number(profile?.accountId??profile?.snapshot?.account?.id),session:window.ABLSession?.csrfToken?.(),
      surface:profile?.surface,role:profile?.activeRole,navigationEpoch:profile?.navigationEpoch};
  }
  const sameOwner=(a,b)=>Boolean(a&&b&&a.accountId===b.accountId&&a.session===b.session&&a.surface===b.surface&&a.role===b.role&&a.navigationEpoch===b.navigationEpoch);
  const validOwner=owner=>Boolean(window.ABLSession?.authenticated?.()&&owner.accountId>0&&owner.surface==='profile'&&owner.role==='merchant');
  function contextBusiness(){
    const ctx=window.BusinessLifeAccounting?.getState?.();
    return Number(ctx?.role==='merchant'?ctx.activeBusinessId:0)||0;
  }
  const capture=()=>({epoch:state.epoch,businessId:state.businessId,owner:state.owner,root:state.root,form:state.form,panel:document.getElementById('merchantTeamPanel')});
  function current(context){
    const owner=ownerIdentity(),root=workspace();
    return Boolean(context&&context.businessId>0&&context.epoch===state.epoch&&context.businessId===state.businessId&&contextBusiness()===context.businessId&&
      validOwner(owner)&&sameOwner(context.owner,owner)&&visible()&&context.root===root&&context.form===root.querySelector('#counterOrderForm')&&
      (!context.panel||context.panel===document.getElementById('merchantTeamPanel')));
  }
  function retain(context){
    if(current(context))return true;
    // Also notice an auth/session change that occurred without a shell event.
    // A retired operation must never clear a newer view or its busy state.
    if(context?.epoch===state.epoch){clear();schedule()}
    return false;
  }
  function begin(view){
    if(!retain(view)||state.busy)return null;
    const context={...view};state.operation=context;state.busy=true;
    context.panel?.querySelectorAll('button').forEach(button=>{button.disabled=true});
    return context;
  }
  function finish(context){if(state.operation===context&&retain(context)){state.operation=null;state.busy=false;render()}}
  function failed(context,error){if(retain(context)){if(error.status===401)clear();else state.message=error.message}}
  function announce(){document.dispatchEvent(new CustomEvent('abl:merchant-team-operator-changed',{
    detail:state.shift?{businessId:state.businessId,operatorId:state.shift.operator_id,shiftId:state.shift.shift_id}:null
  }))}
  function clear(message=''){
    state.epoch++;state.shift=null;state.businessId=null;state.operators=[];state.terminalEnabled=false;state.legacyShiftAllowed=false;state.pairUrl='';state.manageOpen=false;
    state.busy=false;state.operation=null;state.owner=null;state.root=null;state.form=null;state.message=message;state.open=false;announce();render();
  }
  const api=async(path,options={})=>{
    const response=await fetch(path,{credentials:'same-origin',cache:'no-store',...options,
      headers:{'Content-Type':'application/json',...(state.shift?.token?{'x-merchant-team-shift':state.shift.token}:{}),...(options.headers||{})}});
    const data=await response.json().catch(()=>({}));
    if(!response.ok){const e=new Error(data.error||'Operator request unavailable.');e.code=data.code;e.status=response.status;throw e}
    return data;
  };
  function render(){
    const panel=document.getElementById('merchantTeamPanel');if(!panel)return;
    const view=capture();if(!current(view)){panel.innerHTML='';return}
    const active=state.shift;
    const options=state.operators.filter(o=>o.active).map(o=>`<option value="${h(o.id)}">${h(o.name)} — ${h(roleName[o.role]||o.role)}</option>`).join('');
    panel.innerHTML=`<details class="merchantTeamDetails" ${state.open||active||state.message?'open':''}>
      <summary><span aria-hidden="true">👥</span><span><strong>Team · Operators</strong><small>${state.terminalEnabled?'Staff enter through their restricted terminal':active?`${h(active.name)} is on shift`:'Choose who is working this shift'}</small></span><span class="merchantTeamBadge">${state.terminalEnabled?'STAFF LINK':state.legacyShiftAllowed?(active?'ON SHIFT':'CHOOSE'):'OWNER ONLY'}</span></summary>
      <div class="merchantTeamBody">
       <p class="merchantTeamHint">One Merchant, one shared Catalog and Orders. Each person uses their own shift PIN. Staff do not need a new Business & Life account.</p>
       ${state.terminalEnabled?`<p class="merchantTeamHint">For safety, give employees a private staff link and their own PIN. They must use a separate device or sign out of the owner account first. The owner stays in this Merchant workspace.</p>`:!state.legacyShiftAllowed?`<p class="merchantTeamHint">Staff login is unavailable until the restricted terminal is configured. You may manage the roster here, but cannot log a worker into the owner account.</p>`:active?`<div class="merchantTeamActive"><strong>${h(active.name)}</strong><span>${h(roleName[active.role]||active.role)}</span><small>Shift ends ${h(new Date(active.expires_at).toLocaleString('en-PH'))}</small></div>
         <button id="merchantTeamEnd" type="button">End / change operator</button>`:
         `<form id="merchantTeamStart" class="merchantTeamGrid"><label>Operator<select name="operator" required>${options||'<option value="">No operators yet</option>'}</select></label>
           <label>Personal PIN<input name="pin" type="password" inputmode="numeric" autocomplete="off" minlength="6" maxlength="10" required></label>
           <button type="submit" ${state.busy||!options?'disabled':''}>Start shift</button></form>`}
       <details class="merchantTeamManage" ${state.manageOpen?'open':''}><summary>Manage operators (owner only)</summary>
         <p>To add or disable someone, verify the main account password. Employees never need it to start a shift.</p>
         <form id="merchantTeamVerify" class="merchantTeamGrid"><label>Owner password<input name="password" type="password" autocomplete="current-password" required></label><button type="submit">Verify owner</button></form>
         <form id="merchantTeamAdd" class="merchantTeamGrid"><label>Name<input name="name" maxlength="80" required placeholder="Staff name"></label>
         <label>Role<select name="role"><option value="order_operator">Order operator</option><option value="temporary">Temporary replacement</option><option value="stock_helper">Stock helper</option><option value="manager">Manager</option></select></label>
         <label>Individual PIN<input name="pin" type="password" inputmode="numeric" autocomplete="new-password" minlength="6" maxlength="10" required></label>
         <label>Expires (optional)<input name="expires_at" type="datetime-local"></label><button type="submit">Add operator</button></form>
         ${state.terminalEnabled?`<div class="merchantTeamPair"><button type="button" id="merchantTeamPair">Create temporary staff access link</button>${state.pairUrl?`<label>Private access link (10 minutes)<input id="merchantTeamPairLink" readonly value="${h(state.pairUrl)}"></label><button type="button" id="merchantTeamPairCopy">Copy link</button>`:''}<p>Share with the worker only. Do not share the owner account password.</p></div>`:''}
         <div class="merchantTeamRoster">${state.operators.map(o=>`<div><span><strong>${h(o.name)}</strong><small>${h(roleName[o.role]||o.role)} · ${o.active?'Active':'Disabled'}</small></span>${o.active?`<button type="button" data-team-disable="${h(o.id)}">Disable</button>`:''}</div>`).join('')}</div>
       </details>
       <div class="merchantTeamNotice" role="status">${h(state.message)}</div>
      </div>
    </details>`;
    panel.querySelector('details.merchantTeamDetails').ontoggle=e=>{if(current(view))state.open=e.target.open};
    panel.querySelector('details.merchantTeamManage').ontoggle=e=>{if(current(view))state.manageOpen=e.target.open};
    panel.querySelector('#merchantTeamStart')?.addEventListener('submit',async e=>{
      e.preventDefault();const context=begin(view);if(!context)return;
      const input=new FormData(e.currentTarget);e.currentTarget.reset();
      try{const result=await api('/api/orders/team/shift/start',{method:'POST',body:JSON.stringify({business_id:context.businessId,operator_id:input.get('operator'),pin:input.get('pin')})});
        if(!retain(context))return;state.shift=result.shift;state.message='Shift started. Voice drafts are now linked to this operator.';announce();
      }catch(ex){failed(context,ex)}finally{finish(context)}
    });
    panel.querySelector('#merchantTeamEnd')?.addEventListener('click',async()=>{
      if(!state.shift)return;const context=begin(view);if(!context)return;
      try{await api('/api/orders/team/shift/end',{method:'POST',body:JSON.stringify({business_id:context.businessId})})}catch(ex){if(ex.status===401)failed(context,ex)}
      if(retain(context)){state.shift=null;state.message='Shift ended. Next operator must use their own PIN.';announce()}finish(context);
    });
    panel.querySelector('#merchantTeamVerify')?.addEventListener('submit',async e=>{
      e.preventDefault();const context=begin(view);if(!context)return;
      const form=e.currentTarget,password=new FormData(form).get('password');form.reset();
      try{await api('/api/auth/step-up/password',{method:'POST',body:JSON.stringify({password})});if(retain(context))state.message='Owner verified. You can manage the team for the next 10 minutes.';}
      catch(ex){failed(context,ex)}finally{finish(context)}
    });
    panel.querySelector('#merchantTeamAdd')?.addEventListener('submit',async e=>{
      e.preventDefault();const context=begin(view);if(!context)return;
      const data=new FormData(e.currentTarget);e.currentTarget.reset();
      try{const payload={business_id:context.businessId,name:data.get('name'),role:data.get('role'),pin:data.get('pin')};
        const expiry=data.get('expires_at');if(expiry)payload.expires_at=new Date(String(expiry)).toISOString();
        await api('/api/orders/team/operators',{method:'POST',body:JSON.stringify(payload)});
        if(!retain(context))return;state.message='Operator added.';await loadRoster(context);
      }catch(ex){failed(context,ex)}finally{finish(context)}
    });
    panel.querySelector('#merchantTeamPair')?.addEventListener('click',async()=>{
      const context=begin(view);if(!context)return;
      try{const res=await api('/api/orders/team/terminal/pair',{method:'POST',
        body:JSON.stringify({business_id:context.businessId})});
        if(!retain(context))return;
        state.pairUrl=location.origin+'/operator'+res.url_fragment;
        state.message='Private link created. Open it on the worker phone, or sign out before using it in this browser.';
      }catch(ex){failed(context,ex)}finally{finish(context)}
    });
    panel.querySelector('#merchantTeamPairCopy')?.addEventListener('click',async()=>{
      const context=begin(view);if(!context)return;const url=state.pairUrl;
      try{await navigator.clipboard.writeText(url);if(retain(context))state.message='Access link copied.'}
      catch{if(retain(context))window.prompt('Copy the private staff link:',url)}finally{finish(context)}
    });
    panel.querySelectorAll('[data-team-disable]').forEach(btn=>btn.onclick=async()=>{
      const operatorId=btn.dataset.teamDisable;if(!current(view)||!operatorId||!window.confirm('Disable this operator and end their shifts?'))return;
      const context=begin(view);if(!context)return;
      try{await api(`/api/orders/team/operators/${encodeURIComponent(operatorId)}/disable`,{method:'PATCH',body:JSON.stringify({business_id:context.businessId})});
        if(!retain(context))return;
        state.message='Operator access disabled.';if(state.shift?.operator_id===operatorId){state.shift=null;announce()}
        await loadRoster(context);
      }catch(ex){failed(context,ex)}finally{finish(context)}
    });
    if(state.busy)panel.querySelectorAll('button').forEach(button=>{button.disabled=true});
  }
  async function loadRoster(context){
    if(!retain(context))return;
    const result=await api(`/api/orders/team/operators?business_id=${encodeURIComponent(context.businessId)}`);
    if(retain(context)){state.operators=Array.isArray(result.operators)?result.operators:[];state.terminalEnabled=result.terminal_enabled===true;state.legacyShiftAllowed=result.legacy_shift_allowed===true;}
  }
  let pending=false;
  async function attach(){
    const owner=ownerIdentity(),bid=contextBusiness();
    if(!visible()||!validOwner(owner)||!Number.isInteger(bid)||bid<1){if(state.businessId!==null)clear();return}
    if(!current(capture())){
      clear();state.businessId=bid;state.owner=owner;state.root=workspace();state.form=state.root.querySelector('#counterOrderForm');
      const context=capture();try{await loadRoster(context)}catch(ex){failed(context,ex)}
      if(!retain(context))return;
    }
    if(!current(capture()))return;
    const target=workspace().querySelector('#counterOrderForm');if(!target)return;
    if(!document.getElementById('merchantTeamPanel')){
      const el=document.createElement('section');el.id='merchantTeamPanel';el.className='merchantTeamPanel';
      target.closest('.orderCreateCard')?.insertAdjacentElement('beforebegin',el);
    }
    render();
  }
  function schedule(){if(pending)return;pending=true;queueMicrotask(()=>{pending=false;void attach()})}
  function observe(){
    const w=workspace();if(w){new MutationObserver(schedule).observe(w,{childList:true,attributes:true,attributeFilter:['class']});schedule();return}
    const shell=document.getElementById('shell');if(!shell)return;
    const mo=new MutationObserver(()=>{if(workspace()){mo.disconnect();observe()}});mo.observe(shell,{childList:true,subtree:true});
  }
  document.addEventListener('abl:business-workspace-changed',()=>{clear('Business changed; operator session cleared.');schedule()},{passive:true});
  document.addEventListener('abl:profile-state',()=>{if(!current(capture())){clear();schedule()}},{passive:true});
  document.addEventListener('abl:feature-workspace',event=>{if(event.detail?.workspaceId!=='ordersWorkspace')clear();else schedule()},{passive:true});
  document.addEventListener('abl:auth-expired',()=>clear(),{passive:true});
  window.BusinessLifeMerchantTeam=Object.freeze({
    current:()=>state.shift?{operator_id:state.shift.operator_id,shift_id:state.shift.shift_id,
      business_id:state.businessId,name:state.shift.name,role:state.shift.role,permissions:[...state.shift.permissions]}:null,
    headers:()=>state.shift?.token?{'x-merchant-team-shift':state.shift.token}:{},
    active:()=>Boolean(state.shift),
    clear
  });
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe,{once:true});else observe();
})();
