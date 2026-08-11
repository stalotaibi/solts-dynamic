/**
 * Validation utilities
 */

import { BotError } from './errors.js';

export function validatePrivateKey(privateKey: string): void {
  if (!privateKey || typeof privateKey !== 'string') {
    throw new BotError('Private key is required', 'INVALID_WALLET');
  }

  const keyArray = privateKey.split(',').map(Number);
  if (keyArray.length !== 64) {
    throw new BotError('Invalid private key format. Expected 64 comma-separated numbers.', 'INVALID_WALLET');
  }

  if (keyArray.some((num) => isNaN(num) || num < 0 || num > 255)) {
    throw new BotError('Invalid private key values. Each value must be between 0 and 255.', 'INVALID_WALLET');
  }
}

export function validateRPCUrl(url: string): void {
  if (!url || typeof url !== 'string') {
    throw new BotError('RPC URL is required', 'INVALID_RPC_URL');
  }

  try {
    new URL(url);
  } catch (error) {
    throw new BotError('Invalid RPC URL format', 'INVALID_RPC_URL');
  }
}

export function validatePositiveNumber(value: number, name: string): void {
  if (typeof value !== 'number' || isNaN(value) || value <= 0) {
    throw new BotError(`${name} must be a positive number`, 'INVALID_CONFIG');
  }
}

export function validatePercentage(value: number, name: string): void {
  if (typeof value !== 'number' || isNaN(value) || value < 0 || value > 1) {
    throw new BotError(`${name} must be a number between 0 and 1`, 'INVALID_CONFIG');
  }
}

export function validateConfig(config: unknown): void {
  if (!config || typeof config !== 'object') {
    throw new BotError('Configuration must be an object', 'INVALID_CONFIG');
  }
}
