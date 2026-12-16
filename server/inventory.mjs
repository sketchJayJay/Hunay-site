import {sqlite} from './runtime.mjs';
import {statuses} from './catalog.mjs';
import {int,str} from './store.mjs';

export function transaction(fn){sqlite.exec('BEGIN IMMEDIATE');try{const result=fn();sqlite.exec('COMMIT');return result;}catch(e){sqlite.exec('ROLLBACK');throw e;}}
function syncStock(productId){sqlite.prepare('UPDATE products SET stock=(SELECT COALESCE(SUM(stock),0) FROM product_variants WHERE product_id=? AND active=1) WHERE id=?').run(productId,productId);}

export function writeProduct(p, expectedRevision, allocations = {}){return transaction(()=>{
 const old=sqlite.prepare('SELECT stock_revision,unassigned_stock FROM products WHERE id=?').get(p.id);
 if(expectedRevision===null && old)throw new Error('Este cadastro já foi salvo. Feche o formulário para ver o produto no catálogo.');
 if(expectedRevision!=null && expectedRevision!==old?.stock_revision){
  throw new Error('O produto ou o estoque mudou durante a edição. Feche e abra o produto novamente para conferir os dados atualizados.');
 }
 let unassigned=old?.unassigned_stock??0;
 if(!allocations || typeof allocations!=='object' || Array.isArray(allocations))throw new Error('Distribuição de devoluções inválida.');
 for(const [id,amount] of Object.entries(allocations)){
  const variant=p.variants.find(v=>v.id===id);
  if(expectedRevision==null || !variant || !Number.isSafeInteger(amount) || amount<0 || amount>unassigned || variant.stock+amount>99999){
   throw new Error('Confira a quantidade de devoluções a distribuir entre as cores.');
  }
  variant.stock+=amount;
  p.stock+=amount;
  unassigned-=amount;
 }
 if(!p.hasVariants){
  p.stock+=unassigned;
  unassigned=0;
 }
 sqlite.prepare(`INSERT INTO products(id,data,stock,active,unassigned_stock) VALUES(?,?,?,1,?)
  ON CONFLICT(id) DO UPDATE SET data=excluded.data,stock=excluded.stock,active=1,unassigned_stock=excluded.unassigned_stock`)
  .run(p.id,JSON.stringify(p),p.stock,unassigned);
 sqlite.prepare('UPDATE product_variants SET active=0 WHERE product_id=?').run(p.id);
 for(const v of p.variants)sqlite.prepare('INSERT INTO product_variants(product_id,id,data,stock,active) VALUES(?,?,?,?,1) ON CONFLICT(product_id,id) DO UPDATE SET data=excluded.data,stock=excluded.stock,active=1').run(p.id,v.id,JSON.stringify(v),v.stock);
 const {stock_revision}=sqlite.prepare('SELECT stock_revision FROM products WHERE id=?').get(p.id);
 return {...p,stockRevision:stock_revision,unassignedStock:unassigned};
});}

// Read the order and change both the stock and order in one synchronous transaction.
// Repeated saves never reserve twice; a failure restores every preceding change.
export function updateOrderInventory(orderId,b){return transaction(()=>updateOrderInTransaction(orderId,b));}
export function updateOrderInTransaction(orderId,b){
 const row=sqlite.prepare('SELECT * FROM orders WHERE id=?').get(orderId);
 if(!row)throw new Error('Pedido não encontrado.');
 if(row.status==='cancelado')throw new Error('Pedidos cancelados não podem ser reabertos. Crie um novo orçamento.');
 const status=str(b.status,30);if(!statuses[status])throw new Error('Etapa inválida.');
 const delivery=JSON.parse(row.shipping);
 if(b.freight!==undefined&&delivery.id!=='pickup'&&status!=='cancelado'){delivery.price=int(b.freight,0,9999999);if(delivery.id==='consult')delivery.name='Envio pelos Correios';}
 if(status!=='cancelado'&&b.discount!==undefined&&!Number.isSafeInteger(b.discount))throw new Error('Informe um desconto válido em centavos inteiros.');
 const discount=status==='cancelado'||b.discount===undefined?row.discount:int(b.discount,0,delivery.subtotal);
 const discountReason=status==='cancelado'||b.discountReason===undefined?row.discount_reason:str(b.discountReason,300);
 const total=delivery.subtotal-discount+(delivery.price||0),paid=int(b.paid,0,1000000000000);
 if(paid>total)throw new Error('O total com desconto não pode ficar abaixo do valor recebido informado. Confira o desconto e os recebimentos.');
 const manual=row.source==='manual',items=JSON.parse(row.items);
 const stockAction=manual&&status!=='cancelado'&&b.stockAction!==undefined?str(b.stockAction,20):row.stock_action;
 if(manual&&!['manual','none'].includes(stockAction))throw new Error('Escolha se esta venda deve movimentar o estoque.');
 if(manual&&row.reserved&&stockAction==='none')throw new Error('Esta venda já teve baixa de estoque. Para desfazer a baixa, cancele a venda.');
 if(!manual&&['arte','aprovacao','producao','pronto','entregue'].includes(status)&&paid<Math.ceil(total/2))throw new Error('Confirme pelo menos 50% de entrada para iniciar a arte e a produção.');
 const reserving=status!=='cancelado'&&(manual?stockAction==='manual'&&items.some(i=>!!i.productId):(total>0?paid>=Math.ceil(total/2):['arte','aprovacao','producao','pronto','entregue'].includes(status)));
 if(!!row.reserved!==reserving){
  const touched=new Set();
  for(const i of items){
   if(!i.productId)continue;
   const product=sqlite.prepare('SELECT data,stock,active FROM products WHERE id=?').get(i.productId);
   if(!product)throw new Error('Produto do pedido não encontrado.');
   const p=JSON.parse(product.data),direction=reserving?-1:1;
   if(reserving&&(!product.active||!!p.hasVariants!==!!i.variantId))throw new Error('O produto ou suas opções mudaram. Atualize o orçamento com a loja.');
   if(p.hasVariants){
    const v=sqlite.prepare('SELECT stock FROM product_variants WHERE product_id=? AND id=? AND active=1').get(i.productId,i.variantId||'');
    if(!reserving && !v){
     // The order predates colors or its color was removed. The store assigns the returned units.
     sqlite.prepare('UPDATE products SET unassigned_stock=unassigned_stock+? WHERE id=?').run(i.qty,i.productId);
     continue;
    }
    if(!v || (reserving && v.stock<i.qty))throw new Error('Estoque insuficiente para reservar a cor '+(i.variantName||'selecionada')+'. Atualize o orçamento ou reponha o estoque.');
    sqlite.prepare('UPDATE product_variants SET stock=stock+? WHERE product_id=? AND id=?').run(direction*i.qty,i.productId,i.variantId);
    touched.add(i.productId);
   }else{
    if(reserving&&product.stock<i.qty)throw new Error(manual?'Estoque insuficiente para esta venda. Reponha o produto ou registre a venda sem movimentar estoque.':'Estoque insuficiente para reservar este pedido. Reponha o produto antes de confirmar a entrada.');
    sqlite.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(direction*i.qty,i.productId);
   }
  }
  for(const id of touched)syncStock(id);
 }
 const now=new Date().toISOString();
 sqlite.prepare('UPDATE orders SET status=?,paid=?,reserved=?,total=?,shipping=?,discount=?,discount_reason=?,stock_action=?,updated_at=? WHERE id=?').run(status,paid,reserving?1:0,total,JSON.stringify(delivery),discount,discountReason,stockAction,now,row.id);
 const discountHistory=discount!==row.discount||discountReason!==row.discount_reason?` · desconto R$ ${(discount/100).toFixed(2).replace('.',',')}${discountReason?' ('+discountReason+')':''}`:'';
 const stockHistory=manual&&!!row.reserved!==reserving?reserving?' · baixa de estoque registrada':' · estoque devolvido':'';
 sqlite.prepare('INSERT INTO events(id,order_id,message,created_at) VALUES(?,?,?,?)').run(crypto.randomUUID(),row.id,`${statuses[status]} · recebido R$ ${(paid/100).toFixed(2).replace('.',',')}${discountHistory}${stockHistory}`,now);
 return {ok:true};
}
