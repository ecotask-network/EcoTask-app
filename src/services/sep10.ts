/**
 * Stellar SEP-0010 Web Authentication client.
 *
 * Exchanges a wallet-signed challenge transaction from an anchor's
 * `WEB_AUTH_ENDPOINT` for a SEP-10 JWT used to authorize SEP-24 flows.
 *
 * Spec: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0010.md
 */

import axios from 'axios';
import { STELLAR_NETWORK_PASSPHRASE } from './stellar';

export interface Sep10ChallengeResponse {
  transaction: string;
  network_passphrase?: string;
}

export interface Sep10TokenResponse {
  token: string;
}

export type Sep10Signer = (
  challengeXdr: string,
  networkPassphrase: string,
) => Promise<string>;

export async function authenticateSep10(params: {
  webAuthEndpoint: string;
  account: string;
  signTransaction: Sep10Signer;
}): Promise<string> {
  const endpoint = params.webAuthEndpoint.replace(/\/+$/, '');
  const { data: challenge } = await axios.get<Sep10ChallengeResponse>(
    endpoint,
    {
      params: { account: params.account },
      timeout: 10_000,
    },
  );

  if (!challenge?.transaction) {
    throw new Error('Anchor did not return a SEP-10 challenge transaction');
  }

  const networkPassphrase =
    challenge.network_passphrase || STELLAR_NETWORK_PASSPHRASE;
  const signedXdr = await params.signTransaction(
    challenge.transaction,
    networkPassphrase,
  );

  const { data: tokenData } = await axios.post<Sep10TokenResponse>(
    endpoint,
    { transaction: signedXdr },
    {
      headers: { 'Content-Type': 'application/json' },
      timeout: 10_000,
    },
  );

  if (!tokenData?.token) {
    throw new Error('Anchor did not return a SEP-10 auth token');
  }
  return tokenData.token;
}
