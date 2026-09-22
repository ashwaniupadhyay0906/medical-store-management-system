/* Sends the active account token with every database request. */
(function(){
  const nativeFetch=window.fetch.bind(window);
  window.fetch=function(resource,options={}){
    const target=typeof resource==='string'?resource:resource?.url||'';
    const token=localStorage.getItem('pragatiAuthToken')||sessionStorage.getItem('pragatiCloudSession')||'';
    if(target.startsWith('/api/')&&token){
      const headers=new Headers(options.headers||{});
      headers.set('Authorization',`Bearer ${token}`);
      options={...options,headers};
    }
    return nativeFetch(resource,options);
  };
})();
