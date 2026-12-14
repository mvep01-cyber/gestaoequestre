export const FINANCE_DESCRIPTION_MAX_BYTES = 30;
export const FINANCE_DESCRIPTION_ERROR =
  `A descrição deve ter no máximo ${FINANCE_DESCRIPTION_MAX_BYTES} bytes (caracteres acentuados ocupam 2 bytes).`;

const encoder = new TextEncoder();

export function descriptionByteLength(value: string) {
  return encoder.encode(value).length;
}

export function exceedsFinanceDescriptionLimit(value: string) {
  return descriptionByteLength(value) > FINANCE_DESCRIPTION_MAX_BYTES;
}

export function limitFinanceDescription(value: string) {
  let result = "";
  let bytes = 0;
  for (const character of value) {
    const size = descriptionByteLength(character);
    if (bytes + size > FINANCE_DESCRIPTION_MAX_BYTES) break;
    result += character;
    bytes += size;
  }
  return result;
}
