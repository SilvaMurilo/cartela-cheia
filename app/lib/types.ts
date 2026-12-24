export type Card = { id: number; numbers: number[] };

export type RoundInfo = {
  id: number;
  number: number;
  /** Números na ordem em que saíram. */
  draws: number[];
};

export type AdminPlayer = {
  id: string;
  name: string;
  balance: number;
  cards: Card[];
  /** Prêmios já pagos nesta rodada, em centavos. */
  prizes: number;
};

export type AdminState = {
  round: RoundInfo;
  cardPrice: number;
  players: AdminPlayer[];
};

export type PlayerState = {
  name: string;
  balance: number;
  round: RoundInfo;
  cardPrice: number;
  cards: Card[];
  prizes: number;
  stats: { rounds: number; cards: number };
};

export type TransactionType = "saldo_inicial" | "ajuste" | "compra" | "premio";

export type ActionReply<S> = { ok: boolean; message: string; state?: S; data?: unknown };
