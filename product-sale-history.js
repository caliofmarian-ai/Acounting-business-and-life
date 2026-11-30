// The ordinary Recent menu sales route and the diagnostic share the history relation.
export async function saleHistory(db,bid,withTotals=false){
  const totals=withTotals?',COUNT(*) OVER() AS history_count,SUM(ps.quantity) OVER() AS history_quantity,SUM(ps.revenue) OVER() AS history_revenue':'';
  return (await db.query(`SELECT ps.*,t.created_at transaction_created_at ${totals}
    FROM product_sales ps JOIN transactions t ON t.id=ps.transaction_id
    WHERE ps.business_id=$1 ORDER BY ps.occurred_at DESC,ps.id DESC LIMIT $2`,[bid,withTotals?5:250])).rows;
}
