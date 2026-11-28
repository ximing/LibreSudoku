import { describe, expect, test } from 'vitest';
import { readConfig } from '../src/config.js';
import { dateSchema } from '../src/scores.js';

describe('Configuration and calendar validation', () => {
  test('requires runtime URL and unpredictable JWT key, with port 3020 default', () => {
    expect(() => readConfig({})).toThrow('Invalid configuration');
    expect(() => readConfig({DATABASE_URL:'postgres://example/db',JWT_SECRET:'short'})).toThrow('JWT_SECRET');
    const good = readConfig({DATABASE_URL:'postgres://example/db',JWT_SECRET:'a'.repeat(64)});
    expect(good.PORT).toBe(3020); expect(good.AUTO_MIGRATE).toBe('true');
  });
  test('configuration errors never expose supplied credentials', () => {
    const secret = 'sensitive';
    try { readConfig({DATABASE_URL:secret,JWT_SECRET:secret}); throw new Error('Expected validation failure'); }
    catch (e) { expect(String(e)).not.toContain(secret); }
  });
  test('ISO dates reject impossible days and accept leap days', () => {
    expect(dateSchema.safeParse('2024-02-29').success).toBe(true);
    expect(dateSchema.safeParse('2026-02-29').success).toBe(false);
    expect(dateSchema.safeParse('2026-13-01').success).toBe(false);
    expect(dateSchema.safeParse('28-11-2026').success).toBe(false);
  });
});
