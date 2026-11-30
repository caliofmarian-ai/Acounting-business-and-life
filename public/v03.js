import {createInventoryWriteController} from './inventory-write-context.js';
import {createInventoryCountUi} from './inventory-count-ui.js';
import {createInventoryScanUi} from './inventory-scan-ui.js';
import {createInventoryLocationUi} from './inventory-location-ui.js';
import {extendPhilippineStockPickerCatalog,searchPhilippineStockPicker,philippineStockPickerSafetyNote,philippineStockPickerStorageSuggestion} from './ph-stock-picker-catalog.js';
const $ = (id) => document.getElementById(id);
let token = false;
let transactions = [];
let inventory = [];
let inventoryDomainFilter='all';
let stockAdjustmentLots = [];
let restockSuggestions = [];
let wasteAnalyticsDays = 7;
let products = [];
let preparedRemovalPendingKey = null;
let productSalesHistoryGeneration = 0;
let recipeDraft = [];
let allergenCatalog = [];
let currentProductAllergenSummary = null;
const money = (v) => new Intl.NumberFormat('en-PH',{style:'currency',currency:'PHP',maximumFractionDigits:2}).format(Number(v||0));
const num = (v,d=3) => Number(v||0).toLocaleString('en-PH',{maximumFractionDigits:d});
const UNIT_META={
  g:{family:'mass',base:'g',factor:1},kg:{family:'mass',base:'g',factor:1000},
  ml:{family:'volume',base:'ml',factor:1},L:{family:'volume',base:'ml',factor:1000},
  unit:{family:'count',base:'unit',factor:1}
};
const STOCK_PICKER_CATALOG=extendPhilippineStockPickerCatalog([
  {category:'Meat & poultry',type:'ingredient',storage:{condition:'chilled',area:'fridge',label:'',segregated:false},items:[
    ['Chicken thighs / drumsticks','kg'],['Chicken leg quarters','kg'],['Chicken breast','kg'],['Whole chicken','kg'],
    ['Pork belly','kg'],['Pork shoulder','kg'],['Ground pork','kg'],['Pork ribs','kg'],['Beef brisket','kg'],['Beef sirloin','kg'],
    ['Ground beef','kg'],['Chicken liver','kg']
  ]},
  {category:'Fish & seafood',type:'ingredient',storage:{condition:'chilled',area:'fridge',label:'',segregated:false},items:[
    ['Bangus (milkfish)','kg'],['Tilapia','kg'],['Galunggong','kg'],['Tuna','kg'],['Squid','kg'],['Shrimp','kg'],['Mussels','kg']
  ]},
  {category:'Vegetables & herbs',type:'ingredient',storage:{condition:'chilled',area:'fridge',label:'',segregated:false},items:[
    ['Onion','kg'],['Garlic','kg'],['Ginger','kg'],['Tomato','kg'],['Carrot','kg'],['Cabbage','kg'],['Eggplant','kg'],
    ['Green papaya','kg'],['Radish','kg'],['String beans','kg'],['Pechay','kg'],['Kangkong','kg'],['Malunggay leaves','kg'],
    ['Green chili','kg'],['Bell pepper','kg'],['Potato','kg'],['Sweet potato','kg'],['Lemongrass','kg'],['Spring onion','kg']
  ]},
  {category:'Fruit & citrus',type:'ingredient',storage:{condition:'chilled',area:'fridge',label:'',segregated:false},items:[
    ['Calamansi','kg'],['Banana','kg'],['Mango','kg'],['Pineapple','kg'],['Coconut','unit'],['Lime','kg']
  ]},
  {category:'Rice, noodles & dry goods',type:'ingredient',storage:{condition:'dry',area:'pantry',label:'',segregated:false},items:[
    ['Rice','kg'],['Canton noodles','kg'],['Rice noodles','kg'],['Flour','kg'],['Cornstarch','kg'],['Breadcrumbs','kg'],
    ['Ground toasted rice','kg'],['White sugar','kg'],['Brown sugar','kg'],['Salt','kg'],['Black pepper','kg'],['Bay leaves','unit']
  ]},
  {category:'Sauces, condiments & seasonings',type:'ingredient',storage:{condition:'ambient',area:'pantry',label:'',segregated:false},items:[
    ['Soy sauce','L'],['Cane vinegar','L'],['Fish sauce','L'],['Oyster sauce','L'],['Sweet chili sauce','L'],
    ['Banana ketchup','L'],['Mayonnaise','kg'],['Peanut butter','kg'],['Shrimp paste (bagoong)','kg'],['Annatto oil','L'],
    ['Annatto powder','kg'],['Sinigang mix','unit'],['Vanilla extract','L']
  ]},
  {category:'Eggs, dairy & canned milk',type:'ingredient',storage:{condition:'chilled',area:'fridge',label:'',segregated:false},items:[
    ['Eggs','unit'],['Condensed milk','unit'],['Evaporated milk','unit'],['Fresh milk','L'],['Butter','kg'],['Cheese','kg']
  ]},
  {category:'Cooking oils & fats',type:'ingredient',storage:{condition:'ambient',area:'pantry',label:'',segregated:false},items:[
    ['Cooking oil','L'],['Coconut oil','L'],['Margarine','kg']
  ]},
  {category:'Wrappers, canned & packaged ingredients',type:'ingredient',storage:{condition:'dry',area:'pantry',label:'',segregated:false},items:[
    ['Lumpia wrappers','unit'],['Coconut milk','L'],['Canned sardines','unit'],['Canned tuna','unit'],['Tomato sauce','L'],
    ['Tomato paste','kg']
  ]},
  {category:'Drinks & beverage supplies',type:'ingredient',storage:{condition:'ambient',area:'service_storage',label:'',segregated:false},items:[
    ['Bottled water','unit'],['Soft drinks','unit'],['Coffee','kg'],['Tea','unit'],['Ice','kg']
  ]},
  {category:'Takeout & delivery packaging',type:'packaging',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Meal boxes / takeout boxes','unit'],['Microwavable food containers','unit'],['Container lids','unit'],
    ['Paper bowls','unit'],['Soup cups / tubs','unit'],['Sauce cups','unit'],['Sauce cup lids','unit'],
    ['Paper bags','unit'],['Takeout carrier bags','unit'],['Pizza boxes','unit'],['Aluminum trays','unit'],
    ['Clamshell containers','unit'],['Ziplock bags','unit'],['Sealing film','unit'],['Packaging tape','unit']
  ]},
  {category:'Disposable service items',type:'packaging',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Napkins / tissue','unit'],['Disposable spoons','unit'],['Disposable forks','unit'],['Disposable knives','unit'],
    ['Chopsticks','unit'],['Straws','unit'],['Wooden stirrers','unit'],['Paper plates','unit'],
    ['Plastic cups','unit'],['Paper cups','unit'],['Cup lids','unit']
  ]},
  {category:'Kitchen prep consumables',type:'kitchen_consumable',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Cling wrap','unit'],['Aluminum foil','unit'],['Wax paper','unit'],['Greaseproof paper','unit'],
    ['Parchment / baking paper','unit'],['Food storage bags','unit'],['Food labels','unit'],
    ['Date labels / stickers','unit'],['Permanent markers','unit'],['Disposable piping bags','unit']
  ]},
  {category:'Cleaning & sanitation',type:'cleaning_sanitation',storage:{condition:'ambient',area:'chemical_storage',label:'Chemical storage',segregated:true},items:[
    ['Dishwashing liquid','L'],['Food-safe sanitizer','L'],['Bleach / disinfectant','L'],['Hand soap','L'],
    ['Degreaser','L'],['Glass cleaner','L'],['Floor cleaner','L'],['Sponges','unit'],['Scouring pads','unit'],
    ['Dishcloths','unit'],['Cleaning towels','unit'],['Paper towels','unit'],['Mop heads','unit'],
    ['Trash bags - black','unit'],['Trash bags - green','unit'],['Trash bags - yellow','unit']
  ]},
  {category:'Food handling & hygiene',type:'hygiene',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Disposable food gloves','unit'],['Hairnets','unit'],['Face masks','unit'],['Aprons','unit'],
    ['Sleeve covers','unit'],['Disposable caps','unit']
  ]},
  {category:'Storage & organization supplies',type:'operational_supply',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Food storage containers','unit'],['Ingredient bins','unit'],['Cambro-style containers','unit'],
    ['Storage container lids','unit'],['Shelf labels','unit'],['FIFO labels','unit']
  ]},
  {category:'Front counter & operations',type:'operational_supply',storage:{condition:'dry',area:'service_storage',label:'',segregated:false},items:[
    ['Receipt paper rolls','unit'],['Order paper / kitchen tickets','unit'],['Pens','unit'],
    ['Thermal labels','unit'],['Delivery stickers / tamper seals','unit']
  ]}
]);

const STORAGE_CONDITION_LABELS={ambient:'Ambient',dry:'Dry',chilled:'Chilled',frozen:'Frozen',other:'Not set / other'};
const STORAGE_AREA_LABELS={
  pantry:'Pantry / dry food storage',fridge:'Fridge / chiller',freezer:'Freezer',prep_station:'Prep station',
  chemical_storage:'Chemical storage',service_storage:'Service / supplies storage',
  sales_floor:'Sales floor',stock_room:'Stock room',shelf_bin:'Shelf / bin',warehouse:'Warehouse',
  secure_storage:'Secure storage',returns_inspection:'Returns / inspection',general_supply:'General supplies',
  other:'Other / not set'
};
const INVENTORY_DOMAIN_LABELS={food:'Food',non_food:'Retail',operations:'Operations'};
const INVENTORY_ROLE_LABELS={
  ingredient:'Ingredient',direct_resale:'Direct resale',production_material:'Production material',
  packaging:'Packaging',operational_consumable:'Operational consumable',operational_supply:'Operational supply'
};
const INVENTORY_ROLES_BY_DOMAIN={
  food:[['ingredient','Ingredient'],['direct_resale','Direct resale']],
  non_food:[['direct_resale','Direct resale'],['production_material','Production material']],
  operations:[['packaging','Packaging'],['operational_consumable','Operational consumable'],['operational_supply','Operational supply']]
};
function classificationFromLegacyType(type='ingredient'){
  if(type==='ingredient')return{domain:'food',role:'ingredient'};
  if(type==='resale_item')return{domain:'non_food',role:'direct_resale'};
  if(type==='production_material')return{domain:'non_food',role:'production_material'};
  if(type==='packaging')return{domain:'operations',role:'packaging'};
  if(['kitchen_consumable','hygiene'].includes(type))return{domain:'operations',role:'operational_consumable'};
  return{domain:'operations',role:'operational_supply'};
}
function legacyTypeForClassification(domain,role,current=''){
  if(domain==='food'&&role==='ingredient')return'ingredient';
  if(role==='direct_resale')return'resale_item';
  if(role==='production_material')return'production_material';
  if(role==='packaging')return'packaging';
  if(role==='operational_consumable')return ['kitchen_consumable','hygiene'].includes(current)?current:'kitchen_consumable';
  if(role==='operational_supply')return ['cleaning_sanitation','operational_supply'].includes(current)?current:'operational_supply';
  return'ingredient';
}
function syncInventoryRoleOptions(preferred=''){
  const domain=$('stockInventoryDomain')?.value||'food',select=$('stockStockRole');if(!select)return;
  const choices=INVENTORY_ROLES_BY_DOMAIN[domain]||INVENTORY_ROLES_BY_DOMAIN.food;
  const wanted=preferred||select.value;
  select.replaceChildren(...choices.map(([value,label])=>new Option(label,value)));
  if(choices.some(([value])=>value===wanted))select.value=wanted;
  else select.value=choices[0][0];
}
function syncUniversalInventoryClassification({fromLegacy=false,storage=true}={}){
  const domain=$('stockInventoryDomain'),role=$('stockStockRole'),legacy=$('stockInventoryType');if(!domain||!role||!legacy)return;
  if(fromLegacy){
    const mapped=classificationFromLegacyType(legacy.value);
    domain.value=mapped.domain;syncInventoryRoleOptions(mapped.role);role.value=mapped.role;
  }else{
    syncInventoryRoleOptions(role.value);
    legacy.value=legacyTypeForClassification(domain.value,role.value,legacy.value);
  }
  if(storage){
    const suggestion=storageSuggestionForClassification(domain.value,role.value,legacy.value);
    applyStockStorageSuggestion(suggestion);
  }else updateStockStorageHint();
}
function storageSuggestionFor(group,itemName=''){
  const base={...(group?.storage||{condition:'other',area:'other',label:'',segregated:false})};
  if(itemName==='Ice')return{condition:'frozen',area:'freezer',label:'',segregated:false};
  if(['Condensed milk','Evaporated milk'].includes(itemName))return{condition:'ambient',area:'pantry',label:'',segregated:false};
  return philippineStockPickerStorageSuggestion(itemName,base);
}
function storageSuggestionForType(type='ingredient'){
  if(type==='cleaning_sanitation')return{condition:'ambient',area:'chemical_storage',label:'Chemical storage',segregated:true};
  if(['packaging','kitchen_consumable','hygiene','operational_supply'].includes(type))return{condition:'dry',area:'service_storage',label:'',segregated:false};
  return{condition:'other',area:'other',label:'',segregated:false};
}
function storageSuggestionForClassification(domain='food',role='ingredient',legacyType='ingredient'){
  if(legacyType==='cleaning_sanitation')return{condition:'ambient',area:'chemical_storage',label:'Chemical storage',segregated:true};
  if(domain==='non_food')return{condition:'dry',area:role==='production_material'?'warehouse':'stock_room',label:'',segregated:false};
  if(domain==='operations')return{condition:'dry',area:role==='packaging'?'general_supply':'service_storage',label:'',segregated:false};
  return storageSuggestionForType(legacyType);
}
function applyStockStorageSuggestion(suggestion={}){
  if($('stockStorageCondition'))$('stockStorageCondition').value=suggestion.condition||'other';
  if($('stockStorageArea'))$('stockStorageArea').value=suggestion.area||'other';
  if($('stockStorageLocation'))$('stockStorageLocation').value=suggestion.label||'';
  if($('stockStorageSegregated'))$('stockStorageSegregated').checked=Boolean(suggestion.segregated);
  updateStockStorageHint();
}
function storageSafetyMessage({type,domain='',role='',condition,area,label,segregated}){
  if(type==='cleaning_sanitation'){
    if(['pantry','fridge','freezer','prep_station'].includes(area))return{ok:false,text:'Cleaning & sanitation stock must be stored separately from food.'};
    if(area==='chemical_storage'&&!segregated)return{ok:false,text:'Chemical storage must be marked as segregated from food.'};
    if(area!=='chemical_storage'&&!['pantry','fridge','freezer','prep_station'].includes(area)&&(!segregated||!String(label||'').trim()))return{ok:false,text:'Choose a named segregated storage location for cleaning & sanitation stock.'};
  }
  if(['ingredient','packaging','kitchen_consumable','hygiene'].includes(type)&&area==='chemical_storage')return{ok:false,text:'Food, packaging and food-handling stock cannot be stored in chemical storage.'};
  if(area==='fridge'&&condition!=='chilled')return{ok:false,text:'Fridge storage should use the Chilled condition.'};
  if(area==='freezer'&&condition!=='frozen')return{ok:false,text:'Freezer storage should use the Frozen condition.'};
  if(condition==='chilled'&&!['fridge','other'].includes(area))return{ok:false,text:'Chilled stock needs a fridge or a labelled custom cold-storage area.'};
  if(condition==='frozen'&&!['freezer','other'].includes(area))return{ok:false,text:'Frozen stock needs a freezer or a labelled custom frozen-storage area.'};
  if(['chilled','frozen'].includes(condition)&&area==='other'&&!String(label||'').trim())return{ok:false,text:'Custom chilled/frozen storage needs a location label.'};
  if(domain==='operations'&&role==='operational_supply'&&area==='sales_floor')return{ok:false,text:'Operational supplies should not use the customer sales floor as storage.'};
  if(domain==='non_food'&&['pantry','prep_station'].includes(area)&&!String(label||'').trim())return{ok:false,text:'Retail stock using a Food-oriented area needs a clear location label.'};
  return{ok:true,text:domain==='non_food'?'Retail storage context looks consistent.':'Storage context looks consistent. Lots received for this item keep a storage snapshot for traceability.'};
}
function updateStockStorageHint(){
  const out=$('stockStorageHint');if(!out)return;
  const result=storageSafetyMessage({
    type:$('stockInventoryType')?.value||'ingredient',
    domain:$('stockInventoryDomain')?.value||'food',
    role:$('stockStockRole')?.value||'ingredient',
    condition:$('stockStorageCondition')?.value||'other',
    area:$('stockStorageArea')?.value||'other',
    label:$('stockStorageLocation')?.value||'',
    segregated:Boolean($('stockStorageSegregated')?.checked)
  });
  out.innerHTML=`<strong class="${result.ok?'positive':'negative'}">${result.ok?'Storage check':'Storage warning'}</strong><br><span class="muted">${esc(result.text)}</span>`;
}
function initStockPicker(){
  const category=$('stockCategoryPicker'),item=$('stockItemPicker');
  const search=$('stockPickerSearch'),searchStatus=$('stockPickerSearchStatus');
  const safety=$('stockPickerLocalSafetyNote');
  if(!category||!item)return;
  let selectedSuggestedName='';
  const clearStaleSuggestion=()=>{
    const stockName=$('stockItem');
    if(stockName&&stockName.value===selectedSuggestedName&&selectedSuggestedName){
      stockName.value='';
      if($('stockInventoryId'))$('stockInventoryId').value='';
    }
    selectedSuggestedName='';
  };
  const showSafetyNote=name=>{
    if(!safety)return;
    const note=philippineStockPickerSafetyNote(name);
    safety.textContent=note;
    safety.classList.toggle('hidden',!note);
  };
  category.replaceChildren(new Option('Choose a category',''),...STOCK_PICKER_CATALOG.map(group=>new Option(group.category,group.category)));
  const renderItems=()=>{
    const query=String(search?.value||'').trim();
    const group=STOCK_PICKER_CATALOG.find(x=>x.category===category.value);
    item.replaceChildren();
    if(query){
      const matches=searchPhilippineStockPicker(STOCK_PICKER_CATALOG,query,{limit:90});
      item.append(new Option(matches.length?'Choose an ingredient':'No matching ingredient',''));
      item.disabled=matches.length===0;
      for(const match of matches){
        const option=new Option(match.name+' · '+match.category,match.name);
        option.dataset.unit=match.unit;
        option.dataset.category=match.category;
        item.append(option);
      }
      if(searchStatus)searchStatus.textContent=matches.length+
        (matches.length===90?'+':'')+' matching suggestions. Choose an ingredient; no stock or expense is created until you save a purchase.';
      return;
    }
    if(searchStatus)searchStatus.textContent='Search English or Filipino names across all categories, or browse a category below. Selection alone never changes Inventory.';
    if(group&&$('stockInventoryType')){$('stockInventoryType').value=group.type||'ingredient';syncUniversalInventoryClassification({fromLegacy:true,storage:false})}
    if(group)applyStockStorageSuggestion(storageSuggestionFor(group,''));
    if(!group){
      item.append(new Option('Choose a category first',''));
      item.disabled=true;
      return;
    }
    item.disabled=false;
    item.append(new Option('Choose an item',''));
    for(const [name,unit] of group.items){
      const option=new Option(name,name);
      option.dataset.unit=unit;
      item.append(option);
    }
  };
  category.addEventListener('change',()=>{
    clearStaleSuggestion();
    if(search)search.value='';
    showSafetyNote('');
    renderItems();
  });
  search?.addEventListener('input',()=>{
    clearStaleSuggestion();
    showSafetyNote('');
    renderItems();
  });
  item.addEventListener('change',()=>{
    const option=item.selectedOptions?.[0];
    if(!option?.value)return;
    if($('stockInventoryId'))$('stockInventoryId').value='';
    $('stockItem').value=option.value;
    selectedSuggestedName=option.value;
    const unit=option.dataset.unit||'unit';
    const group=STOCK_PICKER_CATALOG.find(x=>x.category===(option.dataset.category||category.value));
    if(group)category.value=group.category;
    if($('stockInventoryType')){$('stockInventoryType').value=group?.type||'ingredient';syncUniversalInventoryClassification({fromLegacy:true,storage:false})}
    applyStockStorageSuggestion(storageSuggestionFor(group,option.value));
    syncUnitSelect('stockPurchaseUnit',unit);
    syncUnitSelect('stockReorderUnit',unit);
    showSafetyNote(option.value);
    stockPurchasePreview();
  });
  $('stockInventoryType')?.addEventListener('change',()=>{
    syncUniversalInventoryClassification({fromLegacy:true,storage:!category.value});
  });
  $('stockInventoryDomain')?.addEventListener('change',()=>syncUniversalInventoryClassification({storage:true}));
  $('stockStockRole')?.addEventListener('change',()=>syncUniversalInventoryClassification({storage:true}));
  for(const id of ['stockStorageCondition','stockStorageArea','stockStorageLocation'])$(id)?.addEventListener('change',updateStockStorageHint);
  $('stockStorageLocation')?.addEventListener('input',updateStockStorageHint);
  $('stockStorageSegregated')?.addEventListener('change',updateStockStorageHint);
  $('stockItem')?.addEventListener('input',()=>{
    selectedSuggestedName='';
    if($('stockInventoryId'))$('stockInventoryId').value='';
  });
  renderItems();
  syncUniversalInventoryClassification({fromLegacy:true,storage:false});
  updateStockStorageHint();
}
function unitMeta(unit){return UNIT_META[unit]||UNIT_META[String(unit||'').toLowerCase()]||null}
function toBase(qty,unit){const m=unitMeta(unit),q=Number(qty);return m&&Number.isFinite(q)&&q>0?{family:m.family,base:m.base,qty:q*m.factor}:null}
function syncUnitSelect(selectId,unit){const el=$(selectId);if(!el)return;const candidate=String(unit||'');if([...el.options].some(o=>o.value===candidate))el.value=candidate}
function stockPurchasePreview(){
  const out=$('stockPurchasePreview');if(!out)return;
  const x=toBase($('stockPurchaseQty')?.value,$('stockPurchaseUnit')?.value),cost=Number($('stockTotalCost')?.value||0);
  if(!x||!Number.isFinite(cost)||cost<0){out.textContent='Enter a purchase quantity and total cost.';return}
  const unitCost=x.qty>0?cost/x.qty:0,alert=Math.max(0,Number($('stockReorderQty')?.value||0)),targetInput=Math.max(0,Number($('stockTargetQty')?.value||0)),target=targetInput>0?targetInput:alert,levelUnit=$('stockReorderUnit')?.value||x.base;
  if(targetInput>0&&targetInput<alert){out.innerHTML='<strong class="negative">Restock target must be equal to or higher than the low-stock alert.</strong>';return}
  out.innerHTML=`Stored as <strong>${num(x.qty,4)} ${esc(x.base)}</strong> • calculated cost <strong>${money(unitCost)} / ${esc(x.base)}</strong> • notify below <strong>${num(alert,4)} ${esc(levelUnit)}</strong> • target <strong>${num(target,4)} ${esc(levelUnit)}</strong>`;
}
const esc = (v='') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Sensitive read evidence is page-local; legacy unscoped browser storage is never trusted.
let merchantReadGeneration=0;
let merchantReadLastContext=null;
let pendingStockPurchase=null;
const merchantReadCache=new Map(),merchantReadRequests=new Map();
function clearLegacyMerchantCache(){
  try{for(let n=localStorage.length-1;n>=0;n--){const key=localStorage.key(n);if(key?.startsWith('abl_cache_'))localStorage.removeItem(key)}}catch{}
}
function merchantReadContext(){
  const state=window.BusinessLifeProfileState,accounting=window.BusinessLifeAccounting?.getState?.();
  if($('businessWorkspaceSelect')?.disabled)return null;
  const accountId=Number(state?.accountId??state?.snapshot?.account?.id);
  // Compare the readable marker only in memory; never serialize it or use it as a cache key.
  const session=String(document.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('__Host-abl_csrf='))?.slice(16)||'';
  if(!window.ABLSession?.authenticated()||!session||state?.surface!=='profile'||state.activeRole!=='merchant'||!Number.isSafeInteger(accountId)||accountId<1)return null;
  const id=Number(accounting?.activeBusinessId);
  const businessId=accounting?.role==='merchant'&&Number.isSafeInteger(id)&&id>0
    &&accounting.businesses?.some(b=>Number(b.id)===id)?id:null;
  return{accountId,businessId,session,profileEpoch:state.navigationEpoch,generation:merchantReadGeneration};
}
function sameMerchantReadIdentity(a,b){return Boolean(a&&b&&a.accountId===b.accountId&&a.session===b.session&&a.profileEpoch===b.profileEpoch)}
function staleMerchantRead(){return Object.assign(new Error('The Merchant context changed. Open this section again.'),{staleMerchantRead:true})}
function invalidateMerchantReads(){
  inventoryWrites.invalidate();
  pendingStockPurchase=null;
  if($('sellMessage'))$('sellMessage').textContent='';
  merchantReadGeneration+=1;merchantReadCache.clear();merchantReadRequests.clear();
  merchantReadLastContext=merchantReadContext();
  inventoryLoadGeneration+=1;inventory=[];products=[];transactions=[];restockSuggestions=[];stockAdjustmentLots=[];preparedRemovalPendingKey=null;
  for(const id of ['recentList','historyList','productList','productSaleList','preparedRemovalList','remittanceList','profit7List','profit30List','analysis7','analysis30'])$(id)?.replaceChildren();
  for(const id of ['availableTotal','todaySales','todayProfit','bizExpenses','personalWithdrawals','moneyReceived','remittanceReceived','acctCash','acctGcash','acctBank','acctOther','dayStatusDate','openingCashShown','expectedCashShown','openResult','closeResult','profit7Totals','profit30Totals','analysis7Totals','analysis30Totals']){if($(id))$(id).textContent='Not loaded'}
  for(const id of ['budgetPersonalDaily','budgetPersonalWeekly','budgetBusinessDaily','budgetMinimum']){if($(id))$(id).value=''}
  inventoryLocationUi.reset();inventoryCountUi?.reset();inventoryScanUi.reset();
  setQuickSaleProductState('loading');
  inventoryReadState('idle');
  resetStockTools();
}
function reconcileMerchantReads(){
  const next=merchantReadContext(),previous=merchantReadLastContext;
  if(previous&&(!sameMerchantReadIdentity(previous,next)||(previous.businessId!==null&&previous.businessId!==next?.businessId)))invalidateMerchantReads();
  merchantReadLastContext=merchantReadContext();
}
function captureMerchantRead(){reconcileMerchantReads();const context=merchantReadContext();if(!context)throw staleMerchantRead();return context}
function merchantReadIsCurrent(context){
  const current=merchantReadContext();
  return sameMerchantReadIdentity(context,current)&&context.generation===merchantReadGeneration
    &&(context.businessId===null||context.businessId===current.businessId);
}
function merchantReadGuard(){const context=merchantReadContext();return()=>merchantReadIsCurrent(context)}
const inventoryWrites=createInventoryWriteController({
  captureContext:merchantReadContext,isContextCurrent:merchantReadIsCurrent,byId:$
});
const beginInventoryWrite=root=>inventoryWrites.begin(root);
document.addEventListener('abl:feature-workspace',()=>inventoryWrites.invalidate());
document.addEventListener('abl:merchant-local-view',()=>inventoryWrites.invalidate());
for(const type of ['input','change','reset']){
  document.addEventListener(type,event=>{
    if(pendingStockPurchase?.form.contains(event.target))pendingStockPurchase=null;
  },true);
}
// Invalidate at the START of a selector transition, before its PATCH can settle.
document.addEventListener('change',event=>{
  if(event.target?.id==='businessWorkspaceSelect')invalidateMerchantReads();
},true);
clearLegacyMerchantCache();

function setOnline(ok){
  if(!ok){
    const confirmed=inventoryConfirmedContext;
    inventoryConfirmedContext=null;
    if(confirmed&&merchantReadIsCurrent(confirmed)){
      const cached=merchantReadCache.get('inventory');
      const namespace=[confirmed.accountId,'merchant',confirmed.businessId,confirmed.generation].join(':');
      inventoryReadState(cached?.namespace===namespace?'cached':'error',{savedAt:cached?.savedAt,error:new Error('Connect and retry before changing stock.')});
    }
  }
  const el=$('onlineState');if(!el)return;el.textContent=ok?'Online':'Offline';el.classList.toggle('offline',!ok);
}
async function api(path,options={},{isCurrent=()=>true}={}){
  const method=String(options.method||'GET').toUpperCase();
  if(!['GET','HEAD'].includes(method)&&(path.startsWith('/api/inventory')||path==='/api/product-sales'||path==='/api/prepared-product-removals')
    &&(!inventoryConfirmedContext||!merchantReadIsCurrent(inventoryConfirmedContext)))throw new Error('Reload Inventory online before changing stock.');
  const headers={'Content-Type':'application/json',...(options.headers||{})};
  if(/^\/api\/inventory(?:[/?]|$)/.test(path)){
    const dispatchedContext=merchantReadContext(),callerCurrent=isCurrent;
    isCurrent=()=>callerCurrent()&&merchantReadIsCurrent(dispatchedContext);
    if(dispatchedContext?.businessId!=null)headers['x-abl-inventory-origin-business']=String(dispatchedContext.businessId);
  }
  try{
    let r;
    try{r=await fetch(path,{...options,headers})}catch(error){
      if(error?.name==='TypeError')throw Object.assign(new Error('Connection unavailable. Check your connection and try again.'),{merchantTransportFailure:true});
      throw error;
    }
    if(!isCurrent())throw staleMerchantRead();
    if(r.status===401){logout();const e=new Error('Please log in again.');e.status=401;throw e}
    if(!r.ok){
      const body=await r.json().catch(()=>({error:'Request failed'}));
      if(!isCurrent())throw staleMerchantRead();
      const e=new Error(body.error||'Request failed');e.status=r.status;e.data=body;throw e;
    }
    const data=await(r.headers.get('content-type')?.includes('application/json')?r.json():r.text());
    if(!isCurrent())throw staleMerchantRead();
    setOnline(true);return data;
  }catch(e){if(!isCurrent())throw staleMerchantRead();if(e.merchantTransportFailure)setOnline(false);throw e}
}
async function cachedJson(path,key,{offline=false,onCache=()=>{}}={}){
  const context=captureMerchantRead(),request=(merchantReadRequests.get(key)||0)+1;
  merchantReadRequests.set(key,request);
  const current=()=>merchantReadIsCurrent(context)&&merchantReadRequests.get(key)===request;
  const namespace=context.businessId===null?null:[context.accountId,'merchant',context.businessId,context.generation].join(':');
  try{
    const data=await api(path,{},{isCurrent:current});
    if(!current())throw staleMerchantRead();
    const hydratedBusiness=merchantReadContext()?.businessId;
    if(context.businessId===null&&hydratedBusiness!==null){
      const responseBusiness=Number(data?.business?.id??data?.business_id);
      const matchingRows=Array.isArray(data)&&data.length>0&&data.every(row=>Number(row.business_id)===hydratedBusiness);
      if(responseBusiness!==hydratedBusiness&&!matchingRows)return cachedJson(path,key,{offline,onCache});
    }
    if(key==='inventory'&&context.businessId!==null&&(!Array.isArray(data)||data.some(row=>Number(row.business_id)!==context.businessId)))throw Object.assign(new Error('Inventory does not match the current business. Try again.'),{status:409});
    if(offline&&namespace)merchantReadCache.set(key,{namespace,data:JSON.parse(JSON.stringify(data)),savedAt:Date.now()});
    return data;
  }catch(error){
    if(!current())throw staleMerchantRead();
    // HTTP errors (including 401/403/409/5xx) and parse errors are never offline evidence.
    const transportFailure=error?.merchantTransportFailure===true&&!error.status;
    const cached=offline&&transportFailure&&namespace?merchantReadCache.get(key):null;
    if(!cached||cached.namespace!==namespace){if(error.status)merchantReadCache.delete(key);throw error}
    onCache(cached.savedAt);
    return JSON.parse(JSON.stringify(cached.data));
  }
}
let baseActiveRole=window.BusinessLifeProfileState?.activeRole||null;
function isMerchantBaseActive(){return baseActiveRole==='merchant'}
function logout(){invalidateMerchantReads();token=false;baseActiveRole=null;invalidateMerchantToday();window.ABLSession?.clearReadableSession();$('shell').classList.add('hidden');$('login').classList.remove('hidden')}
function showShell(){$('login').classList.add('hidden');$('shell').classList.remove('hidden')}
function typeLabel(t){return({sale:'Sale',business_expense:'Business expense',money_received:'Money received',personal_withdrawal:'Personal withdrawal',adjustment:'Adjustment'})[t]||t}
function accountLabel(a){return({cash:'Cash',gcash:'GCash',bank:'Bank',other:'Other'})[a]||a}
function signedAmount(t,a){return['business_expense','personal_withdrawal'].includes(t)?`−${money(a)}`:`+${money(a)}`}
function emptyRow(text){const d=document.createElement('div');d.className='emptyState';d.textContent=text;return d}
function txRow(tx,editable=false){
  const d=document.createElement('div');d.className='listRow';const negative=['business_expense','personal_withdrawal'].includes(tx.type);const canCorrect=editable&&!['remittance','product_sale'].includes(tx.source);
  const manual=!tx.source;
  d.innerHTML=`<div class="rowMain"><strong>${esc(typeLabel(tx.type))}${manual?' · Manual ledger entry':''}</strong><small>${esc(tx.category||'Other')} • ${esc(accountLabel(tx.account||tx.payment_method||'cash'))}${tx.note?` • ${esc(tx.note)}`:''}${tx.source==='remittance'?' • remittance':''}${tx.source==='product_sale'?' • menu sale':''}${manual?' • not confirmed payment evidence':''}</small></div><div class="rowRight"><span class="${negative?'negative':'positive'}">${esc(signedAmount(tx.type,tx.amount))}</span>${canCorrect?'<div class="ledgerRowActions"><button class="miniBtn editLedgerEntry" type="button">Correct</button>'+(Number(tx.amount)!==0?'<button class="miniBtn voidLedgerEntry" type="button">Void test entry</button>':'')+'</div>':''}</div>`;
  if(canCorrect){d.querySelector('.editLedgerEntry').onclick=()=>openEdit(tx);d.querySelector('.voidLedgerEntry')?.addEventListener('click',()=>voidManualEntry(tx))}return d;
}
function remitRow(r){const d=document.createElement('div');d.className='listRow';const diff=Number(r.difference_php||0);d.innerHTML=`<div class="rowMain"><strong>${esc(r.provider||'Remittance')} • ${esc(r.sent_currency)} ${Number(r.sent_amount).toFixed(2)}</strong><small>Received ${esc(money(r.received_php))} into ${esc(accountLabel(r.account))}${r.reference?` • ${esc(r.reference)}`:''}</small></div><div class="rowRight"><span class="${diff<0?'negative':diff>0?'positive':''}">${r.expected_php!=null?`Δ ${esc(money(diff))}`:''}</span></div>`;return d}
function analysisRows(data){if(!data.categories?.length)return[emptyRow('No spending recorded in this period.')];return data.categories.map(x=>{const d=document.createElement('div');d.className='listRow';d.innerHTML=`<div class="rowMain"><strong>${esc(x.category)}</strong><small>${x.kind==='business'?'Business':'Personal'}</small></div><span>${esc(money(x.total))}</span>`;return d})}

$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginError').textContent='';try{await api('/api/login',{method:'POST',body:JSON.stringify({pin:$('pin').value})});token=Boolean(window.ABLSession?.authenticated());showShell()}catch(err){$('loginError').textContent=err.message}});

let merchantTodayCache=null;
let merchantTodayPromise=null;
let merchantTodayBusinessId=null;
let merchantTodayRequestBusinessId=null;
let merchantTodayGeneration=0;
let merchantTodayProfileKey=merchantTodayProfileContext();

function merchantTodayProfileContext(){
  const state=window.BusinessLifeProfileState;
  // Returning to Today within the same profile must preserve its cache.
  return [state?.accountId??state?.snapshot?.account?.id??'',baseActiveRole].join(':');
}
function currentMerchantBusinessId(){
  const id=Number(window.BusinessLifeAccounting?.getState?.()?.activeBusinessId);
  return Number.isInteger(id)&&id>0?id:null;
}
function invalidateMerchantToday(){
  merchantTodayGeneration+=1;
  merchantTodayCache=null;
  merchantTodayPromise=null;
  merchantTodayBusinessId=null;
  merchantTodayRequestBusinessId=null;
  merchantTodayProfileKey=merchantTodayProfileContext();
  merchantTodayLoading();
  if($('todayBusinessName'))$('todayBusinessName').textContent='Your current business';
}
function todayChip(label,value,{muted=false}={}){
  const n=Number(value||0);
  return '<span class="todayChip '+(n>0&&!muted?'attention':'')+'"><strong>'+n+'</strong>'+esc(label)+'</span>';
}
function renderMerchantToday(data){
  if(!data)return;
  merchantTodayCache=data;
  merchantTodayBusinessId=Number(data.business?.id)||currentMerchantBusinessId();
  $('todayBusinessName').textContent=data.business?.name||'Current business';
  $('todayOrdersTotal').textContent=String(Number(data.orders?.attention_total||0));
  $('todayOrdersHeadline').textContent=Number(data.orders?.attention_total||0)>0?'Orders need attention':'No active order work';
  $('todayOrderChips').innerHTML=[
    todayChip('Waiting',data.orders?.waiting_customer),
    todayChip('Payment',data.orders?.awaiting_payment),
    todayChip('Accepted',data.orders?.accepted),
    todayChip('Preparing',data.orders?.preparing),
    todayChip('Ready',Number(data.orders?.ready||0)+Number(data.orders?.delivery_handoff||0))
  ].join('');
  $('todayOrdersCopy').textContent=Number(data.orders?.attention_total||0)>0
    ?'Open Orders to handle the next customer action.'
    :'New customer work will appear here.';

  $('todayInventoryTotal').textContent=String(Number(data.inventory?.attention_total||0));
  $('todayInventoryHeadline').textContent=Number(data.inventory?.expired_lots||0)>0
    ?'Expired stock needs action'
    :Number(data.inventory?.held_lots||0)>0?'Held stock needs review'
    :Number(data.inventory?.out_of_stock||0)>0?'Out-of-stock items need action'
    :Number(data.inventory?.expiring_soon||0)>0?'Stock is expiring soon'
    :Number(data.inventory?.low_stock||0)>0?'Low stock needs attention':'Stock looks clear';
  const inv=Array.isArray(data.inventory?.items)?data.inventory.items:[];
  const exp=Array.isArray(data.inventory?.expiry_items)?data.inventory.expiry_items:[];
  const lowRows=inv.map(x=>{const blocked=Number(x.blocked_quantity||0),stock=blocked>0?'usable '+num(x.usable_quantity??x.quantity,4)+' / physical '+num(x.physical_quantity??x.quantity,4):num(x.usable_quantity??x.quantity,4);return '<div><strong>'+esc(x.item)+'</strong><span>'+stock+' '+esc(x.unit)+' · reorder '+num(x.reorder_level,4)+'</span></div>'});
  const expiryRows=exp.map(x=>{
    const date=x.expires_at?new Date(x.expires_at).toLocaleDateString('en-PH',{timeZone:'Asia/Manila'}):'';
    const status=x.expiry_status==='expired'?'EXPIRED':x.expiry_status==='held'?'HELD':'EXPIRING SOON';
    return '<div><strong>'+esc(x.item)+(x.lot_code?' · '+esc(x.lot_code):'')+'</strong><span>'+esc(status)+(date?' · '+esc(date):'')+' · '+num(x.quantity,4)+' '+esc(x.unit)+'</span></div>';
  });
  const inventoryRows=[...expiryRows,...lowRows].slice(0,8);
  $('todayInventoryItems').innerHTML=inventoryRows.length
    ?inventoryRows.join('')
    :'<div class="todayEmpty">No low-stock or expiry attention.</div>';
  const expiryAttention=Number(data.inventory?.expired_lots||0)+Number(data.inventory?.expiring_soon||0)+Number(data.inventory?.held_lots||0);
  $('todayInventoryCopy').textContent=expiryAttention>0
    ?String(expiryAttention)+' lot attention signal(s) · '+String(Number(data.inventory?.low_stock||0))+' low-stock item(s).'
    :Number(data.inventory?.source_attention||0)>0
      ?String(Number(data.inventory.source_attention))+' low-stock item(s) already have supplier-source evidence.'
      :'Only recorded Inventory is shown; catalog items never create fake stock.';

  $('todaySupplierTotal').textContent=String(Number(data.supplier?.attention_total||0));
  $('todaySupplierHeadline').textContent=Number(data.supplier?.decisions_required||0)>0
    ?'Supplier changes need a decision'
    :Number(data.supplier?.rfqs_to_compare||0)>0?'Quotes are ready to compare'
    :Number(data.supplier?.received_unpaid||0)>0?'Received stock is still unpaid':'No supplier decisions';
  $('todaySupplierChips').innerHTML=[
    todayChip('Decisions',data.supplier?.decisions_required),
    todayChip('Quotes',data.supplier?.rfqs_to_compare),
    todayChip('Waiting RFQ',data.supplier?.rfqs_waiting_supplier,{muted:true}),
    todayChip('Received unpaid',data.supplier?.received_unpaid)
  ].join('');

  $('todayCatalogTotal').textContent=String(Number(data.catalog?.attention_total||0));
  $('todayCatalogHeadline').textContent=Number(data.catalog?.attention_total||0)>0?'Catalog needs review':'Catalog is ready';
  const catalogChips=[
    todayChip('Unpublished',data.catalog?.unpublished),
    todayChip('Unavailable',data.catalog?.unavailable),
    todayChip('Missing media',data.catalog?.missing_media),
    todayChip('AI review',data.catalog?.ai_drafts_to_review)
  ];
  if(data.presentation?.food_modules_enabled)catalogChips.push(todayChip('Recipe',data.catalog?.recipe_attention));
  $('todayCatalogChips').innerHTML=catalogChips.join('');
  $('todayCatalogCopy').textContent=data.presentation?.merchant_domain==='non_food'
    ?'Non-food catalog checks use stock, publication and media evidence — never recipe requirements.'
    :'Publishing, media, availability and food-recipe evidence for this business.';

  $('todayMoneyReceived').textContent=money(data.money?.confirmed_received);
  $('todayCompletedSales').textContent=money(data.money?.completed_sales);
  const salesSources=data.money?.sources||{};
  if($('todaySalesSources'))$('todaySalesSources').textContent='Orders '+money(salesSources.completed_order_value)+
    ' · Quick Sale '+num(salesSources.quick_sale_portions||0)+' portion(s) / '+money(salesSources.quick_sale_value);
  $('todayAwaitingPayment').textContent=money(data.money?.awaiting_payment);
  $('todayBusinessExpenses').textContent=money(data.money?.business_expenses);
  $('todayFoodActions').classList.toggle('hidden',!data.presentation?.food_modules_enabled);
  const stamp=data.generated_at?new Date(data.generated_at):new Date();
  $('todayUpdatedAt').textContent='Updated '+stamp.toLocaleTimeString('en-PH',{timeZone:'Asia/Manila',hour:'numeric',minute:'2-digit'});
  $('todayLoading').classList.add('hidden');
  $('todayError').classList.add('hidden');
  $('todayContent').classList.remove('hidden');
  document.dispatchEvent(new CustomEvent('abl:merchant-today-data',{detail:{business:data.business,presentation:data.presentation,workspace:data.workspace||null}}));
}
function merchantTodayLoading(){
  $('todayError')?.classList.add('hidden');
  $('todayContent')?.classList.add('hidden');
  $('todayLoading')?.classList.remove('hidden');
}
function merchantTodayError(error){
  $('todayLoading')?.classList.add('hidden');
  $('todayContent')?.classList.add('hidden');
  $('todayError')?.classList.remove('hidden');
  if($('todayErrorMessage'))$('todayErrorMessage').textContent=error?.message||'Check your connection and try again.';
  document.dispatchEvent(new CustomEvent('abl:merchant-today-error'));
}
async function loadMerchantToday({force=false}={}){
  if(!isMerchantBaseActive()||!$('viewDashboard'))return null;
  const profileKey=merchantTodayProfileContext();
  if(merchantTodayProfileKey!==profileKey)invalidateMerchantToday();
  const activeId=currentMerchantBusinessId();
  if(!force&&merchantTodayCache&&(!activeId||Number(merchantTodayBusinessId)===activeId)){
    renderMerchantToday(merchantTodayCache);
    return merchantTodayCache;
  }
  if(!force&&merchantTodayPromise&&merchantTodayRequestBusinessId===activeId)return merchantTodayPromise;
  merchantTodayLoading();
  const generation=++merchantTodayGeneration;
  merchantTodayRequestBusinessId=activeId;
  const isCurrent=()=>generation===merchantTodayGeneration
    &&isMerchantBaseActive()&&profileKey===merchantTodayProfileContext()
    &&(!activeId||!currentMerchantBusinessId()||activeId===currentMerchantBusinessId());
  merchantTodayPromise=api('/api/merchant/today')
    .then(data=>{if(!isCurrent())return null;renderMerchantToday(data);return data})
    .catch(error=>{if(!isCurrent())return null;merchantTodayError(error);throw error})
    .finally(()=>{
      if(generation===merchantTodayGeneration){merchantTodayPromise=null;merchantTodayRequestBusinessId=null}
    });
  return merchantTodayPromise;
}
window.BusinessLifeMerchantToday=Object.freeze({
  getState:()=>({data:merchantTodayCache,workspace:merchantTodayCache?.workspace||null,businessId:merchantTodayBusinessId,profileKey:merchantTodayProfileKey}),
  load:options=>loadMerchantToday(options)
});
async function openMerchantAction(action){
  document.querySelectorAll('.bottomNav button').forEach(b=>{const current=b.dataset.merchantAction===action;b.classList.toggle('active',current);if(current)b.setAttribute?.('aria-current','page');else b.removeAttribute?.('aria-current')});
  if(action==='orders'){
    if(window.BusinessLifeOrders?.openMerchantOrders)return window.BusinessLifeOrders.openMerchantOrders();
    return document.getElementById('ordersQuickButton')?.click();
  }
  if(action==='catalog'){
    if(window.BusinessLifeMarketplace?.openMerchantCatalog)return window.BusinessLifeMarketplace.openMerchantCatalog();
    return document.getElementById('catalogQuickButton')?.click()||document.getElementById('marketQuickButton')?.click();
  }
  if(action==='suppliers'){
    if(window.BusinessLifeSuppliers?.openMerchantProcurement)return window.BusinessLifeSuppliers.openMerchantProcurement();
    return document.getElementById('supQuickButton')?.click();
  }
  if(action==='inventory')return setView('Stock');
  if(action==='money')return setView('Money');
  if(action==='quick-sale')return setView('Sell');
  if(action==='recipes')return setView('Menu');
}
async function loadMerchantView(name){
  if(!isMerchantBaseActive())return;
  if(name==='Dashboard')return loadMerchantToday();
  if(name==='Money'){
    document.dispatchEvent(new CustomEvent('abl:merchant-money-opened'));
    return Promise.all([loadDay(),loadRemittances(),loadAnalysis(7),loadAnalysis(30)]);
  }
  if(name==='Stock')return; // #875: each Stock tool fetches only when explicitly expanded.
  if(name==='Sell')return Promise.all([loadStock(),loadProducts(),loadProductSales(),loadPreparedRemovals()]);
  if(name==='Menu')return Promise.all([loadStock(),loadProducts(),loadProductSales(),loadProfitability(7),loadProfitability(30)]);
  if(name==='History')return loadTransactions();
}

async function loadSummary(){
  const isCurrent=merchantReadGuard(),s=await cachedJson('/api/summary','summary');if(!isCurrent())return;$('availableTotal').textContent=money(s.available_total);$('todaySales').textContent=money(s.today_sales);$('todayProfit').textContent=money(s.today_profit);$('bizExpenses').textContent=money(s.business_expenses);$('personalWithdrawals').textContent=money(s.personal_withdrawals);$('moneyReceived').textContent=money(s.money_received);$('remittanceReceived').textContent=`Remittances: ${money(s.remittance_received)}`;$('acctCash').textContent=money(s.accounts?.cash);$('acctGcash').textContent=money(s.accounts?.gcash);$('acctBank').textContent=money(s.accounts?.bank);$('acctOther').textContent=money(s.accounts?.other);$('lowStock').textContent=s.low_stock;
  $('menuRevenueToday').textContent=money(s.product_today_revenue);$('menuCogsToday').textContent=money(s.product_today_cogs);$('menuGrossToday').textContent=money(s.product_today_gross_profit);$('menuMarginToday').textContent=`${Number(s.product_today_margin_pct||0).toFixed(1)}% • ${num(s.product_today_portions)} portions`;
  const box=$('warningBox'),warnings=s.warnings||[];box.classList.toggle('hidden',!warnings.length);box.innerHTML=warnings.map(w=>`<div>⚠ ${esc(w)}</div>`).join('');
}
async function loadTransactions(){const isCurrent=merchantReadGuard();const tx=await cachedJson('/api/transactions','transactions');if(!isCurrent())return;transactions=tx;$('recentList').replaceChildren(...(tx.length?tx.slice(0,8).map(t=>txRow(t,false)):[emptyRow('No transactions yet.')]));$('historyList').replaceChildren(...(tx.length?tx.map(t=>txRow(t,true)):[emptyRow('No transactions yet.')]))}
function restockNeedLabel(x){
  const current=Number(x.usable_quantity??x.quantity??0),threshold=Number(x.reorder_level||0),target=Number(x.effective_target_level??x.target_level??threshold),unit=x.inventory_base_unit||x.unit||'unit';
  const gap=Math.max(0,threshold-current),targetGap=Math.max(0,target-current);
  return gap>0
    ?`${num(gap,4)} ${esc(unit)} below alert • replenish ${num(targetGap,4)} ${esc(unit)} toward target ${num(target,4)}`
    :`At the ${num(threshold,4)} ${esc(unit)} alert level • target ${num(target,4)} ${esc(unit)}`;
}
function restockSupplierGroup(items,supplierBusinessId){
  const group=document.createElement('div');group.className='restockSupplierGroup card stack';group.dataset.supplierBusinessId=String(supplierBusinessId);
  const supplierName=items[0]?.supplier_name||'Preferred Supplier';
  const estimated=items.reduce((sum,x)=>sum+(Number.isFinite(Number(x.price_per_pack))?Number(x.suggested_packs||0)*Number(x.price_per_pack):0),0);
  const head=document.createElement('div');head.className='sectionHead';
  head.innerHTML=`<div><strong>${esc(supplierName)}</strong><small class="muted">${items.length} item${items.length===1?'':'s'} • grouped restock request${estimated>0?' • approx. '+money(estimated):''}</small></div><span class="positive">Preferred Supplier</span>`;
  group.appendChild(head);
  for(const x of items){
    const row=document.createElement('div');row.className='listRow restockReviewRow';
    const usable=Number(x.usable_quantity??x.quantity??0),physical=Number(x.physical_quantity??x.quantity??0),blocked=Number(x.blocked_quantity||0),target=Number(x.effective_target_level??x.target_level??x.reorder_level??0);
    const stockCopy=blocked>0?`usable ${num(usable,4)} ${esc(x.unit||'')} • physical ${num(physical,4)} • blocked ${num(blocked,4)}`:`usable ${num(usable,4)} ${esc(x.unit||'')}`;
    const min=Math.max(1,Number(x.minimum_packs||1)),suggested=Math.max(min,Number(x.suggested_packs||min));
    row.innerHTML=`<div class="rowMain"><strong>${esc(x.item)}</strong><small>${restockNeedLabel(x)}<br>${stockCopy} • target ${num(target,4)} ${esc(x.unit||'')}${Number.isFinite(Number(x.price_per_pack))?' • '+money(x.price_per_pack)+' / '+esc(x.unit_name||'pack'):''}</small></div><label class="restockPackEditor"><span>Packs</span><input type="number" min="${min}" step="1" value="${suggested}" data-restock-inventory="${Number(x.inventory_id)}" /></label>`;
    group.appendChild(row);
  }
  const actions=document.createElement('div');actions.className='stack';
  actions.innerHTML='<div class="salePreview">Review the quantities above. Sending this request does not create a purchase order, payment or received stock.</div><button type="button" class="secondary restockGroupSend">Prepare Supplier request</button><div class="restockGroupMessage"></div>';
  group.appendChild(actions);
  actions.querySelector('.restockGroupSend').onclick=()=>sendSupplierRestockRequest(group,items);
  return group;
}
function renderRestockList(rows=[]){
  const list=$('restockList'),summary=$('restockSummary');if(!list||!summary)return;
  restockSuggestions=Array.isArray(rows)?rows:[];
  summary.textContent=restockSuggestions.length?`${restockSuggestions.length} item${restockSuggestions.length===1?'':'s'} need restocking toward their Target / Par level.`:'No items currently need restocking.';
  const groups=new Map(),unsourced=[];
  for(const x of restockSuggestions){
    const preferred=x.source_status==='PREFERRED_SOURCE'&&Number(x.supplier_business_id)>0&&Number(x.suggested_packs)>0;
    if(!preferred){unsourced.push(x);continue}
    const key=Number(x.supplier_business_id);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x);
  }
  const nodes=[];
  for(const [supplierBusinessId,items] of groups)nodes.push(restockSupplierGroup(items,supplierBusinessId));
  if(unsourced.length){
    const box=document.createElement('div');box.className='restockSupplierGroup card stack';
    box.innerHTML='<div class="sectionHead"><div><strong>Supplier needed</strong><small class="muted">These items have no comparable preferred Supplier source yet.</small></div><span class="negative">'+unsourced.length+' item(s)</span></div>';
    for(const x of unsourced){
      const row=document.createElement('div');row.className='listRow';
      const target=Number(x.effective_target_level??x.target_level??x.reorder_level??0);
      row.innerHTML=`<div class="rowMain"><strong>${esc(x.item)}</strong><small>${restockNeedLabel(x)} • target ${num(target,4)} ${esc(x.unit||'')}</small></div><span class="negative">${esc(x.source_status==='NOT_COMPARABLE'?'Unit mismatch':'Supplier needed')}</span>`;
      box.appendChild(row);
    }
    nodes.push(box);
  }
  list.replaceChildren(...(nodes.length?nodes:[emptyRow('Nothing is below its low-stock alert level.')]));
}
async function loadRestockSuggestions(isCurrent=inventoryReadGuard()){
  try{
    const rows=await api('/api/procurement/reorder-suggestions',{},{isCurrent});
    if(!isCurrent())return[];
    renderRestockList(rows);
    return rows;
  }catch(error){
    if(!isCurrent())return[];
    const list=$('restockList'),summary=$('restockSummary');restockSuggestions=[];
    if(summary)summary.textContent='Restock list could not be loaded.';
    if(list)list.replaceChildren(emptyRow(error.message||'Supplier restock information is unavailable.'));
    return [];
  }
}
async function sendSupplierRestockRequest(group,items){
  const button=group?.querySelector('.restockGroupSend'),message=group?.querySelector('.restockGroupMessage');
  if(button){button.disabled=true;button.textContent='Sending…'}if(message)message.textContent='';
  try{
    const payloadItems=[...group.querySelectorAll('[data-restock-inventory]')].map(input=>({
      inventory_id:Number(input.dataset.restockInventory),
      requested_packs:Number(input.value)
    }));
    if(payloadItems.some(x=>!Number.isInteger(x.inventory_id)||!Number.isFinite(x.requested_packs)||x.requested_packs<=0))throw new Error('Review every requested pack quantity.');
    const supplierBusinessId=Number(group.dataset.supplierBusinessId);
    const result=await api('/api/procurement/restock-requests',{method:'POST',body:JSON.stringify({
      supplier_business_id:supplierBusinessId,
      currency_code:'PHP',
      items:payloadItems,
      note:'Grouped low-stock replenishment request prepared from Merchant Inventory.'
    })});
    if(button){button.textContent='Request sent';button.disabled=true}
    if(message)message.innerHTML=`<strong>Restock request #${esc(result.id)} sent.</strong> ${result.items?.length||payloadItems.length} item(s) shared with ${esc(result.supplier_name||items[0]?.supplier_name||'Supplier')}.`;
  }catch(error){
    if(button){button.disabled=false;button.textContent='Prepare Supplier request'}
    if(message)message.textContent=error.message||'Could not send the grouped Supplier request.';
  }
}
function baseQuantityForDisplay(value,unit){
  const meta=unitMeta(unit);if(!meta)return Number(value||0);
  return Number(value||0)/Number(meta.factor||1);
}
function fillRestockSettingsEditor(){
  const select=$('restockSettingsInventory');if(!select)return;
  const previous=select.value;
  select.innerHTML=inventory.length?'<option value="">Choose an item</option>'+inventory.map(i=>`<option value="${i.id}">${esc(i.item)}</option>`).join(''):'<option value="">Add stock first</option>';
  if(previous&&inventory.some(i=>String(i.id)===String(previous)))select.value=previous;
  loadRestockSettingsItem();
}
function loadRestockSettingsItem(){
  const item=inventory.find(i=>Number(i.id)===Number($('restockSettingsInventory')?.value)),out=$('restockSettingsPreview');
  if(!item){if(out)out.textContent='Choose an item to review its replenishment levels.';return}
  const preferredUnit=item.last_purchase_unit&&unitMeta(item.last_purchase_unit)?.family===unitMeta(item.base_unit||item.unit)?.family?item.last_purchase_unit:(item.base_unit||item.unit||'unit');
  syncUnitSelect('restockSettingsUnit',preferredUnit);
  $('restockSettingsAlert').value=baseQuantityForDisplay(item.reorder_level,preferredUnit);
  $('restockSettingsTarget').value=Number(item.target_level)>0?baseQuantityForDisplay(item.target_level,preferredUnit):0;
  updateRestockSettingsPreview();
}
function updateRestockSettingsPreview(){
  const item=inventory.find(i=>Number(i.id)===Number($('restockSettingsInventory')?.value)),out=$('restockSettingsPreview');if(!out)return;
  if(!item){out.textContent='Choose an item to review its replenishment levels.';return}
  const alert=Math.max(0,Number($('restockSettingsAlert').value||0)),targetInput=Math.max(0,Number($('restockSettingsTarget').value||0)),target=targetInput>0?targetInput:alert,unit=$('restockSettingsUnit').value;
  const invalid=targetInput>0&&targetInput<alert;
  out.innerHTML=invalid
    ?'<strong class="negative">Target must be equal to or higher than the low-stock alert.</strong>'
    :`Notify when usable stock reaches <strong>${num(alert,4)} ${esc(unit)}</strong>. Replenishment suggestions aim for <strong>${num(target,4)} ${esc(unit)}</strong>.`;
}
let inventoryCountUi=null;
const inventoryLocationUi=createInventoryLocationUi({
  api:inventoryReadApi,
  getReadGuard:inventoryReadGuard,
  beginWrite:beginInventoryWrite,
  getInventory:()=>inventory,
  refreshInventory:()=>refreshStockTool('locations'),
  escapeHtml:esc,
  formatNumber:num,
  onLocationsChanged:()=>inventoryCountUi?.syncScopeOptions()
});
inventoryLocationUi.wire();

inventoryCountUi=createInventoryCountUi({
  api:inventoryReadApi,
  getReadGuard:inventoryReadGuard,
  beginWrite:beginInventoryWrite,
  getInventory:()=>inventory,
  getLocations:()=>inventoryLocationUi.getLocations(),
  refreshInventory:()=>refreshStockTool('count'),
  escapeHtml:esc,
  formatNumber:num,
  storageAreaLabels:STORAGE_AREA_LABELS
});
inventoryCountUi.wire();

async function useInventoryForReceiving(item){
  if(!item)return;
  if($('stockToolDeck')){
    const stillAuthorized=merchantReadGuard();
    await openStockTool('purchase'); // Reveal the purchase tool before pre-filling it.
    if(!stillAuthorized()||stockToolActive!=='purchase')return;
  }
  pendingStockPurchase=null;
  if($('stockInventoryId'))$('stockInventoryId').value=String(item.id||'');
  if($('stockItem'))$('stockItem').value=item.item||'';
  if($('stockInventoryType'))$('stockInventoryType').value=item.inventory_type||'ingredient';
  if($('stockInventoryDomain'))$('stockInventoryDomain').value=item.inventory_domain||classificationFromLegacyType(item.inventory_type).domain;
  syncInventoryRoleOptions(item.stock_role||classificationFromLegacyType(item.inventory_type).role);
  if($('stockStockRole'))$('stockStockRole').value=item.stock_role||classificationFromLegacyType(item.inventory_type).role;
  if($('stockStorageCondition'))$('stockStorageCondition').value=item.storage_condition||'other';
  if($('stockStorageArea'))$('stockStorageArea').value=item.storage_area_type||'other';
  if($('stockStorageLocation'))$('stockStorageLocation').value=item.storage_location_label||'';
  if($('stockStorageSegregated'))$('stockStorageSegregated').checked=Boolean(item.storage_segregated);
  syncUnitSelect('stockPurchaseUnit',item.last_purchase_unit||item.base_unit||item.unit||'unit');
  syncUnitSelect('stockReorderUnit',item.base_unit||item.unit||'unit');
  if($('stockReorderQty'))$('stockReorderQty').value=Number(item.reorder_level||0);
  if($('stockTargetQty'))$('stockTargetQty').value=Number(item.target_level||0);
  if($('stockLotCode'))$('stockLotCode').value='';
  if($('stockExpiry'))$('stockExpiry').value='';
  updateStockStorageHint();
  stockPurchasePreview();
  $('stockForm')?.scrollIntoView({behavior:'smooth',block:'start'});
  $('stockPurchaseQty')?.focus();
}

const inventoryScanUi=createInventoryScanUi({
  api:inventoryReadApi,
  getReadGuard:inventoryReadGuard,
  beginWrite:beginInventoryWrite,
  getInventory:()=>inventory,
  refreshInventory:()=>refreshStockTool('scanner'),
  escapeHtml:esc,
  formatNumber:num,
  onReceiveItem:useInventoryForReceiving,
  onCountItem:async item=>{
    if($('stockToolDeck')){
      const stillAuthorized=merchantReadGuard();
      await openStockTool('count');
      if(!stillAuthorized()||stockToolActive!=='count')return;
    }
    inventoryCountUi.selectItem(item?.id);
  }
});
inventoryScanUi.wire();

function inventoryDomainOf(item={}){
  return item.inventory_domain||classificationFromLegacyType(item.inventory_type||'ingredient').domain;
}
function inventoryRoleOf(item={}){
  return item.stock_role||classificationFromLegacyType(item.inventory_type||'ingredient').role;
}
function renderInventoryList(){
  const list=$('stockList');if(!list)return;
  const typeLabelMap={
    ingredient:'Ingredient',resale_item:'Resale item',production_material:'Production material',
    packaging:'Packaging',kitchen_consumable:'Kitchen consumable',cleaning_sanitation:'Cleaning & sanitation',
    hygiene:'Hygiene',operational_supply:'Operational supply'
  };
  const visible=inventoryDomainFilter==='all'?inventory:inventory.filter(i=>inventoryDomainOf(i)===inventoryDomainFilter);
  const nodes=visible.map(i=>{
    const d=document.createElement('div');d.className='listRow';d.dataset.inventoryId=String(i.id);
    const usable=Number(i.usable_quantity??i.quantity??0);
    const physical=Number(i.physical_quantity??i.quantity??0);
    const onHand=Number(i.on_hand_quantity??physical);
    const reserved=Number(i.reserved_quantity||0);
    const unavailable=Number(i.unavailable_quantity??i.blocked_quantity??0);
    const available=Number(i.available_quantity??Math.max(0,usable-reserved));
    const incoming=Number(i.incoming_quantity||0);
    const domain=inventoryDomainOf(i),role=inventoryRoleOf(i);
    const low=available<=Number(i.reorder_level);
    const purchase=i.last_purchase_quantity
      ? ` • last bought ${num(i.last_purchase_quantity,4)} ${esc(i.last_purchase_unit||'')}${i.last_purchase_total_cost!=null?' for '+money(i.last_purchase_total_cost):''}`
      :'';
    const foodState=`available ${num(available,4)} ${esc(i.unit)} • reserved ${num(reserved,4)} • usable ${num(usable,4)} • physical ${num(physical,4)} • unavailable ${num(unavailable,4)} • incoming ${num(incoming,4)}`;
    const universalState=`on hand ${num(onHand,4)} ${esc(i.unit)} • available ${num(available,4)} • reserved ${num(reserved,4)} • unavailable ${num(unavailable,4)} • incoming ${num(incoming,4)}`;
    const stockCopy=domain==='food'?foodState:universalState;
    const condition=STORAGE_CONDITION_LABELS[i.storage_condition]||'Not set / other';
    const area=STORAGE_AREA_LABELS[i.storage_area_type]||'Other / not set';
    const location=i.storage_location_label?` · ${esc(i.storage_location_label)}`:'';
    const storageCopy=`storage ${esc(condition)} · ${esc(area)}${location}${i.storage_segregated?' · segregated':''}`;
    const target=Number(i.target_level)>0?Number(i.target_level):Number(i.reorder_level);
    const classification=`${INVENTORY_DOMAIN_LABELS[domain]||domain} · ${INVENTORY_ROLE_LABELS[role]||typeLabelMap[i.inventory_type]||role}`;
    const ids=[i.internal_sku?`SKU ${esc(i.internal_sku)}`:'',i.barcode?`GTIN ${esc(i.barcode)}`:''].filter(Boolean).join(' · ');
    d.innerHTML=`<div class="rowMain"><strong>${esc(i.item)}</strong><small>${esc(classification)} • ${stockCopy} • ${storageCopy}${ids?' • '+ids:''} • cost ${money(i.unit_cost)} / ${esc(i.unit)} • notify below ${num(i.reorder_level,4)} ${esc(i.unit)} • target ${num(target,4)} ${esc(i.unit)}${purchase}</small></div><span class="${low?'negative':''}">${low?'LOW':'OK'}</span>`;
    return d;
  });
  list.replaceChildren(...(nodes.length?nodes:[emptyRow(inventoryDomainFilter==='all'?'No inventory items yet.':'No items in this Inventory area.')]));
  document.querySelectorAll('#inventoryDomainFilters [data-inventory-domain]').forEach(button=>{
    button.classList.toggle('active',button.dataset.inventoryDomain===inventoryDomainFilter);
  });
}
function wireInventoryDomainFilters(){
  document.querySelectorAll('#inventoryDomainFilters [data-inventory-domain]').forEach(button=>{
    button.onclick=()=>{
      const next=button.dataset.inventoryDomain||'all';
      inventoryDomainFilter=['all','food','non_food','operations'].includes(next)?next:'all';
      renderInventoryList();
    };
  });
}
function fillInventoryUnavailableEditor(){
  const select=$('inventoryUnavailableItem');if(!select)return;
  const previous=select.value;
  select.innerHTML=inventory.length
    ?'<option value="">Choose an item</option>'+inventory.map(i=>`<option value="${i.id}">${esc(i.item)} · available ${num(i.available_quantity??0,4)} ${esc(i.unit||'')}</option>`).join('')
    :'<option value="">Add stock first</option>';
  if(previous&&inventory.some(i=>String(i.id)===String(previous)))select.value=previous;
  updateInventoryUnavailablePreview();
}
function selectedPositiveInventoryId(select){
  const raw=String(select?.value??'').trim();
  if(!raw)return null;
  const id=Number(raw);
  return Number.isInteger(id)&&id>0?id:null;
}
function updateInventoryUnavailablePreview(){
  const out=$('inventoryUnavailablePreview');if(!out)return;
  const selectedId=selectedPositiveInventoryId($('inventoryUnavailableItem'));
  const item=selectedId==null?null:inventory.find(i=>Number(i.id)===selectedId);
  const qty=Number($('inventoryUnavailableQuantity')?.value||0);
  if(!item){out.textContent='Choose an item to see how much is currently available.';return}
  const available=Number(item.available_quantity||0),onHand=Number(item.on_hand_quantity??item.physical_quantity??item.quantity??0);
  const unavailable=Number(item.unavailable_quantity||0),reserved=Number(item.reserved_quantity||0);
  if(qty>available+1e-9){
    out.innerHTML=`<strong class="negative">Only ${num(available,4)} ${esc(item.unit)} is currently available to place on hold.</strong>`;
    return;
  }
  out.innerHTML=`On hand <strong>${num(onHand,4)} ${esc(item.unit)}</strong> • Available <strong>${num(available,4)}</strong> • Reserved ${num(reserved,4)} • Unavailable ${num(unavailable,4)}${qty>0?` • after this hold: available <strong>${num(Math.max(0,available-qty),4)}</strong>`:''}`;
}
async function loadInventoryUnavailableAllocations(readCurrent=inventoryReadGuard()){
  const list=$('inventoryUnavailableList');if(!list)return[];
  const select=$('inventoryUnavailableItem'),message=$('inventoryUnavailableMessage');
  const inventoryId=selectedPositiveInventoryId(select);
  const isCurrent=()=>readCurrent()&&inventoryId===selectedPositiveInventoryId(select);
  if(inventoryId==null){
    list.replaceChildren(emptyRow('Choose an Inventory item to review unavailable stock.'));
    if(message&&/invalid inventory item|could not be loaded/i.test(message.textContent||''))message.textContent='';
    return[];
  }
  try{
    const rows=await api(`/api/inventory/${inventoryId}/unavailable`,{},{isCurrent});
    if(!isCurrent())return[];
    if(message&&/invalid inventory item|could not be loaded/i.test(message.textContent||''))message.textContent='';
    const nodes=(Array.isArray(rows)?rows:[]).map(row=>{
      const d=document.createElement('div');d.className='listRow';
      const active=row.state==='active',when=row.created_at?new Date(row.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'}):'';
      d.innerHTML=`<div class="rowMain"><strong>${esc(String(row.reason||'other').replaceAll('_',' '))} · ${num(row.quantity,4)} ${esc(row.unit||'')}</strong><small>${row.note?esc(row.note)+' • ':''}${row.location_name?esc(row.location_name)+' • ':''}${esc(when)}${active?'':' • released'}</small></div>${active?`<button type="button" class="miniBtn" data-release-unavailable="${Number(row.id)}">Restore</button>`:'<span>Released</span>'}`;
      d.querySelector('[data-release-unavailable]')?.addEventListener('click',async()=>{
        const write=beginInventoryWrite(list);if(!write)return;
        try{
          await api(`/api/inventory/${inventoryId}/unavailable/${Number(row.id)}/release`,{method:'POST',body:JSON.stringify({note:'Restored from Inventory workspace'})});
          if(!write.accept())return;
          await refreshStockTool('unavailable');if(!write.isCurrent())return;
        }catch(error){if(!write.isCurrent())return;const msg=$('inventoryUnavailableMessage');if(msg)msg.textContent=error.message}finally{write.finish()}
      });
      return d;
    });
    list.replaceChildren(...(nodes.length?nodes:[emptyRow('No unavailable-stock holds for this item.')]));
    return rows;
  }catch(error){
    if(!isCurrent())return[];
    list.replaceChildren(emptyRow(error.message||'Unavailable-stock history could not be loaded.'));
    return[];
  }
}
function wireInventoryUnavailableUi(){
  const form=$('inventoryUnavailableForm'),select=$('inventoryUnavailableItem'),qty=$('inventoryUnavailableQuantity');
  if(select)select.onchange=()=>{updateInventoryUnavailablePreview();loadInventoryUnavailableAllocations().catch(()=>{})};
  if(qty)qty.oninput=updateInventoryUnavailablePreview;
  if(form)form.onsubmit=async event=>{
    event.preventDefault();
    const write=beginInventoryWrite(form);if(!write)return;
    try{
    const message=$('inventoryUnavailableMessage');if(message)message.textContent='Saving hold…';
    try{
      const inventoryId=selectedPositiveInventoryId(select),quantity=Number(qty?.value);
      if(inventoryId==null)throw new Error('Choose an Inventory item.');
      await api(`/api/inventory/${inventoryId}/unavailable`,{method:'POST',body:JSON.stringify({
        reason:$('inventoryUnavailableReason')?.value||'other',
        quantity,
        note:$('inventoryUnavailableNote')?.value||''
      })});
      if(!write.accept())return;
      if(message)message.textContent='Stock marked unavailable. No cash or accounting transaction was created.';
      if(qty)qty.value='';if($('inventoryUnavailableNote'))$('inventoryUnavailableNote').value='';
      await refreshStockTool('unavailable');if(!write.isCurrent())return;
      if(select)select.value=String(inventoryId);
      fillInventoryUnavailableEditor();
      if(select)select.value=String(inventoryId);
      updateInventoryUnavailablePreview(); // Tool refresh already reloaded this item's hold history.
    }catch(error){if(!write.isCurrent())return;if(message)message.textContent=error.message}
    }finally{write.finish()}
  };
}
let inventoryLoadGeneration=0;
let inventoryConfirmedContext=null;
// #875: Stock tools form one on-demand menu. Keep selected business binding and
// inventoryReadState's server-side write guards; no tool preloads on navigation.
let stockToolActive=null;
let stockToolTask=null;
const inventoryHiddenSections=new WeakMap();
function inventoryReadState(state,{savedAt=null,error=null}={}){
  const view=$('viewStock');if(!view)return;
  let status=$('inventoryReadStatus');
  if(!status){
    status=document.createElement('div');status.id='inventoryReadStatus';status.className='card stack';status.setAttribute('aria-live','polite');
    view.querySelector('.sectionHead')?.insertAdjacentElement('afterend',status);
  }
  let content=$('inventoryReadContent');
  if(!content){
    content=document.createElement('fieldset');content.id='inventoryReadContent';
    content.style.cssText='border:0;padding:0;margin:0;min-width:0;min-inline-size:0;width:100%';
    for(const child of [...view.children])if(child!==status&&!child.classList.contains('sectionHead'))content.appendChild(child);
    view.appendChild(content);
  }
  const ready=state==='ready',cached=state==='cached',preview=state==='partial';
  const toolMenu=Boolean(view.querySelector('.stockToolDeck'));
  if(toolMenu)view.dataset.inventoryReadState=state; // CSS masks stale private tool contents until verified.
  // A disabled fieldset preserves each widget's own disabled/capability decisions.
  content.disabled=!ready;
  inventoryConfirmedContext=ready?merchantReadContext():null;
  status.setAttribute('role',state==='error'?'alert':'status');
  status.replaceChildren();
  const copy=document.createElement('p');
  copy.textContent=toolMenu&&state==='idle'?'Select a Stock tool to load it.':ready?'Inventory confirmed just now.':cached
    ?'Connection unavailable. Showing last confirmed Inventory from '+new Date(savedAt).toLocaleString('en-PH',{timeZone:'Asia/Manila'})+' (Philippine time). Stock changes are disabled.'
    :state==='error'?'Inventory could not be loaded. '+(error?.message||'Try again.')
    :state==='partial'?'Inventory items loaded. Checking storage locations, lots and stock controls…':state==='loading'?'Loading Inventory for the current business…':'Inventory for the current business has not loaded.';
  if((cached||state==='error')&&stockToolActive==='purchase'&&pendingStockPurchase){
    copy.textContent+=' If saving was interrupted, reconnect with Retry this tool and submit the unchanged purchase in this page.';
  }
  status.appendChild(copy);
  if(toolMenu){
    // Recovery retries the open tool without reloading the page or its draft.
    if(stockToolActive&&(state==='error'||cached)){
      const tool=stockToolActive;
      const retry=document.createElement('button');retry.type='button';retry.className='secondary';
      retry.textContent='Retry this tool';
      retry.onclick=()=>{
        if(tool===stockToolActive&&status.contains(retry))return openStockTool(tool,{force:true});
      };
      status.appendChild(retry);
    }
  }else if(state==='error'||state==='idle'||cached){
    const retry=document.createElement('button');retry.type='button';retry.className='secondary';
    retry.textContent=state==='idle'?'Load Inventory':'Retry';retry.onclick=()=>loadStock();
    status.appendChild(retry);
  }
  view.setAttribute('aria-busy',String(state==='loading'||preview));
  const stockCard=$('stockList')?.closest('.card');
  for(const child of content.children){
    if(toolMenu&&child.classList.contains('stockToolDeck')){
      // Never hide the menu while private data fetches are blocked/working.
      // A closed <details> keeps the previous tool content inaccessible.
      child.hidden=false;child.classList.remove('hidden');continue;
    }
    if(!inventoryHiddenSections.has(child))inventoryHiddenSections.set(child,child.hidden||child.classList.contains('hidden'));
    child.hidden=ready?inventoryHiddenSections.get(child):(cached||preview)?child!==stockCard:true;
    child.classList.toggle('hidden',child.hidden);
  }
  if(!ready&&!cached&&!preview){if($('lowStock'))$('lowStock').textContent='—';if($('restockSummary'))$('restockSummary').textContent='Restock information has not loaded.'}
}
function inventoryReadApi(path,options={}){return api(path,options,['GET','HEAD'].includes(String(options.method||'GET').toUpperCase())?{isCurrent:inventoryReadGuard()}:{})}
function inventoryReadGuard(){const current=merchantReadGuard(),generation=inventoryLoadGeneration;return()=>generation===inventoryLoadGeneration&&current()}
async function loadStock({tool=null}={}){
  let context;
  try{context=captureMerchantRead()}catch(error){inventoryReadState('error',{error});return}
  const generation=++inventoryLoadGeneration;
  const isCurrent=()=>generation===inventoryLoadGeneration&&merchantReadIsCurrent(context);
  inventoryReadState('loading');
  // Begin the independent, read-only Storage GET immediately; its UI render waits
  // until Inventory items and the originating Merchant business are verified.
  const usesLocations=!tool||tool==='locations'||tool==='count'||tool==='purchase';
  const prefetchedStorage=usesLocations&&typeof inventoryLocationUi.prefetch==='function'
    ?inventoryLocationUi.prefetch():null;
  try{
    let cachedAt=null;
    const items=await cachedJson('/api/inventory','inventory',{offline:true,onCache:stamp=>{cachedAt=stamp}});
    if(!isCurrent())return;
    if(merchantReadContext()?.businessId===null)throw new Error('Your current business is still loading. Try again.');
    inventory=Array.isArray(items)?items:[];
    renderInventoryList();
    if($('lowStock'))$('lowStock').textContent=String(inventory.filter(i=>Number(i.available_quantity??i.usable_quantity??i.quantity)<=Number(i.reorder_level)).length);
    if(cachedAt!==null){inventoryReadState('cached',{savedAt:cachedAt});return inventory}
    inventoryReadState('partial'); // The verified list can be read before advanced stock controls are enabled.
    // Existing complete refresh remains for sell/menu/write paths. In the Stock
    // accordion, initialize only this opened tool and its minimum prerequisites.
    if(!tool||tool==='purchase')fillIngredientSelect();
    if(!tool||tool==='consumables')fillConsumableRuleInventory();
    if(!tool||tool==='adjustments')fillStockAdjustmentInventory();
    if(!tool||tool==='storage')fillStorageEditor();
    if(!tool||tool==='restockSettings')fillRestockSettingsEditor();
    if(!tool||tool==='unavailable')fillInventoryUnavailableEditor();
    if(!tool||tool==='scanner')inventoryScanUi.syncInventory();
    const jobs=[];
    if(usesLocations){
      const locations=inventoryLocationUi.load({isCurrent,prefetched:prefetchedStorage});
      jobs.push(tool==='count'||!tool?locations.then(result=>{
        if(!isCurrent()||result?.readError)return result;
        inventoryCountUi.syncScopeOptions();
        return inventoryCountUi.load();
      }):locations);
    }
    if(!tool||tool==='allergens')jobs.push(fillIngredientAllergenEditor(isCurrent));
    if(!tool||tool==='restock')jobs.push(loadRestockSuggestions(isCurrent));
    if(!tool||tool==='consumables')jobs.push(loadConsumableRules(isCurrent));
    if(!tool||tool==='adjustments')jobs.push(loadStockAdjustments(isCurrent));
    if(!tool||tool==='lots')jobs.push(loadInventoryLots(isCurrent));
    if(!tool||tool==='wasteAnalytics')jobs.push(loadWasteAnalytics(wasteAnalyticsDays,isCurrent));
    const details=await Promise.all(jobs);
    if(details.some(result=>result?.readError))throw new Error('This Stock tool could not be verified. Try opening it again.');
    if(!isCurrent())return;
    if(!tool||tool==='unavailable'){
      if(selectedPositiveInventoryId($('inventoryUnavailableItem'))!=null)await loadInventoryUnavailableAllocations(isCurrent);
      else{
        const list=$('inventoryUnavailableList'),message=$('inventoryUnavailableMessage');
        if(list)list.replaceChildren(emptyRow('Choose an Inventory item to review unavailable stock.'));
        if(message&&/invalid inventory item|could not be loaded/i.test(message.textContent||''))message.textContent='';
      }
    }
    if(isCurrent()){
      inventoryReadState('ready');
      if(tool){
        const panel=$('stockTool-'+tool);
        if(panel&&panel.open&&stockToolActive===tool){
          panel.dataset.stockLoading='false';panel.dataset.stockLoaded='true';panel.dataset.stockError='false';
        }
      }
    }
    return inventory;
  }catch(error){
    if(!isCurrent())return;
    if(!error.staleMerchantRead){
      inventory=[];inventoryReadState('error',{error});
      if(tool){
        const panel=$('stockTool-'+tool);
        if(panel&&panel.open&&stockToolActive===tool){
          panel.dataset.stockLoading='false';panel.dataset.stockLoaded='false';panel.dataset.stockError='true';
        }
      }
    }
  }
}

// A Stock write may refresh only its still-open instrument. A separate Sell/Menu
// view keeps the legacy full read, but must never fan out fourteen advanced GETs
// while Stock is visible. The write controller invalidates obsolete contexts.
function refreshStockTool(tool){
  const view=$('viewStock');
  if($('stockToolDeck')?.querySelector('.stockTool')&&view&&!view.classList.contains('hidden')){
    if(stockToolActive!==tool||!$('stockTool-'+tool)?.open)return Promise.resolve();
    return loadStock({tool});
  }
  return loadStock();
}

// One expanded instrument at a time. Never reuse a previous business's
// readiness after a switch, or silently trigger all Stock GETs on navigation.
function resetStockTools(){
  inventoryWrites.invalidate();
  stockToolActive=null;stockToolTask=null;
  for(const detail of $('stockToolDeck')?.querySelectorAll('.stockTool')||[]){
    detail.open=false;
    detail.dataset.stockLoading='false';detail.dataset.stockLoaded='false';detail.dataset.stockError='false';
  }
}
function openStockTool(name,{force=false}={}){
  const detail=$('stockTool-'+name);if(!detail||!isMerchantBaseActive())return Promise.resolve();
  if(!force&&stockToolActive===name&&stockToolTask)return stockToolTask;
  for(const other of $('stockToolDeck')?.querySelectorAll('.stockTool')||[]){
    if(other!==detail){
      other.open=false;other.dataset.stockLoading='false';
      other.dataset.stockLoaded='false';other.dataset.stockError='false';
    }
  }
  inventoryWrites.invalidate();
  detail.open=true;stockToolActive=name;
  detail.dataset.stockLoading='true';detail.dataset.stockLoaded='false';detail.dataset.stockError='false';
  const task=loadStock({tool:name});
  stockToolTask=task;
  task.finally(()=>{if(stockToolTask===task)stockToolTask=null}).catch(()=>{});
  return task;
}
function initStockTools(){
  const deck=$('stockToolDeck');if(!deck)return;
  for(const detail of deck.querySelectorAll('.stockTool')){
    detail.querySelector('summary')?.addEventListener('click',event=>{
      event.preventDefault(); // native keyboard activation also dispatches click
      if(detail.open){
        inventoryWrites.invalidate();
        detail.open=false;detail.dataset.stockLoading='false';detail.dataset.stockLoaded='false';
        detail.dataset.stockError='false';stockToolActive=null;stockToolTask=null;
        inventoryLoadGeneration++;inventoryConfirmedContext=null;
        inventoryReadState('idle'); // Keep all edits locked while no tool is selected.
      }else openStockTool(detail.dataset.stockTool).catch(error=>console.error(error));
    });
  }
}

function lotExpiryCopy(row){
  if(row.lot_state&&row.lot_state!=='available'&&row.lot_state!=='depleted')return 'Held: '+String(row.lot_state).replaceAll('_',' ');
  if(row.expiry_status==='expired')return 'Expired';
  if(row.expiry_status==='expiring_soon')return row.days_to_expiry===0?'Expires today':`Expires in ${Math.max(0,Number(row.days_to_expiry))} day(s)`;
  if(row.expires_at)return 'Expires '+new Date(row.expires_at).toLocaleDateString('en-PH',{timeZone:'Asia/Manila'});
  return 'No expiry date';
}
async function loadInventoryLots(isCurrent=inventoryReadGuard()){
  const list=$('lotList'),summary=$('lotSummary');if(!list||!summary)return[];
  try{
    const rows=await api('/api/inventory/lots',{},{isCurrent});
    if(!isCurrent())return[];
    const active=rows.filter(r=>Number(r.quantity_remaining_base)>0);
    const expired=active.filter(r=>r.expiry_status==='expired').length;
    const soon=active.filter(r=>r.expiry_status==='expiring_soon').length;
    const held=active.filter(r=>!['available','depleted'].includes(String(r.lot_state||'available'))).length;
    const usable=active.filter(r=>r.usable).length;
    summary.innerHTML=active.length
      ?`<strong>${active.length} open lot(s)</strong> • ${usable} usable • ${soon} expiring soon • ${expired} expired • ${held} held`
      :'No open tracked lots yet.';
    const nodes=rows.slice(0,120).map(r=>{
      const d=document.createElement('div');d.className='listRow';d.dataset.lotId=String(r.id);d.dataset.inventoryId=String(r.inventory_id||'');
      const status=lotExpiryCopy(r),bad=r.expiry_status==='expired'||!['available','depleted'].includes(String(r.lot_state||'available'));
      const code=r.supplier_lot_code||r.internal_lot_code||('Lot '+r.id);
      const storageCondition=STORAGE_CONDITION_LABELS[r.storage_condition_snapshot]||STORAGE_CONDITION_LABELS[r.current_storage_condition]||'Not set / other';
      const storageArea=STORAGE_AREA_LABELS[r.storage_area_type_snapshot]||STORAGE_AREA_LABELS[r.current_storage_area_type]||'Other / not set';
      const storageLocation=r.storage_location_label_snapshot||r.current_storage_location_label||'';
      const storageCopy=`${storageCondition} · ${storageArea}${storageLocation?' · '+storageLocation:''}${r.storage_segregated_snapshot?' · segregated':''}`;
      d.innerHTML=`<div class="rowMain"><strong>${esc(r.item_name)} · ${esc(code)}</strong><small>${num(r.quantity_remaining_base,4)} ${esc(r.base_unit)} remaining • ${esc(status)} • storage ${esc(storageCopy)}${r.supplier_lot_code&&r.internal_lot_code?' • internal '+esc(r.internal_lot_code):''}</small></div><span class="${bad?'negative':r.expiry_status==='expiring_soon'?'negative':''}">${r.usable?'FEFO':'HOLD'}</span>`;
      return d;
    });
    list.replaceChildren(...(nodes.length?nodes:[emptyRow('No lot or expiry records yet.')]));
    return rows;
  }catch(error){
    if(!isCurrent())return[];
    summary.textContent='Lot information could not be loaded.';
    list.replaceChildren(emptyRow(error.message||'Lot information is unavailable.'));
    return[];
  }
}
function fillStorageEditor(){
  const select=$('storageInventoryId');if(!select)return;
  const previous=select.value;
  select.innerHTML=inventory.length
    ?'<option value="">Choose an item</option>'+inventory.map(i=>`<option value="${i.id}">${esc(i.item)} · ${esc(STORAGE_CONDITION_LABELS[i.storage_condition]||'Not set / other')}</option>`).join('')
    :'<option value="">Add stock first</option>';
  if(previous&&inventory.some(i=>String(i.id)===String(previous)))select.value=previous;
  loadStorageEditorItem();
}
function loadStorageEditorItem(){
  const id=Number($('storageInventoryId')?.value),item=inventory.find(x=>Number(x.id)===id);
  if(!item){
    if($('storageSafetyMessage'))$('storageSafetyMessage').textContent='Choose an Inventory item to review its storage settings.';
    return;
  }
  $('storageCondition').value=item.storage_condition||'other';
  $('storageAreaType').value=item.storage_area_type||'other';
  $('storageLocationLabel').value=item.storage_location_label||'';
  $('storageSegregated').checked=Boolean(item.storage_segregated);
  updateStorageEditorSafety();
}
function updateStorageEditorSafety(){
  const id=Number($('storageInventoryId')?.value),item=inventory.find(x=>Number(x.id)===id),out=$('storageSafetyMessage');
  if(!out)return;
  if(!item){out.textContent='Choose an Inventory item to review its storage settings.';return}
  const result=storageSafetyMessage({
    type:item.inventory_type||'ingredient',
    domain:item.inventory_domain||classificationFromLegacyType(item.inventory_type).domain,
    role:item.stock_role||classificationFromLegacyType(item.inventory_type).role,
    condition:$('storageCondition').value,
    area:$('storageAreaType').value,
    label:$('storageLocationLabel').value,
    segregated:$('storageSegregated').checked
  });
  out.innerHTML=`<strong class="${result.ok?'positive':'negative'}">${result.ok?'Storage check':'Storage warning'}</strong><br><span class="muted">${esc(result.text)}</span>`;
}
function fillStockAdjustmentInventory(){
  const select=$('stockAdjustmentInventory');if(!select)return;
  const previous=select.value;
  select.innerHTML=inventory.length
    ?'<option value="">Choose an inventory item</option>'+inventory.map(i=>`<option value="${i.id}">${esc(i.item)} — ${num(i.quantity,4)} ${esc(i.unit)}</option>`).join('')
    :'<option value="">Add stock first</option>';
  if(previous&&inventory.some(i=>String(i.id)===String(previous)))select.value=previous;
}
function stockAdjustmentKindLabel(kind){
  return({waste:'Waste',spoilage:'Spoilage',expired:'Expired',damaged:'Damaged / broken',count_correction:'Physical stock count',other_loss:'Other loss'})[kind]||kind;
}
function stockAdjustmentLotCode(lot){
  return lot?.supplier_lot_code||lot?.internal_lot_code||('Lot '+lot?.id);
}
async function loadStockAdjustmentLots(readCurrent=inventoryReadGuard()){
  const select=$('stockAdjustmentLot'),help=$('stockAdjustmentLotHelp');
  if(!select)return[];
  const inventoryId=Number($('stockAdjustmentInventory')?.value);
  const kind=$('stockAdjustmentKind')?.value||'waste';
  const isCurrent=()=>readCurrent()&&inventoryId===Number($('stockAdjustmentInventory')?.value)&&kind===($('stockAdjustmentKind')?.value||'waste');
  if(kind==='count_correction'){
    stockAdjustmentLots=[];
    select.replaceChildren(new Option('Whole-item reconciliation — no single lot',''));
    select.disabled=true;
    if(help)help.textContent='Physical stock count corrects the whole Inventory item. Legacy/untracked stock is reconciled before exact tracked lots.';
    return[];
  }
  if(!Number.isInteger(inventoryId)){
    stockAdjustmentLots=[];
    select.replaceChildren(new Option('Choose an Inventory item first',''));
    select.disabled=true;
    if(help)help.textContent='Optional when the exact lot is known. Otherwise Business & Life reconciles tracked stock automatically.';
    return[];
  }
  try{
    const rows=await api(`/api/inventory/lots?inventory_id=${inventoryId}`,{},{isCurrent});
    if(!isCurrent())return[];
    stockAdjustmentLots=(Array.isArray(rows)?rows:[]).filter(x=>Number(x.quantity_remaining_base)>0);
    const ordered=kind==='expired'
      ?[...stockAdjustmentLots].sort((a,b)=>{
          const ae=a.expiry_status==='expired'?0:1,be=b.expiry_status==='expired'?0:1;
          if(ae!==be)return ae-be;
          return new Date(a.expires_at||8640000000000000)-new Date(b.expires_at||8640000000000000);
        })
      :stockAdjustmentLots;
    const defaultText=kind==='expired'?'Auto — expired lot(s) first':'Auto — earliest-expiry lot first';
    select.replaceChildren(new Option(defaultText,''));
    for(const lot of ordered){
      const code=stockAdjustmentLotCode(lot);
      const expiry=lot.expires_at?new Date(lot.expires_at).toLocaleDateString('en-PH',{timeZone:'Asia/Manila'}):'no expiry';
      const status=lot.expiry_status==='expired'?'EXPIRED':String(lot.lot_state||'available').toUpperCase();
      select.append(new Option(`${code} — ${num(lot.quantity_remaining_base,4)} ${lot.base_unit} — ${status} — ${expiry}`,String(lot.id)));
    }
    select.disabled=false;
    if(help)help.textContent=kind==='expired'
      ?'Choose the exact expired lot when you know it. Auto mode removes expired tracked lots first, then legacy/untracked stock.'
      :'Choose the exact lot when known. Auto mode uses earliest-expiry tracked stock first.';
    return stockAdjustmentLots;
  }catch(error){
    if(!isCurrent())return[];
    stockAdjustmentLots=[];
    select.replaceChildren(new Option('Lot information unavailable',''));
    select.disabled=true;
    if(help)help.textContent=error.message||'Lot information is unavailable.';
    return[];
  }
}
function updateStockAdjustmentPreview(){
  const out=$('stockAdjustmentPreview');if(!out)return;
  const item=inventory.find(i=>Number(i.id)===Number($('stockAdjustmentInventory')?.value));
  const kind=$('stockAdjustmentKind')?.value||'waste';
  const entered=Number($('stockAdjustmentQty')?.value);
  if($('stockAdjustmentQtyLabel'))$('stockAdjustmentQtyLabel').textContent=kind==='count_correction'?'Counted stock quantity':'Quantity to remove';
  if(!item||!Number.isFinite(entered)||entered<0){out.textContent='Choose an item and enter the quantity.';return}
  const before=Number(item.quantity),after=kind==='count_correction'?entered:before-entered;
  if(after<0){out.innerHTML='<strong class="negative">This would remove more than the available stock.</strong>';return}
  const delta=after-before,impact=delta*Number(item.unit_cost||0);
  const selectedLot=stockAdjustmentLots.find(x=>Number(x.id)===Number($('stockAdjustmentLot')?.value));
  const lotCopy=selectedLot?` • exact lot <strong>${esc(stockAdjustmentLotCode(selectedLot))}</strong>`:(kind==='count_correction'?' • whole-item reconciliation':' • automatic lot reconciliation');
  out.innerHTML=`Current <strong>${num(before,4)} ${esc(item.unit)}</strong> → after adjustment <strong>${num(after,4)} ${esc(item.unit)}</strong> • estimated stock-value change <strong class="${impact<0?'negative':impact>0?'positive':''}">${money(impact)}</strong>${lotCopy}`;
}
async function loadStockAdjustments(isCurrent=inventoryReadGuard()){
  const list=$('stockAdjustmentList');if(!list)return[];
  try{
    const rows=await api('/api/inventory/adjustments',{},{isCurrent});
    if(!isCurrent())return[];
    const nodes=rows.map(r=>{
      const d=document.createElement('div');d.className='listRow';
      const delta=Number(r.quantity_delta);
      const when=r.created_at?new Date(r.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'}):'';
      const lots=Array.isArray(r.lot_allocations)?r.lot_allocations:[];
      const lotCopy=lots.length
        ?' • lots '+lots.map(x=>`${esc(x.lot_code||('Lot '+x.lot_id))} × ${num(x.quantity_removed,4)}`).join(', ')
        :Number(r.untracked_quantity_delta||0)!==0?' • legacy/untracked '+(Number(r.untracked_quantity_delta)>0?'+':'')+num(r.untracked_quantity_delta,4):'';
      d.innerHTML=`<div class="rowMain"><strong>${esc(r.item)} · ${esc(stockAdjustmentKindLabel(r.adjustment_kind))}</strong><small>${num(r.before_quantity,4)} → ${num(r.after_quantity,4)} ${esc(r.unit)}${lotCopy}${r.note?' • '+esc(r.note):''}${when?' • '+esc(when):''}</small></div><div class="rowRight"><span class="${delta<0?'negative':delta>0?'positive':''}">${delta>0?'+':''}${num(delta,4)} ${esc(r.unit)}</span><small>${money(r.estimated_value_delta)}</small></div>`;
      return d;
    });
    list.replaceChildren(...(nodes.length?nodes:[emptyRow('No stock adjustments recorded yet.')]));
    return rows;
  }catch(error){
    if(!isCurrent())return[];
    list.replaceChildren(emptyRow(error.message||'Stock adjustment history could not be loaded.'));
    return[];
  }
}
function wasteReasonLabel(kind){
  return({waste:'Waste',spoilage:'Spoilage',expired:'Expired',damaged:'Damaged / broken',other_loss:'Other loss'})[kind]||kind;
}
function wasteQuantitySummary(rows=[]){
  return (rows||[]).map(x=>`${num(x.quantity,4)} ${esc(x.unit)}`).join(' • ')||'No recorded loss quantity';
}
function renderWasteAnalytics(report={}){
  const summary=$('wasteAnalyticsSummary'),reasons=$('wasteReasonList'),top=$('wasteTopItems'),details=$('wasteDetailList'),policy=$('wasteEvidencePolicy');
  if(!summary||!reasons||!top||!details||!policy)return;
  const s=report.summary||{};
  summary.innerHTML=`<strong>${money(s.value_loss||0)} recorded loss value</strong> • ${num(s.events||0,0)} event(s) • ${num(s.items_affected||0,0)} item(s)<br><span class="muted">${wasteQuantitySummary(s.quantities_by_unit||[])}</span>`;
  const reasonNodes=(report.by_reason||[]).map(row=>{
    const d=document.createElement('div');d.className='listRow';
    d.innerHTML=`<div class="rowMain"><strong>${esc(row.label||wasteReasonLabel(row.adjustment_kind))}</strong><small>${num(row.events||0,0)} event(s)</small></div><div class="rowRight"><span class="negative">${money(row.value_loss||0)}</span><small>${Number(row.share_of_loss_value_pct||0).toFixed(1)}% of recorded loss value</small></div>`;
    return d;
  });
  reasons.replaceChildren(...(reasonNodes.length?reasonNodes:[emptyRow('No loss reasons in this period.')]));
  const topNodes=(report.top_items||[]).slice(0,8).map(row=>{
    const d=document.createElement('div');d.className='listRow';
    const p=row.comparison?.purchase_evidence,u=row.comparison?.usage_evidence;
    const evidence=[];
    if(p?.status==='RECORDED_PURCHASES_PRESENT')evidence.push(`recorded purchases ${money(p.value)}`);
    if(u?.status==='RECORDED_USAGE_PRESENT')evidence.push(`recorded usage ${num(u.quantity,4)} ${esc(row.unit)}`);
    d.innerHTML=`<div class="rowMain"><strong>${esc(row.item)}</strong><small>${num(row.quantity_loss,4)} ${esc(row.unit)} lost • ${num(row.events||0,0)} event(s)${evidence.length?' • '+evidence.join(' • '):''}</small></div><span class="negative">${money(row.value_loss||0)}</span>`;
    return d;
  });
  top.replaceChildren(...(topNodes.length?topNodes:[emptyRow('No wasted items in this period.')]));
  const detailNodes=(report.details||[]).slice(0,20).map(row=>{
    const d=document.createElement('div');d.className='listRow';
    const lots=Array.isArray(row.lot_allocations)?row.lot_allocations:[];
    const lotCopy=lots.length?' • '+lots.map(x=>esc(x.lot_code||('Lot '+x.lot_id))).join(', '):'';
    const when=row.created_at?new Date(row.created_at).toLocaleString('en-PH',{timeZone:'Asia/Manila'}):'';
    d.innerHTML=`<div class="rowMain"><strong>${esc(row.item)} · ${esc(row.label||wasteReasonLabel(row.adjustment_kind))}</strong><small>${num(row.quantity_loss,4)} ${esc(row.unit)}${lotCopy}${row.note?' • '+esc(row.note):''}${when?' • '+esc(when):''}</small></div><span class="negative">${money(row.value_loss||0)}</span>`;
    return d;
  });
  details.replaceChildren(...(detailNodes.length?detailNodes:[emptyRow('No recent loss evidence in this period.')]));
  const dp=report.denominator_policy||{};
  policy.innerHTML=`<strong>Comparison evidence</strong><br><span class="muted">${esc(dp.note||'Purchase and usage evidence is shown when available, but no waste rate is invented without a complete denominator.')}</span>`;
  if($('wastePeriod7'))$('wastePeriod7').classList.toggle('active',Number(report.days||wasteAnalyticsDays)===7);
  if($('wastePeriod30'))$('wastePeriod30').classList.toggle('active',Number(report.days||wasteAnalyticsDays)===30);
}
async function loadWasteAnalytics(days=wasteAnalyticsDays,isCurrent=inventoryReadGuard()){
  wasteAnalyticsDays=Number(days)===30?30:7;
  try{
    const report=await api(`/api/inventory/waste-analytics?days=${wasteAnalyticsDays}`,{},{isCurrent});
    if(!isCurrent())return null;
    renderWasteAnalytics(report);
    return report;
  }catch(error){
    if(!isCurrent())return null;
    const summary=$('wasteAnalyticsSummary');
    if(summary)summary.textContent=error.message||'Waste analytics could not be loaded.';
    return null;
  }
}
function fillConsumableRuleInventory(){
  const select=$('consumableInventoryId');if(!select)return;
  const items=inventory.filter(i=>(i.inventory_type||'ingredient')!=='ingredient');
  select.innerHTML=items.length
    ?'<option value="">Choose a consumable</option>'+items.map(i=>`<option value="${i.id}">${esc(i.item)} — ${num(i.quantity,4)} ${esc(i.unit)}</option>`).join('')
    :'<option value="">Add non-ingredient stock first</option>';
}
function consumableRuleLabel(r){
  const scope={all:'Pickup & delivery',pickup:'Pickup only',delivery:'Delivery only'}[r.fulfilment_scope]||r.fulfilment_scope;
  const basis=r.usage_basis==='per_item'?'per ordered item':'per order';
  return `${num(r.quantity_used,4)} ${esc(r.unit)} ${basis} • ${esc(scope)}`;
}
async function loadConsumableRules(isCurrent=inventoryReadGuard()){
  const list=$('consumableRuleList');if(!list)return[];
  try{
    const rows=await api('/api/inventory/consumable-rules',{},{isCurrent});
    if(!isCurrent())return[];
    const nodes=rows.map(r=>{
      const d=document.createElement('div');d.className='listRow';
      d.innerHTML=`<div class="rowMain"><strong>${esc(r.item)}</strong><small>${consumableRuleLabel(r)} • stock ${num(r.stock_quantity,4)} ${esc(r.unit)}</small></div><button type="button" class="miniBtn">Remove</button>`;
      d.querySelector('button').onclick=async()=>{
        const write=beginInventoryWrite(list);if(!write)return;
        try{await api(`/api/inventory/consumable-rules/${r.id}`,{method:'DELETE'});if(!write.accept())return;await loadConsumableRules()}catch(error){if(write.isCurrent())alert(error.message)}finally{write.finish()}
      };
      return d;
    });
    list.replaceChildren(...(nodes.length?nodes:[emptyRow('No automatic consumable rules yet.')]));
    return rows;
  }catch(error){
    if(!isCurrent())return[];
    list.replaceChildren(emptyRow(error.message||'Consumable rules could not be loaded.'));
    return[];
  }
}
async function loadRemittances(){const isCurrent=merchantReadGuard();const rows=await cachedJson('/api/remittances','remittances');if(!isCurrent())return;$('remittanceList').replaceChildren(...(rows.length?rows.map(remitRow):[emptyRow('No remittances recorded yet.')]))}
async function loadDay(){const isCurrent=merchantReadGuard();const d=await cachedJson('/api/day-status','day_status');if(!isCurrent())return;$('dayStatusDate').textContent=d.business_date;$('openingCashShown').textContent=money(d.opening_cash);$('expectedCashShown').textContent=money(d.expected_cash);$('openResult').textContent=d.has_opening?'Opening cash is recorded for today.':'Set opening cash before closing the day.';if(d.closing)$('closeResult').innerHTML=`Closed: actual ${money(d.closing.actual_cash)} • <strong class="${Number(d.closing.variance)<0?'negative':Number(d.closing.variance)>0?'positive':''}">difference ${money(d.closing.variance)}</strong>`}
async function loadBudget(){const isCurrent=merchantReadGuard();const b=await cachedJson('/api/budget','budget');if(!isCurrent())return;$('budgetPersonalDaily').value=Number(b.personal_daily_limit||0);$('budgetPersonalWeekly').value=Number(b.personal_weekly_limit||0);$('budgetBusinessDaily').value=Number(b.business_daily_limit||0);$('budgetMinimum').value=Number(b.min_available_warning||0)}
async function loadAnalysis(days){const isCurrent=merchantReadGuard(),a=await cachedJson(`/api/analysis?days=${days}`,`analysis_${days}`);if(!isCurrent())return;$(`analysis${days}Totals`).textContent=`Business ${money(a.totals.business)} • Personal ${money(a.totals.personal)} • Sales ${money(a.totals.sales)} • Support ${money(a.totals.received)}`;$(`analysis${days}`).replaceChildren(...analysisRows(a))}

function productCard(p){
  const d=document.createElement('div');d.className='productCard';const recipe=p.recipe||[];const shortage=recipe.filter(r=>Number(r.stock_quantity)<Number(r.quantity));const batch=p.recipe_batch;const raw=p.recipe_batch_components||[];
  const batchCopy=batch?`${num(batch.yield_quantity,4)} ${esc(batch.yield_unit)} batch → ${num(batch.sale_units_per_batch,2)} × ${num(batch.selling_quantity,4)} ${esc(batch.selling_unit)} sale units`:'Legacy per-portion recipe';
  const recipeCopy=raw.length?raw.map(r=>`${esc(r.item)} ${num(r.batch_quantity,4)} ${esc(r.batch_unit)}${r.percentage!=null?' · '+num(r.percentage,1)+'%':''}`).join(' • '):(recipe.length?recipe.map(r=>`${esc(r.item)} ${num(r.quantity,4)} ${esc(r.unit)} / sale unit`).join(' • '):'No recipe / ingredient cost set');
  const dc=p.direct_food_cost_estimate||{},pickup=dc.pickup||{},delivery=dc.delivery||{};
  const pickupCost=Number(p.estimated_direct_food_cost_pickup??p.estimated_unit_cost??0),deliveryCost=Number(p.estimated_direct_food_cost_delivery??p.estimated_unit_cost??0);
  d.innerHTML=`<div class="productTop"><div><strong>${esc(p.name)}</strong><small>${esc(p.category)} • Prepared recipe • ${p.active?'Active':'Inactive'}</small></div><strong>${money(p.selling_price)}</strong></div><div class="batchSummary">${batchCopy}</div><div class="productNumbers"><span>Ingredient cost <b>${money(p.estimated_unit_cost)}</b></span><span>Pickup direct cost <b>${money(pickupCost)}</b></span><span>Delivery direct cost <b>${money(deliveryCost)}</b></span></div><div class="recipeMini">${recipeCopy}</div><div class="recipeMini">Configured direct consumables / sold item: pickup ${money(pickup.direct_consumable_per_item||0)} • delivery ${money(delivery.direct_consumable_per_item||0)}${Number(pickup.direct_consumable_per_order||0)>0||Number(delivery.direct_consumable_per_order||0)>0?` • per-order consumables: pickup ${money(pickup.direct_consumable_per_order||0)} / delivery ${money(delivery.direct_consumable_per_order||0)}`:''}</div>${shortage.length?`<div class="shortageText">Low for one sale unit: ${shortage.map(x=>esc(x.item)).join(', ')}</div>`:''}<div class="productActions"><button class="miniBtn editProduct" type="button">Edit</button><button class="miniBtn editRecipe" type="button">Recipe</button><button class="miniBtn toggleProduct" type="button">${p.active?'Deactivate':'Activate'}</button></div>`;
  d.querySelector('.editProduct').onclick=()=>editProduct(p);d.querySelector('.editRecipe').onclick=()=>selectRecipeProduct(p.id);d.querySelector('.toggleProduct').onclick=()=>toggleProduct(p);return d;
}
function setQuickSaleProductState(state){
  const select=$('sellProduct'),available=state==='ready';
  select.disabled=!available;
  $('sellSubmit').disabled=!available;
  $('sellManageProducts').classList.toggle('hidden',state!=='empty');
  $('sellRetryProducts').classList.toggle('hidden',state!=='error');
  if(available)return;
  const label=state==='loading'?'Loading prepared products…':state==='error'?'Products unavailable':'No active prepared products';
  select.replaceChildren(new Option(label,''));
  $('sellPreview').textContent=state==='empty'?'Add or activate a prepared product to record a sale.':
    state==='error'?'Prepared products could not be loaded.':label;
}
function selectedQuickSaleProduct(){
  const select=$('sellProduct');
  if(select.disabled||!select.value)return null;
  return products.find(p=>String(p.id)===select.value&&p.active&&(p.product_kind||'prepared_recipe')==='prepared_recipe');
}
function fillProductSelects(previousSaleProduct){
  const prepared=products.filter(p=>(p.product_kind||'prepared_recipe')==='prepared_recipe');
  const active=prepared.filter(p=>p.active);
  const select=$('sellProduct');
  if(active.length){
    select.replaceChildren(...active.map(p=>new Option(p.name+' — '+money(p.selling_price),String(p.id))));
    if(active.some(p=>String(p.id)===previousSaleProduct))select.value=previousSaleProduct;
  }
  setQuickSaleProductState(active.length?'ready':'empty');
  $('recipeProduct').innerHTML=prepared.length?prepared.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join(''):'<option value="">Create a prepared product first</option>';
  const removedSelect=$('preparedRemovalProduct');
  if(removedSelect){
    const previous=removedSelect.value;
    removedSelect.replaceChildren(...(prepared.length?prepared.map(p=>new Option(p.name,String(p.id))):[new Option('Create a prepared product first','')]));
    if(prepared.some(p=>String(p.id)===previous))removedSelect.value=previous;
    updatePreparedRemovalPreview();
  }
  updateSellPreview();if(prepared.length&&!$('recipeProduct').value)$('recipeProduct').value=String(prepared[0].id);
}
function fillIngredientSelect(){const ingredients=inventory.filter(i=>(i.inventory_type||'ingredient')==='ingredient');$('recipeIngredient').innerHTML=ingredients.length?ingredients.map(i=>`<option value="${i.id}">${esc(i.item)} — ${num(i.quantity)} ${esc(i.unit)}</option>`).join(''):'<option value="">Add ingredient stock first</option>'}
async function ensureAllergenCatalog(){
  if(allergenCatalog.length)return allergenCatalog;
  const data=await api('/api/food/allergens/catalog');
  allergenCatalog=Array.isArray(data?.allergens)?data.allergens:[];
  return allergenCatalog;
}
function renderAllergenChecks(hostId,name,selected=[]){
  const host=$(hostId);if(!host)return;
  const set=new Set(selected||[]);
  host.innerHTML=allergenCatalog.map(a=>`<label class="allergenCheck"><input type="checkbox" name="${esc(name)}" value="${esc(a.code)}" ${set.has(a.code)?'checked':''}><span>${esc(a.label)}</span></label>`).join('');
}
function checkedAllergens(name){
  return [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(x=>x.value);
}
function allergenNames(codes=[]){
  const byCode=new Map(allergenCatalog.map(x=>[x.code,x.label]));
  return (codes||[]).map(code=>byCode.get(code)||code);
}
async function fillIngredientAllergenEditor(isCurrent=merchantReadGuard()){
  const select=$('ingredientAllergenInventory');if(!select)return;
  await ensureAllergenCatalog();
  if(!isCurrent())return;
  const ingredients=inventory.filter(i=>(i.inventory_type||'ingredient')==='ingredient');
  const previous=select.value;
  select.innerHTML=ingredients.length?'<option value="">Choose an ingredient</option>'+ingredients.map(i=>`<option value="${i.id}">${esc(i.item)}</option>`).join(''):'<option value="">Add Ingredient stock first</option>';
  if(previous&&ingredients.some(i=>String(i.id)===String(previous)))select.value=previous;
  renderAllergenChecks('ingredientContainsGrid','ingredientContains',[]);
  renderAllergenChecks('ingredientMayContainGrid','ingredientMayContain',[]);
  if(select.value)await loadIngredientAllergens(isCurrent);
}
async function loadIngredientAllergens(readCurrent=inventoryReadGuard()){
  const id=Number($('ingredientAllergenInventory')?.value);
  const isCurrent=()=>readCurrent()&&id===Number($('ingredientAllergenInventory')?.value);
  if(!Number.isInteger(id)){
    renderAllergenChecks('ingredientContainsGrid','ingredientContains',[]);
    renderAllergenChecks('ingredientMayContainGrid','ingredientMayContain',[]);
    if($('ingredientAllergenNote'))$('ingredientAllergenNote').value='';
    return;
  }
  const data=await api(`/api/inventory/${id}/allergens`,{},{isCurrent});
  if(!isCurrent())return;
  renderAllergenChecks('ingredientContainsGrid','ingredientContains',data.contains||[]);
  renderAllergenChecks('ingredientMayContainGrid','ingredientMayContain',data.may_contain||[]);
  $('ingredientAllergenNote').value=data.note||'';
}
function fillProductAllergenSelect(){
  const select=$('allergenProduct');if(!select)return;
  const prepared=products.filter(p=>(p.product_kind||'prepared_recipe')==='prepared_recipe');
  const previous=select.value;
  select.innerHTML=prepared.length?'<option value="">Choose a product</option>'+prepared.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join(''):'<option value="">Create a prepared product first</option>';
  if(previous&&prepared.some(p=>String(p.id)===String(previous)))select.value=previous;
}
function renderProductAllergenSummary(summary){
  currentProductAllergenSummary=summary||null;
  const out=$('productAllergenDerived'),state=$('productAllergenReviewState');
  if(!out||!state)return;
  if(!summary){
    out.textContent='Choose a prepared product to review its allergen information.';
    state.textContent='Allergen review status will appear here.';
    renderAllergenChecks('productCrossContactGrid','productCrossContact',[]);
    return;
  }
  const contains=allergenNames(summary.contains),may=allergenNames(summary.may_contain),cross=allergenNames(summary.cross_contact);
  out.innerHTML=`<strong>Derived from recipe evidence</strong><br>Contains: <b>${esc(contains.join(', ')||'None declared')}</b><br>May contain: <b>${esc(may.join(', ')||'None declared')}</b><br>Cross-contact risk: <b>${esc(cross.join(', ')||'None declared')}</b><br><span class="muted">No allergen is inferred from an ingredient or product name.</span>`;
  state.innerHTML=summary.review_current
    ?`<strong class="positive">Reviewed for revision ${Number(summary.revision)}</strong><br><span class="muted">This allergen evidence is current. A later recipe/evidence change requires another review.</span>`
    :`<strong class="negative">Review required · revision ${Number(summary.revision)}</strong><br><span class="muted">Review this evidence before publishing prepared food to the Storefront.</span>`;
  renderAllergenChecks('productCrossContactGrid','productCrossContact',summary.cross_contact||[]);
  if($('productCrossContactNote'))$('productCrossContactNote').value=summary.cross_contact_note||'';
}
async function loadProductAllergens(){
  const id=Number($('allergenProduct')?.value);
  await ensureAllergenCatalog();
  if(!Number.isInteger(id)){renderProductAllergenSummary(null);return}
  const summary=await api(`/api/products/${id}/allergens`);
  renderProductAllergenSummary(summary);
}

async function loadProducts(){
  const isCurrent=merchantReadGuard(),previousSaleProduct=$('sellProduct').value;
  setQuickSaleProductState('loading');
  let rows;
  try{
    rows=await cachedJson('/api/products','products');
    if(!Array.isArray(rows))throw new Error('Invalid prepared product list.');
  }catch(error){
    if(isCurrent()&&!error.staleMerchantRead)setQuickSaleProductState('error');
    throw error;
  }
  if(!isCurrent())return;
  products=rows;
  const prepared=rows.filter(p=>(p.product_kind||'prepared_recipe')==='prepared_recipe');
  $('productList').replaceChildren(...(prepared.length?prepared.map(productCard):[emptyRow('Create the first prepared product.')]));
  fillProductSelects(previousSaleProduct);
  fillProductAllergenSelect();
  syncRecipeDraftFromSelected();
  if($('allergenProduct')?.value)await loadProductAllergens();
}
function updateSellPreview(){
  const product=selectedQuickSaleProduct();
  if(!product)return;
  const quantity=Math.max(0,Number($('sellQty').value||1));
  const revenue=product.selling_price*quantity,cost=product.estimated_unit_cost*quantity,gross=revenue-cost;
  $('sellPreview').innerHTML=`Revenue <strong>${money(revenue)}</strong> • ingredient cost <strong>${money(cost)}</strong> • estimated gross <strong class="${gross>=0?'positive':'negative'}">${money(gross)}</strong>`;
}
function recipeState(){
  const yieldBase=toBase($('recipeYieldQty')?.value,$('recipeYieldUnit')?.value);
  const sellBase=toBase($('recipeSellQty')?.value,$('recipeSellUnit')?.value);
  if(!yieldBase||!sellBase||yieldBase.family!==sellBase.family||sellBase.qty>yieldBase.qty)return null;
  return{yieldBase,sellBase,saleUnits:yieldBase.qty/sellBase.qty};
}
function renderRecipeDraft(){
  if(!recipeDraft.length){$('recipeDraftList').replaceChildren(emptyRow('Add the ingredients used in one finished batch.'));return}
  const state=recipeState();
  const nodes=recipeDraft.map((c,idx)=>{const inv=inventory.find(i=>Number(i.id)===Number(c.inventory_id)),base=toBase(c.quantity,c.unit),cost=base?base.qty*Number(inv?.unit_cost||0):0,pct=state&&base?.family===state.yieldBase.family?base.qty/state.yieldBase.qty*100:null;const d=document.createElement('div');d.className='listRow';d.innerHTML=`<div class="rowMain"><strong>${esc(inv?.item||'Ingredient')}</strong><small>${num(c.quantity,4)} ${esc(c.unit)}${pct!=null?' · '+num(pct,1)+'% of compatible batch measure':''} • batch cost ${money(cost)}</small></div><button class="miniBtn" type="button">Remove</button>`;d.querySelector('button').onclick=()=>{recipeDraft.splice(idx,1);renderRecipeDraft();updateRecipeCost()};return d});$('recipeDraftList').replaceChildren(...nodes)
}
function updateRecipeCost(){
  const state=recipeState();
  if(!state){$('recipeCostPreview').textContent='Finished batch and selling quantity must use compatible units, and the selling quantity cannot exceed the batch.';renderRecipeDraft();return}
  const batchCost=recipeDraft.reduce((sum,c)=>{const inv=inventory.find(i=>Number(i.id)===Number(c.inventory_id)),base=toBase(c.quantity,c.unit);return sum+(base?base.qty*Number(inv?.unit_cost||0):0)},0);
  const perSale=state.saleUnits>0?batchCost/state.saleUnits:0;
  $('recipeCostPreview').innerHTML=`Batch makes <strong>${num(state.saleUnits,2)}</strong> sale unit(s) • batch ingredient cost <strong>${money(batchCost)}</strong> • cost per sale unit <strong>${money(perSale)}</strong>`;renderRecipeDraft()
}
function syncRecipeDraftFromSelected(){
  const p=products.find(x=>x.id===Number($('recipeProduct').value));if(!p){recipeDraft=[];renderRecipeDraft();updateRecipeCost();return}
  if(p.recipe_batch){
    $('recipeYieldQty').value=Number(p.recipe_batch.yield_quantity);syncUnitSelect('recipeYieldUnit',p.recipe_batch.yield_unit);
    $('recipeSellQty').value=Number(p.recipe_batch.selling_quantity);syncUnitSelect('recipeSellUnit',p.recipe_batch.selling_unit);
    recipeDraft=(p.recipe_batch_components||[]).map(r=>({inventory_id:Number(r.inventory_id),quantity:Number(r.batch_quantity),unit:r.batch_unit}));
  }else{
    $('recipeYieldQty').value=1;$('recipeYieldUnit').value='unit';$('recipeSellQty').value=1;$('recipeSellUnit').value='unit';
    recipeDraft=(p.recipe||[]).map(r=>({inventory_id:Number(r.inventory_id),quantity:Number(r.quantity),unit:r.unit||'unit'}));
  }
  renderRecipeDraft();updateRecipeCost()
}
function selectRecipeProduct(id){setView('Menu');$('recipeProduct').value=String(id);syncRecipeDraftFromSelected();$('recipeEditor').scrollIntoView({behavior:'smooth',block:'start'})}
function editProduct(p){setView('Menu');$('productId').value=p.id;$('productKind').value=p.product_kind||'prepared_recipe';$('productName').value=p.name;$('productCategory').value=p.category;$('productPrice').value=Number(p.selling_price);$('productActive').checked=Boolean(p.active);$('productFormTitle').textContent='Edit prepared product';$('productSave').textContent='Save changes';$('productCancel').classList.remove('hidden');$('productForm').scrollIntoView({behavior:'smooth',block:'start'})}
function resetProductForm(){$('productForm').reset();$('productId').value='';$('productKind').value='prepared_recipe';$('productCategory').value='Food';$('productActive').checked=true;$('productFormTitle').textContent='Create prepared product';$('productSave').textContent='Create prepared product';$('productCancel').classList.add('hidden');$('productMessage').textContent=''}
async function toggleProduct(p){try{await api(`/api/products/${p.id}`,{method:'PATCH',body:JSON.stringify({active:!p.active})});await loadProducts()}catch(e){alert(e.message)}}

const preparedRemovalReasons=Object.freeze({
  owner_consumption:'Owner consumption / personal use',
  damaged:'Damaged prepared food',
  spoilage:'Spoiled prepared food',
  quality_rejected:'Failed quality control'
});
function updatePreparedRemovalPreview(){
  const output=$('preparedRemovalPreview');
  if(!output)return;
  const product=products.find(p=>Number(p.id)===Number($('preparedRemovalProduct')?.value));
  const qty=Number($('preparedRemovalQty')?.value);
  if(!product||!Number.isFinite(qty)||qty<=0){
    output.textContent='Choose a prepared product and portion quantity.';
    return;
  }
  const cost=Number(product.estimated_unit_cost||0)*qty;
  const isOwner=$('preparedRemovalReason')?.value==='owner_consumption';
  output.innerHTML='Remove <strong>'+num(qty,4)+'</strong> × '+esc(product.name)+
    ' • estimated ingredient cost <strong>'+money(cost)+'</strong> • sale revenue <strong>'+money(0)+'</strong> • cash movement <strong>'+money(0)+'</strong>'+
    '<br><small>'+esc(isOwner?'Personal-use / owner draw, not operating waste.':'Prepared food loss / quality waste; not a sale.')+'</small>';
}
async function loadPreparedRemovals(){
  const isCurrent=merchantReadGuard();
  const data=await cachedJson('/api/prepared-product-removals','prepared_removals');
  if(!isCurrent())return;
  const entries=Array.isArray(data?.entries)?data.entries:[];
  const reasons=Array.isArray(data?.summary_30d)?data.summary_30d:[];
  const owner=reasons.filter(r=>r.removal_reason==='owner_consumption');
  const loss=reasons.filter(r=>r.removal_reason!=='owner_consumption');
  const total=(rows,key)=>rows.reduce((sum,r)=>sum+Number(r[key]||0),0);
  const summary=$('preparedRemovalSummary');
  if(summary)summary.textContent='Last 30 days: owner use '+num(total(owner,'portions'),4)+
    ' portions / '+money(total(owner,'estimated_cost'))+
    ' noncash personal cost • quality/damage/spoilage '+num(total(loss,'portions'),4)+
    ' portions / '+money(total(loss,'estimated_cost'))+' noncash product loss.';
  const nodes=entries.slice(0,25).map(item=>{
    const node=document.createElement('div');node.className='listRow';
    const label=preparedRemovalReasons[item.removal_reason]||item.removal_reason;
    const date=new Date(item.occurred_at).toLocaleString('en-PH',{timeZone:'Asia/Manila',dateStyle:'medium',timeStyle:'short'});
    node.innerHTML='<div class="rowMain"><strong>'+num(item.quantity,4)+' × '+esc(item.product_name_snapshot)+
      '</strong><small>'+esc(label)+' • '+esc(date)+(item.note?' • '+esc(item.note):'')+
      '</small></div><div class="rowRight"><strong>'+money(item.estimated_cost)+
      '</strong><small>No sale / no cash</small></div>';
    return node;
  });
  $('preparedRemovalList')?.replaceChildren(...(nodes.length?nodes:[emptyRow('No prepared portions removed without sale yet.')]));
}

async function loadProductSales(){
  const list=$('productSaleList');
  if(!list)return[];
  const generation=++productSalesHistoryGeneration,guard=merchantReadGuard();
  const active=()=>guard()&&generation===productSalesHistoryGeneration;
  list.replaceChildren(emptyRow('Loading recent Quick Sales…'));
  try{
    // Never accept a browser-cached empty/304 history after posting new sales.
    // This read is business-bound and does not regenerate or repost transactions.
    const rows=await api('/api/product-sales',{cache:'no-store'},{isCurrent:active});
    if(!active())return[];
    if(!Array.isArray(rows))throw new Error('Quick Sale history returned an invalid response.');
    const nodes=rows.slice(0,30).map(s=>{
      const d=document.createElement('div');d.className='listRow';
      const margin=Number(s.revenue)>0?Number(s.gross_profit)/Number(s.revenue)*100:0;
      d.innerHTML=`<div class="rowMain"><strong>${num(s.quantity)} × ${esc(s.product_name_snapshot)}</strong><small>${esc(accountLabel(s.account))} • cost ${money(s.estimated_cogs)} • margin ${margin.toFixed(1)}%</small></div><div class="rowRight"><span>${money(s.revenue)}</span><small class="positive">gross ${money(s.gross_profit)}</small></div>`;
      return d;
    });
    list.replaceChildren(...(nodes.length?nodes:[emptyRow('No Quick Sale records for this business yet.')]));
    return rows;
  }catch(error){
    // An old business/session must never overwrite a newer Merchant's history.
    if(!active())return[];
    const message=emptyRow('Quick Sale history could not be loaded. '+(error.message||'Check your connection.'));
    const retry=document.createElement('button');
    retry.type='button';retry.className='secondary';retry.textContent='Retry sales history';
    retry.addEventListener('click',()=>loadProductSales().catch(e=>console.error(e)));
    list.replaceChildren(message,retry);
    return[];
  }
}
function profitRows(report){const nodes=[];for(const p of report.products||[]){const d=document.createElement('div');d.className='listRow';d.innerHTML=`<div class="rowMain"><strong>${esc(p.name)}</strong><small>Quick sale history · ${num(p.quantity)} portions • revenue ${money(p.revenue)} • ingredient cost ${money(p.cogs)}</small></div><div class="rowRight"><span class="${Number(p.gross_profit)>=0?'positive':'negative'}">${money(p.gross_profit)}</span><small>${Number(p.margin_pct).toFixed(1)}%</small></div>`;nodes.push(d)}
  const orders=report.completed_order_direct_cost?.orders||[];
  for(const o of orders.slice(0,8)){const d=document.createElement('div');d.className='listRow';d.innerHTML=`<div class="rowMain"><strong>${esc(o.order_number||('Order #'+o.order_id))} · ${esc(o.fulfilment_method||'order')}</strong><small>Ingredient ${money(o.ingredient_cost)} • packaging/direct consumables ${money(o.direct_consumable_cost)} • direct food cost ${money(o.direct_food_cost)}</small></div><div class="rowRight"><span class="${Number(o.direct_gross_profit)>=0?'positive':'negative'}">${money(o.direct_gross_profit)}</span><small>${Number(o.direct_margin_pct).toFixed(1)}%</small></div>`;nodes.push(d)}
  return nodes.length?nodes:[emptyRow('No quick sales or completed-order cost evidence in this period.')]}
async function loadProfitability(days){const isCurrent=merchantReadGuard(),r=await cachedJson(`/api/product-profitability?days=${days}`,`profit_${days}`);if(!isCurrent())return;const o=r.completed_order_direct_cost?.totals||{};const quick=`${num(r.totals.portions)} quick-sale portion(s) • revenue ${money(r.totals.revenue)} • historical ingredient cost ${money(r.totals.cogs)}`;const order=`${num(o.orders||0)} completed order(s) • merchandise revenue ${money(o.revenue)} • ingredients ${money(o.ingredient_cost)} • packaging/direct consumables ${money(o.direct_consumable_cost)} • direct food cost ${money(o.direct_food_cost)} • direct gross ${money(o.direct_gross_profit)} • margin ${Number(o.direct_margin_pct||0).toFixed(1)}%`;$(`profit${days}Totals`).textContent=quick+' | '+order;$(`profit${days}List`).replaceChildren(...profitRows(r))}

async function refreshCurrentMerchantView(){
  if(!isMerchantBaseActive())return;
  const visible=[...document.querySelectorAll('.view')].find(v=>!v.classList.contains('hidden'));
  const name=visible?.id?.replace(/^view/,'')||'Dashboard';
  try{
    if(name==='Dashboard'){invalidateMerchantToday();await loadMerchantToday({force:true});return}
    if(name==='Stock'){
      if(stockToolActive)await refreshStockTool(stockToolActive);
      return;
    }
    await loadMerchantView(name);
  }catch(error){if(!error.staleMerchantRead)console.error(error)}
}
if($('refreshBtn'))$('refreshBtn').onclick=refreshCurrentMerchantView;
if($('restockRefresh'))$('restockRefresh').onclick=()=>refreshStockTool('restock');
if($('wastePeriod7'))$('wastePeriod7').onclick=()=>loadWasteAnalytics(7);
if($('wastePeriod30'))$('wastePeriod30').onclick=()=>loadWasteAnalytics(30);
if($('lotRefresh'))$('lotRefresh').onclick=()=>loadInventoryLots();

$('txForm').addEventListener('submit',async e=>{e.preventDefault();$('txMessage').textContent='Saving…';try{await api('/api/transactions',{method:'POST',body:JSON.stringify({type:$('type').value,amount:Number($('amount').value),category:$('category').value||'Other',account:$('account').value,note:$('note').value})});e.target.reset();$('account').value='cash';$('txMessage').textContent='Saved.';invalidateMerchantToday();setView('Dashboard')}catch(err){$('txMessage').textContent=err.message}});
$('stockAdjustmentInventory')?.addEventListener('change',async()=>{await loadStockAdjustmentLots();updateStockAdjustmentPreview()});
$('stockAdjustmentKind')?.addEventListener('change',async()=>{await loadStockAdjustmentLots();updateStockAdjustmentPreview()});
$('stockAdjustmentLot')?.addEventListener('change',updateStockAdjustmentPreview);
$('stockAdjustmentQty')?.addEventListener('input',updateStockAdjustmentPreview);
$('stockAdjustmentForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const write=beginInventoryWrite($('stockAdjustmentForm'));if(!write)return;try{const out=$('stockAdjustmentMessage');if(out)out.textContent='Saving…';
  try{
    const result=await api('/api/inventory/adjustments',{method:'POST',body:JSON.stringify({
      inventory_id:Number($('stockAdjustmentInventory').value),
      adjustment_kind:$('stockAdjustmentKind').value,
      quantity:Number($('stockAdjustmentQty').value),
      lot_id:$('stockAdjustmentLot').value?Number($('stockAdjustmentLot').value):null,
      note:$('stockAdjustmentNote').value
    })});if(!write.accept())return;
    if(out)out.textContent=`Saved. New stock: ${num(result.inventory.quantity,4)} ${result.inventory.unit}.`;
    $('stockAdjustmentQty').value='';
    $('stockAdjustmentNote').value='';
    await refreshStockTool('adjustments');if(!write.isCurrent())return;
    await loadStockAdjustmentLots();if(!write.isCurrent())return;
    invalidateMerchantToday();
    updateStockAdjustmentPreview();
  }catch(error){if(!write.isCurrent())return;if(out)out.textContent=error.message}
}finally{write.finish()}
});
$('consumableRuleForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const write=beginInventoryWrite($('consumableRuleForm'));if(!write)return;try{const out=$('consumableRuleMessage');if(out)out.textContent='Saving…';
  try{
    await api('/api/inventory/consumable-rules',{method:'POST',body:JSON.stringify({
      inventory_id:Number($('consumableInventoryId').value),
      fulfilment_scope:$('consumableScope').value,
      usage_basis:$('consumableBasis').value,
      quantity_used:Number($('consumableQty').value)
    })});if(!write.accept())return;
    if(out)out.textContent='Consumable rule saved.';
    $('consumableQty').value=1;
    await loadConsumableRules();
  }catch(error){if(!write.isCurrent())return;if(out)out.textContent=error.message}
}finally{write.finish()}
});
$('storageInventoryId')?.addEventListener('change',loadStorageEditorItem);
for(const id of ['storageCondition','storageAreaType','storageLocationLabel'])$(id)?.addEventListener('change',updateStorageEditorSafety);
$('storageLocationLabel')?.addEventListener('input',updateStorageEditorSafety);
$('storageSegregated')?.addEventListener('change',updateStorageEditorSafety);
$('storageForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const write=beginInventoryWrite($('storageForm'));if(!write)return;try{const out=$('storageMessage');if(out)out.textContent='Saving…';
  try{
    const id=Number($('storageInventoryId').value);
    if(!Number.isInteger(id))throw new Error('Choose an Inventory item.');
    const updated=await api(`/api/inventory/${id}/storage`,{method:'PUT',body:JSON.stringify({
      storage_condition:$('storageCondition').value,
      storage_area_type:$('storageAreaType').value,
      storage_location_label:$('storageLocationLabel').value,
      storage_segregated:$('storageSegregated').checked
    })});if(!write.accept())return;
    if(out)out.textContent=`Storage saved for ${updated.item}.`;
    await refreshStockTool('storage');if(!write.isCurrent())return;
    invalidateMerchantToday();
  }catch(error){if(!write.isCurrent())return;if(out)out.textContent=error.message}
}finally{write.finish()}
});
$('restockSettingsInventory')?.addEventListener('change',loadRestockSettingsItem);
for(const id of ['restockSettingsAlert','restockSettingsTarget'])$(id)?.addEventListener('input',updateRestockSettingsPreview);
$('restockSettingsUnit')?.addEventListener('change',updateRestockSettingsPreview);
$('restockSettingsForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const write=beginInventoryWrite($('restockSettingsForm'));if(!write)return;try{const out=$('restockSettingsMessage');if(out)out.textContent='Saving…';
  try{
    const id=Number($('restockSettingsInventory').value);if(!Number.isInteger(id))throw new Error('Choose an Inventory item.');
    const alert=Number($('restockSettingsAlert').value||0),target=Number($('restockSettingsTarget').value||0),unit=$('restockSettingsUnit').value;
    if(target>0&&target<alert)throw new Error('Restock target must be equal to or higher than the low-stock alert.');
    await api(`/api/inventory/${id}/reorder-settings`,{method:'PUT',body:JSON.stringify({reorder_quantity:alert,target_quantity:target,unit})});if(!write.accept())return;
    if(out)out.textContent='Restock settings saved.';
    await refreshStockTool('restockSettings');if(!write.isCurrent())return;invalidateMerchantToday();
  }catch(error){if(!write.isCurrent())return;if(out)out.textContent=error.message}
}finally{write.finish()}
});
$('stockForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const form=$('stockForm'),message=$('stockMessage'),write=beginInventoryWrite(form);
  if(!write)return;
  try{
    const context=merchantReadContext();
    if(!context?.businessId)throw new Error('Reopen your Merchant business to confirm this Inventory change.');
    const draft={
      inventory_id:$('stockInventoryId').value?Number($('stockInventoryId').value):null,
      item:$('stockItem').value,
      inventory_type:$('stockInventoryType').value,
      inventory_domain:$('stockInventoryDomain').value,
      stock_role:$('stockStockRole').value,
      storage_condition:$('stockStorageCondition').value,
      storage_area_type:$('stockStorageArea').value,
      storage_location_label:$('stockStorageLocation').value,
      storage_segregated:$('stockStorageSegregated').checked,
      purchase_quantity:Number($('stockPurchaseQty').value),
      purchase_unit:$('stockPurchaseUnit').value,
      total_cost:Number($('stockTotalCost').value),
      reorder_quantity:Number($('stockReorderQty').value||0),
      reorder_unit:$('stockReorderUnit').value,
      target_quantity:Number($('stockTargetQty').value||0),
      target_unit:$('stockReorderUnit').value,
      lot_code:$('stockLotCode').value,
      expires_at:$('stockExpiry').value,
      account:$('stockAccount').value,
      note:$('stockNote').value,
      record_expense:true
    };
    // A lost response may follow a committed purchase. Retry this unchanged
    // form in its original context with the same key until it is confirmed.
    const signature=JSON.stringify(draft);
    if(!pendingStockPurchase||pendingStockPurchase.form!==form||
      pendingStockPurchase.signature!==signature||!merchantReadIsCurrent(pendingStockPurchase.context)){
      pendingStockPurchase={form,context,signature,key:crypto.randomUUID()};
    }
    const intent=pendingStockPurchase;
    message.textContent='Saving purchase…';
    const result=await api('/api/inventory/purchase',{
      method:'POST',body:JSON.stringify({...draft,purchase_intent_key:intent.key})
    },{isCurrent:()=>write.isCurrent()&&pendingStockPurchase===intent});
    if(!write.accept())return;
    if(!result?.conversion?.stored||!result.inventory){
      throw new Error('Could not confirm the purchase. Try again without changing the draft.');
    }
    pendingStockPurchase=null;
    const lotCopy=result.lot?(result.lot.supplier_lot_code||result.lot.internal_lot_code):'';
    message.textContent=`Added ${result.conversion.stored}. New calculated stock cost: ${money(result.inventory.unit_cost)} / ${result.inventory.unit}.${lotCopy?' Lot '+lotCopy+' recorded.':''}`;
    form.reset();
    $('stockInventoryId').value='';
    $('stockPurchaseQty').value=1;
    $('stockPurchaseUnit').value='kg';
    $('stockTotalCost').value=0;
    $('stockAccount').value='cash';
    $('stockReorderQty').value=0;
    $('stockTargetQty').value=0;
    $('stockReorderUnit').value='g';
    $('stockLotCode').value='';
    $('stockExpiry').value='';
    $('stockInventoryType').value='ingredient';
    $('stockInventoryDomain').value='food';
    syncInventoryRoleOptions('ingredient');
    $('stockStockRole').value='ingredient';
    $('stockStorageCondition').value='other';
    $('stockStorageArea').value='other';
    $('stockStorageLocation').value='';
    $('stockStorageSegregated').checked=false;
    $('stockCategoryPicker').value='';
    $('stockItemPicker').replaceChildren(new Option('Choose a category first',''));
    $('stockItemPicker').disabled=true;
    updateStockStorageHint();
    stockPurchasePreview();
    // Other views load Products on demand; do not prefetch it from Stock.
    await refreshStockTool('purchase');
    if(!write.isCurrent())return;
    invalidateMerchantToday();
  }catch(error){
    if(write.isCurrent()&&!error.staleMerchantRead){
      message.textContent=error.merchantTransportFailure
        ?'Could not confirm the purchase. Reconnect and retry this unchanged draft in this page.'
        :error.message;
    }
  }finally{write.finish()}
});
$('remittanceForm').addEventListener('submit',async e=>{e.preventDefault();$('remitMessage').textContent='Saving…';const optional=id=>$(id).value===''?null:Number($(id).value);try{await api('/api/remittances',{method:'POST',body:JSON.stringify({sent_amount:Number($('remitSent').value),sent_currency:$('remitCurrency').value,fee_amount:Number($('remitFee').value||0),exchange_rate:optional('remitRate'),expected_php:optional('remitExpected'),received_php:Number($('remitReceived').value),account:$('remitAccount').value,provider:$('remitProvider').value,reference:$('remitReference').value,note:$('remitNote').value})});e.target.reset();$('remitCurrency').value='EUR';$('remitFee').value=0;$('remitAccount').value='gcash';$('remitMessage').textContent='Remittance saved and received money added automatically.';await Promise.all([loadRemittances(),loadDay()]);invalidateMerchantToday()}catch(err){$('remitMessage').textContent=err.message}});
$('openForm').addEventListener('submit',async e=>{e.preventDefault();try{await api('/api/open-day',{method:'POST',body:JSON.stringify({opening_cash:Number($('openingCash').value)})});$('openResult').textContent='Opening cash saved.';await loadDay()}catch(err){$('openResult').textContent=err.message}});
$('closeForm').addEventListener('submit',async e=>{e.preventDefault();try{const r=await api('/api/close-day',{method:'POST',body:JSON.stringify({actual_cash:Number($('actualCash').value)})});$('closeResult').innerHTML=`Expected ${money(r.expected_cash)} • Actual ${money(r.actual_cash)} • <strong class="${Number(r.variance)<0?'negative':Number(r.variance)>0?'positive':''}">Difference ${money(r.variance)}</strong>`;await loadDay()}catch(err){$('closeResult').textContent=err.message}});
$('budgetForm').addEventListener('submit',async e=>{e.preventDefault();$('budgetMessage').textContent='Saving…';try{await api('/api/budget',{method:'POST',body:JSON.stringify({personal_daily_limit:Number($('budgetPersonalDaily').value||0),personal_weekly_limit:Number($('budgetPersonalWeekly').value||0),business_daily_limit:Number($('budgetBusinessDaily').value||0),min_available_warning:Number($('budgetMinimum').value||0)})});$('budgetMessage').textContent='Limits saved.'}catch(err){$('budgetMessage').textContent=err.message}});

$('productForm').addEventListener('submit',async e=>{e.preventDefault();$('productMessage').textContent='Saving…';const id=$('productId').value;const body={name:$('productName').value,category:$('productCategory').value||'Food',selling_price:Number($('productPrice').value),active:$('productActive').checked,product_kind:'prepared_recipe'};try{if(id)await api(`/api/products/${id}`,{method:'PATCH',body:JSON.stringify(body)});else await api('/api/products',{method:'POST',body:JSON.stringify(body)});resetProductForm();await loadProducts();$('productMessage').textContent='Saved. Add or update the batch recipe below.'}catch(err){$('productMessage').textContent=err.message}});
$('productCancel').onclick=resetProductForm;
$('ingredientAllergenInventory')?.addEventListener('change',()=>loadIngredientAllergens().catch(error=>{if(!error.staleMerchantRead)$('ingredientAllergenMessage').textContent=error.message}));
$('ingredientAllergenForm')?.addEventListener('submit',async e=>{
  e.preventDefault();const write=beginInventoryWrite($('ingredientAllergenForm'));if(!write)return;try{const out=$('ingredientAllergenMessage');if(out)out.textContent='Saving…';
  try{
    const id=Number($('ingredientAllergenInventory').value);
    if(!Number.isInteger(id))throw new Error('Choose an ingredient.');
    const contains=checkedAllergens('ingredientContains');
    const may=checkedAllergens('ingredientMayContain').filter(code=>!contains.includes(code));
    await api(`/api/inventory/${id}/allergens`,{method:'PUT',body:JSON.stringify({contains,may_contain:may,note:$('ingredientAllergenNote').value})});if(!write.accept())return;
    if(out)out.textContent='Ingredient allergen evidence saved. Affected prepared products now require review.';
    await loadProducts();
  }catch(error){if(!write.isCurrent())return;if(out)out.textContent=error.message}
}finally{write.finish()}
});
$('allergenProduct')?.addEventListener('change',()=>loadProductAllergens().catch(error=>{$('productAllergenMessage').textContent=error.message}));
$('saveProductCrossContact')?.addEventListener('click',async()=>{
  const out=$('productAllergenMessage');if(out)out.textContent='Saving…';
  try{
    const id=Number($('allergenProduct').value);if(!Number.isInteger(id))throw new Error('Choose a prepared product.');
    const summary=await api(`/api/products/${id}/allergens/cross-contact`,{method:'PUT',body:JSON.stringify({cross_contact:checkedAllergens('productCrossContact'),note:$('productCrossContactNote').value})});
    renderProductAllergenSummary(summary);if(out)out.textContent='Cross-contact risk saved. Review is required again.';
  }catch(error){if(out)out.textContent=error.message}
});
$('reviewProductAllergens')?.addEventListener('click',async()=>{
  const out=$('productAllergenMessage');if(out)out.textContent='Reviewing…';
  try{
    const id=Number($('allergenProduct').value);if(!Number.isInteger(id))throw new Error('Choose a prepared product.');
    const summary=await api(`/api/products/${id}/allergens/review`,{method:'POST',body:JSON.stringify({note:$('productAllergenReviewNote').value})});
    renderProductAllergenSummary(summary);if(out)out.textContent='Allergen information reviewed and confirmed for the current recipe revision.';
  }catch(error){if(out)out.textContent=error.message}
});
$('recipeProduct').onchange=syncRecipeDraftFromSelected;
$('recipeIngredient').onchange=()=>{const inv=inventory.find(i=>Number(i.id)===Number($('recipeIngredient').value));syncUnitSelect('recipeUnit',inv?.unit||inv?.base_unit||'g')};
for(const id of ['recipeYieldQty','recipeYieldUnit','recipeSellQty','recipeSellUnit'])$(id).addEventListener('input',updateRecipeCost);
$('recipeAdd').onclick=()=>{const inventoryId=Number($('recipeIngredient').value),quantity=Number($('recipeQty').value),unit=$('recipeUnit').value;if(!inventoryId||!Number.isFinite(quantity)||quantity<=0)return alert('Choose an ingredient and an amount greater than zero.');if(recipeDraft.some(x=>x.inventory_id===inventoryId))return alert('That ingredient is already in the recipe.');recipeDraft.push({inventory_id:inventoryId,quantity,unit});$('recipeQty').value='';renderRecipeDraft();updateRecipeCost()};
$('recipeSave').onclick=async()=>{const productId=Number($('recipeProduct').value);if(!productId)return alert('Create a prepared product first.');if(!recipeDraft.length)return alert('Add at least one ingredient.');$('recipeMessage').textContent='Saving batch recipe…';try{const saved=await api(`/api/products/${productId}/recipe-batch`,{method:'PUT',body:JSON.stringify({yield_quantity:Number($('recipeYieldQty').value),yield_unit:$('recipeYieldUnit').value,selling_quantity:Number($('recipeSellQty').value),selling_unit:$('recipeSellUnit').value,components:recipeDraft})});$('recipeMessage').textContent=`Recipe saved. Estimated ingredient cost per sale unit: ${money(saved.recipe_cost_per_sale_unit??saved.estimated_unit_cost)}.`;await loadProducts()}catch(err){$('recipeMessage').textContent=err.message}};
for(const id of ['stockPurchaseQty','stockPurchaseUnit','stockTotalCost','stockReorderQty','stockTargetQty'])$(id).addEventListener('input',stockPurchasePreview);
$('stockPurchaseUnit').addEventListener('change',()=>{const u=$('stockPurchaseUnit').value,m=unitMeta(u);if(m)syncUnitSelect('stockReorderUnit',m.base);stockPurchasePreview()});
stockPurchasePreview();
$('sellRetryProducts').onclick=()=>loadProducts().catch(error=>{if(!error.staleMerchantRead)console.error(error)});
$('sellProduct').onchange=updateSellPreview;$('sellQty').oninput=updateSellPreview;
async function submitQuickSale(event){
  event.preventDefault();
  const product=selectedQuickSaleProduct();
  if(!product)return;
  const form=event.currentTarget;
  const write=beginInventoryWrite(form);
  if(!write)return;
  const message=$('sellMessage');
  const context=merchantReadContext();
  const currentBusiness=()=>merchantReadIsCurrent(context);
  try{
    message.textContent='Saving sale…';
    const uncertain='Sale status unconfirmed. Reopen Quick Sale and check Recent menu sales before recording it again.';
    let sale;
    try{
      sale=await api('/api/product-sales',{method:'POST',body:JSON.stringify({
        product_id:Number(product.id),quantity:Number($('sellQty').value),
        account:$('sellAccount').value,note:$('sellNote').value
      })},{isCurrent:currentBusiness});
    }catch(error){
      if(!write.isPending())return;
      if(error.data?.shortages?.length){
        message.textContent='Not enough stock: '+error.data.shortages.map(s=>
          s.item+' needs '+num(s.required)+' '+s.unit+', available '+num(s.available)
        ).join(' • ');
      }else if(error.merchantTransportFailure||error.status>=500||error instanceof SyntaxError||error instanceof TypeError){
        message.textContent=uncertain;
      }else{
        message.textContent=error.message;
      }
      return;
    }
    if(!currentBusiness())return;
    if(!(Number(sale?.id)>0&&Number(sale.quantity)>0&&sale.revenue!=null&&sale.gross_profit!=null)){
      if(write.isPending())message.textContent=uncertain;
      return;
    }
    invalidateMerchantToday();
    if(!write.isPending()){
      if(isMerchantBaseActive()&&!$('viewDashboard').classList.contains('hidden'))await loadMerchantToday({force:true});
      return;
    }
    const confirmation='Saved '+num(sale.quantity)+' portion(s). Revenue '+money(sale.revenue)+', estimated gross '+money(sale.gross_profit)+'.';
    message.textContent=confirmation;
    const resetDraft=write.accept();
    if(resetDraft){
      form.reset();
      $('sellQty').value=1;
      $('sellAccount').value='cash';
    }
    const reads=[loadProductSales(),loadTransactions(),loadStock(),loadProfitability(7),loadProfitability(30)];
    if(resetDraft)reads.push(loadProducts());
    const results=await Promise.allSettled(reads);
    if(!write.isPending())return;
    if(results.some(result=>result.status==='rejected')){
      message.textContent=confirmation+' Some figures could not refresh. Reopen the view to refresh them.';
    }
    updateSellPreview();
  }finally{
    write.finish();
  }
}
$('sellForm').addEventListener('submit',submitQuickSale);


for(const id of ['preparedRemovalProduct','preparedRemovalReason','preparedRemovalQty','preparedRemovalNote']){
  $(id)?.addEventListener('input',()=>{preparedRemovalPendingKey=null;updatePreparedRemovalPreview()});
  $(id)?.addEventListener('change',()=>{preparedRemovalPendingKey=null;updatePreparedRemovalPreview()});
}
$('preparedRemovalForm')?.addEventListener('submit',async event=>{
  event.preventDefault();
  const form=$('preparedRemovalForm'),message=$('preparedRemovalMessage'),button=$('preparedRemovalSubmit');
  if(button?.disabled)return;
  // Reuse the origin-bound Inventory controller for non-sale prepared portions.
  // It serializes duplicate submits and revokes stale UI authority on edit,
  // business/session/profile changes or navigation. The server write itself
  // still completes in its original Merchant business.
  const write=beginInventoryWrite(form);
  if(!write)return;
  try{
    const context=merchantReadContext();
    if(!context?.businessId){if(write.isCurrent()&&message)message.textContent='Reopen your Merchant business to confirm this Inventory change.';return}
    const productId=Number($('preparedRemovalProduct').value),quantity=Number($('preparedRemovalQty').value);
    const reason=$('preparedRemovalReason').value;
    if(!confirm('Remove '+num(quantity,4)+' prepared portion(s) from Inventory as '+(preparedRemovalReasons[reason]||reason)+'? No cash or sale will be recorded.'))return;
    if(!preparedRemovalPendingKey)preparedRemovalPendingKey=crypto.randomUUID();
    const originatingKey=preparedRemovalPendingKey;
    if(message&&write.isCurrent())message.textContent='Recording removal and ingredient cost…';
    try{
      const result=await api('/api/prepared-product-removals',{method:'POST',body:JSON.stringify({
        business_id:context.businessId,product_id:productId,quantity,reason,
        idempotency_key:originatingKey,note:$('preparedRemovalNote').value
      })},{isCurrent:()=>write.isCurrent()});
      // A completed A write must not render, clear the new B form/key, or
      // start B refreshes. A late 401 also cannot log out the new session.
      if(!write.accept())return;
      const saved=result.removal;
      if(message)message.textContent=(result.already_recorded?'Already recorded: ':'Recorded: ')+
        num(saved.quantity,4)+' portion(s), '+money(saved.estimated_cost)+
        ' ingredient cost, no sale or cash movement.';
      preparedRemovalPendingKey=null;
      form.reset();
      $('preparedRemovalQty').value=1;
      await Promise.all([loadStock(),loadProducts(),loadPreparedRemovals()]);
      if(!write.isCurrent())return;
      invalidateMerchantToday();
      updatePreparedRemovalPreview();
    }catch(error){
      if(!write.isCurrent())return;
      if(message)message.textContent=error.data?.shortages?.length
        ?'Insufficient ingredients: '+error.data.shortages.map(s=>s.item+' needs '+num(s.required,4)+' '+s.unit+'; usable '+num(s.available,4)).join(' • ')
        :error.message;
    }
  }finally{write.finish()}
});

function openEdit(tx){$('editId').value=tx.id;$('editType').value=tx.type;$('editAmount').value=Number(tx.amount);$('editAccount').value=tx.account||'cash';$('editCategory').value=tx.category||'';$('editNote').value=tx.note||'';$('editReason').value='';$('editMessage').textContent='';$('editDialog').showModal()}
async function voidManualEntry(tx){
  if(!confirm(`Void this manual/test entry of ${money(tx.amount)}? Its audit history will be preserved.`))return;
  try{await api(`/api/transactions/${tx.id}`,{method:'PATCH',body:JSON.stringify({amount:0,note:[tx.note,'VOIDED TEST/MANUAL ENTRY'].filter(Boolean).join(' • '),reason:'Voided test or manual entry; original value preserved in audit history'})});await loadTransactions();invalidateMerchantToday()}catch(err){alert(err.message)}
}
$('editCancel').onclick=()=>$('editDialog').close();$('editForm').addEventListener('submit',async e=>{e.preventDefault();$('editMessage').textContent='Saving correction…';try{await api(`/api/transactions/${$('editId').value}`,{method:'PATCH',body:JSON.stringify({type:$('editType').value,amount:Number($('editAmount').value),account:$('editAccount').value,category:$('editCategory').value,note:$('editNote').value,reason:$('editReason').value})});$('editDialog').close();await loadTransactions();invalidateMerchantToday()}catch(err){$('editMessage').textContent=err.message}});

function setView(name){
  inventoryWrites.invalidate();
  const view=$(`view${name}`);if(!view)return;
  if(name==='Stock')resetStockTools();
  document.querySelectorAll('.view').forEach(v=>v.classList.add('hidden'));
  view.classList.remove('hidden');
  document.querySelectorAll('.bottomNav button').forEach(b=>{const current=b.dataset.view===name;b.classList.toggle('active',current);if(current)b.setAttribute?.('aria-current','page');else b.removeAttribute?.('aria-current')});
  if(typeof CustomEvent==='function')document.dispatchEvent(new CustomEvent('abl:merchant-local-view',{detail:{name}}));
  window.scrollTo({top:0,behavior:'smooth'});
  if(name==='Sell'){
    $('sellMessage').textContent='';
    updateSellPreview();
  }
  loadMerchantView(name).catch(error=>{if(!error.staleMerchantRead)console.error(error)});
}
async function openInventoryNotificationContext({inventoryId=null,lotId=null}={}){
  if(!isMerchantBaseActive())throw new Error('Open the Merchant profile to view this Inventory alert.');
  setView('Stock');
  if($('stockToolDeck'))await openStockTool(lotId?'lots':'inventory');
  else await loadStock();
  const selector=lotId?`[data-lot-id="${Number(lotId)}"]`:inventoryId?`[data-inventory-id="${Number(inventoryId)}"]`:null;
  const node=selector?document.querySelector(selector):$('viewStock');
  if(node){
    node.scrollIntoView({behavior:'smooth',block:'center'});
    node.classList.add('inventoryNotificationTarget');
    setTimeout(()=>node.classList.remove('inventoryNotificationTarget'),2400);
  }
}
window.BusinessLifeInventory={...(window.BusinessLifeInventory||{}),openNotificationContext:openInventoryNotificationContext};
document.querySelectorAll('.bottomNav [data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view));
document.querySelectorAll('.bottomNav [data-merchant-action]').forEach(b=>b.onclick=()=>openMerchantAction(b.dataset.merchantAction));
document.querySelectorAll('[data-view-link]').forEach(b=>b.onclick=()=>setView(b.dataset.viewLink));
document.querySelectorAll('[data-today-action]').forEach(b=>b.onclick=()=>openMerchantAction(b.dataset.todayAction));
if($('todayRefresh'))$('todayRefresh').onclick=()=>{invalidateMerchantToday();loadMerchantToday({force:true}).catch(()=>{})};
if($('todayRetry'))$('todayRetry').onclick=()=>{invalidateMerchantToday();loadMerchantToday({force:true}).catch(()=>{})};
$('exportLink').onclick=async e=>{e.preventDefault();try{const r=await fetch('/api/export.csv');if(!r.ok)throw new Error('Export failed');const blob=await r.blob();const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='transactions.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch(err){alert(err.message)}};
function pendingInventoryNotificationContext(){
  const q=new URLSearchParams(window.location.search);
  const inventoryId=Number(q.get('inventory_item')||q.get('inventory_id')||0)||null;
  const lotId=Number(q.get('inventory_lot')||0)||null;
  return inventoryId||lotId?{inventoryId,lotId}:null;
}
async function openPendingInventoryNotification(){
  const pending=pendingInventoryNotificationContext();
  if(!pending||!isMerchantBaseActive())return false;
  try{
    await openInventoryNotificationContext(pending);
    const url=new URL(window.location.href);
    url.searchParams.delete('inventory_item');url.searchParams.delete('inventory_id');url.searchParams.delete('inventory_lot');
    history.replaceState({},'',url.pathname+(url.search?'?'+url.searchParams.toString():'')+url.hash);
    return true;
  }catch{return false}
}
document.addEventListener('abl:profile-state',event=>{
  baseActiveRole=event.detail?.activeRole||null;
  if(merchantTodayProfileKey!==merchantTodayProfileContext()){
    $('merchantRecipesNav')?.classList.add('roleFinanceHidden');
    invalidateMerchantToday();
  }
  if(isMerchantBaseActive())loadMerchantToday().catch(()=>{});
  if(isMerchantBaseActive())openPendingInventoryNotification().catch(()=>{});
});
document.addEventListener('abl:business-workspace-changed',()=>{
  $('merchantRecipesNav')?.classList.add('roleFinanceHidden');
  invalidateMerchantToday();
  if(isMerchantBaseActive())loadMerchantToday({force:true}).catch(()=>{});
});
document.addEventListener('abl:merchant-storefront-saved',event=>{
  if(!isMerchantBaseActive())return;
  const businessId=Number(event.detail?.businessId);
  const activeId=currentMerchantBusinessId()||merchantTodayBusinessId||merchantTodayRequestBusinessId;
  if(!Number.isInteger(businessId)||businessId<1||businessId!==activeId)return;
  $('merchantRecipesNav')?.classList.add('roleFinanceHidden');
  invalidateMerchantToday();
  loadMerchantToday().catch(()=>{});
});
document.addEventListener('abl:auth-expired',()=>{
  $('merchantRecipesNav')?.classList.add('roleFinanceHidden');
  invalidateMerchantToday();
});
window.addEventListener('online',()=>{
  setOnline(true);
  if(isMerchantBaseActive()&&!$('viewDashboard')?.classList.contains('hidden')){
    invalidateMerchantToday();loadMerchantToday({force:true}).catch(()=>{});
  }
});
window.addEventListener('offline',()=>setOnline(false));
document.addEventListener('abl:profile-state',reconcileMerchantReads);
document.addEventListener('abl:business-workspace-changed',reconcileMerchantReads);
document.addEventListener('abl:auth-expired',()=>{invalidateMerchantReads();clearLegacyMerchantCache()});
setOnline(navigator.onLine);
if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
initStockPicker();
initStockTools();
wireInventoryDomainFilters();
wireInventoryUnavailableUi();
inventoryReadState('idle');
(window.ABLSession?.ready||Promise.resolve()).then(()=>{
  token=Boolean(window.ABLSession?.authenticated());
  if(token){
    showShell();
    if(window.BusinessLifeProfileState){
      baseActiveRole=window.BusinessLifeProfileState.activeRole||null;
      if(isMerchantBaseActive())loadMerchantToday().catch(()=>{});
      if(isMerchantBaseActive())openPendingInventoryNotification().catch(()=>{});
    }
  }
});
