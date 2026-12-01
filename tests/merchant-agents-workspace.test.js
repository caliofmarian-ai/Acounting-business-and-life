import test from 'node:test';
import assert from 'node:assert/strict';
import {browser,flush} from './helpers/orders-harness.js';

test('the external-agent workspace loads only the selected business catalog and starts with a hidden confirmation form',async()=>{
  const b=browser();
  await b.boot();
  b.profile({snapshot:{account:{id:6},businesses:[{id:1,name:'First shop'},{id:2,name:'Second shop'}]}});
  const opening=b.window.BusinessLifeOrders.openMerchantAgents();
  await flush();
  const first=b.calls[0];
  assert.equal(first.path,'/api/orders/products?business_id=1');
  await b.switchBusiness(2);
  assert.equal(b.calls[1].path,'/api/orders/products?business_id=2');
  b.respond(b.calls[1],[]);
  await flush();
  b.respond(first,[]);
  await opening;
  const workspace=b.document.getElementById('merchantAgentsWorkspace');
  assert.match(workspace.innerHTML,/Second shop/);
  assert.doesNotMatch(workspace.innerHTML,/First shop|class="ordersBoard"|value="platform"/);
  assert.match(workspace.innerHTML,/Use my own agent · ElevenLabs/);
  assert.ok(workspace.querySelector('#counterOrderForm').hidden);
  assert.equal(b.calls.length,2);
  b.emit('abl:feature-workspace',{workspaceId:'marketWorkspace'});
  assert.equal(workspace.innerHTML,'');
  assert.ok(workspace.classList.contains('hidden'));
});

test('other profiles cannot enter the Merchant agent workspace',async()=>{
  const b=browser({role:'customer'});
  await b.boot();
  await b.window.BusinessLifeOrders.openMerchantAgents();
  assert.equal(b.document.getElementById('merchantAgentsWorkspace'),null);
  assert.equal(b.calls.length,0);
});

test('the agent connection editor survives refresh and a changed catalog requires review',async()=>{
  const b=browser();
  await b.boot();
  const product={id:3,source_kind:'marketplace_product',name:'Soup',selling_price:35,available:true};
  const opening=b.window.BusinessLifeOrders.openMerchantAgents();
  await flush();b.respond(b.calls[0],[product]);await opening;
  const form=b.document.getElementById('counterOrderForm');
  const workspace=b.document.getElementById('merchantAgentsWorkspace');
  const panel=workspace.querySelector('[data-live-counter]');
  for(const notify of panel.listeners.input)notify();
  const refresh=b.context.renderMerchantOrders(true,true);
  await flush();b.respond(b.calls[1],[{...product,selling_price:40}]);await refresh;
  assert.equal(workspace.querySelector('[data-live-counter]'),panel);
  assert.equal(b.document.getElementById('counterOrderForm'),form);
  assert.equal(form.hidden,true);
  assert.equal(form.counterCatalogChanged,true);
  assert.match(workspace.querySelector('[data-counter-refresh-status]').textContent,/catalog changed/);
  assert.equal(workspace.querySelector('[data-counter-reload]').hidden,false);
  assert.ok(b.calls.every(call=>!call.options.method));
});
