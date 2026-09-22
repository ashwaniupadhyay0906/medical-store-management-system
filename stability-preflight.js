/* MSMS Dashboard Stability Preflight
   Coalesces DOM mutation observers so UI repair scripts cannot create a mutation storm.
*/
(function(){
  'use strict';
  if(window.__msmsSafeMutationObserverInstalled)return;
  const NativeMO=window.MutationObserver;
  if(typeof NativeMO!=="function")return;
  window.__msmsSafeMutationObserverInstalled=true;
  window.MutationObserver=class SafeMutationObserver{
    constructor(callback){
      this._callback=typeof callback==="function"?callback:function(){};
      this._records=[]; this._scheduled=false; this._native=new NativeMO(records=>{
        this._records.push(...records);
        if(this._scheduled)return;
        this._scheduled=true;
        const run=()=>{
          this._scheduled=false;
          const records=this._records.splice(0);
          if(!records.length)return;
          try{this._callback(records,this)}catch(err){console.error("MSMS mutation observer error:",err)}
        };
        if(typeof requestAnimationFrame==="function")requestAnimationFrame(run);else setTimeout(run,16);
      });
    }
    observe(target,options){
      if(!target)return;
      /* All MSMS repair observers only need childList/subtree. Ignore characterData/attributes to prevent clock/style mutation storms. */
      const safe={childList:true,subtree:!!options?.subtree};
      this._native.observe(target,safe);
    }
    disconnect(){this._native.disconnect();this._records.length=0;this._scheduled=false}
    takeRecords(){const native=this._native.takeRecords();return this._records.splice(0).concat(native)}
  };
})();
