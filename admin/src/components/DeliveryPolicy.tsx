import {useState,useEffect} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from '../api';

export function DeliveryPolicy() {
 const query=useQuery({queryKey:['delivery-policy'],queryFn:()=>api('/admin/delivery-policy')});
 const cache=useQueryClient();
 const [form,setForm]=useState({active:false,charge_basis:'',product_fee_mode:'',discount_percent:'',discount_min_quantity:'',combine_sellers:false,eligible_categories:''});
 const [zones,setZones]=useState([{name:'',areas:'',fee:'',discount_eligible:false}]);
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[message,setMessage]=useState('');
 useEffect(()=>{if(query.data){const p=query.data;setForm({...p,discount_percent:String(p.discount_percent),discount_min_quantity:String(p.discount_min_quantity),eligible_categories:p.eligible_categories.join(', ')});setZones(p.zones.map((z:any)=>({...z,areas:z.areas.join(', ')})));}},[query.data]);
 async function save(e:React.FormEvent) {
  e.preventDefault();setBusy(true);setError('');setMessage('');
  try{await api('/admin/delivery-policy',{method:'POST',body:JSON.stringify({active:form.active,charge_basis:form.charge_basis,product_fee_mode:form.product_fee_mode,discount_percent:form.discount_percent,discount_min_quantity:Number(form.discount_min_quantity),combine_sellers:form.combine_sellers,eligible_categories:form.eligible_categories.split(',').map(s=>s.trim()).filter(Boolean),zones:zones.map(z=>({...z,areas:z.areas.split(',').map(a=>a.trim()).filter(Boolean)}))})});setMessage('Delivery rules saved. Existing quotes must be refreshed.');await cache.invalidateQueries({queryKey:['delivery-policy']});}
  catch(e){setError(e instanceof Error?e.message:'Could not save delivery rules.');}finally{setBusy(false);}
 }
 if(query.isPending)return <p className="loading-text">Loading delivery configuration...</p>;
 if(query.isError)return <button className="secondary-button" onClick={()=>query.refetch()}>Retry delivery configuration</button>;
 return <section className="panel settings-panel delivery-policy-editor" style={{marginTop:24}}><h2>Delivery Rules</h2><p className="form-description">Enter approved rates in NLE. Without area rules, saved seller fees apply once per listing. Areas are matched by their entered name; GPS is not used.</p>{query.data == null && <p role="status">Delivery is enabled using saved seller fees, charged once per listing with no discount. Save area rules below only to replace this pricing.</p>}<form onSubmit={save}><div className="form-grid">
 <label>Enable configured delivery<input type="checkbox" checked={form.active} onChange={e=>setForm({...form,active:e.target.checked})} /></label>
 <label>Zone fee charged<select required value={form.charge_basis} onChange={e=>setForm({...form,charge_basis:e.target.value})}><option value="">Select charging rule</option><option value="seller">Once per seller</option><option value="listing">Once per product listing</option><option value="order">Once per order</option></select></label>
 <label>Seller product delivery fees<select required value={form.product_fee_mode} onChange={e=>setForm({...form,product_fee_mode:e.target.value})}><option value="">Select fee rule</option><option value="replace">Replace with zone fee</option><option value="add">Add once per listing to zone fee</option></select></label>
 <label>Delivery discount (%)<input required type="number" min="0" max="100" step="0.01" value={form.discount_percent} onChange={e=>setForm({...form,discount_percent:e.target.value})} /></label>
 <label>Minimum eligible item quantity<input required type="number" min="2" step="1" value={form.discount_min_quantity} onChange={e=>setForm({...form,discount_min_quantity:e.target.value})} /></label>
 <label>Combine eligible quantities across sellers<input type="checkbox" checked={form.combine_sellers} onChange={e=>setForm({...form,combine_sellers:e.target.checked})} /></label>
 <label>Eligible categories (comma separated; blank means all)<input value={form.eligible_categories} onChange={e=>setForm({...form,eligible_categories:e.target.value})} /></label></div>
 <p className="muted-note">Each area must belong to one zone. Discounts apply only to delivery shares of eligible listings. An order-wide zone fee is allocated among sellers by their product subtotals; each seller's base charge is allocated equally among its listings.</p>
 {zones.map((z,i)=><fieldset key={i} style={{margin:'18px 0',padding:16,border:'1px solid #e4eaf7'}}><legend>Delivery zone {i+1}</legend><div className="form-grid">{(['name','areas','fee'] as const).map(field=><label key={field}>{field==='name'?'Zone name':field==='areas'?'Supported area names (comma separated)':'Zone fee (NLE)'}<input required value={z[field]} type={field==='fee'?'number':'text'} min={field==='fee'?'0':undefined} step={field==='fee'?'0.01':undefined} onChange={e=>setZones(zones.map((row,j)=>j===i?{...row,[field]:e.target.value}:row))} /></label>)}<label>Eligible for delivery discount<input type="checkbox" checked={z.discount_eligible} onChange={e=>setZones(zones.map((row,j)=>j===i?{...row,discount_eligible:e.target.checked}:row))} /></label></div><button type="button" className="text-button" disabled={zones.length===1} onClick={()=>setZones(zones.filter((_,j)=>j!==i))}>Remove zone</button></fieldset>)}
 <button type="button" className="secondary-button" onClick={()=>setZones([...zones,{name:'',areas:'',fee:'',discount_eligible:false}])}>Add Zone</button><div className="settings-actions"><button className="primary-button" disabled={busy}>{busy?'Saving...':'Save Delivery Rules'}</button>{message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}</div></form></section>;
}
