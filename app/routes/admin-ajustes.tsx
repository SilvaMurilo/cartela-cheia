import { useRef, useState } from "react";
import { Form } from "react-router";
import { Button, buttonClass, MoneyField, Sheet } from "~/components/ui";
import { money, plural } from "~/lib/format";
import type { BackupSummary } from "~/server/backup.server";
import { useAdmin } from "./admin";

const panel = "space-y-4 rounded-3xl border-2 border-line bg-white p-4";

export default function Ajustes() {
  const { state, send, pending } = useAdmin();
  const fileInput = useRef<HTMLInputElement>(null);
  const [restore, setRestore] = useState<{ text: string; summary: BackupSummary } | null>(null);

  async function chooseFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const reply = await send("conferir-backup", { backup: text });
    if (reply.ok) setRestore({ text, summary: reply.data as BackupSummary });
  }

  return (
    <div className="space-y-5">
      <h2 className="text-3xl">Ajustes</h2>

      <section className={panel}>
        <h3 className="text-2xl">Preço da cartela</h3>
        <p className="text-lg">
          Hoje cada cartela custa <strong>{money(state.cardPrice)}</strong>.
        </p>
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget;
            const reply = await send("preco", { amount: String(new FormData(form).get("amount")) });
            if (reply.ok) form.reset();
          }}
        >
          <MoneyField label="Novo preço (R$)" name="amount" required />
          <Button type="submit" variant="go" className="w-full" disabled={pending !== null}>
            Salvar preço
          </Button>
        </form>
      </section>

      <section className={panel}>
        <h3 className="text-2xl">Backup</h3>
        <p className="text-lg">O arquivo db.json guarda jogadores, saldos, a rodada atual e todo o histórico.</p>
        <a href="/admin/backup" download="db.json" className={buttonClass("primary", "w-full")}>
          Baixar backup
        </a>
        <Button
          variant="plain"
          className="w-full"
          disabled={pending !== null}
          onClick={() => fileInput.current?.click()}
        >
          {pending === "conferir-backup" ? "Conferindo…" : "Restaurar backup"}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          aria-label="Arquivo db.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            chooseFile(file);
            e.target.value = "";
          }}
        />
      </section>

      <Form method="post" action="/sair">
        <input type="hidden" name="quem" value="admin" />
        <Button type="submit" variant="plain" className="w-full">
          Sair do painel
        </Button>
      </Form>

      {restore && (
        <Sheet title="Substituir todos os dados?" onClose={() => setRestore(null)}>
          <div className="space-y-4 text-lg">
            <p>
              Backup de <strong>{new Date(restore.summary.exportedAt).toLocaleString("pt-BR")}</strong>:{" "}
              {plural(restore.summary.players, "jogador", "jogadores")}, rodada {restore.summary.currentRound} e{" "}
              {plural(restore.summary.cards, "cartela", "cartelas")} no histórico.
            </p>
            <p className="rounded-2xl bg-gold p-3 font-bold">
              Tudo o que está no jogo agora será trocado por este arquivo. Se tiver dúvida, baixe antes um backup do
              jogo atual.
            </p>
            <a href="/admin/backup" download="db.json" className={buttonClass("plain", "w-full")}>
              Baixar backup atual
            </a>
            <Button
              variant="danger"
              className="w-full"
              disabled={pending !== null}
              onClick={async () => {
                const reply = await send("restaurar-backup", { backup: restore.text });
                if (reply.ok) setRestore(null);
              }}
            >
              {pending ? "Restaurando…" : "Sim, substituir tudo"}
            </Button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
