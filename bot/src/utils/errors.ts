export class BotError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly cause?: Error
  ) {
    super(message);
    this.name = 'BotError';
    Object.setPrototypeOf(this, BotError.prototype);
  }
}

export class TradingError extends BotError {
  constructor(message: string, code: string, cause?: Error) {
    super(message, code, cause);
    this.name = 'TradingError';
  }
}

export class SolanaError extends BotError {
  constructor(message: string, code: string, cause?: Error) {
    super(message, code, cause);
    this.name = 'SolanaError';
  }
}

export class IndicatorError extends BotError {
  constructor(message: string, code: string, cause?: Error) {
    super(message, code, cause);
    this.name = 'IndicatorError';
  }
}

export class RiskManagementError extends BotError {
  constructor(message: string, code: string, cause?: Error) {
    super(message, code, cause);
    this.name = 'RiskManagementError';
  }
}
