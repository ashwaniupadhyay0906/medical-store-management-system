const {spawnSync}=require('child_process');
const path=require('path');
const steps=[['db:preflight','db-preflight.js'],['test:finance','finance-live-transaction-test.js'],['test:live','live-transaction-test.js'],['test:modules','module-integration-test.js'],['test:security','security-integration-test.js'],['test:edge','edge-case-integration-test.js'],['test:e2e','e2e-browser-test.js']];
console.log('\n=== MEDICAL STORE MANAGEMENT SYSTEM — FULL TEST SUITE ===\n');
for(const [name,file] of steps){console.log(`\n>>> ${name}\n`);const r=spawnSync(process.execPath,[path.join(__dirname,file)],{stdio:'inherit',env:process.env});if(r.status!==0){console.error(`\nFULL TEST SUITE: FAIL at ${name}`);process.exit(r.status||1)}}
console.log('\n========================================');console.log('FULL TEST SUITE: PASS');console.log('Preflight + Finance + Core Transactions + Modules + Security + Edge Cases + Browser E2E');console.log('========================================');
