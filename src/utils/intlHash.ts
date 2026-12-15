/**
 * discord-intl
 *
 * @copyright 2024 Discord, Inc.
 * @link https://github.com/discord/discord-intl
 * @license MIT
 */

import { hash as h64 } from "@intrnl/xxhash64";

const BASE64_TABLE = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const IS_BIG_ENDIAN = (() => {
    const array = new Uint8Array(4);
    const view = new Uint32Array(array.buffer);
    return !((view[0] = 1) & array[0]);
})();

const hashCache = new Map<string, string>();

function numberToBytesBigEndian(number: number | bigint) {
    number = BigInt(number);
    const array: number[] = [];
    const byteCount = Math.ceil(Math.floor(Math.log2(Number(number)) + 1) / 8);
    for (let i = 0; i < byteCount; i++) {
        array.unshift(Number((number >> BigInt(8 * i)) & BigInt(255)));
    }
    return new Uint8Array(array);
}

/**
 * Returns a consistent, short hash of the given key by first processing it through a hash digest,
 * then encoding the first few bytes to base64.
 *
 * This function is specifically written to mirror the native backend hashing function used by
 * `@discord/intl-loader-core`, to be able to hash names at runtime.
 */
export function runtimeHashMessageKey(key: string): string {
    const cached = hashCache.get(key);
    if (cached !== undefined) return cached;

    const hash = h64(key, 0);
    let b0: number;
    let b1: number;
    let b2: number;
    let b3: number;
    let b4: number;

    if (IS_BIG_ENDIAN) {
        const bytes = numberToBytesBigEndian(hash);
        b0 = bytes[0] ?? 0;
        b1 = bytes[1] ?? 0;
        b2 = bytes[2] ?? 0;
        b3 = bytes[3] ?? 0;
        b4 = bytes[4] ?? 0;
    } else {
        const lo = Number(hash & 0xffffffffn);
        b0 = lo & 0xff;
        b1 = (lo >>> 8) & 0xff;
        b2 = (lo >>> 16) & 0xff;
        b3 = (lo >>> 24) & 0xff;
        b4 = Number((hash >> 32n) & 0xffn);
    }

    const encoded =
        BASE64_TABLE[b0 >> 2] +
        BASE64_TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] +
        BASE64_TABLE[((b1 & 0x0f) << 2) | (b2 >> 6)] +
        BASE64_TABLE[b2 & 0x3f] +
        BASE64_TABLE[b3 >> 2] +
        BASE64_TABLE[((b3 & 0x03) << 4) | (b4 >> 4)];

    hashCache.set(key, encoded);
    return encoded;
}
