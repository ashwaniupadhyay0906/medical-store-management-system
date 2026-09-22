/* Durable database persistence bridge.
 * LocalStorage is only the instant UI cache. Every save is queued in order and
 * persisted to the authenticated MySQL app_state record. Logout/page-exit waits
 * for the same queue so a transaction cannot disappear between sessions.
 */
(function(){
  'use strict';
  let persistChain=Promise.resolve(),loading=false;
  const api='/api/store-state';
  const canSync=()=>location.protocol!=='file:';
  const token=()=>localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
  const authHeaders=()=>{const t=token();return t?{Authorization:`Bearer ${t}`}:{}};
  const keyFor=()=>typeof storeKey==='function'?storeKey():`pragatiStoreData:${String(window.currentUser?.email||'owner')}`;
  const accountKey=()=>{let a={};try{a=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{};return `account:${a.email||window.currentUser?.email||'owner'}`};

  async function put(key,state){
    if(!canSync()||loading||!token())return;
    const response=await fetch(api,{method:'PUT',headers:{'Content-Type':'application/json',...authHeaders()},body:JSON.stringify({key,state})});
    if(!response.ok){const out=await response.json().catch(()=>({}));throw new Error(out.error||'Database save failed');}
  }
  function queue(key,state){
    const snapshot=JSON.parse(JSON.stringify(state));
    persistChain=persistChain.catch(()=>{}).then(()=>put(key,snapshot)).catch(error=>{console.warn('Database persistence pending:',error.message); return Promise.reject(error)});
    return persistChain;
  }
  window.flushDurableState=async function(){try{await persistChain}catch{}return true};

  const localSaveStore=window.saveStore;
  if(typeof localSaveStore==='function'&&!window.__durableSaveStoreWrapped){
    window.__durableSaveStoreWrapped=true;
    window.saveStore=function(data){
      localSaveStore(data);
      const promise=queue(keyFor(),data);
      /* A dashboard refresh is triggered only after the database write succeeds.
         This prevents zero/stale cards from being painted before persistence. */
      promise.then(()=>{if(typeof window.refreshDurableDashboard==='function'&&typeof currentPageName==='function'&&currentPageName()==='dashboard')window.refreshDurableDashboard()}).catch(()=>{});
      return promise;
    };
  }

  const localSaveUser=window.saveUser;
  if(typeof localSaveUser==='function'&&!window.__durableSaveUserWrapped){
    window.__durableSaveUserWrapped=true;
    window.saveUser=function(data){
      localSaveUser(data);
      let account={};try{account=JSON.parse(localStorage.getItem('pragatiMedicalAccount')||'{}')}catch{}
      queue(`account:${account.email||currentUser?.email||'owner'}`,account);
    };
  }

  async function loadState(key){
    const response=await fetch(`${api}?key=${encodeURIComponent(key)}`,{headers:authHeaders(),cache:'no-store'});
    if(!response.ok)throw new Error('Database load failed');
    return (await response.json()).state;
  }

  async function loadPersistentInvoices(){
    const response=await fetch('/api/invoices/persistent',{headers:authHeaders(),cache:'no-store'});
    if(!response.ok)throw new Error('Persistent invoice load failed');
    const out=await response.json();
    return Array.isArray(out.invoices)?out.invoices:[];
  }

  function mergePersistentSales(records,invoices){
    if(!records||typeof records!=='object'||!Array.isArray(invoices))return records;
    const local=Array.isArray(records.sales)?records.sales:[];
    const byNo=new Map(local.map(s=>[String(s.invoice||s.invoiceNo||'').trim().toLowerCase(),s]));
    const durable=invoices.map(i=>{
      const key=String(i.invoice||'').trim().toLowerCase(),old=byNo.get(key)||{};
      const items=Array.isArray(i.items)&&i.items.length?i.items.map(x=>({...x,medicineId:x.medicineId??x.id,qty:Number(x.qty||0),price:Number(x.price||x.rate||0),mrp:Number(x.mrp||0),gstRate:Number(x.gstRate||0)})):(Array.isArray(old.items)?old.items:[]);
      return {...old,...i,invoice:i.invoice||old.invoice,customer:i.customer||old.customer||'Walk-in Customer',payment:i.payment||old.payment||'Cash',amount:Number(i.amount??old.amount??0),amountPaid:Number(i.amountPaid??old.amountPaid??0),balance:Number(i.balance??old.balance??0),items};
    });
    const durableKeys=new Set(durable.map(s=>String(s.invoice||'').trim().toLowerCase()));
    const legacyOnly=local.filter(s=>{const k=String(s.invoice||s.invoiceNo||'').trim().toLowerCase();return !k||!durableKeys.has(k)});
    records.sales=[...durable,...legacyOnly];
    return records;
  }

  const originalStartApp=window.startApp;
  if(typeof originalStartApp==='function'&&!window.__durableStartAppWrapped){
    window.__durableStartAppWrapped=true;
    window.startApp=function(name){
      originalStartApp(name);
      if(!canSync()||!token())return;
      const recordKey=keyFor();
      const profileKey=accountKey();
      Promise.all([loadState(recordKey),loadState(profileKey),loadPersistentInvoices().catch(error=>{console.warn('Persistent invoice load unavailable:',error.message);return []})]).then(([records,profile,persistentInvoices])=>{
        loading=true;
        if(records&&typeof records==='object'){
          mergePersistentSales(records,persistentInvoices);
          localStorage.setItem(recordKey,JSON.stringify(records));
        }
        if(profile&&typeof profile==='object'){
          const durablePhoto=String(currentUser?.photo||'');
          const sessionUser=(window.__MSMS_AUTH_USER&&typeof window.__MSMS_AUTH_USER==='object')?window.__MSMS_AUTH_USER:{};
          // app_state is only a compatibility/cache layer. Never let stale cached
          // identity fields replace the real authenticated MySQL user.
          const merged={...currentUser,...profile};
          if(sessionUser.name)merged.name=sessionUser.name;
          if(sessionUser.email)merged.email=sessionUser.email;
          if(sessionUser.role)merged.role=sessionUser.role;
          if(sessionUser.shop)merged.shop=sessionUser.shop;
          if(sessionUser.shopId)merged.shopId=sessionUser.shopId;
          if(!String(profile.photo||'').trim()&&durablePhoto)merged.photo=durablePhoto;
          localStorage.setItem('pragatiMedicalAccount',JSON.stringify(merged));
          currentUser=merged;updateUserUI?.();
        }
        loading=false;
        render(currentPageName?.()||'dashboard');
        if(typeof window.refreshDurableDashboard==='function')window.refreshDurableDashboard();
      }).catch(error=>{loading=false;console.warn('Using local cache while database loads:',error.message)});
    };
  }

  /* Never allow the current session to be invalidated before the latest
     transaction has reached MySQL. This covers every existing logout button
     without changing its UI or click handler. */
  if(!window.__durableLogoutFetchWrapped){
    window.__durableLogoutFetchWrapped=true;
    const nativeFetch=window.fetch.bind(window);
    window.fetch=async function(resource,options={}){
      const target=typeof resource==='string'?resource:(resource?.url||'');
      if(/\/api\/auth\/(?:sessions\/logout|logout)(?:\?|$)/.test(target)&&typeof window.flushDurableState==='function')await window.flushDurableState();
      return nativeFetch(resource,options);
    };
  }

  const flushOnExit=()=>{try{window.flushDurableState?.()}catch{}};
  window.addEventListener('pagehide',flushOnExit);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushOnExit()});
})();
