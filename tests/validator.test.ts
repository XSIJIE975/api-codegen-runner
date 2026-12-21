import { afterEach, describe, expect, it, vi } from 'vitest';
import { Readable } from 'node:stream';
import { validateConfig, ConfigValidationError } from '../src/core/validator';
import { logger } from '../src/utils/logger';

const baseConfig = {
  input: 'https://example.com/openapi.json',
  output: { apiDir: 'src/api', typeDir: 'src/types' },
};

describe('validateConfig', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('keeps watch and watchDebounce in the validated output', async () => {
    const config = await validateConfig({
      ...baseConfig,
      watch: false,
      watchDebounce: 500,
    });

    expect(config.watch).toBe(false);
    expect(config.watchDebounce).toBe(500);
  });

  it('rejects non-positive watchDebounce', async () => {
    await expect(
      validateConfig({ ...baseConfig, watchDebounce: 0 }),
    ).rejects.toThrow(ConfigValidationError);

    await expect(
      validateConfig({ ...baseConfig, watchDebounce: -100 }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('still passes without optional watch options', async () => {
    const config = await validateConfig(baseConfig);

    expect(config.watch).toBeUndefined();
    expect(config.watchDebounce).toBeUndefined();
  });

  it('keeps exportOptions and apiVersion on Apifox input after validation', async () => {
    const exportOptions = {
      moduleId: 8503289,
      oasVersion: '3.0',
      scope: { type: 'SELECTED_FOLDERS', selectedFolderIds: [99549445] },
    };

    const config = await validateConfig({
      ...baseConfig,
      input: {
        projectId: '8790335',
        token: 'test-token',
        apiVersion: '2025-09-01',
        exportOptions,
      },
    });

    expect(config.input).toEqual(
      expect.objectContaining({
        projectId: '8790335',
        token: 'test-token',
        apiVersion: '2025-09-01',
        exportOptions,
      }),
    );
  });

  it('accepts numeric projectId on Apifox input', async () => {
    const config = await validateConfig({
      ...baseConfig,
      input: { projectId: 8790335, token: 'test-token' },
    });

    expect(config.input).toEqual(
      expect.objectContaining({ projectId: 8790335, token: 'test-token' }),
    );
  });

  it('rejects Apifox input with empty projectId', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: { projectId: '', token: 'test-token' },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('rejects Apifox input with empty token', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: { projectId: '8790335', token: '' },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('rejects non-integer numeric projectId', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: { projectId: 1.5, token: 'test-token' },
      }),
    ).rejects.toThrow(ConfigValidationError);

    await expect(
      validateConfig({
        ...baseConfig,
        input: { projectId: Infinity, token: 'test-token' },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('rejects invalid apiVersion', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: {
          projectId: '8790335',
          token: 'test-token',
          apiVersion: '2024-3-28',
        },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('logs field-level errors for Apifox input instead of a generic union message', async () => {
    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});

    await expect(
      validateConfig({
        ...baseConfig,
        input: {
          projectId: '8790335',
          token: 'test-token',
          exportOptions: { scope: { type: 'NOT_A_SCOPE' } },
        },
      }),
    ).rejects.toThrow(ConfigValidationError);

    expect(
      errorSpy.mock.calls.some(([msg]) =>
        String(msg).includes('input.exportOptions.scope.type'),
      ),
    ).toBe(true);

    errorSpy.mockClear();

    await expect(
      validateConfig({
        ...baseConfig,
        input: { projectId: '8790335' },
      }),
    ).rejects.toThrow(ConfigValidationError);

    expect(
      errorSpy.mock.calls.some(
        ([msg]) =>
          String(msg).includes('input.token') &&
          String(msg).includes('Field is required'),
      ),
    ).toBe(true);
  });

  it('rejects invalid exportOptions.scope.type', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: {
          projectId: '8790335',
          token: 'test-token',
          exportOptions: { scope: { type: 'NOT_A_SCOPE' } },
        },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('keeps unknown exportOptions fields for forward compatibility', async () => {
    const config = await validateConfig({
      ...baseConfig,
      input: {
        projectId: '8790335',
        token: 'test-token',
        exportOptions: { futureField: true },
      },
    });

    expect(config.input).toEqual(
      expect.objectContaining({
        exportOptions: expect.objectContaining({ futureField: true }),
      }),
    );
  });

  it('preserves nested requestConfig.codeGeneration options', async () => {
    const config = await validateConfig({
      ...baseConfig,
      requestConfig: {
        codeGeneration: {
          interfaceExportMode: 'declare',
          typeNamePrefix: 'Demo',
        },
      },
    });

    expect(config.requestConfig?.codeGeneration?.typeNamePrefix).toBe('Demo');
    expect(config.requestConfig?.codeGeneration?.interfaceExportMode).toBe(
      'declare',
    );
  });

  it('accepts all OpenAPI InputSource variants', async () => {
    const doc = { openapi: '3.0.0', info: {}, paths: {} };
    const sources = [
      new URL('https://example.com/openapi.json'),
      Buffer.from(JSON.stringify(doc)),
      Readable.from([JSON.stringify(doc)]),
      doc,
      { swagger: '2.0', paths: {} },
      { openapi: '3.0.0', paths: {}, read: () => undefined },
      { openapi: '3.0.0', paths: {}, token: 'x' },
    ];

    for (const input of sources) {
      const config = await validateConfig({ ...baseConfig, input });
      expect(config.input).toBe(input);
    }
  });

  it('rejects plain objects that are neither Apifox config nor OpenAPI document', async () => {
    await expect(
      validateConfig({ ...baseConfig, input: { foo: 'bar' } }),
    ).rejects.toThrow(ConfigValidationError);
  });

  it('rejects objects mixing OpenAPI document fields with projectId', async () => {
    await expect(
      validateConfig({
        ...baseConfig,
        input: { openapi: '3.0.0', paths: {}, projectId: '8790335' },
      }),
    ).rejects.toThrow(ConfigValidationError);
  });
});
