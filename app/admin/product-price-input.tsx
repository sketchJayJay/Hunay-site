import {useState} from 'react';

export default function ProductPriceInput({id,cents,onChange}:{
 id:string;
 cents:number;
 onChange:(cents:number)=>void;
}){
 const [draft,setDraft]=useState<string|null>(null);
 const formatted=cents>0?(cents/100).toFixed(2).replace('.',','):'';
 return <input id={id} type="text" inputMode="decimal" required placeholder="0,00"
  value={draft??formatted}
  onChange={event=>{
   const input=event.currentTarget;
   const text=input.value;
   setDraft(text);
   const amount=/^\d+(?:[,.]\d{1,2})?$/.test(text)?Math.round(Number(text.replace(',','.'))*100):0;
   const valid=Number.isSafeInteger(amount)&&amount>0&&amount<=100000000;
   input.setCustomValidity(text&&!valid?'Informe um preço positivo com até duas casas decimais. Exemplo: 79,90.':'');
   onChange(valid?amount:0);
  }}
  onBlur={event=>{if(event.currentTarget.validity.valid)setDraft(null);}}/>;
}
