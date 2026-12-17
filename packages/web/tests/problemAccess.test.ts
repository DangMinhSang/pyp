import { describe, expect, it } from 'vitest';
import {
  buildSetAccessParams, isAccessContextCurrent, isProtectedAccess, parseProblemAccesses,
  ProblemAccessError, type MutableAccessType, type ProblemAccess,
} from '../src/lib/problemAccess';
import { buildPlaygroundParams, PlaygroundParameterError } from '../src/views/ApiPlaygroundView';
import { buildTestInputParams } from '../src/views/TestsGroupsView';
import type { PolygonApiMethodSpec } from '../src/types/polygon';

const context = { profile: 'personal', problemId: 42 };
const entries: ProblemAccess[] = [
  { login: 'Owner', accessType: 'OWNER' },
  { login: 'reader', accessType: 'READ' },
  { login: 'writer', accessType: 'WRITE' },
  { login: '@team', accessType: 'WRITE' },
];

describe('problem access validation', () => {
  it('accepts the direct API array, including read-only owner and group entries', () => {
    expect(parseProblemAccesses(entries)).toEqual(entries);
    expect(parseProblemAccesses([])).toEqual([]);
    expect(isProtectedAccess(entries[0])).toBe(true);
    expect(isProtectedAccess(entries[3])).toBe(true);
    expect(isProtectedAccess(entries[1])).toBe(false);
  });

  it.each([null, {}, { accesses: entries }, [{}], [{ login: '', accessType: 'READ' }],
    [{ login: 'user', accessType: 'NONE' }], [{ login: 'user', accessType: { toString: (): string => 'READ' } }]])(
    'rejects malformed responses instead of reporting an empty success: %j', (response) => {
      expect(() => parseProblemAccesses(response)).toThrow('Invalid problem.accesses response');
    },
  );

  it.each(['READ', 'WRITE'] as const)('builds exact %s grant params without profile or commit fields', (accessType) => {
    expect(buildSetAccessParams(context, '  new.user-1_  ', accessType, entries)).toEqual({
      problemId: 42, login: 'new.user-1_', accessType,
    });
  });

  it('changes existing access and preserves canonical login spelling', () => {
    expect(buildSetAccessParams(context, 'READER', 'WRITE', entries)).toEqual({ problemId: 42, login: 'reader', accessType: 'WRITE' });
    expect(buildSetAccessParams(context, 'writer', 'READ', entries)).toEqual({ problemId: 42, login: 'writer', accessType: 'READ' });
    expect(buildSetAccessParams(context, 'reader', 'NONE', entries)).toEqual({ problemId: 42, login: 'reader', accessType: 'NONE' });
  });

  it.each(['READ', 'WRITE', 'NONE'] as const)('never changes owner or group permissions to %s', (permission) => {
    expect(() => buildSetAccessParams(context, 'owner', permission, entries)).toThrow('ownerReadOnly');
    expect(() => buildSetAccessParams(context, '@team', permission, entries)).toThrow('groupReadOnly');
    expect(() => buildSetAccessParams(context, '@new-group', permission, [])).toThrow('groupReadOnly');
  });

  it.each(['', '  ', 'two users', 'user\nname', 'user@example.org', '<script>'])('rejects invalid user login %j', (login) => {
    expect(() => buildSetAccessParams(context, login, 'READ', entries)).toThrow(ProblemAccessError);
  });

  it('rejects owner assignment, invalid permissions, and no-op mutations', () => {
    expect(() => buildSetAccessParams(context, 'new', 'OWNER' as MutableAccessType, entries)).toThrow('invalidPermission');
    expect(() => buildSetAccessParams(context, 'new', 'READ-WRITE' as MutableAccessType, entries)).toThrow('invalidPermission');
    expect(() => buildSetAccessParams(context, 'reader', 'READ', entries)).toThrow('unchanged');
    expect(() => buildSetAccessParams(context, 'absent', 'NONE', entries)).toThrow('unchanged');
  });

  it('matches both captured profile and problem', () => {
    expect(isAccessContextCurrent(context, { ...context })).toBe(true);
    expect(isAccessContextCurrent(context, { ...context, profile: 'work' })).toBe(false);
    expect(isAccessContextCurrent(context, { ...context, problemId: 43 })).toBe(false);
  });

  it.each([
    { profile: null, problemId: 42 }, { profile: '', problemId: 42 },
    { profile: 'personal', problemId: null }, { profile: 'personal', problemId: 0 },
    { profile: 'personal', problemId: -1 }, { profile: 'personal', problemId: 1.5 },
    { profile: 'personal', problemId: Number.NaN }, { profile: 'personal', problemId: Number.MAX_SAFE_INTEGER + 1 },
  ])('rejects invalid mutation context %j', (invalid) => {
    expect(isAccessContextCurrent(invalid, invalid)).toBe(false);
    expect(() => buildSetAccessParams(invalid, 'new', 'WRITE', entries)).toThrow('invalidContext');
  });
});

describe('secondary API payload regressions', () => {
  const materialMethod = {
    name: 'problem.setMaterial',
    category: 'materials',
    responseType: 'json',
    description: 'Save a publishable material configuration.',
    parameters: [{ name: 'items', type: 'json', required: true }],
  } satisfies PolygonApiMethodSpec;

  it('serializes material JSON as a string, never an object coercion', () => {
    const items = [{ type: 'FILE', name: 'guide.pdf' }];
    expect(buildPlaygroundParams(materialMethod, { items: JSON.stringify(items, null, 2) }, { items: true }))
      .toEqual({ items: JSON.stringify(items) });
  });

  it('rejects malformed material JSON and omitted required fields', () => {
    expect(() => buildPlaygroundParams(materialMethod, { items: '[invalid' }, { items: true })).toThrow(PlaygroundParameterError);
    expect(() => buildPlaygroundParams(materialMethod, {}, {})).toThrow(PlaygroundParameterError);
  });

  it('omits testInput entirely for generated tests, including empty or cached input', () => {
    expect(buildTestInputParams(false, '')).toEqual({});
    expect(buildTestInputParams(false, 'cached generated input')).not.toHaveProperty('testInput');
    expect(buildTestInputParams(true, '1 2\n')).toEqual({ testInput: '1 2\n' });
    expect(buildTestInputParams(true, '')).toEqual({ testInput: '' });
  });
});
