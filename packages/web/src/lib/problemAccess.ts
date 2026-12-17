export type ProblemAccessType = 'READ' | 'WRITE' | 'OWNER';
export type MutableAccessType = 'READ' | 'WRITE' | 'NONE';

export interface ProblemAccess {
  login: string;
  accessType: ProblemAccessType;
}

export interface AccessContext {
  profile: string | null;
  problemId: number | null;
}

export type AccessValidationError = 'invalidContext' | 'invalidLogin' | 'groupReadOnly' | 'ownerReadOnly' | 'invalidPermission' | 'unchanged';

export class ProblemAccessError extends Error {
  constructor(readonly reason: AccessValidationError) {
    super(reason);
  }
}

export function isAccessContextCurrent(captured: AccessContext, current: AccessContext): boolean {
  return Boolean(captured.profile) && Number.isSafeInteger(captured.problemId) &&
    captured.problemId! > 0 && captured.profile === current.profile && captured.problemId === current.problemId;
}

export function parseProblemAccesses(value: unknown): ProblemAccess[] {
  if (!Array.isArray(value)) throw new Error('Invalid problem.accesses response');
  return value.map((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || !('login' in entry) || !('accessType' in entry) ||
      typeof entry.login !== 'string' || !entry.login.trim() ||
      typeof entry.accessType !== 'string' || !['READ', 'WRITE', 'OWNER'].includes(entry.accessType)) {
      throw new Error('Invalid problem.accesses response');
    }
    return { login: entry.login, accessType: entry.accessType as ProblemAccessType };
  });
}

export function isProtectedAccess(entry: ProblemAccess): boolean {
  return entry.accessType === 'OWNER' || entry.login.startsWith('@');
}

export function buildSetAccessParams(
  context: AccessContext,
  login: string,
  accessType: MutableAccessType,
  entries: readonly ProblemAccess[],
): { problemId: number; login: string; accessType: MutableAccessType } {
  if (!isAccessContextCurrent(context, context)) throw new ProblemAccessError('invalidContext');
  const normalized = login.trim();
  if (normalized.startsWith('@')) throw new ProblemAccessError('groupReadOnly');
  if (!/^[A-Za-z0-9_.-]+$/.test(normalized)) throw new ProblemAccessError('invalidLogin');
  if (!['READ', 'WRITE', 'NONE'].includes(accessType)) throw new ProblemAccessError('invalidPermission');
  const existing = entries.find((entry) => entry.login.toLowerCase() === normalized.toLowerCase());
  if (existing?.accessType === 'OWNER') throw new ProblemAccessError('ownerReadOnly');
  if (existing?.accessType === accessType || (!existing && accessType === 'NONE')) {
    throw new ProblemAccessError('unchanged');
  }
  return { problemId: context.problemId!, login: existing?.login ?? normalized, accessType };
}
