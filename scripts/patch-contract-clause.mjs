/**
 * Insere a cláusula 5.3 nos modelos e contratos.
 * Também copia o modelo para contratos sem body_override (para o texto não “sumir” ao editar).
 * Uso: node scripts/patch-contract-clause.mjs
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

const url = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Faltam NEXT_PUBLIC_SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const CLAUSE =
  "5.3. Caso a quantidade consumida seja inferior à quantidade contratada, a CONTRATADA entregará a diferença ao CONTRATANTE.";
const MARKER =
  "5.2. Será permitido apenas acréscimo de itens, mediante disponibilidade e ajuste de valores.";

function ensure(body) {
  if (!body) return body;
  if (/quantidade consumida seja inferior/i.test(body)) return body;
  if (body.includes(MARKER)) return body.replace(MARKER, `${MARKER}\n\n${CLAUSE}`);
  const drinks = "CLÁUSULA 6 — SOBRE AS BEBIDAS";
  if (body.includes(drinks)) {
    return body.replace(drinks, `${CLAUSE}\n\n⸻\n\n${drinks}`);
  }
  return `${body.trim()}\n\n⸻\n\nCLÁUSULA ADICIONAL — QUANTIDADE CONSUMIDA\n\n${CLAUSE}\n`;
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data: templates, error: tErr } = await supabase
  .from("contract_templates")
  .select("id, user_id, body, is_default");
if (tErr) throw tErr;

let tUpdated = 0;
const defaultByUser = new Map();

for (const row of templates ?? []) {
  const next = ensure(row.body);
  if (next !== row.body) {
    const { error } = await supabase
      .from("contract_templates")
      .update({ body: next, updated_at: new Date().toISOString() })
      .eq("id", row.id);
    if (error) throw error;
    tUpdated++;
    row.body = next;
  }
  if (row.is_default) defaultByUser.set(row.user_id, row.body);
}

const { data: contracts, error: cErr } = await supabase
  .from("contracts")
  .select("id, user_id, body_override");
if (cErr) throw cErr;

let cUpdated = 0;
let cSeeded = 0;

for (const row of contracts ?? []) {
  if (row.body_override) {
    const next = ensure(row.body_override);
    if (next !== row.body_override) {
      const { error } = await supabase
        .from("contracts")
        .update({ body_override: next, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) throw error;
      cUpdated++;
    }
    continue;
  }

  const seed = ensure(defaultByUser.get(row.user_id) || "");
  if (!seed) continue;
  const { error } = await supabase
    .from("contracts")
    .update({ body_override: seed, updated_at: new Date().toISOString() })
    .eq("id", row.id);
  if (error) throw error;
  cSeeded++;
}

console.log(`templates atualizados: ${tUpdated}`);
console.log(`contratos com cláusula inserida: ${cUpdated}`);
console.log(`contratos que receberam cópia do modelo: ${cSeeded}`);
