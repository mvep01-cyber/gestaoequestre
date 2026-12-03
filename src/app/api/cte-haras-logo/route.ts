import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { getCurrentUser } from "@/lib/current-user";
import { getPool } from "@/lib/db";
import {
  inspectLogo,
  isUuid,
  LOGO_MAX_BYTES,
  LOGO_TYPE,
  logoAbsolutePath,
  logoUrl,
  removeStoredFile,
} from "@/lib/cte-haras-logo";
import { isSameOrigin } from "@/lib/request-security";

function fail(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

async function requireAdmin(request: Request) {
  if (!isSameOrigin(request)) {
    return { response: fail("Origem da solicitação inválida.", 403) };
  }
  const user = await getCurrentUser();
  if (!user || user.perfil !== "ADMIN") {
    return { response: fail("Somente usuários ADMIN podem alterar o logo.", 403) };
  }
  return { user };
}

export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.user) return auth.response;
  const user = auth.user;

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > LOGO_MAX_BYTES + 64 * 1024) {
    return fail("A imagem deve ter no máximo 5 MB.", 413);
  }
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail("Formulário de imagem inválido.", 400);
  }
  const file = form.get("file");
  const registrationId = form.get("cadastroId");
  if (!isUuid(registrationId) || !(file instanceof File)) {
    return fail("Informe o cadastro e a imagem.", 400);
  }
  if (file.size < 1) return fail("A imagem está vazia.", 400);
  if (file.size > LOGO_MAX_BYTES) return fail("A imagem deve ter no máximo 5 MB.", 413);

  const bytes = new Uint8Array(await file.arrayBuffer());
  const inspected = inspectLogo(bytes);
  if (!inspected.image) return fail(inspected.error ?? "Imagem inválida.", 400);
  const { mime, extension } = inspected.image;

  const pool = getPool();
  const registration = await pool.query<{ tenant_id: string }>(
    "select tenant_id from public.cadastros_cte_haras where id = $1",
    [registrationId],
  );
  const tenantId = registration.rows[0]?.tenant_id;
  if (!tenantId) return fail("Cadastro CTE/Haras não encontrado.", 404);

  const fileId = randomUUID();
  const relativePath = `${tenantId}/${fileId}${extension}`;
  const absolutePath = logoAbsolutePath(relativePath);
  if (!absolutePath) return fail("Não foi possível salvar a imagem.", 500);
  try {
    await mkdir(path.dirname(absolutePath), { recursive: true });
    await writeFile(absolutePath, bytes, { flag: "wx" });
  } catch (error) {
    console.error("Falha ao salvar logo do CTE/Haras:", error);
    return fail("Não foi possível salvar a imagem.", 500);
  }

  // O arquivo novo só substitui o anterior quando o vínculo é confirmado.
  const client = await pool.connect();
  let previousPath: string | null = null;
  try {
    await client.query("begin");
    const locked = await client.query(
      "select id from public.cadastros_cte_haras where id = $1 and tenant_id = $2 for update",
      [registrationId, tenantId],
    );
    if (!locked.rowCount) {
      await client.query("rollback");
      await removeStoredFile(relativePath);
      return fail("Cadastro CTE/Haras não encontrado.", 404);
    }
    const previous = await client.query<{ caminho: string }>(
      `delete from public.arquivos
       where tipo = $1 and cadastro_cte_haras_id = $2 and tenant_id = $3
       returning caminho`,
      [LOGO_TYPE, registrationId, tenantId],
    );
    previousPath = previous.rows[0]?.caminho ?? null;
    await client.query(
      `insert into public.arquivos (
         id, tenant_id, enviado_por, tipo, nome_original, mime_type,
         tamanho_bytes, caminho, cadastro_cte_haras_id
       )
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        fileId,
        tenantId,
        user.id,
        LOGO_TYPE,
        path.basename(file.name).slice(0, 200) || `logo${extension}`,
        mime,
        file.size,
        relativePath,
        registrationId,
      ],
    );
    await client.query("commit");
  } catch (error) {
    try {
      await client.query("rollback");
    } catch (rollbackError) {
      console.error("Falha ao desfazer a gravação do logo:", rollbackError);
    }
    await removeStoredFile(relativePath);
    console.error("Falha ao registrar logo do CTE/Haras:", error);
    return fail("Não foi possível registrar a imagem.", 500);
  } finally {
    client.release();
  }

  await removeStoredFile(previousPath);
  return Response.json({ id: fileId, url: logoUrl(registrationId, fileId) }, { status: 201 });
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.user) return auth.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return fail("Solicitação inválida.", 400);
  }
  const registrationId =
    typeof body === "object" && body !== null
      ? (body as { cadastroId?: unknown }).cadastroId
      : null;
  if (!isUuid(registrationId)) return fail("Cadastro inválido.", 400);

  const removed = await getPool().query<{ caminho: string }>(
    `delete from public.arquivos
     where tipo = $1 and cadastro_cte_haras_id = $2
     returning caminho`,
    [LOGO_TYPE, registrationId],
  );
  await removeStoredFile(removed.rows[0]?.caminho);
  return Response.json({ removed: removed.rowCount === 1 });
}
