jest.mock('react-native', () => ({
  Linking: {
    canOpenURL: jest.fn(),
    openURL: jest.fn(),
  },
}));

jest.mock('react-native-config', () => ({
  __esModule: true,
  default: { STELLAR_NETWORK: 'testnet' },
}));

import axios from 'axios';
import { Linking } from 'react-native';
import {
  discoverAnchor,
  initiateUsdcWithdraw,
  openSep24WithdrawFlow,
  parseStellarToml,
} from '../services/sep24';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('sep24 anchor off-ramp service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('parses TRANSFER_SERVER_SEP0024 and WEB_AUTH_ENDPOINT from stellar.toml', () => {
    const parsed = parseStellarToml(`
      VERSION="2.0.0"
      WEB_AUTH_ENDPOINT="https://anchor.example.com/auth"
      TRANSFER_SERVER_SEP0024="https://anchor.example.com/sep24/"
    `);

    expect(parsed.transferServerUrl).toBe('https://anchor.example.com/sep24');
    expect(parsed.webAuthEndpoint).toBe('https://anchor.example.com/auth');
  });

  it('discovers anchor, initiates USDC withdraw, and opens interactive URL', async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: 'TRANSFER_SERVER_SEP0024="https://anchor.example.com/sep24"',
    });
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        type: 'interactive_customer_info_needed',
        id: 'tx-sep24-1',
        url: 'https://anchor.example.com/sep24/interactive?id=tx-sep24-1',
      },
    });
    const openSpy = jest.spyOn(Linking, 'openURL').mockResolvedValueOnce(true);

    const anchor = await discoverAnchor('anchor.example.com');
    expect(anchor.transferServerUrl).toBe('https://anchor.example.com/sep24');

    const res = await openSep24WithdrawFlow({
      anchorDomain: 'anchor.example.com',
      account: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      sep10Token: 'jwt-token',
      amount: '10.00',
    });

    expect(res.id).toBe('tx-sep24-1');
    expect(openSpy).toHaveBeenCalledWith(
      'https://anchor.example.com/sep24/interactive?id=tx-sep24-1',
    );
  });

  it('initiates USDC withdraw directly with SEP-10 token', async () => {
    mockedAxios.post.mockResolvedValueOnce({
      data: {
        type: 'interactive_customer_info_needed',
        id: 'tx-sep24-2',
        url: 'https://anchor.example.com/sep24/interactive?id=tx-sep24-2',
      },
    });

    const direct = await initiateUsdcWithdraw({
      transferServerUrl: 'https://anchor.example.com/sep24',
      account: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      sep10Token: 'jwt-token',
    });
    expect(direct.id).toBe('tx-sep24-2');
  });
});
