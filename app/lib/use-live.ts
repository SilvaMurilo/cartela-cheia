import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import type { ActionReply } from "./types";

const POLL_MS = 2000;
const TIMEOUT_MS = 15_000;

export type Notice = { ok: boolean; message: string; key: number };

/**
 * Mantém a tela igual ao servidor: consulta a cada 2 segundos e envia ações.
 * Respostas antigas são descartadas, para a tela nunca voltar no tempo.
 */
export function useLive<S>(url: string, loginUrl: string, initial: S) {
  const [state, setState] = useState(initial);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const navigate = useNavigate();
  const epoch = useRef(0);
  const busy = useRef(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    let polling = false;
    let last = "";
    let lastEpoch = -1;

    async function poll() {
      clearTimeout(timer);
      if (polling || document.hidden) return;
      polling = true;
      const started = epoch.current;
      try {
        if (!busy.current) {
          const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
          if (stopped) return;
          if (response.status === 401) return void navigate(loginUrl);
          if (!response.ok) throw new Error(String(response.status));
          const text = await response.text();
          if (stopped) return;
          setOnline(true);
          if (started === epoch.current && (text !== last || lastEpoch !== started)) {
            last = text;
            lastEpoch = started;
            setState(JSON.parse(text));
          }
        }
      } catch {
        if (!stopped) setOnline(false);
      } finally {
        polling = false;
        if (!stopped) timer = setTimeout(poll, POLL_MS);
      }
    }

    timer = setTimeout(poll, POLL_MS);
    document.addEventListener("visibilitychange", poll);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [url, loginUrl, navigate]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.ok ? 3500 : 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const send = useCallback(
    async (intent: string, fields: Record<string, string | number> = {}): Promise<ActionReply<S>> => {
      if (busy.current) return { ok: false, message: "" };
      busy.current = true;
      epoch.current++;
      setPending(intent);
      let reply: ActionReply<S>;
      try {
        const body = new FormData();
        body.set("intent", intent);
        for (const [name, value] of Object.entries(fields)) body.set(name, String(value));
        const response = await fetch(url, { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) });
        reply = await response.json();
        if (response.status === 401) navigate(loginUrl);
        if (reply.state) setState(reply.state);
        setOnline(true);
      } catch {
        reply = { ok: false, message: "Sem resposta do servidor. Confira a tela antes de tentar de novo." };
      } finally {
        epoch.current++;
        busy.current = false;
        setPending(null);
      }
      if (reply.message) setNotice({ ok: reply.ok, message: reply.message, key: Date.now() });
      return reply;
    },
    [url, loginUrl, navigate],
  );

  return { state, online, pending, notice, send };
}

export type Live<S> = ReturnType<typeof useLive<S>>;
