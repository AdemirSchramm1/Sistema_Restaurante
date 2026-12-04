-- Spec 021, revisão de 2026-12-04: o restaurante novo nasce no modo Comanda. Só muda o padrão da
-- coluna: os restaurantes que já existem continuam no modo que estão.
ALTER TABLE "restaurants" ALTER COLUMN "tab_mode" SET DEFAULT 'CARD';