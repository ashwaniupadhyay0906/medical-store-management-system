
let __razorpayLoader=null;
function ensureRazorpayLoaded(){
  if(window.Razorpay)return Promise.resolve(window.Razorpay);
  if(__razorpayLoader)return __razorpayLoader;
  __razorpayLoader=new Promise((resolve,reject)=>{
    const existing=document.querySelector('script[data-msms-razorpay]');
    if(existing){
      existing.addEventListener('load',()=>resolve(window.Razorpay));
      existing.addEventListener('error',()=>reject(new Error('Razorpay checkout could not be loaded.')));
      return;
    }
    const script=document.createElement('script');
    script.src='https://checkout.razorpay.com/v1/checkout.js';
    script.async=true;
    script.dataset.msmsRazorpay='true';
    script.onload=()=>window.Razorpay?resolve(window.Razorpay):reject(new Error('Razorpay checkout could not be initialized.'));
    script.onerror=()=>reject(new Error('Razorpay checkout could not be loaded.'));
    document.head.appendChild(script);
  });
  return __razorpayLoader;
}
function paymentConfig(){return {cash:currentUser.cashEnabled!==false,upi:currentUser.upiEnabled!==false,card:currentUser.cardEnabled!==false,credit:currentUser.creditEnabled!==false,upiId:currentUser.upiId||''}}
function optionChecked(value){return value?'checked':''}
function openBusinessSettings(){
  const settings=paymentConfig();
  modal('Business Settings','Billing, tax, payment and inventory defaults.',`<div class="account-section"><h3>Business settings</h3><div class="form-grid"><label>Invoice / Bill Prefix<input id="invoice-prefix" value="${val('invoicePrefix','PM')}"></label><label>Invoice Format<select id="invoice-format"><option>A4 Invoice</option><option>Thermal Receipt</option></select></label><label>Tax / GST Setting<input id="tax-setting" value="${val('taxSetting','GST enabled')}"></label><label>Default Discount (%)<input id="discount" type="number" value="${val('discount','0')}"></label><label>Low Stock Alert Limit<input id="low-stock" type="number" value="${val('lowStock','100')}"></label><label>Expiry Alert Days<input id="expiry-days" type="number" value="${val('expiryDays','60')}"></label></div></div><div class="account-section"><h3>Payment methods</h3><p>Choose the payment options available while creating a bill.</p><div class="form-grid"><label class="check"><input id="payment-cash" type="checkbox" ${optionChecked(settings.cash)}> Cash payment</label><label class="check"><input id="payment-upi" type="checkbox" ${optionChecked(settings.upi)}> UPI payment</label><label class="check"><input id="payment-card" type="checkbox" ${optionChecked(settings.card)}> Debit / card payment</label><label class="check"><input id="payment-credit" type="checkbox" ${optionChecked(settings.credit)}> Credit payment</label><label style="grid-column:1/-1">UPI ID<input id="upi-id" value="${settings.upiId}" placeholder="example@upi"></label></div><p style="margin-top:10px">UPI QR automatically shows the invoice amount when a customer scans it.</p></div>`,'Save business settings');
  $('#modal-save').onclick=()=>{const upiId=$('#upi-id').value.trim();if($('#payment-upi').checked&&!upiId){notify('Enter a UPI ID to enable UPI payment');return}saveUser({invoicePrefix:$('#invoice-prefix').value.trim(),taxSetting:$('#tax-setting').value.trim(),discount:$('#discount').value,lowStock:$('#low-stock').value,expiryDays:$('#expiry-days').value,cashEnabled:$('#payment-cash').checked,upiEnabled:$('#payment-upi').checked,cardEnabled:$('#payment-card').checked,creditEnabled:$('#payment-credit').checked,upiId});$('#account-modal').classList.add('hidden');notify('Business settings saved')};
}

function invoiceAmount(){const live=typeof saleTotal==='function'?Number(saleTotal()||0):0;return live>0?live:19.76}
function upiPayment(){
  const {upiId}=paymentConfig();if(!upiId){notify('Add your UPI ID in Business Settings first');return}
  const amount=invoiceAmount().toFixed(2);const upiUri=`upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(currentUser.shop||'Pragati Medical Store')}&am=${amount}&cu=INR&tn=${encodeURIComponent('Invoice PM-2847')}`;const qr=`https://api.qrserver.com/v1/create-qr-code/?size=260x260&data=${encodeURIComponent(upiUri)}`;
  modal('Receive UPI Payment',`Invoice PM-2847 · ₹${amount}`,`<div style="text-align:center"><img src="${qr}" alt="UPI payment QR" style="width:230px;max-width:100%;border:10px solid #fff;border-radius:12px;box-shadow:0 4px 20px #0002"><p style="margin:14px 0 7px">Scan this QR from any UPI app. The payable amount is already included.</p><strong>${upiId}</strong><p><a href="${upiUri}" class="support-link">Open UPI app</a></p></div>`,'Mark payment received');
  $('#modal-save').onclick=()=>{$('#account-modal').classList.add('hidden');notify(`UPI payment of ₹${amount} received`)};
}

async function razorpayCardPayment(){
  const amount=invoiceAmount();
  try{
    const orderResponse=await fetch('/api/razorpay/order',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({amount,receipt:`PM-2847-${Date.now()}`})});
    const order=await orderResponse.json();
    if(orderResponse.ok&&order.orderId){
      await ensureRazorpayLoaded();
      if(!window.Razorpay)throw new Error('Razorpay checkout could not be initialized.');
      const checkout=new Razorpay({key:order.keyId,amount:order.amount,currency:order.currency,name:currentUser.shop||'Pragati Medical Store',description:'Invoice PM-2847',order_id:order.orderId,handler:async response=>{const verification=await fetch('/api/razorpay/verify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(response)});const result=await verification.json();if(!result.verified){notify('Payment could not be verified');return}notify(`Card payment received: ${response.razorpay_payment_id}`)},theme:{color:'#0a9a85'}});
      checkout.open();
      return;
    }
    /* No gateway keys are present on a fresh local installation. Keep the existing
       billing UI usable by recording a local card receipt instead of throwing a
       configuration error. When Razorpay keys are later added, the real checkout
       path above automatically takes precedence. */
    modal('Receive Card Payment',`Invoice PM-2847 · ₹${amount.toFixed(2)}`,`<div class="account-section"><p>Razorpay is not configured on this local installation. You can still record this card payment in the store register.</p><strong>Amount: ₹${amount.toFixed(2)}</strong></div>`,'Mark payment received');
    $('#modal-save').onclick=()=>{$('#account-modal').classList.add('hidden');notify(`Card payment of ₹${amount.toFixed(2)} recorded`)};
  }catch(error){notify(error.message||'Card payment could not be completed.')}
}
function choosePayment(method){
  const config=paymentConfig();if(!config[method]){notify(`${method.toUpperCase()} payment is disabled in Business Settings`);return}
  if(method==='upi'){upiPayment();return}
  if(method==='cash'){const received=window.prompt(`Cash received for ₹${invoiceAmount().toFixed(2)}`,invoiceAmount().toFixed(2));if(received===null)return;const change=Math.max(0,Number(received)-invoiceAmount());if(Number.isNaN(Number(received))||Number(received)<invoiceAmount()){notify('Enter a valid received cash amount');return}notify(`Cash payment received. Return ₹${change.toFixed(2)}`);return}
  if(method==='card'){razorpayCardPayment();return}
  if(method==='credit'){const customer=window.prompt('Enter customer name for credit bill');if(!customer)return;notify(`Credit bill saved for ${customer}`)}
}

document.addEventListener('click',event=>{const button=event.target.closest('.pay-methods button');if(!button)return;const method=button.textContent.trim().toLowerCase();choosePayment(method==='cash'?'cash':method==='upi'?'upi':method==='card'?'card':'credit')});
$('#manage-account').onclick=openBusinessSettings;
const renderWithPayments=render;
render=function(page){renderWithPayments(page);if(page==='billing'){const methods=document.querySelector('.pay-methods');if(methods&&!methods.querySelector('[data-method="credit"]'))methods.insertAdjacentHTML('beforeend','<button data-method="credit">Credit</button>')}};
