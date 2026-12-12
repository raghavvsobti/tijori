/** The three things cloud sync needs from the platform: random bytes and AES-256-GCM both ways.
 *  A sealed value is base64 of nonce (12 bytes) + ciphertext + tag (16 bytes), the same on every platform. */
export interface CryptoPort {
  random(count: number): Uint8Array;
  seal(key: Uint8Array, plain: Uint8Array): Promise<string>;
  /** Throws when the key is wrong or the data was changed. */
  open(key: Uint8Array, sealed: string): Promise<Uint8Array>;
}
