(() => {
  function applyLoginSignupFix() {
    const loginSwitch = document.querySelector('#login-form .switch');
    if (loginSwitch) {
      const createButton = loginSwitch.querySelector('#show-create');
      loginSwitch.replaceChildren('New to MSMS? ', createButton || '');
    }

    const shopInput = document.querySelector('#create-form label input:not([id])');
    if (shopInput) {
      shopInput.placeholder = 'Provide shop name';
      if (shopInput.dataset.userEdited !== 'true') shopInput.value = '';
      shopInput.addEventListener('input', () => { shopInput.dataset.userEdited = 'true'; }, { once: true });
    }
  }

  applyLoginSignupFix();
  document.querySelector('#show-create')?.addEventListener('click', () => setTimeout(applyLoginSignupFix, 0));
})();
