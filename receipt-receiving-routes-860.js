import {sessionCredentialFromHeaders} from './session-cookie-core.js';
import {receiptReceivingTransaction} from './receipt-receiving-core-860.js';

// Mounted only on canonical /api/inventory: the native origin-header guard,
// Merchant context and browser cookie/CSRF gateway continue to apply.
export function registerReceiptReceivingRoutes({app,pool,body,accountingContext,verifyCurrentMerchantAuthority}){
  const handle=mode=>async(req,res,next)=>{
    res.set('Cache-Control','private, no-store');
    let client,discard=false;
    try{
      const ctx=await accountingContext(req);
      if(ctx.role!=='merchant')throw Object.assign(new Error('Merchant profile required'),{status:403});
      const {token}=sessionCredentialFromHeaders(req.headers);
      const options={businessId:ctx.business.id,accountId:ctx.me.account.id,input:req.body,
        verifyCurrentMerchantAuthority:(tx,origin)=>verifyCurrentMerchantAuthority(tx,origin,token)};
      client=await pool.connect();
      const result=await receiptReceivingTransaction(client,options,{mode});
      res.status(mode==='receive'&&!result.already_received?201:200).json(result);
    }catch(error){
      discard=error.discardClient===true;
      if(error.code?.startsWith('RECEIPT_RECEIVING_')||error.code?.startsWith('INVENTORY_PURCHASE_INTENT_')){
        discard||=error.status===503;
        return res.status(error.status||409).json({error:error.message,code:error.code,can_retry:false});
      }
      next(error);
    }finally{client?.release(discard)}
  };
  app.post('/api/inventory/receipt-receivings/prepare',body,handle('prepare'));
  app.post('/api/inventory/receipt-receivings/reconcile',body,handle('reconcile'));
  app.post('/api/inventory/receipt-receivings',body,handle('receive'));
}
