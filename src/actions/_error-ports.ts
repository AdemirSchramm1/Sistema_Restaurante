import "server-only";
import { serverDeps, serverReporter } from "@/infra/server";
import { restaurantFromHeaders, type ErrorPorts } from "./_errors";

/** O repórter do processo (Sentry, arquivo ou log) e o restaurante pelos cookies (spec 027). */
export function serverErrorPorts(): ErrorPorts {
  return { reporter: serverReporter(), restaurant: (h) => restaurantFromHeaders(serverDeps(), h) };
}
