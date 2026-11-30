import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Whole application source, real renderers/binders; only browser boundaries are fixtures.
const applicationSource=readFileSync(process.env.ABL_CATALOG_SOURCE||new URL('../../public/marketplace-ui.js',import.meta.url),'utf8');
class Element{
  constructor(tag='div',attrs={}){this.tag=tag;this.attrs=attrs;this.children=[];this.parent=null;this.listeners={};this.style={};this._text='';this._value=null}
  setAttribute(name,value){this.attrs[name]=String(value)}
  getAttribute(name){return this.attrs[name]??null}
  removeAttribute(name){delete this.attrs[name]}
  get disabled(){return this.attrs.disabled!==undefined} set disabled(value){if(value)this.attrs.disabled='';else delete this.attrs.disabled}
  get hidden(){return this.attrs.hidden!==undefined} set hidden(value){if(value)this.attrs.hidden='';else delete this.attrs.hidden}
  get checked(){return this.attrs.checked!==undefined} set checked(value){if(value)this.attrs.checked='';else delete this.attrs.checked}
  click(){if(this.disabled)return;for(const listener of this.listeners.click||[])listener({target:this});this.onclick?.({target:this})}
  get id(){return this.attrs.id} set id(value){this.attrs.id=value}
  get className(){return this.attrs.class||''} set className(value){this.attrs.class=value}
  get classList(){return {contains:name=>this.className.split(' ').includes(name),add:name=>{if(!this.classList.contains(name))this.className+=' '+name},remove:name=>{this.className=this.className.split(' ').filter(x=>x!==name).join(' ')}}}
  get dataset(){return Object.fromEntries(Object.entries(this.attrs).filter(([k])=>k.startsWith('data-')).map(([k,v])=>[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),v]))}
  appendChild(child){child.parent=this;this.children.push(child);return child}
  get innerHTML(){return this._html||''}
  set innerHTML(html){this._html=html;for(const child of this.children)child.parent=null;this.children=[];this._text='';const stack=[this];
    for(const token of html.match(/<[^>]*>|[^<]+/g)||[]){
      if(token.startsWith('</')){if(stack.length>1)stack.pop();continue}
      if(token.startsWith('<')){const tag=token.match(/^<([\w-]+)/)?.[1];if(!tag)continue;
        const attrs={};for(const match of token.slice(tag.length+1,-1).matchAll(/([\w-]+)(?:="([^"]*)")?/g))attrs[match[1]]=match[2]??'';
        const child=stack.at(-1).appendChild(new Element(tag,attrs));if(!['input','br','img','hr','meta','link'].includes(tag))stack.push(child);
      }else stack.at(-1)._text+=token;
    }
  }
  get textContent(){return this._text+this.children.map(c=>c.textContent).join('')} set textContent(value){this._text=value;this.children=[]}
  get value(){if(this._value!==null)return this._value;if(this.tag==='select')return this.querySelector('option')?.value??'';return this.attrs.value??''} set value(value){this._value=String(value)}
  get selectedOptions(){return this.querySelectorAll('option').filter(x=>x.value===this.value)}
  matches(selector){if(selector.includes(','))return selector.split(',').some(part=>this.matches(part.trim()));if(selector.endsWith(':checked'))return this.attrs.checked!==undefined&&this.matches(selector.slice(0,-8));
    if(selector.startsWith('#'))return this.id===selector.slice(1);if(selector.startsWith('.'))return this.classList.contains(selector.slice(1));
    const attr=selector.match(/^\[([^=\]]+)(?:="([^"]*)")?\]$/);if(attr)return this.attrs[attr[1]]!==undefined&&(attr[2]===undefined||this.attrs[attr[1]]===attr[2]);return this.tag===selector}
  querySelectorAll(selector){return this.children.flatMap(child=>[...(child.matches(selector)?[child]:[]),...child.querySelectorAll(selector)])}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null}
  closest(selector){return this.matches(selector)?this:this.parent?.closest(selector)||null}
  addEventListener(name,listener){(this.listeners[name]??=[]).push(listener)}
  insertAdjacentElement(_where,element){this.parent?.appendChild(element)}
  insertAdjacentHTML(position,html){const fragment=new Element();fragment.innerHTML=html;if(position==='afterend'&&this.parent){const parent=this.parent,index=parent.children.indexOf(this);for(const child of fragment.children)child.parent=parent;parent.children.splice(index+1,0,...fragment.children)}else for(const child of fragment.children)this.appendChild(child)}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null}
}

Object.defineProperties(Element.prototype,{
  parentNode:{get(){return this.parent}},
  options:{get(){return this.querySelectorAll('option')}},
  tagName:{get(){return this.tag.toUpperCase()}},
  isConnected:{get(){let node=this;while(node.parent)node=node.parent;return node.tag==='body'}},
  classList:{get(){const node=this;const names=()=>node.className.split(/\s+/).filter(Boolean);return{
    contains:name=>names().includes(name),add:(...values)=>{node.className=[...new Set([...names(),...values])].join(' ')},
    remove:(...values)=>{node.className=names().filter(x=>!values.includes(x)).join(' ')},
    toggle(name,force){const add=force??!names().includes(name);if(add)this.add(name);else this.remove(name);return add}
  }}}
});
Element.prototype.append=function(...children){for(const child of children)this.appendChild(child)};
Element.prototype.insertBefore=function(child,reference){child.remove();child.parent=this;const i=this.children.indexOf(reference);this.children.splice(i<0?this.children.length:i,0,child);return child};
Element.prototype.dispatchEvent=function(event){event.target??=this;event.currentTarget=this;for(const fn of this.listeners[event.type]||[])fn(event);this['on'+event.type]?.(event);return !event.defaultPrevented};
Element.prototype.contains=function(child){while(child){if(child===this)return true;child=child.parent}return false};
const append=Element.prototype.appendChild;
Element.prototype.appendChild=function(child){child.remove();return append.call(this,child)};
class FixtureEvent{constructor(type,options={}){this.type=type;Object.assign(this,options)}preventDefault(){this.defaultPrevented=true}}
export async function tick(){for(let i=0;i<20;i++)await Promise.resolve()}
export function fixtureStore(business=101,label='CURRENT'){
  return {business_id:business,store_name:label+' STORE',merchant_domain:'non_food',publication_status:'draft',presence_type:'online',
    opening_status:'open',pickup_enabled:true,delivery_enabled:false,cash_enabled:true,online_enabled:false,products:[],readiness:{}};
}
export function fixtureData(path,business=101,label='CURRENT'){
  if(path.startsWith('/api/merchant/storefront'))return fixtureStore(business,label);
  if(path.startsWith('/api/inventory'))return [{id:business+1,item:label+' INVENTORY',inventory_domain:'non_food',stock_role:'direct_resale',quantity:10,unit:'unit'}];
  if(path.includes('/catalog-v3/items?'))return {items:[{id:business+2,name:label+' PRODUCT',category:'Retail',product_kind:'non_food_resale',product_domain:'non_food',selling_price:12,active:true,published:false,in_stock:true,images:[],collection_ids:[]}],total:101,offset:Number(new URL(path,'https://fixture.invalid').searchParams.get('offset')||0),limit:50};
  if(path.includes('/collections?'))return [{id:business+3,name:label+' COLLECTION',active:true,item_count:1}];
  if(path.includes('/schema?'))return {marker:label,domains:[],categories:[],attributes:[]};
  if(path.includes('/summary?'))return {all_products:1,retail_products:1,private_products:1};
  if(path.startsWith('/api/marketplace/storefronts?'))return [];
  throw new Error('Unexpected synthetic GET '+path);
}
export async function harness(){
  const body=new Element('body'),shell=body.appendChild(new Element('main',{id:'shell'}));
  shell.appendChild(new Element('div',{class:'topbar'}));const board=shell.appendChild(new Element('section',{id:'marketWorkspace',class:'marketWorkspace hidden'}));
  body.appendChild(new Element('div',{id:'roleToast'}));const events=new Map(),calls=[];
  const state={account:7,business:101,role:'merchant',surface:'profile',navigationEpoch:1,session:'synthetic-csrf-generation-A',authenticated:true};
  const listen=(name,fn)=>{if(!events.has(name))events.set(name,[]);events.get(name).push(fn)};
  const document={readyState:'loading',hidden:false,visibilityState:'visible',body,head:new Element('head'),
    createElement:tag=>new Element(tag),getElementById:id=>body.querySelector('#'+id),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),
    addEventListener:listen,dispatchEvent:event=>{for(const fn of events.get(event.type)||[])fn(event);return true}};
  const emit=(type,detail)=>document.dispatchEvent(new FixtureEvent(type,{detail}));
  const window={document,addEventListener:listen,ABLSession:{authenticated:()=>state.authenticated,csrfToken:()=>state.session},
    BusinessLifeAccounting:{getState:()=>({role:state.role,activeBusinessId:state.business,businesses:[{id:101},{id:202}]})},
    BusinessLifeShell:{openFeatureWorkspace(workspaceId){board.classList.toggle('hidden',workspaceId!=='marketWorkspace');emit('abl:feature-workspace',{workspaceId,activeRole:state.role});return true},
      showActiveWorkspace(){board.classList.add('hidden');state.navigationEpoch++;profile();emit('abl:profile-state',window.BusinessLifeProfileState)}}};
  const profile=()=>{window.BusinessLifeProfileState={accountId:state.account,activeRole:state.role,surface:state.surface,navigationEpoch:state.navigationEpoch,
    snapshot:{account:{id:state.account},businesses:[{id:101},{id:202}],profiles:[{role:state.role,enabled:true}]}}};profile();
  const fetch=(path,options={})=>{assert.equal(String(options.method||'GET').toUpperCase(),'GET','component fixture never permits mutations');return new Promise((resolve,reject)=>calls.push({path:String(path),options,resolve,reject,done:false,business:state.business}))};
  const context=vm.createContext({window,document,fetch,Intl,URL,URLSearchParams,Date,Number,String,Boolean,JSON,Map,Set,
    Event:FixtureEvent,CustomEvent:FixtureEvent,navigator:{},setTimeout:()=>0,clearTimeout(){},requestAnimationFrame:()=>0,cancelAnimationFrame(){},
    alert:message=>assert.fail('Unexpected alert '+message),confirm:()=>false});
  vm.runInContext(applicationSource,context,{filename:'public/marketplace-ui.js'});await context.boot();await tick();
  const pending=()=>calls.filter(c=>!c.done);
  async function settle(batch,business=101,label='CURRENT',{error=false}={}){
    for(const call of batch){if(call.done)continue;call.done=true;if(error)call.reject(new Error(label));else call.resolve({ok:true,status:200,json:async()=>fixtureData(call.path,business,label)})}await tick();
  }
  async function open(surface='catalog'){const before=calls.length;const task=surface==='storefront'?context.openMerchantStore():context.openMerchantCatalog();await tick();return{task,batch:calls.slice(before),start:before}}
  async function ready(surface='catalog',business=state.business,label='CURRENT'){
    const opened=await open(surface);await settle(opened.batch,business,label);if(surface==='catalog')await settle(calls.slice(opened.start).filter(call=>!call.done),business,label);await opened.task;return opened;
  }
  const snapshot=()=>JSON.parse(vm.runInContext('JSON.stringify({merchantStore,merchantCatalogSchema})',context));
  const run=code=>vm.runInContext(code,context);
  return{body,board,document,window,state,calls,pending,emit,profile,settle,open,ready,snapshot,run,tick,Event:FixtureEvent};
}
