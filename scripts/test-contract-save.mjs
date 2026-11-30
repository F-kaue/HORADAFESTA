/**
 * Testa se body_override persiste de ponta a ponta no Supabase.
 * Uso: node scripts/test-contract-save.mjs
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const envText = readFileSync(join(root, ".env.local"), "utf8");
const env = Object.fromEntries(
  envText
    .split(/\r?\n/)
    .filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      return [l.slice(0, i).trim(), l.slice(i + 1).trim()];
    })
);

const supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: rows, error } = await supabase
  .from("contracts")
  .select("id, body_override, contratante_name, status")
  .order("updated_at", { ascending: false })
  .limit(1);

if (error) throw error;
const row = rows?.[0];
if (!row) {
  console.error("Nenhum contrato para testar");
  process.exit(1);
}

const marker = `TESTE_SAVE_${Date.now()}`;
const base = row.body_override || "CONTRATO DE PRESTAÇÃO DE SERVIÇOS\n";
const next = `${base.trim()}\n\n${marker}\n`;

const { error: upErr } = await supabase
  .from("contracts")
  .update({ body_override: next, updated_at: new Date().toISOString() })
  .eq("id", row.id);
if (upErr) throw upErr;

const { data: fresh, error: rErr } = await supabase
  .from("contracts")
  .select("id, body_override")
  .eq("id", row.id)
  .single();
if (rErr) throw rErr;

const ok = String(fresh.body_override || "").includes(marker);
console.log({
  id: row.id,
  name: row.contratante_name,
  wroteMarker: marker,
  persisted: ok,
  savedLen: String(fresh.body_override || "").length,
});

// Limpa o marker de teste
await supabase
  .from("contracts")
  .update({
    body_override: base,
    updated_at: new Date().toISOString(),
  })
  .eq("id", row.id);

if (!ok) {
  console.error("FALHA: body_override não persistiu no banco");
  process.exit(1);
}
console.log("OK: banco grava body_override corretamente");
