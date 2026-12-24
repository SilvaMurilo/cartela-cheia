import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { createCookieSessionStorage, redirect } from "react-router";
import { nameKey } from "../lib/format.ts";
import { findPlayerByName } from "./game.server.ts";

const PLAYER_PASSWORD = "123"; // igual para todos os jogadores, por regra do jogo

function required(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Variável de ambiente ${name} não configurada.`);
  return value;
}

type SessionData = { admin?: string; playerId?: string };

const createStorage = (name: string) =>
  createCookieSessionStorage<SessionData>({
    cookie: {
      name,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 30,
      secrets: [required("SESSION_SECRET")],
    },
  });

// Cookies separados: o mesmo celular pode organizar e jogar.
const storages: { admin?: ReturnType<typeof createStorage>; player?: ReturnType<typeof createStorage> } = {};
const adminStorage = () => (storages.admin ??= createStorage("bingo_admin"));
const playerStorage = () => (storages.player ??= createStorage("bingo_jogador"));

const same = (a: string, b: string) =>
  timingSafeEqual(createHash("sha256").update(a).digest(), createHash("sha256").update(b).digest());

/** Muda quando a senha do admin muda, o que derruba as sessões antigas. */
const adminStamp = () =>
  createHmac("sha256", required("SESSION_SECRET"))
    .update(`${required("ADMIN_USER")}\n${required("ADMIN_PASSWORD")}`)
    .digest("hex");

export async function loginAdmin(user: string, password: string) {
  const expected = required("ADMIN_PASSWORD");
  if (expected === PLAYER_PASSWORD) {
    throw new Error("ADMIN_PASSWORD não pode ser igual à senha dos jogadores.");
  }
  const userOk = same(nameKey(user), nameKey(required("ADMIN_USER")));
  if (!same(password, expected) || !userOk) return null;
  const session = await adminStorage().getSession();
  session.set("admin", adminStamp());
  return redirect("/admin", { headers: { "Set-Cookie": await adminStorage().commitSession(session) } });
}

export async function isAdmin(request: Request) {
  const session = await adminStorage().getSession(request.headers.get("Cookie"));
  const stamp = session.get("admin");
  return typeof stamp === "string" && same(stamp, adminStamp());
}

/** Para páginas: manda para o login quem não é admin. */
export async function requireAdmin(request: Request) {
  if (!(await isAdmin(request))) throw redirect("/admin/entrar");
}

export async function loginPlayer(name: string, password: string) {
  const playerId = password.trim() === PLAYER_PASSWORD ? await findPlayerByName(name) : null;
  if (!playerId) return null;
  const session = await playerStorage().getSession();
  session.set("playerId", playerId);
  return redirect("/jogar", { headers: { "Set-Cookie": await playerStorage().commitSession(session) } });
}

export async function getPlayerId(request: Request) {
  const session = await playerStorage().getSession(request.headers.get("Cookie"));
  return session.get("playerId") ?? null;
}

export async function logout(who: "admin" | "player") {
  const storage = who === "admin" ? adminStorage() : playerStorage();
  return redirect(who === "admin" ? "/admin/entrar" : "/entrar", {
    headers: { "Set-Cookie": await storage.destroySession(await storage.getSession()) },
  });
}
