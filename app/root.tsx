import "@fontsource-variable/baloo-2/wght.css";
import "@fontsource-variable/nunito/wght.css";
import "./app.css";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";
import type { Route } from "./+types/root";
import { Bunting, buttonClass } from "./components/ui";

export const meta: Route.MetaFunction = () => [
  { title: "Cartela Cheia: bingo em família" },
  { name: "description", content: "Bingo virtual para jogar em família, cada um no seu celular." },
  { name: "robots", content: "noindex" },
];

export function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#ffd23f" />
        <link rel="icon" href="/favicon.svg" type="image/svg+xml" />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export default function App() {
  return <Outlet />;
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return (
    <main className="min-h-dvh bg-sun">
      <Bunting />
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <h1 className="text-4xl">{notFound ? "Página não encontrada" : "Não deu para abrir"}</h1>
        <p className="my-6 text-xl">
          {notFound
            ? "Este endereço não existe no jogo."
            : "Confira a internet do celular e tente de novo. Seu saldo e suas cartelas estão guardados."}
        </p>
        <a href="/" className={buttonClass("primary", "w-full")}>
          {notFound ? "Ir para o jogo" : "Tentar de novo"}
        </a>
      </div>
    </main>
  );
}
