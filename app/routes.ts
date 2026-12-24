import { index, route, type RouteConfig } from "@react-router/dev/routes";

export default [
  index("routes/inicio.ts"),
  route("entrar", "routes/entrar.tsx"),
  route("jogar", "routes/jogar.tsx"),
  route("sair", "routes/sair.ts"),
  route("admin/entrar", "routes/admin-entrar.tsx"),
  route("admin/backup", "routes/admin-backup.ts"),
  route("admin", "routes/admin.tsx", [
    index("routes/admin-sorteio.tsx"),
    route("jogadores", "routes/admin-jogadores.tsx"),
    route("historico", "routes/admin-historico.tsx"),
    route("ajustes", "routes/admin-ajustes.tsx"),
  ]),
  route("api/jogar", "routes/api-jogar.ts"),
  route("api/admin", "routes/api-admin.ts"),
] satisfies RouteConfig;
