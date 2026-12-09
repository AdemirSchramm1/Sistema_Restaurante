import pm from "/tmp/med/node_modules/.pnpm/picomatch@4.0.7/node_modules/picomatch/index.js";
import fs from "node:fs";
const cfg = fs.readFileSync("/tmp/med/vitest.config.mts","utf8");
// extrai os blocos de include por nome
const gates = {
 menu: ["src/application/menu/**/*.ts","src/application/ordering/{tablets,menu-access,menu}.ts","src/infra/photos/**/*.ts","src/infra/db/repositories/menu-repository.ts"],
 cash: ["src/application/cash/**/*.ts","src/infra/db/repositories/cash-repository.ts","src/infra/db/repositories/sales-repository.ts"],
 staff: ["src/application/ordering/staff-orders.ts","src/application/ordering/staff-order-input.ts","src/application/ordering/save-order.ts"],
 billing: ["src/application/billing/**/*.ts","src/infra/db/repositories/billing-repository.ts"],
 stock: ["src/application/inventory/**/*.ts","src/infra/db/repositories/{item,group,movement,recipe,report}-repository.ts"],
 orders: ["src/application/{ordering,suppliers}/**/*.ts","src/infra/db/repositories/{ordering,addon,supplier}-repository.ts"],
 audit: ["src/application/audit/**/*.ts","src/infra/db/repositories/audit-repository.ts"],
 comandas: ["src/application/ordering/{tab-cards,tab-mode,tablet-cards}.ts","src/infra/db/repositories/tab-card-repository.ts"],
 geral: ["src/application/**/*-input.ts"],
};
const sum = JSON.parse(fs.readFileSync("/tmp/out/cov-integ/coverage-summary.json","utf8"));
const out = {};
for (const f of Object.keys(sum)) { if (f==="total") continue; const n=f.replace("/tmp/med/","");
  const hit = Object.entries(gates).filter(([,g])=>g.some(p=>pm(p)(n))).map(([k])=>k);
  out[n]=hit; }
fs.writeFileSync("/tmp/out/gates.json", JSON.stringify(out,null,1));
for (const [n,h] of Object.entries(out)) if (!h.length) console.log(n);
