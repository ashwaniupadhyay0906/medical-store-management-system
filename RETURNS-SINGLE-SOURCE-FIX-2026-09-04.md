# Returns single-source fix

## Root cause
Multiple deferred render wrappers could overwrite `window.render`, while `zz-final-working-flow-authority.js` itself was non-deferred and therefore executed before the deferred feature scripts. The Returns page could consequently be rendered/bound by a legacy controller, including localStorage-based reference loaders, instead of the live MySQL controller.

## Fix
1. `zz-final-working-flow-authority.js` is now `defer` and is physically the last script in `index.html`.
2. The authority's Returns branch renders `multiReturnsPage()` directly.
3. It invokes only the authoritative V8 Returns controller (`__MSMS_V8_BIND_RETURNS__`).
4. Legacy `renderReturnReferences()`, `bindReturnReference()`, and `bindLiveReturnButton()` are not invoked by the authority.
5. The V8 controller loads `/api/returns/references` and `/api/returns/reference` from the live server/MySQL data.

This removes the render/binding competition for Returns and makes the final authority genuinely last.
