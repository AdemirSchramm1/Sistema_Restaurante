import { installErrorBeacon } from "@/lib/error-beacon";

// Erros do navegador vão para /api/erros (spec 027). Roda antes da hidratação, em toda tela.
installErrorBeacon(window);
