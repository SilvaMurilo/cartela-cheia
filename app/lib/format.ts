const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

export const money = (cents: number) => brl.format(cents / 100);

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const MAX_CENTS = 100_000_000; // R$ 1 milhão por operação

/** Lê "10", "10,50", "1.000,00" ou "10.50" e devolve centavos, ou null se inválido. */
export function parseMoney(input: string): number | null {
  let text = input.replace(/R\$|\s/g, "");
  if (text.includes(",")) text = text.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(text)) text = text.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return cents <= MAX_CENTS ? cents : null;
}

export const cleanName = (name: string) => name.normalize("NFC").trim().replace(/\s+/g, " ");
export const nameKey = (name: string) => cleanName(name).toLocaleLowerCase("pt-BR");
