export type Kind = "linha" | "cheia";

export type Card = {
  id: number;
  numbers: number[];
  /** Quanto foi pago, em centavos: é o que volta na venda. */
  price: number;
  /** Números marcados (pelo jogador, ou todos os sorteados se ele marca sozinho). */
  marks: number[];
};

export type RoundInfo = {
  id: number;
  number: number;
  /** Quantas linhas e cheias valem prêmio nesta rodada. */
  lineGoal: number;
  fullGoal: number;
  paused: boolean;
  /** Números na ordem em que saíram. */
  draws: number[];
};

/** Vitória confirmada pelo organizador. */
export type Win = { id: number; name: string; cardId: number; kind: Kind };

/** Aviso de linha ou cheia esperando conferência. */
export type Claim = { id: number; name: string; playerId: string; cardId: number; kind: Kind; ball: number };

export type AdminPlayer = {
  id: string;
  name: string;
  balance: number;
  autoMark: boolean;
  isHost: boolean;
  cards: Card[];
  /** Prêmios já pagos nesta rodada, em centavos. */
  prizes: number;
};

export type AdminState = {
  round: RoundInfo;
  cardPrice: number;
  players: AdminPlayer[];
  wins: Win[];
  claims: Claim[];
};

export type PlayerState = {
  name: string;
  balance: number;
  autoMark: boolean;
  round: RoundInfo;
  cardPrice: number;
  cards: Card[];
  prizes: number;
  /** Vitórias de todos os jogadores. */
  wins: Win[];
  /** Só os avisos deste jogador. */
  claims: Claim[];
  stats: { rounds: number; cards: number };
};

export type TransactionType = "saldo_inicial" | "ajuste" | "compra" | "venda" | "premio";

export type BalanceMode = "adicionar" | "remover" | "definir";

export type ActionReply<S> = { ok: boolean; message: string; state?: S; data?: unknown };
