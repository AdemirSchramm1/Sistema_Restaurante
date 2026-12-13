import { serverDeps } from "@/infra/server";
import { clientErrorResponse } from "@/actions/_errors";
import { serverErrorPorts } from "@/actions/_error-ports";

/** Aviso de erro do navegador (spec 027, US2): limpa e repassa ao Sentry; responde sempre 204. */
export async function POST(req: Request) {
  return clientErrorResponse(serverDeps(), serverErrorPorts(), req);
}
