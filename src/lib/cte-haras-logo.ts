import "server-only";
import { rm } from "node:fs/promises";
import path from "node:path";
import type { Pool } from "pg";

export const LOGO_TYPE = "LOGO_CTE_HARAS";
export const LOGO_MAX_BYTES = 5 * 1024 * 1024;
const LOGO_MAX_SIDE = 4096;
const LOGO_MAX_PIXELS = 12_000_000;

export type LogoImage = { mime: string; extension: string };

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  );
}

function jpegSize(bytes: Uint8Array) {
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      return {
        height: (bytes[offset + 5] << 8) | bytes[offset + 6],
        width: (bytes[offset + 7] << 8) | bytes[offset + 8],
      };
    }
    if (length < 2) return null;
    offset += 2 + length;
  }
  return null;
}

function pngSize(bytes: Uint8Array) {
  if (bytes.length < 24 || Buffer.from(bytes.subarray(12, 16)).toString("ascii") !== "IHDR") {
    return null;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function webpSize(bytes: Uint8Array) {
  if (bytes.length < 30) return null;
  const chunk = Buffer.from(bytes.subarray(12, 16)).toString("ascii");
  if (chunk === "VP8 ") {
    return {
      width: (bytes[26] | (bytes[27] << 8)) & 0x3fff,
      height: (bytes[28] | (bytes[29] << 8)) & 0x3fff,
    };
  }
  if (chunk === "VP8L") {
    const bits = bytes[21] | (bytes[22] << 8) | (bytes[23] << 16) | (bytes[24] << 24);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") {
    return {
      width: 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16)),
      height: 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16)),
    };
  }
  return null;
}

// O formato é identificado pelo conteúdo, nunca pelo nome ou tipo informado
// pelo navegador (um arquivo .jfif com JPEG válido é aceito).
export function inspectLogo(bytes: Uint8Array): { image?: LogoImage; error?: string } {
  let image: LogoImage | null = null;
  let size: { width: number; height: number } | null = null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    image = { mime: "image/jpeg", extension: ".jpg" };
    size = jpegSize(bytes);
  } else if (
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  ) {
    image = { mime: "image/png", extension: ".png" };
    size = pngSize(bytes);
  } else if (
    Buffer.from(bytes.subarray(0, 4)).toString("ascii") === "RIFF" &&
    Buffer.from(bytes.subarray(8, 12)).toString("ascii") === "WEBP"
  ) {
    image = { mime: "image/webp", extension: ".webp" };
    size = webpSize(bytes);
  }
  if (!image) {
    return { error: "Formato inválido. Envie uma imagem JPEG, PNG ou WebP." };
  }
  if (!size || size.width < 1 || size.height < 1) {
    return { error: "Não foi possível ler as dimensões da imagem." };
  }
  if (
    size.width > LOGO_MAX_SIDE ||
    size.height > LOGO_MAX_SIDE ||
    size.width * size.height > LOGO_MAX_PIXELS
  ) {
    return { error: `A imagem deve ter no máximo ${LOGO_MAX_SIDE} px de largura ou altura.` };
  }
  return { image };
}

export function logoAbsolutePath(relativePath: string) {
  const storageRoot = path.resolve(process.cwd(), "storage", "uploads");
  const filePath = path.resolve(storageRoot, relativePath);
  return filePath.startsWith(`${storageRoot}${path.sep}`) ? filePath : null;
}

export async function removeStoredFile(relativePath: string | null | undefined) {
  if (!relativePath) return;
  const filePath = logoAbsolutePath(relativePath);
  if (!filePath) return;
  try {
    await rm(filePath, { force: true });
  } catch (error) {
    console.error("Falha ao remover arquivo de logo:", error);
  }
}

export function logoUrl(registrationId: string, fileId: string) {
  return `/api/cte-haras-logo/${registrationId}?v=${fileId}`;
}

// Falha de consulta (ex.: migração ainda não aplicada) nunca deve derrubar o painel.
export async function loadLogoUrls(pool: Pool, tenantId: string) {
  const urls = new Map<string, string>();
  try {
    const result = await pool.query<{ id: string; cadastro_cte_haras_id: string }>(
      `select id, cadastro_cte_haras_id
       from public.arquivos
       where tipo = $1 and tenant_id = $2 and cadastro_cte_haras_id is not null`,
      [LOGO_TYPE, tenantId],
    );
    for (const row of result.rows) {
      urls.set(row.cadastro_cte_haras_id, logoUrl(row.cadastro_cte_haras_id, row.id));
    }
  } catch (error) {
    console.error("Falha ao consultar logos de CTE/Haras:", error);
  }
  return urls;
}
