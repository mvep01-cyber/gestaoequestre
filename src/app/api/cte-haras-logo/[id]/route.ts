import { readFile } from "node:fs/promises";
import { getCurrentUser, isTenantAvailable } from "@/lib/current-user";
import { getPool } from "@/lib/db";
import { isUuid, LOGO_TYPE, logoAbsolutePath } from "@/lib/cte-haras-logo";

const notFound = () => Response.json({ error: "Imagem não encontrada." }, { status: 404 });

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user || !isTenantAvailable(user)) {
    return Response.json({ error: "Não autorizado." }, { status: 401 });
  }
  const { id } = await context.params;
  if (!isUuid(id)) return notFound();

  // CLIENTE só lê o logo do próprio cadastro; ADMIN lê o dos cadastros que administra.
  const isOwnRegistration =
    user.perfil === "CLIENTE" && user.tenant_id && user.cadastro_cte_haras_id === id;
  if (user.perfil !== "ADMIN" && !isOwnRegistration) return notFound();

  const result = await getPool().query<{ caminho: string; mime_type: string }>(
    `select caminho, mime_type
     from public.arquivos
     where tipo = $1 and cadastro_cte_haras_id = $2
       and ($3::uuid is null or tenant_id = $3)`,
    [LOGO_TYPE, id, user.perfil === "ADMIN" ? null : user.tenant_id],
  );
  const record = result.rows[0];
  const filePath = record ? logoAbsolutePath(record.caminho) : null;
  if (!record || !filePath) return notFound();

  try {
    const bytes = new Uint8Array(await readFile(filePath));
    return new Response(bytes, {
      headers: {
        "Content-Type": record.mime_type,
        "Content-Disposition": "inline",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  } catch (error) {
    console.error("Falha ao ler logo do CTE/Haras:", error);
    return notFound();
  }
}
