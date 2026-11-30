// Canonical stock/purchase/lot/optional-expense writer shared by single receiving
// and reviewed receipt batches. The caller owns BEGIN/COMMIT and live authority.
import {deriveStockPurchase,weightedAverageUnitCost} from './merchant-catalog-core.js';
import {inventoryStorageDefaults,requireValidInventoryStorage} from './inventory-storage-core.js';
import {canUseSupplyLots} from './inventory-lot-runtime.js';
import {reconcileInventoryLocationBalance,reconcileLotLocationBalance} from './inventory-locations.js';
import {normalizeInventoryClassification,compatibilityInventoryType,inventoryClassificationInputProvided} from './universal-inventory-core.js';
const clean=(value,max=500)=>String(value??'').trim().slice(0,max);
const ACCOUNTS=new Set(['cash','gcash','bank','other']);
const INVENTORY_TYPES=new Set(['ingredient','resale_item','production_material','packaging','kitchen_consumable','cleaning_sanitation','hygiene','operational_supply']);
const normalizeInventoryType=value=>INVENTORY_TYPES.has(clean(value,40))?clean(value,40):'ingredient';
const invalid=message=>Object.assign(new Error(message),{status:400});
function inventoryExpiryTimestamp(value){
  const raw=clean(value,40);
  if(!raw)return null;
  const normalized=/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw+'T23:59:59+08:00':raw;
  const date=new Date(normalized);
  if(Number.isNaN(date.getTime()))throw invalid('Expiry / best-before date is invalid');
  return date.toISOString();
}
export function prepareInventoryPurchase(instructions){
  let itemName=clean(instructions.item,100);
  const requestedInventoryId=instructions.inventory_id==null||instructions.inventory_id===''?null:Number(instructions.inventory_id);
  if(requestedInventoryId!=null&&!Number.isInteger(requestedInventoryId))throw invalid('Choose a valid Inventory item.');
  // A reviewed paid CSV may create a NEW item only. Keep normal stock
  // receiving backwards-compatible, but reject malformed opt-in flags.
  if(instructions.create_only!==undefined&&typeof instructions.create_only!=='boolean')
    throw invalid('create_only must be a boolean.');
  if(instructions.create_only===true&&requestedInventoryId!=null)
    throw invalid('A create-only purchase cannot specify an Inventory item ID.');
  if(!itemName&&requestedInventoryId==null)throw invalid('Item is required');
  const requestedLegacyType=normalizeInventoryType(instructions.inventory_type);
  const classificationExplicit=inventoryClassificationInputProvided(instructions);
  const expiryAt=inventoryExpiryTimestamp(instructions.expires_at);
  const supplierLotCode=clean(instructions.lot_code,90);
  const account=clean(instructions.account||'cash',30);
  if(!ACCOUNTS.has(account))throw invalid('Choose where the purchase was paid from');
  let purchase;
  try{
    purchase=deriveStockPurchase({
      purchase_quantity:instructions.purchase_quantity,
      purchase_unit:instructions.purchase_unit,
      total_cost:instructions.total_cost,
      reorder_quantity:instructions.reorder_quantity||0,
      reorder_unit:instructions.reorder_unit||instructions.purchase_unit,
      target_quantity:instructions.target_quantity||0,
      target_unit:instructions.target_unit||instructions.reorder_unit||instructions.purchase_unit
    });
  }catch(error){throw invalid(error.message)}
  return {instructions,itemName,requestedInventoryId,requestedLegacyType,classificationExplicit,expiryAt,supplierLotCode,account,purchase};
}

export async function writeInventoryPurchase(client,{businessId,accountId,prepared,destinationLocation=null}){
  let {instructions,itemName,requestedInventoryId,requestedLegacyType,classificationExplicit,expiryAt,supplierLotCode,account,purchase}=prepared;

  const current=requestedInventoryId==null
    ?await client.query(`SELECT * FROM inventory WHERE business_id=$1 AND LOWER(item)=LOWER($2) FOR UPDATE`,[businessId,itemName])
    :await client.query(`SELECT * FROM inventory WHERE business_id=$1 AND id=$2 FOR UPDATE`,[businessId,requestedInventoryId]);
  if(requestedInventoryId!=null&&!current.rowCount)throw Object.assign(new Error('Inventory item not found.'),{status:404});
  if(requestedInventoryId!=null)itemName=current.rows[0].item;
  const existing=current.rows[0]||null;
  if(destinationLocation){
    if(!existing||String(destinationLocation.business_id)!==String(businessId)||destinationLocation.active!==true)
      throw Object.assign(new Error('Choose an active storage location in this business.'),{status:409});
    await reconcileInventoryLocationBalance(client,{businessId,inventoryId:Number(existing.id),actorAccountId:accountId});
  }
  // Under the same serialized business transaction and row lock that
  // owns stock+lot+expense, fail closed if another device created the
  // name after a CSV preflight. A reused intent key replays its earlier
  // receipt BEFORE this callback, even though its item now exists.
  if(instructions.create_only===true&&existing)
    throw Object.assign(new Error('Inventory item already exists. Reconcile Stock and Money; no new purchase was posted.'),{status:409});
  let classification;
  try{
    classification=classificationExplicit
      ?normalizeInventoryClassification(instructions,{inventoryType:requestedLegacyType})
      :existing?.inventory_domain&&existing?.stock_role
        ?normalizeInventoryClassification({inventory_domain:existing.inventory_domain,stock_role:existing.stock_role},{inventoryType:existing.inventory_type})
        :normalizeInventoryClassification(instructions,{inventoryType:existing?.inventory_type||requestedLegacyType});
  }catch(error){throw Object.assign(error,{status:400})}
  const inventoryType=classificationExplicit
    ?compatibilityInventoryType(classification,requestedLegacyType)
    :(existing?.inventory_type||requestedLegacyType);
  const defaults=inventoryStorageDefaults({
    inventoryType,
    inventoryDomain:classification.inventory_domain,
    stockRole:classification.stock_role
  });
  const fallback=current.rows[0]||defaults;
  const storage=requireValidInventoryStorage({
    inventoryType,
    inventoryDomain:classification.inventory_domain,
    stockRole:classification.stock_role,
    storageCondition:instructions.storage_condition??fallback.storage_condition??defaults.storage_condition,
    storageAreaType:instructions.storage_area_type??fallback.storage_area_type??defaults.storage_area_type,
    storageLocationLabel:instructions.storage_location_label??fallback.storage_location_label??defaults.storage_location_label,
    storageSegregated:instructions.storage_segregated??fallback.storage_segregated??defaults.storage_segregated
  });

  let inventoryRow;
  if(current.rowCount){
    const old=current.rows[0];
    if(old.measurement_family&&old.measurement_family!=='custom'&&old.measurement_family!==purchase.measurement_family){
      throw Object.assign(new Error('This stock item already uses a different measurement type.'),{status:409});
    }
    const nextCost=weightedAverageUnitCost({
      existing_quantity:old.quantity,
      existing_unit_cost:old.unit_cost,
      purchased_base_quantity:purchase.base_quantity,
      purchase_total_cost:purchase.total_cost
    });
    const updated=await client.query(`
      UPDATE inventory
         SET quantity=quantity+$1,
             unit=$2,
             base_unit=$2,
             measurement_family=$3,
             unit_cost=$4,
             inventory_type=CASE WHEN $17 THEN $5 ELSE inventory_type END,
             storage_condition=$6,
             storage_area_type=$7,
             storage_location_label=$8,
             storage_segregated=$9,
             reorder_level=CASE WHEN $10>0 THEN $10 ELSE reorder_level END,
             target_level=CASE WHEN $11>0 THEN $11 ELSE target_level END,
             last_purchase_quantity=$12,
             last_purchase_unit=$13,
             last_purchase_total_cost=$14,
             inventory_domain=CASE WHEN $17 THEN $18 ELSE inventory_domain END,
             stock_role=CASE WHEN $17 THEN $19 ELSE stock_role END,
             classification_version=CASE WHEN $17 THEN $20 ELSE classification_version END,
             last_purchase_at=NOW(),
             updated_at=NOW()
       WHERE id=$15 AND business_id=$16
       RETURNING *
    `,[
      purchase.base_quantity,purchase.base_unit,purchase.measurement_family,nextCost,inventoryType,
      storage.storage_condition,storage.storage_area_type,storage.storage_location_label,storage.storage_segregated,
      purchase.reorder_base_quantity,purchase.target_base_quantity,purchase.purchase_quantity,purchase.purchase_unit,purchase.total_cost,
      old.id,businessId,classificationExplicit,
      classification.inventory_domain,classification.stock_role,classification.classification_version
    ]);
    inventoryRow=updated.rows[0];
  }else{
    const inserted=await client.query(`
      INSERT INTO inventory(business_id,item,unit,quantity,reorder_level,target_level,unit_cost,inventory_type,
        storage_condition,storage_area_type,storage_location_label,storage_segregated,
        measurement_family,base_unit,last_purchase_quantity,last_purchase_unit,last_purchase_total_cost,last_purchase_at,
        inventory_domain,stock_role,classification_version
      ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$3,$14,$15,$16,NOW(),$17,$18,$19)
      RETURNING *
    `,[
      businessId,itemName,purchase.base_unit,purchase.base_quantity,purchase.reorder_base_quantity,purchase.target_base_quantity,purchase.base_unit_cost,inventoryType,
      storage.storage_condition,storage.storage_area_type,storage.storage_location_label,storage.storage_segregated,
      purchase.measurement_family,purchase.purchase_quantity,purchase.purchase_unit,purchase.total_cost,
      classification.inventory_domain,classification.stock_role,classification.classification_version
    ]);
    inventoryRow=inserted.rows[0];
  }

  const purchaseRecord=await client.query(`
    INSERT INTO inventory_purchases(
      business_id,inventory_id,purchase_quantity,purchase_unit,base_quantity,base_unit,total_cost,account,note
    ) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)
    RETURNING *
  `,[businessId,inventoryRow.id,purchase.purchase_quantity,purchase.purchase_unit,purchase.base_quantity,purchase.base_unit,purchase.total_cost,account,clean(instructions.note,300)]);

  const lotStorage=destinationLocation?{
    storage_condition:destinationLocation.storage_condition,
    storage_area_type:destinationLocation.storage_area_type,
    storage_location_label:destinationLocation.location_label||destinationLocation.name,
    storage_segregated:destinationLocation.storage_segregated
  }:inventoryRow;
  let lot=null;
  if(await canUseSupplyLots(client)){
    const internalLot=`INV-${businessId}-${purchaseRecord.rows[0].id}`;
    const lotInsert=await client.query(`
      INSERT INTO supply_lots(
        business_id,supply_party_id,purchase_order_id,purchase_receipt_id,purchase_order_item_id,
        inventory_id,item_name,internal_lot_code,supplier_lot_code,handling_mode,base_unit,
        quantity_received_base,quantity_remaining_base,unit_cost_base,package_unit_name,
        package_size_base,package_count_received,expires_at,
        storage_condition_snapshot,storage_area_type_snapshot,storage_location_label_snapshot,storage_segregated_snapshot,
        received_at,note,created_by_account_id
      ) VALUES(
        $1,NULL,NULL,NULL,NULL,$2,$3,$4,$5,$6,$7,$8,$8,$9,$10,$11,$12,$13,
        $14,$15,$16,$17,NOW(),$18,$19
      ) RETURNING *
    `,[
      businessId,inventoryRow.id,itemName,internalLot,supplierLotCode,
      inventoryType==='ingredient'?'bulk':'sealed_resale',purchase.base_unit,purchase.base_quantity,
      purchase.base_unit_cost,purchase.purchase_unit,
      purchase.purchase_quantity>0?purchase.base_quantity/purchase.purchase_quantity:null,
      purchase.purchase_quantity,expiryAt,
      lotStorage.storage_condition,lotStorage.storage_area_type,lotStorage.storage_location_label,lotStorage.storage_segregated,
      clean(instructions.note,1000),accountId
    ]);
    lot=lotInsert.rows[0];
  }

  let transaction=null;
  if(purchase.total_cost>0&&instructions.record_expense!==false){
    const tx=await client.query(`
      INSERT INTO transactions(
        business_id,type,category,amount,payment_method,account,note,source,source_id,occurred_at
      ) VALUES($1,'business_expense','Stock purchase',$2,$3,$3,$4,'inventory_purchase',$5,NOW())
      RETURNING *
    `,[businessId,purchase.total_cost,account,clean(`${itemName} · ${purchase.purchase_quantity} ${purchase.purchase_unit}${instructions.note?' · '+instructions.note:''}`,250),purchaseRecord.rows[0].id]);
    transaction=tx.rows[0];
    await client.query(`UPDATE inventory_purchases SET transaction_id=$1 WHERE id=$2`,[transaction.id,purchaseRecord.rows[0].id]);
    purchaseRecord.rows[0].transaction_id=transaction.id;
  }

  if(destinationLocation){
    if(!lot)throw Object.assign(new Error('Canonical lot tracking is required for receipt receiving.'),{status:503});
    await client.query(`INSERT INTO inventory_location_balances(business_id,inventory_id,location_id,quantity)
      VALUES($1,$2,$3,$4) ON CONFLICT(inventory_id,location_id) DO UPDATE
      SET quantity=inventory_location_balances.quantity+EXCLUDED.quantity,updated_at=NOW()`,
      [businessId,inventoryRow.id,destinationLocation.id,purchase.base_quantity]);
    await client.query(`INSERT INTO inventory_lot_location_balances(business_id,inventory_id,lot_id,location_id,quantity)
      VALUES($1,$2,$3,$4,$5)`,[businessId,inventoryRow.id,lot.id,destinationLocation.id,purchase.base_quantity]);
  }else{
    await reconcileInventoryLocationBalance(client,{
      businessId:businessId,inventoryId:Number(inventoryRow.id),actorAccountId:accountId
    });
    if(lot)await reconcileLotLocationBalance(client,{
      businessId:businessId,inventoryId:Number(inventoryRow.id),lotId:Number(lot.id),actorAccountId:accountId
    });
  }

  return {
    inventory:inventoryRow,
    purchase:purchaseRecord.rows[0],
    lot,
    transaction,
    conversion:{
      entered:`${purchase.purchase_quantity} ${purchase.purchase_unit}`,
      stored:`${purchase.base_quantity} ${purchase.base_unit}`,
      unit_cost:purchase.base_unit_cost
    }
  };
}
