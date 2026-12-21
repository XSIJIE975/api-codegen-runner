/**
 * 输入源形态判定辅助函数。
 * 供配置校验（validator）与适配器自动识别（loader）共用，避免两处规则分歧。
 */

export function isReadableStream(val: unknown): boolean {
  if (typeof val !== 'object' || val === null) return false;
  const obj = val as Record<string, unknown>;
  return typeof obj.read === 'function' || typeof obj.getReader === 'function';
}

export function isBuffer(val: unknown): val is Buffer {
  return typeof Buffer !== 'undefined' && Buffer.isBuffer(val);
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return (
    typeof val === 'object' &&
    val !== null &&
    !Array.isArray(val) &&
    !(val instanceof URL) &&
    !isBuffer(val) &&
    !isReadableStream(val)
  );
}

export function isOpenApiDocumentObject(val: unknown): boolean {
  if (!isPlainObject(val)) return false;
  if ('projectId' in val) return false;
  return 'openapi' in val || 'swagger' in val || 'paths' in val;
}

export function isApifoxConfigObject(val: unknown): boolean {
  return isPlainObject(val) && 'projectId' in val && 'token' in val;
}
