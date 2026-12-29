 // adjust path to your redis connection file
import { randomUUID } from 'crypto';
import redisConnection from '../redis-configuration';

const LOCK_TTL_MS = 8000; // max time a lock is held before auto-expiring
const RETRY_DELAY_MS = 150; // wait between retries
const MAX_WAIT_MS = 3000; // total time we're willing to wait for the lock

// Lua script: only delete the key if the value matches (i.e. we still own it)
const RELEASE_LOCK_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

export const acquireLock = async (
  lockKey: string
): Promise<string | null> => {
  const lockValue = randomUUID();
  const startTime = Date.now();

  while (Date.now() - startTime < MAX_WAIT_MS) {
    // SET key value NX PX ttl -> atomic "set if not exists" with expiry
    const result = await redisConnection.set(
      lockKey,
      lockValue,
      'PX',
      LOCK_TTL_MS,
      'NX'
    );

    if (result === 'OK') {
      return lockValue; // lock acquired, caller must release with this value
    }

    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }

  return null; // could not acquire lock within MAX_WAIT_MS
};

export const releaseLock = async (
  lockKey: string,
  lockValue: string
): Promise<void> => {
  try {
    await redisConnection.eval(RELEASE_LOCK_SCRIPT, 1, lockKey, lockValue);
  } catch (err) {
    console.log('Error releasing lock ===>>>', err);
    // not fatal - lock will auto-expire via TTL anyway
  }
};

/**
 * Lock for flows that must not run twice at once (starting a session, submitting
 * a quiz), but where the lock service being down must never block the user.
 *   held        -> we own the lock; release it with releaseLock(key, value)
 *   busy        -> another request is running this flow right now
 *   unavailable -> the lock service is down or slow; carry on without a lock
 */
export type BestEffortLock =
  | { state: "held"; value: string }
  | { state: "busy" }
  | { state: "unavailable" };

export const acquireLockBestEffort = async (
  lockKey: string,
  waitMs = 2500,
): Promise<BestEffortLock> => {
  const result = await Promise.race([
    acquireLock(lockKey).catch(() => undefined),
    new Promise<undefined>((resolve) => {
      setTimeout(() => resolve(undefined), waitMs);
    }),
  ]);

  if (typeof result === "string") return { state: "held", value: result };
  if (result === null) return { state: "busy" };
  return { state: "unavailable" };
};
