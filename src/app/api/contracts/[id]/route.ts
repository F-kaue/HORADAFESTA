import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  DEFAULT_CONTRACT_TEMPLATE,
  ensureConsumptionDiffClause,
} from "@/lib/contracts/template";
import { z } from "zod";

export const dynamic = "force-dynamic";

const patchSchema = z.object({
  status: z.enum(["rascunho", "enviado", "assinado", "cancelado"]).optional(),
  contratante_name: z.string().nullable().optional(),
  contratante_cpf: z.string().nullable().optional(),
  contratante_phone: z.string().nullable().optional(),
  event_address: z.string().nullable().optional(),
  event_date: z.string().nullable().optional(),
  event_time: z.string().nullable().optional(),
  package_description: z.string().nullable().optional(),
  contract_value: z.number().nullable().optional(),
  body_override: z.string().nullable().optional(),
  signature_city: z.string().nullable().optional(),
  signature_day: z.string().nullable().optional(),
  signature_month: z.string().nullable().optional(),
  signature_year: z.string().nullable().optional(),
  notes: z.string().nullable().optional(),
  lead_id: z.string().uuid().nullable().optional(),
});

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { data, error } = await supabase
    .from("contracts")
    .select("*, lead:leads(id, name, status, whatsapp, event_date)")
    .eq("id", id)
    .single();

  if (error || !data) {
    return NextResponse.json({ error: "Contrato não encontrado" }, { status: 404 });
  }

  const { data: template } = await supabase
    .from("contract_templates")
    .select("id, body")
    .eq("user_id", user.id)
    .eq("is_default", true)
    .maybeSingle();

  let templateBody = template?.body ?? DEFAULT_CONTRACT_TEMPLATE;
  templateBody = ensureConsumptionDiffClause(templateBody);
  if (template?.id && template.body !== templateBody) {
    await supabase
      .from("contract_templates")
      .update({ body: templateBody, updated_at: new Date().toISOString() })
      .eq("id", template.id)
      .eq("user_id", user.id);
  }

  // Contratos já personalizados também recebem a cláusula 5.3 se ainda não tiverem.
  let bodyOverride = data.body_override as string | null;
  if (bodyOverride) {
    const syncedOverride = ensureConsumptionDiffClause(bodyOverride);
    if (syncedOverride !== bodyOverride) {
      bodyOverride = syncedOverride;
      await supabase
        .from("contracts")
        .update({ body_override: syncedOverride, updated_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", user.id);
    }
  }

  return NextResponse.json({
    ...data,
    body_override: bodyOverride,
    contract_value: data.contract_value != null ? Number(data.contract_value) : null,
    template_body: templateBody,
  });
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const parsed = patchSchema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };

  for (const [key, value] of Object.entries(parsed.data)) {
    if (value !== undefined) updates[key] = value;
  }

  // null no body_override costumava apagar o texto (bug da UI antiga). Ignora limpeza por null.
  if (updates.body_override === null) {
    delete updates.body_override;
  }

  // Garante a cláusula 5.3 quando o texto personalizado é salvo.
  if (typeof updates.body_override === "string" && updates.body_override.trim()) {
    updates.body_override = ensureConsumptionDiffClause(updates.body_override);
  }

  if (parsed.data.status === "enviado") {
    updates.sent_at = new Date().toISOString();
  }

  const { data, error } = await supabase
    .from("contracts")
    .update(updates)
    .eq("id", id)
    .select("*, lead:leads(id, name, status)")
    .single();

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({
    ...data,
    contract_value: data.contract_value != null ? Number(data.contract_value) : null,
  });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Não autorizado" }, { status: 401 });

  const { data: contract } = await supabase
    .from("contracts")
    .select("signed_file_path")
    .eq("id", id)
    .single();

  if (!contract) {
    return NextResponse.json({ error: "Contrato não encontrado" }, { status: 404 });
  }

  if (contract.signed_file_path) {
    await supabase.storage.from("contract-documents").remove([contract.signed_file_path]);
  }

  const { error } = await supabase.from("contracts").delete().eq("id", id);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
