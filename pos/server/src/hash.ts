import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

/** The SHA-256 of a text, in hex: what is kept, or told, of a secret in its place. */
export const hashOf = (text: string) => bytesToHex(sha256(utf8ToBytes(text)));
