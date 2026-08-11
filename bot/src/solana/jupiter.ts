/**
 * Jupiter Ultra Swap API: order + execute flow.
 * Uses api.jup.ag/ultra/v1 with MEV protection, sub-second landing, and gasless support.
 */

const JUPITER_ORDER_URL = 'https://api.jup.ag/ultra/v1/order';
const JUPITER_EXECUTE_URL = 'https://api.jup.ag/ultra/v1/execute';

export interface JupiterOrderResponse {
  requestId: string;
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  otherAmountThreshold: string;
  swapMode: string;
  slippageBps: number;
  priceImpactPct: string;
  transaction: string;
  priorityFee: string;
  dynamicSlippageReport?: {
    slippageBps: number;
    otherAmount: string;
    simulatedIncurredSlippageBps: number;
    amplificationRatio: string;
    categoryName: string;
  };
  totalFees?: {
    signatureFee: string;
    openOrderFee: string;
    ataDeposits: string;
    totalFeeAndDeposits: string;
    minimumSolForTransaction: string;
    totalFeeInSol: string;
  };
}

export interface JupiterExecuteResponse {
  status: string;
  signature: string;
  slot: number;
  code: number;
  totalInputAmount: string;
  totalOutputAmount: string;
  inputMint: string;
  outputMint: string;
  swapEvents: unknown[];
}

// Legacy types for backward compatibility with scanner tradability checks
export type JupiterQuoteResponse = JupiterOrderResponse;
export type JupiterSwapResult = { swapTransaction: string; lastValidBlockHeight: number };

function getApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = { accept: 'application/json' };
  const apiKey = process.env.JUPITER_API_KEY?.trim();
  if (apiKey) headers['x-api-key'] = apiKey;
  return headers;
}

/**
 * Get a swap order from Jupiter Ultra API.
 * Returns an unsigned transaction + requestId for execution.
 */
export async function getJupiterOrder(
  inputMint: string,
  outputMint: string,
  amountRaw: string,
  takerPublicKey: string
): Promise<JupiterOrderResponse | null> {
  const url = new URL(JUPITER_ORDER_URL);
  url.searchParams.set('inputMint', inputMint);
  url.searchParams.set('outputMint', outputMint);
  url.searchParams.set('amount', amountRaw);
  url.searchParams.set('taker', takerPublicKey);

  const res = await fetch(url.toString(), { headers: getApiHeaders() });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Jupiter order failed (${res.status}): ${text}`);
  }
  const data = (await res.json()) as JupiterOrderResponse;
  if (!data.transaction) return null;
  return data;
}

/**
 * Execute a signed swap via Jupiter Ultra API.
 * Jupiter handles transaction landing via Beam (MEV-protected, sub-second).
 */
export async function executeJupiterOrder(
  signedTransactionBase64: string,
  requestId: string
): Promise<JupiterExecuteResponse> {
  const headers = { ...getApiHeaders(), 'Content-Type': 'application/json' };

  const res = await fetch(JUPITER_EXECUTE_URL, {
    method: 'POST',
    headers,
    body: JSON.stringify({ signedTransaction: signedTransactionBase64, requestId }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Jupiter execute failed (${res.status}): ${text}`);
  }
  return (await res.json()) as JupiterExecuteResponse;
}

/**
 * Legacy-compatible quote function used by scanner tradability checks.
 * Uses the Ultra order endpoint without a taker (returns quote without transaction).
 */
export async function getJupiterQuote(
  inputMint: string,
  outputMint: string,
  amountRaw: string,
  _slippageBps: number = 50
): Promise<JupiterQuoteResponse | null> {
  const url = new URL(JUPITER_ORDER_URL);
  url.searchParams.set('inputMint', inputMint);
  url.searchParams.set('outputMint', outputMint);
  url.searchParams.set('amount', amountRaw);

  const res = await fetch(url.toString(), { headers: getApiHeaders() });
  if (!res.ok) return null;
  const data = (await res.json()) as JupiterOrderResponse;
  return data;
}

/**
 * Legacy-compatible swap transaction function (no longer used by Ultra flow).
 * Kept for backward compatibility if needed.
 */
export async function getJupiterSwapTransaction(
  _userPublicKey: string,
  _quoteResponse: JupiterQuoteResponse
): Promise<JupiterSwapResult | null> {
  return null;
}
