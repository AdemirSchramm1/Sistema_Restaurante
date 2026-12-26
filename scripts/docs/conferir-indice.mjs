// Confere o índice da documentação (docs/README.md): todo `.md` de `docs/` tem de aparecer no
// índice, direto ou num sub-índice (um README.md que o índice liga, como `validacao/README.md`).
// Link para pasta não conta. Também acusa link do índice para um `.md` de docs/ que não existe.
// Funções puras testadas em tests/support/docs-indice.test.ts; roda no job `estatico` da CI com
// `pnpm docs:check`, que também roda em PR só de documentação.

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const INDEX = "README.md";

/**
 * Destinos dos links Markdown `[texto](destino)` de um texto, sem âncora e sem título.
 * @param {string} text
 * @returns {string[]}
 */
function linkTargets(text) {
  return [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)]
    .map((m) => (m[1] ?? "").split("#")[0] ?? "")
    .filter((t) => t !== "" && !/^[a-z][a-z0-9+.-]*:/i.test(t));
}

/**
 * Caminho de um link, relativo a docs/, visto do arquivo `from`; `null` se sai de docs/.
 * @param {string} from
 * @param {string} target
 * @returns {string | null}
 */
function resolveLink(from, target) {
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(from), target));
  return resolved.startsWith("../") || resolved === ".." ? null : resolved;
}

/**
 * Documentos fora do índice e links quebrados do índice.
 * @param {{ files: string[]; read: (file: string) => string }} docs caminhos relativos a docs/
 * @returns {{ missing: string[]; broken: string[] }}
 */
export function checkIndex({ files, read }) {
  const existing = new Set(files);
  const indexed = new Set([INDEX]);
  const broken = new Set();
  const queue = [INDEX];
  while (queue.length > 0) {
    const index = /** @type {string} */ (queue.shift());
    for (const target of linkTargets(read(index))) {
      const file = resolveLink(index, target);
      if (file === null || !file.endsWith(".md")) continue;
      if (!existing.has(file)) {
        broken.add(file);
        continue;
      }
      if (indexed.has(file)) continue;
      indexed.add(file);
      if (path.posix.basename(file) === INDEX) queue.push(file);
    }
  }
  return {
    missing: files.filter((f) => !indexed.has(f)).sort(),
    broken: [...broken].sort(),
  };
}

/**
 * Todos os `.md` de uma pasta, com caminho relativo a ela e barra `/`.
 * @param {string} root
 * @returns {string[]}
 */
export function listMarkdown(root) {
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".md"))
    .map((e) => path.relative(root, path.join(e.parentPath, e.name)).split(path.sep).join("/"))
    .sort();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../docs");
  const { missing, broken } = checkIndex({
    files: listMarkdown(root),
    read: (f) => readFileSync(path.join(root, f), "utf8"),
  });
  for (const f of missing) console.error(`docs/${f} não está no índice (docs/README.md)`);
  for (const f of broken) console.error(`docs/README.md liga docs/${f}, que não existe`);
  if (missing.length + broken.length > 0) process.exit(1);
  console.log("Índice de docs/ completo.");
}
