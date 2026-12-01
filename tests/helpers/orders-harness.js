import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {orderReceivableAmount,ordersReceivableTotal} from '../../public/orders-receivable-view.js';

const source=readFileSync(process.env.ABL_ORDERS_SOURCE||new URL('../../public/orders-ui.js',import.meta.url),'utf8').replace(/^import .*\n/,'');
// A small DOM fixture parses the real rendered markup. No Orders rendering,
// binder, request, authority or mutation implementation is replaced in this VM.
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
  set innerHTML(html){this._html=html;this.children=[];this._text='';const stack=[this];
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
  get parentElement(){return this.parent??null}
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
async function flush(){for(let i=0;i<12;i++)await Promise.resolve()}
function browser({business=1,account=6,role='merchant',known=true,applicationSource=source}={}){
  const events=new Map(),body=new Element('body'),shell=body.appendChild(new Element('main',{id:'shell'}));
  shell.appendChild(new Element('div',{class:'topbar'}));const board=shell.appendChild(new Element('section',{id:'ordersWorkspace',class:'hidden'}));
  const backdrop=body.appendChild(new Element('div',{id:'orderModalBackdrop',class:'hidden'})),modal=backdrop.appendChild(new Element('div',{id:'orderModal'}));
  const toast=body.appendChild(new Element('div',{id:'roleToast'}));
  const document={readyState:'loading',hidden:false,body,createElement:tag=>new Element(tag),
    getElementById:id=>body.querySelector('#'+id),querySelector:s=>body.querySelector(s),querySelectorAll:s=>body.querySelectorAll(s),
    addEventListener(name,callback){if(!events.has(name))events.set(name,[]);events.get(name).push(callback)}};
  const state={account,role,business,session:'in-memory-test-session-A',authenticated:true,known};
  const window={crypto:{randomUUID},addEventListener(name,callback){if(!events.has(name))events.set(name,[]);events.get(name).push(callback)},ABLSession:{authenticated:()=>state.authenticated,csrfToken:()=>state.session},
    BusinessLifeAccounting:{getState:()=>({role:state.role,activeBusinessId:state.known?state.business:null,businesses:[{id:1},{id:2}]})},
    BusinessLifeShell:{openFeatureWorkspace(workspaceId){document.getElementById(workspaceId).classList.remove('hidden');emit('abl:feature-workspace',{workspaceId,activeRole:state.role});return true},showActiveWorkspace(){}}};
  function profile(patch={}){window.BusinessLifeProfileState={surface:'profile',activeRole:state.role,accountId:state.account,navigationEpoch:1,snapshot:{account:{id:state.account},businesses:[{id:1},{id:2}]},...patch}}
  function emit(name,detail){for(const callback of events.get(name)||[])callback({detail})}
  profile();const calls=[];
  const context=vm.createContext({window,document,Intl,Date,Number,JSON,orderReceivableAmount,ordersReceivableTotal,confirm:()=>false,
    alert:()=>assert.fail('unexpected alert'),setTimeout:()=>0,fetch:(path,options={})=>new Promise((resolve,reject)=>calls.push({path,options,resolve,reject}))});
  vm.runInContext(applicationSource,context);
  const respond=(call,data=[],status=200)=>{assert.ok(call,'expected pending API call');call.resolve({ok:status<400,status,json:async()=>data})};
  const pending=()=>calls.filter(c=>!c.done);
  async function boardResponse(batch,label='CURRENT',opts={}){for(const call of batch){call.done=true;
      if(call.path.includes('/products?'))respond(call,opts.products??[{id:3,source_kind:'marketplace_product',name:label+' PRODUCT',category:'Food',selling_price:1,published:false,available:true}],opts.productsStatus??200);
      else if(call.path.includes('/inventory?'))respond(call,[{id:8,item:label+' INVENTORY',unit:'unit',quantity:1}],opts.inventoryStatus??200);
      else respond(call,[{id:9,order_number:label,order_status:'accepted',total:1,outstanding_amount:1,payment_status:'unpaid',fulfilment_method:'pickup',created_at:'2026-10-26T00:00:00Z',business_name:label}],opts.status??200);
    }await flush()}
  const globals=()=>vm.runInContext('({productsCache,productsLoadError,directSaleInventory,directSaleInventoryError,merchantBusinessId,ordersMode,pending:Boolean(ordersRequest),counterRetained:typeof counterIntent!=="undefined"&&Boolean(counterIntent)})',context);
  async function open(){const task=context.openMerchantOrders();await flush();return {task,batch:pending()}}
  async function switchBusiness(id){state.business=id;state.known=true;emit('abl:business-workspace-changed',{role:'merchant',activeBusinessId:id});await flush()}
  return {context,state,window,document,board,backdrop,modal,toast,calls,pending,profile,emit,respond,boardResponse,globals,open,switchBusiness,boot:()=>context.boot(),emitEvent(name,event){for(const callback of events.get(name)||[])callback(event)}};
}


async function ready(b){await b.boot();const opened=await b.open();await b.boardResponse(opened.batch,'INITIAL');await opened.task}
const submit={preventDefault(){}};
function fillCounter(b){b.board.querySelector('[data-counter-product]').value='1';b.document.getElementById('counterCustomer').value='Test customer';b.document.getElementById('counterNote').value='Test note';return b.document.getElementById('counterOrderForm')}
function counterAck(call,{id=10,actor=6,status='committed',replayed=false,...extra}={}){
  const payload=JSON.parse(call.options.body);
  const counter_intent={protocol:'owner-counter-intent-v1',key:call.options.headers['Idempotency-Key'],
    business_id:payload.business_id,actor_account_id:actor,status,order_id:status==='committed'?id:null,
    request_hash:'a'.repeat(64),replayed,...(status==='rejected'?{rejection_code:'COUNTER_ORDER_NOT_CREATED'}:{})};
  return status==='committed'?{id,business_id:payload.business_id,order_status:'accepted',payment_status:'unpaid',counter_intent,...extra}
    :{error:'This order was not created.',code:'COUNTER_INTENT_REJECTED',counter_intent,...extra};
}
export {browser,flush,ready,submit,fillCounter,counterAck};
