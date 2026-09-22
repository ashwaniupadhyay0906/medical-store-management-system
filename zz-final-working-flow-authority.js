/* MSMS SINGLE RENDER AUTHORITY — 2026-09-01
 * The application has one runtime render entry point. Legacy feature files may
 * retain helpers for compatibility, but they no longer form a render-wrapper
 * chain. Page-specific controllers are invoked explicitly from this dispatcher.
 */
(function(){
  'use strict';
  if(window.__MSMS_SINGLE_RENDER_AUTHORITY__)return;
  window.__MSMS_SINGLE_RENDER_AUTHORITY__=true;
  const core=window.__MSMS_CORE_RENDER__;
  const root=()=>document.getElementById('content');
  const safe=(fn)=>{try{return typeof fn==='function'?fn():undefined}catch(e){console.error('MSMS controller error:',e);window.notify?.(e.message||'Unable to load this section.');return undefined}};
  const render=function(page='dashboard'){
    if(!root())return;
    const p=String(page||'dashboard');
    if(p==='staff'&&typeof window.__MSMS_STAFF_RENDER__==='function')return window.__MSMS_STAFF_RENDER__();
    if(p==='purchases'&&typeof window.purchasePage==='function'){
      root().innerHTML=window.purchasePage();
      safe(window.repairPurchaseBindings);
      // Purchase medicine selection is authoritative-live: use the MySQL
      // inventory picker, not the legacy localStorage picker.
      safe(window.bindSupplier);
      safe(window.bindMedicinePicker);
      window.loadLiveSuppliers?.();
      // Preload inventory silently. The medicine dropdown must remain closed
      // until the user explicitly clicks the Medicine Name field.
      window.loadLiveInventory?.();
      window.loadPurchaseRows?.();
      window.__MSMSPurchaseTotals?.();
      return;
    }
    if((p==='medicines'||p==='inventory')&&typeof window.catalogPage==='function'){
      root().innerHTML=window.catalogPage(p);
      window.wireCatalog?.(p);
      return;
    }
    /* Customer/Supplier UI is owned by the screenshot-aligned live controller.
     * Do not fall back to the legacy entityPage() here: that renderer is only a
     * compatibility/data helper and has a different, older layout.  Keeping
     * this branch explicit prevents later render-wrapper patches from changing
     * the Customer/Supplier UI again.
     */
    if((p==='customers'||p==='suppliers')&&typeof window.renderEntityShell==='function'){
      window.renderEntityShell(p);
      if(typeof window.loadLiveEntities==='function'){
        window.loadLiveEntities(p).catch(e=>window.notify?.(e.message||'Unable to load records.'));
      }
      return;
    }
    if(p==='sold-items'&&typeof window.renderSoldShell==='function'){
      window.renderSoldShell();window.soldLoad?.().catch?.(e=>window.notify?.(e.message));return;
    }
    if((p==='sales-dues'||p==='purchase-dues')&&typeof window.renderDueShell==='function'){
      const type=p==='sales-dues'?'sale':'purchase';window.renderDueShell(type);window.loadDues?.(type).catch?.(e=>window.notify?.(e.message));return;
    }
    if(p==='reports'){
      if(typeof core==='function')core('reports');
      window.refreshReports?.();
      return;
    }
    if(p==='expenses'){
      if(typeof core==='function')core('expenses');
      window.refreshFinance?.();
      return;
    }
    if(p==='trash'&&typeof window.trashPage==='function'){
      root().innerHTML=window.trashPage();window.renderTrash?.();return;
    }
    if(p==='returns'){
      /* RETURNS SINGLE SOURCE OF TRUTH.
       * This branch owns the Returns page and its bindings. It deliberately does
       * not depend on another file having executed first. Older Returns helpers
       * remain available only for compatibility and are never used here. */
      if(typeof window.multiReturnsPage==='function') root().innerHTML=window.multiReturnsPage();
      else if(typeof core==='function') core('returns');

      const bindReturnsAuthoritative=()=>{
        const type=document.getElementById('return-type');
        const ref=document.getElementById('return-reference');
        const reason=document.getElementById('return-reason');
        const lines=document.getElementById('multi-return-lines');
        const summary=document.getElementById('return-summary');
        if(!type||!ref){window.notify?.('Returns form could not be initialized.');return;}
        const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
        const api=async(url,options={})=>{
          const r=await fetch(url,{...options,cache:'no-store',headers:{Accept:'application/json',...(options.body?{'Content-Type':'application/json'}:{}),...(token()?{Authorization:'Bearer '+token()}:{}),...(options.headers||{})}});
          const out=await r.json().catch(()=>({}));
          if(!r.ok) throw new Error(out.error||`Request failed (${r.status})`);
          return out;
        };
        const esc=v=>typeof window.escapeHtml==='function'?window.escapeHtml(String(v??'')):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
        const money=v=>typeof window.money==='function'?window.money(Number(v)||0):`₹${(Number(v)||0).toLocaleString('en-IN',{minimumFractionDigits:0,maximumFractionDigits:2})}`;
        let items=[];let meta={};let requestSeq=0;
        const selected=()=>items.map((x,i)=>{const cb=lines?.querySelector(`[data-return-index="${i}"]`),q=lines?.querySelector(`[data-return-qty="${i}"]`),qty=Math.floor(Number(q?.value||0)),available=Math.max(0,Number(x.available||0));return cb?.checked&&qty>=1&&qty<=available?{...x,qty,quantity:qty,amount:qty*Number(x.returnRate||x.rate||0)}:null}).filter(Boolean);
        const sync=()=>{if(!summary)return;const sel=selected(),amount=sel.reduce((s,x)=>s+Number(x.amount||0),0),original=Number(meta.original||0),previous=Number(meta.previous||0);summary.innerHTML=`<div class="summary-line"><span>Selected items</span><span>${sel.length}</span></div><div class="summary-line"><span>Return amount</span><span>− ${money(amount)}</span></div><div class="summary-line"><span>Previous returns</span><span>− ${money(previous)}</span></div><div class="summary-line total"><span>Revised amount</span><span>${money(Math.max(0,original-previous-amount))}</span></div>`};
        const load=async()=>{
          const seq=++requestSeq,kind=String(type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
          items=[];meta={};if(lines)lines.innerHTML='<div class="empty">Loading saved invoice/order references…</div>';sync();
          try{
            const out=await api(`/api/returns/references?type=${kind}`);if(seq!==requestSeq)return;
            const rows=Array.isArray(out.references)?out.references:[];
            ref.innerHTML=rows.length?rows.map(r=>`<option value="${esc(r.reference)}">${esc(r.reference)} · ${esc(r.party||'')}</option>`).join(''):'<option value="">No saved invoice/order</option>';
            if(!rows.length){if(lines)lines.innerHTML='<div class="empty">No saved invoice/order.</div>';sync();return;}
            await loadReference();
          }catch(e){if(seq!==requestSeq)return;ref.innerHTML='<option value="">Unable to load references</option>';if(lines)lines.innerHTML=`<div class="empty">${esc(e.message||'Return references could not be loaded.')}</div>`;sync();window.notify?.('Return references: '+(e.message||'could not be loaded.'));}
        };
        const loadReference=async()=>{
          const reference=String(ref.value||'').trim(),kind=String(type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE';
          if(!reference){items=[];meta={};if(lines)lines.innerHTML='<div class="empty">Select an invoice or purchase order.</div>';sync();return;}
          const seq=++requestSeq;if(lines)lines.innerHTML='<div class="empty">Loading medicine details…</div>';
          try{
            const out=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);if(seq!==requestSeq)return;
            items=Array.isArray(out.items)?out.items:[];meta={original:Number(out.originalAmount||0),previous:Number(out.previousReturns||0)};
            if(!lines){sync();return;}
            lines.innerHTML=items.length?`<div class="return-lines-heading"><b>Select medicines to return</b><small>Select one or more medicines and enter the return quantity.</small></div><div class="full-table"><table class="table"><thead><tr><th>RETURN</th><th>MEDICINE</th><th>BATCH</th><th>ORIGINAL QTY</th><th>RETURNED</th><th>AVAILABLE</th><th>RATE</th><th>RETURN QTY</th></tr></thead><tbody>${items.map((x,i)=>{const av=Math.max(0,Number(x.available||0));return `<tr><td><input type="checkbox" data-return-index="${i}" ${av?'':'disabled'}></td><td><strong>${esc(x.name||'—')}</strong></td><td>${esc(x.batch||'—')}</td><td>${Number(x.originalQty||0)}</td><td>${Number(x.returnedQty||0)}</td><td>${av}</td><td>${money(x.returnRate||x.rate||0)}</td><td><input type="number" data-return-qty="${i}" min="1" max="${av}" value="${av?1:0}" ${av?'':'disabled'}></td></tr>`}).join('')}</tbody></table></div>`:'<div class="empty">No medicine is available for return from this reference.</div>';
            lines.querySelectorAll('input').forEach(el=>el.addEventListener('input',()=>{if(el.dataset.returnQty!==undefined){const i=Number(el.dataset.returnQty),x=items[i],max=Math.max(0,Number(x?.available||0));el.value=String(Math.max(0,Math.min(max,Math.floor(Number(el.value||0)))))}sync()}));sync();
          }catch(e){items=[];meta={};if(lines)lines.innerHTML=`<div class="empty">${esc(e.message||'Return medicines could not be loaded.')}</div>`;sync();window.notify?.('Return medicines: '+(e.message||'could not be loaded.'));}
        };
        const generate=async()=>{
          const reference=String(ref.value||'').trim(),kind=String(type.value||'sale').toUpperCase()==='PURCHASE'?'PURCHASE':'SALE',sel=selected();
          if(!reference)return window.notify?.('Select an invoice or purchase order first.');
          if(!sel.length)return window.notify?.('Select at least one medicine and enter a valid return quantity.');
          const amount=sel.reduce((s,x)=>s+Number(x.amount||0),0),remaining=Math.max(0,Number(meta.original||0)-Number(meta.previous||0));
          if(amount>remaining+0.005)return window.notify?.(`Return amount cannot exceed the remaining amount of ${money(remaining)}.`);
          try{const refOut=await api(`/api/returns/reference?type=${kind}&reference=${encodeURIComponent(reference)}`);const saved=await api('/api/returns/durable',{method:'POST',body:JSON.stringify({type:kind,returnNo:'',reference,referenceId:Number(refOut.referenceId||0),stockAlreadyApplied:false,reason:String(reason?.value||'').trim(),items:sel.map(x=>({medicineId:Number(x.medicineId||0),batchId:Number(x.batchId||0),batch:String(x.batch||''),name:String(x.name||''),quantity:Number(x.qty||0),rate:Number(x.rate||x.returnRate||0),amount:Number(x.amount||0),unit:String(x.unit||'Unit')}))})});window.notify?.(`${kind==='SALE'?'Sales':'Purchase'} return invoice ${saved.returnNo||''} generated successfully.`);render('returns')}catch(e){window.notify?.('Return could not be generated: '+(e.message||'Unknown error.'))}
        };
        type.onchange=load;ref.onchange=loadReference;
        const btn=[...document.querySelectorAll('button')].find(b=>/generate return invoice/i.test(b.textContent||''));
        if(btn&&!btn.dataset.authoritativeReturnBound){btn.dataset.authoritativeReturnBound='1';btn.onclick=e=>{e.preventDefault();e.stopImmediatePropagation();generate()};}
        load();
      };
      /* Prefer the V8 implementation if it is actually present, otherwise use
       * the self-contained controller above. This removes script-order as a
       * runtime dependency and prevents the old "controller could not be
       * initialized" error permanently. */
      if(typeof window.__MSMS_V8_BIND_RETURNS__==='function') window.__MSMS_V8_BIND_RETURNS__();
      else bindReturnsAuthoritative();
      return;
    }
    if(p==='billing'){
      /* Sales & Billing has a dedicated detailed renderer with the original
       * 3. Medicine details workflow. Do not fall back to the legacy core
       * renderer, which replaces it with the compact Customer & Medicines UI. */
      if(typeof window.__MSMS_SALE_PAINT_BILLING__==='function'){
        window.__MSMS_SALE_PAINT_BILLING__();
        window.__MSMS_SALE_REFRESH_BILLING__?.();
      }else if(typeof core==='function'){
        core('billing');
      }
      window.configureSaleForm?.();
      return;
    }
    if(p==='settings'&&typeof window.settingsPage==='function'){
      root().innerHTML=window.settingsPage();
      const form=document.getElementById('live-settings-form');
      if(form&&typeof window.saveLiveSettings==='function')form.addEventListener('submit',window.saveLiveSettings,{once:true});
      return;
    }
    if(typeof core==='function')return core(p);
  };
  window.render=render;
  window.__MSMS_RENDER_AUTHORITY__=render;
})();
