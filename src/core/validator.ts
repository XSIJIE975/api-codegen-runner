import { z } from 'zod';
import chalk from 'chalk';
import type { Readable } from 'node:stream';
import type { InputSource } from 'api-codegen-universal';
import { UserConfig } from '../types';
import { logger } from '../utils/logger';
import {
  isBuffer,
  isOpenApiDocumentObject,
  isReadableStream,
} from './inputShape';

/**
 * 配置验证错误。
 * 由 validateConfig() 抛出，调用方应捕获并决定如何处理（日志、退出、或继续）。
 * Vite 插件等集成场景中不应直接 process.exit()。
 */
export class ConfigValidationError extends Error {
  constructor(
    message: string,
    public readonly issues: z.ZodIssue[],
  ) {
    super(message);
    this.name = 'ConfigValidationError';
  }
}

const exportScopeSchema = z.looseObject({
  type: z.enum([
    'ALL',
    'SELECTED_ENDPOINTS',
    'SELECTED_TAGS',
    'SELECTED_FOLDERS',
  ]),
  selectedEndpointIds: z.array(z.number()).optional(),
  selectedTags: z.array(z.string()).optional(),
  selectedFolderIds: z.array(z.number()).optional(),
  excludedByTags: z.array(z.string()).optional(),
});

const exportOptionsSchema = z.looseObject({
  branchId: z.number().optional(),
  environmentIds: z.array(z.number()).optional(),
  exportFormat: z.enum(['JSON', 'YAML']).optional(),
  moduleId: z.number().optional(),
  oasVersion: z.enum(['3.0', '3.1', '2.0']).optional(),
  options: z
    .looseObject({
      addFoldersToTags: z.boolean().optional(),
      includeApifoxExtensionProperties: z.boolean().optional(),
    })
    .optional(),
  scope: exportScopeSchema.optional(),
});

const openApiSourceSchema = z.union([
  z.string().min(1),
  z.instanceof(URL),
  z.custom<Buffer>(isBuffer, { error: 'Expected a Buffer' }),
  z.custom<InputSource>(isOpenApiDocumentObject, {
    error: 'Expected an OpenAPI document object (with openapi/swagger/paths)',
  }),
  z.custom<Readable>(isReadableStream, {
    error: 'Expected a Readable stream',
  }),
]);

const configSchema: z.ZodType<UserConfig> = z.object({
  input: z.union([
    openApiSourceSchema,
    z
      .object({
        projectId: z.union([z.string().min(1), z.number().int().positive()]),
        token: z.string().min(1),
        apiVersion: z.enum(['2024-03-28', '2025-09-01']).optional(),
        exportOptions: exportOptionsSchema.optional(),
      })
      .loose(),
  ]),

  mode: z.enum(['openapi', 'apifox']).optional(),

  methodNameCase: z.enum(['camelCase', 'PascalCase', 'snake_case']).optional(),

  output: z.object({
    apiDir: z.string().min(1, { error: 'output.apiDir cannot be empty' }),
    typeDir: z.string().min(1, { error: 'output.typeDir cannot be empty' }),
    separateTypes: z.boolean().optional(),
  }),

  templates: z
    .object({
      api: z.string().optional(),
      type: z.string().optional(),
    })
    .optional(),

  requestConfig: z.any().optional(),

  globalContext: z.record(z.string(), z.unknown()).optional(),

  debug: z.boolean().optional(),
  clean: z.boolean().optional(),
  watch: z.boolean().optional(),
  watchDebounce: z.number().int().positive().optional(),

  hooks: z
    .object({
      onComplete: z
        .custom<
          (config: UserConfig) => void | Promise<void>
        >((val) => typeof val === 'function', { error: 'Must be a function' })
        .optional(),
    })
    .optional(),
});

/** input 联合类型中 Apifox 配置对象分支的索引 */
const APIFOX_INPUT_BRANCH_INDEX = 1;

function formatIssueMessage(issue: z.ZodIssue): string {
  if (issue.code === 'invalid_type') {
    if (issue.message.includes('received undefined')) {
      return 'Field is required';
    }
  }
  return issue.message;
}

function isApifoxLikeInput(rawInput: unknown): boolean {
  return (
    typeof rawInput === 'object' &&
    rawInput !== null &&
    ('projectId' in rawInput || 'token' in rawInput)
  );
}

export async function validateConfig(config: unknown): Promise<UserConfig> {
  const result = await configSchema.safeParseAsync(config);
  if (result.success) {
    return result.data as UserConfig;
  } else {
    logger.error(chalk.red.bold('Invalid Configuration in codegen.config.ts:'));

    const issues = result.error.issues;
    const rawInput = (config as { input?: unknown } | null | undefined)?.input;
    const apifoxLikeInput = isApifoxLikeInput(rawInput);

    issues.forEach((issue) => {
      const pathStr =
        issue.path.length > 0
          ? chalk.yellow(issue.path.join('.'))
          : chalk.yellow('config');

      if (issue.code === 'invalid_union' && issue.path[0] === 'input') {
        if (apifoxLikeInput) {
          const branchErrors =
            (issue as { errors?: z.ZodIssue[][] }).errors ?? [];
          const apifoxErrors = branchErrors[APIFOX_INPUT_BRANCH_INDEX] ?? [];
          if (apifoxErrors.length > 0) {
            apifoxErrors.forEach((subIssue) => {
              const subPath = ['input', ...subIssue.path.map(String)].join('.');
              logger.error(
                `${chalk.yellow(subPath)}: ${formatIssueMessage(subIssue)}`,
              );
            });
            return;
          }
        }
        logger.error(
          `${pathStr}: Must be an OpenAPI source (URL string, URL, Buffer, Readable stream, OpenAPI document object) OR an Apifox config object { projectId, token }`,
        );
        return;
      }

      logger.error(`${pathStr}: ${formatIssueMessage(issue)}`);
    });

    // 不再直接 process.exit(1)，改为抛出异常
    // 调用方（CLI / Vite 插件）应捕获并决定如何处理
    throw new ConfigValidationError('Configuration validation failed', issues);
  }
}
