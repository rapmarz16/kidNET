import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

const PARAMS = { N: 16384, r: 8, p: 1 };
const SALT_BYTES = 16;
const HASH_BYTES = 32;
const FORMAT = /^scrypt\$(\d+)\$(\d+)\$(\d+)\$((?:[0-9a-f]{2})+)\$((?:[0-9a-f]{2})+)$/;

function derive(secret: string, salt: Buffer, length: number, options: ScryptOptions): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    // NFKC, so an accented passcode matches however the keyboard composed it.
    scrypt(secret.normalize('NFKC'), salt, length, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });
}

/** Hashes a PIN or passcode as `scrypt$N$r$p$<saltHex>$<hashHex>`. */
export async function hashSecret(secret: string): Promise<string> {
  const salt = randomBytes(SALT_BYTES);
  const hash = await derive(secret, salt, HASH_BYTES, PARAMS);
  return `scrypt$${PARAMS.N}$${PARAMS.r}$${PARAMS.p}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

/** False for a wrong secret, and for anything that is not a valid hash, such as a cleared passcode. */
export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const match = FORMAT.exec(stored);
  if (!match) return false;
  const expected = Buffer.from(match[5]!, 'hex');
  try {
    const actual = await derive(secret, Buffer.from(match[4]!, 'hex'), expected.length, {
      N: Number(match[1]),
      r: Number(match[2]),
      p: Number(match[3]),
    });
    return timingSafeEqual(actual, expected);
  } catch {
    return false; // Parameters that scrypt refuses.
  }
}
