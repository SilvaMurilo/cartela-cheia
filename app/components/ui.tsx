import { useEffect, useId, useRef } from "react";
import type { Notice } from "~/lib/use-live";

type Variant = "primary" | "go" | "plain" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-b text-white border-[#123f8f]",
  go: "bg-n text-white border-[#064d29]",
  danger: "bg-i text-white border-[#8a121b]",
  plain: "bg-white text-ink border-line ring-2 ring-inset ring-line",
};

export const buttonClass = (variant: Variant = "primary", extra = "") =>
  `inline-flex min-h-14 items-center justify-center rounded-2xl border-b-4 px-5 py-2 text-center ` +
  `font-display text-xl font-bold leading-tight active:translate-y-0.5 ` +
  `disabled:opacity-50 disabled:active:translate-y-0 ${variants[variant]} ${extra}`;

export function Button({
  variant,
  className,
  ...props
}: React.ComponentProps<"button"> & { variant?: Variant }) {
  return <button type="button" {...props} className={buttonClass(variant, className)} />;
}

export function Field({ label, hint, ...props }: React.ComponentProps<"input"> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-lg font-bold">
        {label}
      </label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        {...props}
        className="min-h-14 w-full rounded-2xl border-2 border-soft bg-white px-4 text-xl"
      />
      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-base text-soft">
          {hint}
        </p>
      )}
    </div>
  );
}

export const MoneyField = (props: React.ComponentProps<typeof Field>) => (
  <Field inputMode="decimal" autoComplete="off" placeholder="0,00" {...props} />
);

/** Janela que sobe do rodapé no celular e fica centralizada em telas maiores. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className="mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-lg animate-sheet overflow-y-auto overscroll-contain rounded-t-3xl bg-paper text-ink sm:mb-auto sm:rounded-3xl"
    >
      <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mb-4 flex items-start justify-between gap-3">
          <h2 id={titleId} className="text-2xl wrap-anywhere">
            {title}
          </h2>
          <button
            type="button"
            onClick={() => ref.current?.close()}
            className="-mt-1 min-h-12 shrink-0 rounded-xl px-3 font-bold underline"
          >
            Fechar
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}

/** Aviso no topo. Usa popover para aparecer também por cima de uma janela aberta. */
export function Toast({ notice }: { notice: Notice | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!notice) return;
    const popover = ref.current;
    popover?.showPopover?.();
    return () => popover?.hidePopover?.();
  }, [notice]);
  return (
    <div
      ref={ref}
      popover="manual"
      role="status"
      className="pointer-events-none fixed inset-x-0 top-0 bottom-auto z-40 m-0 flex w-full justify-center border-0 bg-transparent p-3 pt-[max(0.75rem,env(safe-area-inset-top))]"
    >
      {notice && (
        <p
          key={notice.key}
          className={`max-w-md animate-pop rounded-2xl border-2 border-white px-5 py-3 text-lg font-bold text-white shadow-lg ${notice.ok ? "bg-n" : "bg-i"}`}
        >
          {notice.message}
        </p>
      )}
    </div>
  );
}

export const Offline = ({ online }: { online: boolean }) =>
  online ? null : (
    <p role="alert" className="bg-ink px-4 py-2 text-center font-bold text-white">
      Sem conexão. Tentando de novo…
    </p>
  );

const FLAGS = ["bg-b", "bg-i", "bg-n", "bg-g", "bg-o"];

/** Bandeirinhas de festa. */
export const Bunting = () => (
  <div aria-hidden className="flex gap-1.5 border-t-4 border-ink bg-sun px-1">
    {Array.from({ length: 15 }, (_, i) => (
      <span
        key={i}
        className={`h-7 flex-1 [clip-path:polygon(0_0,100%_0,100%_100%,50%_65%,0_100%)] ${FLAGS[i % 5]}`}
      />
    ))}
  </div>
);
