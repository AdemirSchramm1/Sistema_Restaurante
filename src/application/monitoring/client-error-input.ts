import { z } from "zod";

/** Corpo máximo do aviso do navegador (spec 027, R5). */
export const CLIENT_ERROR_MAX_BYTES = 8192;

const clientErrorSchema = z.strictObject({
  name: z.string().max(200),
  message: z.string().max(2000),
  stack: z.string().max(6000).nullable(),
  path: z.string().max(2000),
});

export type ClientError = z.infer<typeof clientErrorSchema>;

/** Lê o aviso que o ouvinte do navegador manda; qualquer coisa fora do formato vira `null`. */
export function readClientError(body: string): ClientError | null {
  if (new TextEncoder().encode(body).length > CLIENT_ERROR_MAX_BYTES) return null;
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return null;
  }
  const r = clientErrorSchema.safeParse(json);
  return r.success ? r.data : null;
}
