/**
 * Secure keychain integration using OS-native credential storage
 */

import keytar from 'keytar';

const DEFAULT_SERVICE_NAME = 'clawd-wallet';
const DEFAULT_ACCOUNT_NAME = 'base-mainnet';

export class Keychain {
  /**
   * Save private key to OS keychain
   */
  static async savePrivateKey(privateKey: string, serviceName?: string): Promise<void> {
    try {
      await keytar.setPassword(
        serviceName || DEFAULT_SERVICE_NAME,
        DEFAULT_ACCOUNT_NAME,
        privateKey
      );
    } catch (error) {
      throw new Error(`Failed to save private key to keychain: ${(error as Error).message}`);
    }
  }

  /**
   * Retrieve private key from OS keychain
   */
  static async getPrivateKey(serviceName?: string): Promise<string | null> {
    try {
      return await keytar.getPassword(
        serviceName || DEFAULT_SERVICE_NAME,
        DEFAULT_ACCOUNT_NAME
      );
    } catch (error) {
      throw new Error(`Failed to retrieve private key from keychain: ${(error as Error).message}`);
    }
  }

  /**
   * Delete private key from OS keychain
   */
  static async deletePrivateKey(serviceName?: string): Promise<boolean> {
    try {
      return await keytar.deletePassword(
        serviceName || DEFAULT_SERVICE_NAME,
        DEFAULT_ACCOUNT_NAME
      );
    } catch (error) {
      throw new Error(`Failed to delete private key from keychain: ${(error as Error).message}`);
    }
  }

  /**
   * Check if a private key exists in the keychain
   */
  static async hasPrivateKey(serviceName?: string): Promise<boolean> {
    try {
      const key = await keytar.getPassword(
        serviceName || DEFAULT_SERVICE_NAME,
        DEFAULT_ACCOUNT_NAME
      );
      return key !== null;
    } catch (error) {
      return false;
    }
  }
}
