import { describe, expect, it } from 'vitest';
import { Readable } from 'node:stream';
import { detectAdapterType } from '../src/core/loader';
import { validateConfig } from '../src/core/validator';

const baseConfig = {
  output: { apiDir: 'src/api', typeDir: 'src/types' },
};

describe('detectAdapterType', () => {
  it('detects openapi for string, URL, Buffer, Readable and OpenAPI document objects', () => {
    const doc = { openapi: '3.0.0', info: {}, paths: {} };

    expect(detectAdapterType('https://example.com/openapi.json')).toBe(
      'openapi',
    );
    expect(detectAdapterType(new URL('https://example.com/openapi.json'))).toBe(
      'openapi',
    );
    expect(detectAdapterType(Buffer.from(JSON.stringify(doc)))).toBe('openapi');
    expect(detectAdapterType(Readable.from([JSON.stringify(doc)]))).toBe(
      'openapi',
    );
    expect(detectAdapterType(doc)).toBe('openapi');
  });

  it('detects apifox for objects containing projectId and token', () => {
    expect(
      detectAdapterType({ projectId: '8790335', token: 'test-token' }),
    ).toBe('apifox');
  });

  it('honors explicit mode override', () => {
    expect(
      detectAdapterType('https://example.com/openapi.json', 'apifox'),
    ).toBe('apifox');
    expect(
      detectAdapterType({ projectId: '8790335', token: 't' }, 'openapi'),
    ).toBe('openapi');
  });

  it('throws for unsupported input values', () => {
    expect(() => detectAdapterType(null)).toThrow();
    expect(() => detectAdapterType(123)).toThrow();
    expect(() => detectAdapterType(['not', 'a', 'source'])).toThrow();
    expect(() => detectAdapterType({})).toThrow();
    expect(() => detectAdapterType({ foo: 'bar' })).toThrow();
    expect(() => detectAdapterType({ projectId: '8790335' })).toThrow();
  });

  it('stays consistent with validateConfig on accepted and rejected inputs', async () => {
    const doc = { openapi: '3.0.0', info: {}, paths: {} };
    const accepted: [unknown, 'openapi' | 'apifox'][] = [
      ['https://example.com/openapi.json', 'openapi'],
      [new URL('https://example.com/openapi.json'), 'openapi'],
      [Buffer.from(JSON.stringify(doc)), 'openapi'],
      [Readable.from([JSON.stringify(doc)]), 'openapi'],
      [doc, 'openapi'],
      [{ swagger: '2.0', paths: {} }, 'openapi'],
      [{ openapi: '3.0.0', paths: {}, read: () => undefined }, 'openapi'],
      [{ openapi: '3.0.0', paths: {}, token: 'x' }, 'openapi'],
      [{ projectId: '8790335', token: 't' }, 'apifox'],
      [{ projectId: 8790335, token: 't' }, 'apifox'],
    ];

    for (const [input, expected] of accepted) {
      await expect(
        validateConfig({ ...baseConfig, input }),
      ).resolves.toBeDefined();
      expect(detectAdapterType(input)).toBe(expected);
    }

    const rejected: unknown[] = [
      '',
      null,
      123,
      [],
      {},
      { foo: 'bar' },
      { projectId: '8790335' },
      { token: 't' },
      { openapi: '3.0.0', paths: {}, projectId: '8790335' },
      new Date(),
      new Map(),
    ];

    for (const input of rejected) {
      await expect(validateConfig({ ...baseConfig, input })).rejects.toThrow();
      expect(() => detectAdapterType(input)).toThrow();
    }
  });
});
