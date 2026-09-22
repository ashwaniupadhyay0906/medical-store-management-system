(()=>{
  const tokenKey='pragatiCloudSession';
  const getToken=()=>sessionStorage.getItem(tokenKey)||localStorage.getItem(tokenKey)||'';
  const saveSession=(token,user,remember=true)=>{
    (remember?localStorage:sessionStorage).setItem(tokenKey,token);
    localStorage.setItem('pragatiMedicalAccount',JSON.stringify({...user,cloudAccount:true}));
  };
  const clearSession=()=>{sessionStorage.removeItem(tokenKey);localStorage.removeItem(tokenKey)};
  const nativeFetch=window.fetch.bind(window);
  window.fetch=(resource,options={})=>{
    const target=typeof resource==='string'?resource:resource?.url||'';
    if(target.startsWith('/api/')&&getToken()){
      const headers=new Headers(options.headers||{});headers.set('Authorization',`Bearer ${getToken()}`);options={...options,headers};
    }
    return nativeFetch(resource,options);
  };
  async function api(path,body){
    const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data=await response.json();if(!response.ok)throw new Error(data.error||'Request could not be completed.');return data;
  }
  function startCloudSession(data,remember=true){saveSession(data.token,data.user,remember);startApp(data.user.name);}
  const login=document.querySelector('#sign-in');
  if(login)login.onclick=async()=>{
    hideAuthError('login-error');
    try{
      const data=await api('/api/auth/login',{email:$('#login-email').value.trim().toLowerCase(),password:$('#login-password').value});
      startCloudSession(data,Boolean(document.querySelector('#login-form input[type=checkbox]')?.checked));
    }catch(error){showAuthError('login-error',error.message)}
  };
  const register=document.querySelector('#create-account');
  if(register)register.onclick=async()=>{
    hideAuthError('create-error');
    const name=$('#owner-name').value.trim(),email=$('#create-email').value.trim().toLowerCase(),password=$('#create-password').value,confirm=$('#confirm-password').value;
    if(!name||!email||!password||!confirm){showAuthError('create-error','Please complete all required fields.');return}
    if(password!==confirm){showAuthError('create-error','Password mismatch. New password and confirm password must be the same.');return}
    try{
      const storeName=document.querySelector('#create-form label input:not([id])')?.value?.trim()||'Pragati Medical Store';
      const data=await api('/api/auth/register',{storeName,name,email,password});startCloudSession(data);
    }catch(error){showAuthError('create-error',error.message)}
  };
  const logout=document.querySelector('#logout');
  if(logout)logout.onclick=async()=>{
    try{await api('/api/auth/logout',{})}catch{}clearSession();location.reload();
  };
})();
