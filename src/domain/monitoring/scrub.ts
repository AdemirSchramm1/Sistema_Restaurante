/**
 * Limpeza do que vai para o monitoramento de erros (spec 027, US3). Nada de código do QR, e-mail,
 * valor digitado, telefone ou token sai do nosso servidor. Funções puras: rodam antes de qualquer
 * envio e de novo no `beforeSend` do Sentry.
 */

const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

/** Rotas cujo segmento seguinte é um código ou token (o nome entre colchetes é o da pasta em `app/`). */
const SECRET_SEGMENTS: readonly { prefix: readonly string[]; param: string; rest?: true }[] = [
  { prefix: ["c"], param: "[code]" },
  { prefix: ["m"], param: "[token]" },
  { prefix: ["t"], param: "[token]" },
  { prefix: ["convite"], param: "[token]" },
  { prefix: ["cardapio", "comanda"], param: "[code]" },
  { prefix: ["cardapio", "qr"], param: "[token]" },
  { prefix: ["fotos"], param: "[...path]", rest: true },
];

const MAX_TEXT = 4000;

/** Caminho sem código, sem id, sem `?` e sem `#`. Aceita URL completa (devolve só o caminho). */
export function scrubPath(input: string): string {
  let segments: string[];
  try {
    // `URL` tira a origem, o `?` e o `#`; `segments[0]` é o vazio antes da primeira barra.
    segments = new URL(input, "http://x").pathname.split("/");
  } catch {
    return "/";
  }
  for (const rule of SECRET_SEGMENTS) {
    const n = rule.prefix.length + 1;
    if (segments.length > n && rule.prefix.every((p, i) => segments[i + 1] === p)) {
      segments.splice(n, rule.rest ? Infinity : 1, rule.param);
      break;
    }
  }
  return segments.map((p) => p.replace(UUID, "[id]")).join("/");
}

const URL_IN_TEXT = /\b(https?:\/\/[^/?#\s"'`)<>]+)([^\s"'`)<>]*)/gi;
/** Caminho e, no fim, a linha e a coluna da pilha (`…/c/código:1:2`), que não fazem parte dele. */
const PATH_AND_POSITION = /(.*?)((?::\d+){0,2})$/;
const SECRET_PATH_IN_TEXT =
  /(^|[\s"'`(=])(\/(?:c|m|t|convite|cardapio\/comanda|cardapio\/qr|fotos)\/[^\s"'`)<>]+)/g;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g;
const PG_KEY_VALUE = /\)=\([^)]*\)/g;
const QUOTED = /"[^"\n]*"|'[^'\n]*'|`[^`\n]*`/g;
const MONEY = /R\$\s?\d[\d.,]*/g;
const TOKEN = /\b(?=[A-Za-z0-9_-]*\d)(?=[A-Za-z0-9_-]*[A-Za-z])[A-Za-z0-9_-]{20,}\b/g;
/** Não pega a linha e a coluna de uma pilha (`arquivo.js:1:234567`). */
const LONG_NUMBER = /(?<![:\w])\(?\d[\d.\-\s()/]*\d\)?/g;

const digits = (s: string) => s.replace(/\D/g, "").length;

/** Mensagem ou pilha sem dado pessoal nem segredo, cortada em 4.000 caracteres. */
export function scrubText(input: string): string {
  const out = input
    .replace(URL_IN_TEXT, (_m, origin: string, rest: string) =>
      rest.replace(
        PATH_AND_POSITION,
        (_r, path: string, position: string) => origin + scrubPath(path) + position,
      ),
    )
    .replace(SECRET_PATH_IN_TEXT, (_m, lead: string, path: string) => lead + scrubPath(path))
    .replace(EMAIL, "[e-mail]")
    .replace(PG_KEY_VALUE, ")=([valor])")
    .replace(QUOTED, "[valor]")
    .replace(MONEY, "[valor]")
    .replace(UUID, "[id]")
    .replace(TOKEN, "[código]")
    .replace(LONG_NUMBER, (m) => (digits(m) < 6 ? m : "[número]"));
  return out.slice(0, MAX_TEXT);
}
