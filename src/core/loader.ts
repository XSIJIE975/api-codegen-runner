import { OpenAPIAdapter, ApifoxAdapter } from 'api-codegen-universal';
import type {
  StandardOutput,
  ApifoxConfig,
  InputSource,
} from 'api-codegen-universal';
import { logger } from '../utils/logger';
import { UserConfig } from '../types';
import {
  isApifoxConfigObject,
  isBuffer,
  isOpenApiDocumentObject,
  isReadableStream,
} from './inputShape';

/**
 * 自动识别适配器类型（未显式指定 mode 时）。
 * 判定规则与配置校验保持一致：
 * - 非空字符串 / URL / Buffer / Readable / OpenAPI 文档对象 → openapi
 * - 含 projectId 与 token 的对象 → apifox
 * - 其他输入抛出错误
 */
export function detectAdapterType(
  input: unknown,
  mode?: UserConfig['mode'],
): 'openapi' | 'apifox' {
  if (mode) return mode;

  if (isApifoxConfigObject(input)) return 'apifox';

  if (typeof input === 'string') {
    if (input.length > 0) return 'openapi';
  } else if (
    input instanceof URL ||
    isBuffer(input) ||
    isReadableStream(input) ||
    isOpenApiDocumentObject(input)
  ) {
    return 'openapi';
  }

  throw new Error(
    '无法自动识别 input 类型，请在配置中显式指定 mode: "openapi" | "apifox"',
  );
}

function describeInput(input: unknown): string {
  if (typeof input === 'string') return input;
  if (input instanceof URL) return input.toString();
  if (isBuffer(input)) return 'buffer';
  if (isReadableStream(input)) return 'stream';
  return 'inline OpenAPI document';
}

export class DataLoader {
  async load(config: UserConfig): Promise<StandardOutput> {
    const { input, mode, requestConfig } = config;

    // 1. 自动判断模式
    const adapterType = detectAdapterType(input, mode);

    logger.info(`Using adapter type: ${adapterType}`);

    // 2. 根据模式调用不同的 Adapter
    // 失败时直接向上抛出，由调用方（CLI / Vite 插件）统一记录错误，
    // 避免同一错误被打印两遍
    let data;
    if (adapterType === 'apifox') {
      logger.info(
        `Fetching from Apifox Project: ${(input as ApifoxConfig).projectId}...`,
      );
      const adapter = new ApifoxAdapter();
      data = await adapter.parse(input as ApifoxConfig, requestConfig);
    } else {
      logger.info(`Fetching OpenAPI Schema: ${describeInput(input)}...`);
      const adapter = new OpenAPIAdapter();
      data = await adapter.parse(input as InputSource, requestConfig);
    }

    logger.success('Schema loaded successfully.');
    return data as StandardOutput;
  }
}
