import {useState} from 'react';
import {Plus,Trash2,Upload,LoaderCircle} from 'lucide-react';
import {type Product,type ProductVariant} from '../../lib/catalog';
import {createId} from '../../lib/ids';
import {uploadCatalogImage} from '../../lib/client';
import ProductPriceInput from './product-price-input';

export default function VariantFields({product,onChange,onBusyChange}:{
 product:Product;
 onChange:(update:(p:Product)=>Product)=>void;
 onBusyChange:(busy:boolean)=>void;
}){
 const [busy,setBusy]=useState(''),[error,setError]=useState('');
 const variants=product.variants||[];
 const unassigned=product.unassignedStock||0;
 function changeVariants(update:(items:ProductVariant[])=>ProductVariant[]){
  onChange(p=>{
   const next=update(p.variants||[]);
   return {...p,variants:next,stock:next.reduce((sum,v)=>sum+v.stock,0)};
  });
 }
 function edit(id:string,patch:Partial<ProductVariant>){
  changeVariants(items=>items.map(v=>v.id===id?{...v,...patch}:v));
 }
 async function upload(id:string,file:File){
  setBusy(id);onBusyChange(true);setError('');
  try{edit(id,{image:await uploadCatalogImage(file)});}
  catch(e:any){setError(e.message);}
  finally{setBusy('');onBusyChange(false);}
 }
 return <section className="variant-admin">
  <label className="checkline">
   <input type="checkbox" checked={!!product.hasVariants} disabled={!!busy} onChange={e=>{
    const checked=e.currentTarget.checked;
    onChange(p=>({...p,hasVariants:checked}));
   }}/> Este produto tem variações de cor
  </label>
  {unassigned>0&&<p className="notice" role="status">
   {unassigned} un. devolvidas aguardam definição de cor. {product.hasVariants
    ?'Distribua as unidades nos campos de devolução das cores correspondentes.'
    :'Essas unidades serão somadas ao estoque geral ao salvar.'}
  </p>}
  {product.hasVariants&&<>
   <p className="small muted">Cada cor tem preço, foto e estoque próprios. Informe apenas as unidades disponíveis, sem as já reservadas.</p>
   {variants.map((v,n)=><div className="variant-edit-card" key={v.id}>
    <div className="variant-edit-head"><strong>Cor {n+1}</strong>
     <button className="icon-button danger" type="button" aria-label={'Remover cor '+(v.name||n+1)} disabled={!!busy} onClick={()=>changeVariants(items=>items.filter(x=>x.id!==v.id))}><Trash2 size={15}/></button>
    </div>
    <div className="form-grid">
     <div className="field"><label htmlFor={'variant-name-'+v.id}>Nome da cor</label><input id={'variant-name-'+v.id} required maxLength={60} value={v.name} onChange={e=>edit(v.id,{name:e.target.value})}/></div>
     <div className="field"><label htmlFor={'variant-color-'+v.id}>Cor no catálogo</label><input id={'variant-color-'+v.id} type="color" value={v.color} onChange={e=>edit(v.id,{color:e.target.value})}/></div>
    </div>
    <div className="form-grid">
     <div className="field"><label htmlFor={'variant-price-'+v.id}>Preço (R$)</label><ProductPriceInput id={'variant-price-'+v.id} cents={v.price} onChange={price=>edit(v.id,{price})}/></div>
     <div className="field"><label htmlFor={'variant-stock-'+v.id}>Quantidade disponível</label><input id={'variant-stock-'+v.id} type="number" inputMode="numeric" min="0" max="99999" step="1" required value={v.stock} onChange={e=>edit(v.id,{stock:Number(e.target.value)})}/></div>
    </div>
    {unassigned>0&&<div className="field">
     <label htmlFor={'return-'+v.id}>Devoluções a somar a esta cor</label>
     <input id={'return-'+v.id} name={'return-'+v.id} type="number" inputMode="numeric" min="0" max={unassigned} step="1" placeholder="0"/>
    </div>}
    <div className="variant-photo-row">
     <img src={v.image||product.image} alt={'Foto da cor '+v.name}/>
     <label className="upload-button">{busy===v.id?<LoaderCircle size={16} className="spin"/>:<Upload size={16}/>} {busy===v.id?'Enviando…':'Foto desta cor'}
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={!!busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(v.id,f);}}/>
     </label>
    </div>
   </div>)}
   {error&&<p className="error" role="alert">{error}</p>}
   <button className="button outline" type="button" disabled={!!busy||variants.length>=30} onClick={()=>{
    const variant={id:createId(),name:'',color:product.color,image:product.image,price:product.price,stock:0};
    changeVariants(items=>[...items,variant]);
   }}><Plus size={16}/> Adicionar cor</button>
   {!variants.length&&<p className="small muted">Adicione pelo menos uma cor para salvar.</p>}
  </>}
 </section>;
}
