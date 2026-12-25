/**
 * Stellar SEP-0024 interactive anchor off-ramp service.
 *
 * Enables workers in developing regions to cash out earned USDC to local
 * bank accounts, mobile money, or cash pickup via any SEP-24 compliant
 * Stellar anchor.
 *
 * Spec: https://github.com/stellar/stellar-protocol/blob/master/ecosystem/sep-0024.md
 */

import axios from 'axios';
import { Linking } from 'react-native';
import Config from 'react-native-config';
import { authenticateSep10, type Sep10Signer } from './sep10';

export interface Sep24AnchorConfig {
  transferServerUrl: string;
  webAuthEndpoint?: string;
}

export interface Sep24InteractiveResponse {
  type: 'interactive_customer_info_needed';
  url: string;
  id: string;
}

export interface Sep24TransactionStatus {
  id: string;
  kind: 'deposit' | 'withdrawal';
  status:
    | 'incomplete'
    | 'pending_user_transfer_start'
    | 'pending_external'
    | 'pending_anchor'
    | 'pending_stellar'
    | 'completed'
    | 'error'
    | 'refunded'
    | string;
  amount_in?: string;
  amount_out?: string;
  more_info_url?: string;
}

const DEFAULT_ANCHOR_DOMAIN =
  Config.SEP24_ANCHOR_DOMAIN || 'testanchor.stellar.org';

/**
 * Parses `TRANSFER_SERVER_SEP0024` and `WEB_AUTH_ENDPOINT` from an anchor's
 * `/.well-known/stellar.toml` file.
 */
export function parseStellarToml(toml: string): Sep24AnchorConfig {
  const transferMatch = toml.match(/TRANSFER_SERVER_SEP0024\s*=\s*"([^"]+)"/);
  if (!transferMatch || !transferMatch[1]) {
    throw new Error(
      'Anchor stellar.toml does not advertise TRANSFER_SERVER_SEP0024',
    );
  }
  const authMatch = toml.match(/WEB_AUTH_ENDPOINT\s*=\s*"([^"]+)"/);
  return {
    transferServerUrl: transferMatch[1].replace(/\/+$/, ''),
    ...(authMatch?.[1] ? { webAuthEndpoint: authMatch[1] } : {}),
  };
}

/**
 * Discovers the SEP-24 transfer server for a given Stellar anchor domain.
 */
export async function discoverAnchor(
  anchorDomain: string = DEFAULT_ANCHOR_DOMAIN,
): Promise<Sep24AnchorConfig> {
  const cleanDomain = anchorDomain
    .replace(/^https?:\/\//, '')
    .replace(/\/+$/, '');
  const { data } = await axios.get<string>(
    `https://${cleanDomain}/.well-known/stellar.toml`,
    { timeout: 10_000, responseType: 'text' },
  );
  return parseStellarToml(data);
}

/**
 * Initiates an interactive SEP-24 USDC withdrawal and returns the anchor's
 * hosted KYC / payout URL.
 */
export async function initiateUsdcWithdraw(params: {
  transferServerUrl: string;
  account: string;
  sep10Token: string;
  amount?: string;
  assetCode?: string;
  lang?: string;
}): Promise<Sep24InteractiveResponse> {
  const {
    transferServerUrl,
    account,
    sep10Token,
    amount,
    assetCode = 'USDC',
    lang = 'en',
  } = params;

  const base = transferServerUrl.replace(/\/+$/, '');
  const body: Record<string, string> = {
    asset_code: assetCode,
    account,
    lang,
  };
  if (amount) {
    body.amount = amount;
  }

  const { data } = await axios.post<Sep24InteractiveResponse>(
    `${base}/transactions/withdraw/interactive`,
    body,
    {
      headers: {
        Authorization: `Bearer ${sep10Token}`,
        'Content-Type': 'application/json',
      },
      timeout: 15_000,
    },
  );

  if (!data?.url || !data?.id) {
    throw new Error('Invalid SEP-24 interactive withdraw response');
  }
  return data;
}

/**
 * Opens the SEP-24 interactive withdrawal flow in the device browser.
 */
export async function openSep24WithdrawFlow(params: {
  anchorDomain?: string;
  account: string;
  sep10Token?: string;
  signTransaction?: Sep10Signer;
  amount?: string;
}): Promise<Sep24InteractiveResponse> {
  const anchor = await discoverAnchor(params.anchorDomain);

  let token = params.sep10Token;
  if (!token) {
    if (!anchor.webAuthEndpoint || !params.signTransaction) {
      throw new Error(
        'SEP-10 authentication requires anchor WEB_AUTH_ENDPOINT and a wallet signer',
      );
    }
    token = await authenticateSep10({
      webAuthEndpoint: anchor.webAuthEndpoint,
      account: params.account,
      signTransaction: params.signTransaction,
    });
  }

  const interactive = await initiateUsdcWithdraw({
    transferServerUrl: anchor.transferServerUrl,
    account: params.account,
    sep10Token: token,
    amount: params.amount,
  });
  await Linking.openURL(interactive.url);
  return interactive;
}

/**
 * Fetches the current status of a SEP-24 transaction by ID.
 */
export async function getSep24TransactionStatus(
  transferServerUrl: string,
  transactionId: string,
  sep10Token: string,
): Promise<Sep24TransactionStatus> {
  const base = transferServerUrl.replace(/\/+$/, '');
  const { data } = await axios.get<{ transaction: Sep24TransactionStatus }>(
    `${base}/transaction`,
    {
      params: { id: transactionId },
      headers: { Authorization: `Bearer ${sep10Token}` },
      timeout: 10_000,
    },
  );
  return data.transaction;
}
