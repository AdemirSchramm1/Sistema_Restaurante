import type { ErrorEvent } from "@sentry/nextjs";
import { scrubPath, scrubText } from "@/domain/monitoring/scrub";

/** URL sem query: origem e caminho limpo. */
function scrubUrl(url: string): string {
  const origin = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]*/i.exec(url)?.[0] ?? "";
  return origin + scrubPath(url);
}

/**
 * `beforeSend` do Sentry (spec 027, R6): o relatório já sai limpo do nosso código, mas o SDK pode
 * juntar coisas sozinho (erro solto do processo, contexto da requisição). Aqui só fica o que não é
 * dado pessoal: usuário, cabeçalhos, cookies, corpo, query, extra e breadcrumbs saem.
 */
export function scrubEvent<E extends ErrorEvent>(event: E): E {
  delete event.user;
  delete event.extra;
  event.breadcrumbs = [];
  if (event.request) {
    const { url, method } = event.request;
    event.request = { ...(url ? { url: scrubUrl(url) } : {}), ...(method ? { method } : {}) };
  }
  if (event.message) event.message = scrubText(event.message);
  if (event.transaction) event.transaction = scrubPath(event.transaction);
  if (event.tags) {
    for (const [k, v] of Object.entries(event.tags)) {
      if (typeof v === "string") event.tags[k] = k === "tela" ? scrubPath(v) : scrubText(v);
    }
  }
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
    for (const f of ex.stacktrace?.frames ?? []) {
      // Linhas do código-fonte e variáveis locais podem ter dado digitado.
      delete f.vars;
      delete f.context_line;
      delete f.pre_context;
      delete f.post_context;
      if (f.filename) f.filename = scrubText(f.filename);
      if (f.abs_path) f.abs_path = scrubText(f.abs_path);
    }
  }
  return event;
}
