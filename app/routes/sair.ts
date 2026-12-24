import { redirect } from "react-router";
import { logout } from "~/server/session.server";
import type { Route } from "./+types/sair";

export const loader = () => redirect("/jogar");

export async function action({ request }: Route.ActionArgs) {
  const form = await request.formData();
  return logout(form.get("quem") === "admin" ? "admin" : "player");
}
