import {readFileSync} from 'node:fs';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';

// Run the complete shipped script. A separate source path permits red/green
// checks against the unchanged release without modifying that release or a DB.
const source=readFileSync(process.env.ABL_SETTINGS_SOURCE||new URL('../../public/profile-settings-ui.js',import.meta.url),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const roles=['customer','merchant','supplier','courier','service_provider'];
const snapshot=(accountId=1)=>({
  account:{id:accountId,display_name:'Synthetic Settings operator'},active_role:'merchant',
  profiles:roles.map(role=>({role,profile_id:'TEST-'+role,enabled:true,status:'active'})),
  businesses:[{id:1,name:'Synthetic business one'},{id:2,name:'Synthetic business two'}],
  financial_accounts:[],preferences:[],money_movements:[],profile_fund_transfers:[],
  budgets:[1,2].flatMap(businessId=>[1,2].map(index=>({
    id:businessId*10+index,profile_role:'merchant',business_id:businessId,status:'active',
    label:'Synthetic budget '+businessId+'-'+index,purpose:'custom',allocated_budget:100,currency_code:'PHP'
  }))),
  profile_fund_scopes:[
    {profile_role:'merchant',business_id:1,label:'Synthetic business one',currency_code:'PHP',transferable_balance:100},
    {profile_role:'supplier',business_id:2,label:'Synthetic business two',currency_code:'PHP',transferable_balance:100}
  ],
  catalog:{budget_purposes:['custom']},provider:{},
  account_money:{identity:{legal_name:'Synthetic Settings operator'},destinations:[],saved_payment_methods:[]}
});

// Observable DOM/transport fixture derived from the existing Settings context
// suite. Nodes are replaced on render, so detached controls retain their real
// old event closures. No browser API, request guard, or mutation handler is
// replaced. Only fetch is deferred and receives synthetic backend-shaped data.
function harness(){
  const nodes=new Map(),listeners=new Map(),windowListeners=new Map(),requests=[],toasts=[];
  const accounting={role:'merchant',activeBusinessId:1};
  let authenticated=true;
  const camel=value=>value.replace(/-([a-z])/g,(_,letter)=>letter.toUpperCase());
  const voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
  class Element {
    constructor(id='',tag='div',parent=null){
      this.id=id;this.tag=tag.toLowerCase();this.tagName=this.tag.toUpperCase();this.parent=parent;
      this.children=[];this.dataset={};this.handlers=new Map();this.attributes=new Map();
      this.value='';this.checked=false;this.disabled=false;this._html='';this._text='';this.classes=new Set();
      this.classList={add:name=>this.classes.add(name),remove:name=>this.classes.delete(name),contains:name=>this.classes.has(name),toggle:(name,force)=>{const add=force??!this.classes.has(name);add?this.classes.add(name):this.classes.delete(name)}};
      if(id){nodes.set(id,this);this.attributes.set('id',id)}
    }
    set textContent(value){this._text=String(value);if(this.id==='roleToast')toasts.push(String(value))}
    get textContent(){return this._text}
    get options(){return this.querySelectorAll('option')}
    setAttribute(name,value){
      this.attributes.set(name,String(value));
      if(name==='disabled')this.disabled=true;
      if(name.startsWith('data-'))this.dataset[camel(name.slice(5))]=String(value);
    }
    getAttribute(name){return this.attributes.get(name)??null}
    removeAttribute(name){this.attributes.delete(name);if(name==='disabled')this.disabled=false}
    removeChildren(){for(const child of this.children){child.removeChildren();if(child.id&&nodes.get(child.id)===child)nodes.delete(child.id)}this.children=[]}
    set innerHTML(value){this.removeChildren();this._html=String(value);this.parse(value)}
    get innerHTML(){return this._html}
    parse(html){
      const stack=[this];
      for(const match of String(html).matchAll(/<(\/?)([a-z][\w-]*)(\s[^<>]*?)?\s*\/?\s*>/gi)){
        const tag=match[2].toLowerCase(),attrs=match[3]||'';
        if(match[1]){
          for(let i=stack.length-1;i>0;i--)if(stack[i].tag===tag){stack.length=i;break}
          continue;
        }
        const id=attrs.match(/\bid="([^"]*)"/)?.[1]||'',parent=stack.at(-1),child=new Element(id,tag,parent);
        parent.children.push(child);
        for(const item of attrs.matchAll(/([\w-]+)="([^"]*)"/g))child.setAttribute(item[1],item[2]);
        child.value=attrs.match(/\bvalue="([^"]*)"/)?.[1]||'';
        child.checked=/\bchecked\b/.test(attrs);child.disabled=/\bdisabled\b/.test(attrs);
        if(tag==='option'&&/\bselected\b/.test(attrs))child.attributes.set('selected','');
        if(!voidTags.has(tag))stack.push(child);
      }
      for(const select of this.querySelectorAll('select'))select.value=(select.options.find(option=>option.attributes.has('selected'))||select.options[0])?.value||'';
    }
    matches(selector){
      let choice=selector.trim();
      const not=choice.match(/:not\(([^)]+)\)/);
      if(not){if(this.matches(not[1]))return false;choice=choice.replace(not[0],'')}
      if(choice==='*')return true;
      if(choice.endsWith(':checked')){if(!this.checked)return false;choice=choice.slice(0,-8)}
      if(choice.endsWith(':disabled')){if(!this.disabled)return false;choice=choice.slice(0,-9)}
      if(choice.startsWith('#'))return this.id===choice.slice(1);
      const tag=choice.match(/^[a-z][\w-]*/i)?.[0];
      if(tag&&this.tag!==tag.toLowerCase())return false;
      for(const attr of choice.matchAll(/\[([\w-]+)(?:=["']?([^\]"']*)["']?)?\]/g)){
        const actual=attr[1].startsWith('data-')?this.dataset[camel(attr[1].slice(5))]:this.getAttribute(attr[1]);
        if(actual==null||(attr[2]!==undefined&&actual!==attr[2]))return false;
      }
      return Boolean(tag||choice.startsWith('['));
    }
    querySelectorAll(selector){
      const descendants=this.children.flatMap(child=>[child,...child.querySelectorAll('*')]);
      return descendants.filter(child=>selector.split(',').some(part=>child.matches(part)));
    }
    querySelector(selector){return this.querySelectorAll(selector)[0]||null}
    closest(selector){return this.matches(selector)?this:this.parent?.closest(selector)||null}
    insertAdjacentHTML(position,html){
      const owner=position==='afterend'||position==='beforebegin'?this.parent||this:this;
      owner._html+=html;owner.parse(html);
    }
    addEventListener(event,handler){if(!this.handlers.has(event))this.handlers.set(event,[]);this.handlers.get(event).push(handler)}
    async fire(type){
      const event={type,target:this,currentTarget:this,preventDefault(){}};
      const callbacks=[this['on'+type],...(this.handlers.get(type)||[])].filter(Boolean);
      for(const callback of callbacks)await callback.call(this,event);
    }
    click(){return this.fire('click')}
    scrollIntoView(){}
  }
  new Element('shell');const workspace=new Element('profileSettingsWorkspace');workspace.classList.add('hidden');new Element('roleToast');
  const document={readyState:'complete',cookie:'__Host-abl_csrf=synthetic-session-one',getElementById:id=>nodes.get(id)||null,
    querySelectorAll:()=>[],querySelector:()=>null,createElement:tag=>new Element('',tag),
    addEventListener(type,callback){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(callback)},
    dispatchEvent(event){for(const callback of listeners.get(event.type)||[])callback(event)}
  };
  const dispatch=(type,detail)=>document.dispatchEvent({type,detail});
  const window={BusinessLifeProfileState:{surface:'profile',activeRole:'merchant',accountId:1,navigationEpoch:1,snapshot:snapshot()},
    ABLSession:{authenticated:()=>authenticated},BusinessLifeAccounting:{getState:()=>accounting},scrollTo(){},crypto:webcrypto,
    addEventListener(type,callback){if(!windowListeners.has(type))windowListeners.set(type,[]);windowListeners.get(type).push(callback)},
    removeEventListener(type,callback){windowListeners.set(type,(windowListeners.get(type)||[]).filter(item=>item!==callback))},
    dispatchEvent(event){for(const callback of windowListeners.get(event.type)||[])callback(event);return !event.defaultPrevented},
    BusinessLifeShell:{getProfileState:()=>window.BusinessLifeProfileState,
      openFeatureWorkspace(id){workspace.classList.remove('hidden');dispatch('abl:feature-workspace',{workspaceId:id});return true},
      showActiveWorkspace(){},openAccountSettings(){}
    }
  };
  const context=vm.createContext({window,document,Intl,console,crypto:webcrypto,location:{href:'/'},
    CustomEvent:class{constructor(type,{detail}={}){this.type=type;this.detail=detail}},setTimeout:()=>1,clearTimeout(){},
    fetch:(path,options={})=>new Promise((resolve,reject)=>{
      const request={path,options,settled:false,
        resolve(data,status=200){request.settled=true;resolve({ok:status>=200&&status<300,status,json:async()=>data})},
        resolveInvalidJson(status=200){request.settled=true;resolve({ok:status>=200&&status<300,status,json:async()=>{throw new SyntaxError('Invalid synthetic JSON response')}})},
        reject(error){request.settled=true;reject(error)}
      };requests.push(request);
    })
  });
  vm.runInContext(source,context,{filename:'public/profile-settings-ui.js'});
  return {workspace,requests,toasts,document,window,dispatch,node:id=>nodes.get(id),
    run:code=>vm.runInContext(code,context),
    beforeUnload(){const event={type:'beforeunload',defaultPrevented:false,returnValue:undefined,preventDefault(){this.defaultPrevented=true}};window.dispatchEvent(event);return event},
    open:()=>window.BusinessLifeProfileSettings.open('merchant'),
    view:name=>workspace.querySelector('[data-profile-settings-view="'+name+'"]').click(),
    business(id){accounting.activeBusinessId=id;dispatch('abl:business-workspace-changed',{role:'merchant',activeBusinessId:id})},
    profile(detail){window.BusinessLifeProfileState={...window.BusinessLifeProfileState,...detail};dispatch('abl:profile-state',window.BusinessLifeProfileState)},
    expire(){authenticated=false;document.cookie='';dispatch('abl:auth-expired')}
  };
}

export {harness,snapshot,tick};
