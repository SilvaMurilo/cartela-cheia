import type { Config } from "@react-router/dev/config";
import { vercelPreset } from "@vercel/react-router/vite";

export default {
  ssr: true,
  // Fora da Vercel, o build padrão permite rodar com `npm start`.
  presets: process.env.VERCEL ? [vercelPreset()] : [],
} satisfies Config;
