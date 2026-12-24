import { Form, Link, useNavigation } from "react-router";
import { BingoBall } from "./bingo";
import { Bunting, Button } from "./ui";

export function LoginPage({
  title,
  error,
  other,
  children,
}: {
  title: string;
  error?: string;
  other: { to: string; label: string };
  children: React.ReactNode;
}) {
  const busy = useNavigation().state !== "idle";
  return (
    <main className="min-h-dvh bg-sun pb-8">
      <Bunting />
      <div className="mx-auto max-w-md px-5">
        <div aria-hidden className="flex justify-center gap-1.5 pt-8 pb-3">
          {[7, 22, 38, 54, 71].map((n) => (
            <BingoBall key={n} number={n} />
          ))}
        </div>
        <h1 className="mb-6 text-center text-5xl">Cartela Cheia</h1>
        <Form method="post" className="space-y-5 rounded-3xl bg-paper p-5">
          <h2 className="text-2xl">{title}</h2>
          {children}
          {error && (
            <p role="alert" className="rounded-2xl bg-i px-4 py-3 text-lg font-bold text-white">
              {error}
            </p>
          )}
          <Button type="submit" variant="go" className="w-full" disabled={busy}>
            {busy ? "Entrando…" : "Entrar"}
          </Button>
        </Form>
        <Link to={other.to} className="mt-5 grid min-h-14 place-items-center text-lg font-bold underline">
          {other.label}
        </Link>
      </div>
    </main>
  );
}
