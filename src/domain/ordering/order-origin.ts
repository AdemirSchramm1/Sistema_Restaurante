import type { OrderSource } from "./order";

export const orderPlace = (_o: {
  tableName: string | null;
  source: OrderSource;
  cardNumber: number | null;
}) => "";
export const tabOwnerLabel = (_o: { tableName: string | null; cardNumber: number | null }) => "";
