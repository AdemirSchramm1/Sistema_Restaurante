// Observador só da validação: registra cada chamada do axe (URL, título, teste). Não muda o resultado.
const Module = require("module");
const fs = require("fs");
const LOG = process.env.AXE_LOG || "/tmp/axehook/axe.jsonl";
const orig = Module._load;
let done = false;
Module._load = function (req, parent, isMain) {
  const m = orig.apply(this, arguments);
  if (!done && req === "@axe-core/playwright") {
    const C = m.AxeBuilder || m.default || m;
    if (C && C.prototype && C.prototype.analyze) {
      done = true;
      const a = C.prototype.analyze;
      C.prototype.analyze = async function () {
        let title = null, url = null, t = null;
        try { url = this.page.url(); title = await this.page.title(); } catch {}
        try { const i = require("@playwright/test").test.info(); t = { file: i.file, line: i.line, title: i.title, project: i.project.name }; } catch {}
        const r = await a.apply(this, arguments);
        const doc = r.violations.some((v) => v.id === "document-title");
        fs.appendFileSync(LOG, JSON.stringify({ url, title, t, docTitleViolation: doc }) + "\n");
        return r;
      };
    }
  }
  return m;
};
