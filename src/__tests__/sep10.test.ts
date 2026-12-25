jest.mock('react-native-config', () => ({
  __esModule: true,
  default: { STELLAR_NETWORK: 'testnet' },
}));

import axios from 'axios';
import { authenticateSep10 } from '../services/sep10';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('sep10 web auth service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('fetches challenge XDR, signs it, and exchanges for an anchor SEP-10 JWT', async () => {
    mockedAxios.get.mockResolvedValueOnce({
      data: {
        transaction: 'AAAA-challenge-xdr',
        network_passphrase: 'Test SDF Network ; September 2015',
      },
    });
    mockedAxios.post.mockResolvedValueOnce({
      data: { token: 'sep10-anchor-jwt' },
    });

    const signTransaction = jest.fn().mockResolvedValueOnce('AAAA-signed-xdr');

    const token = await authenticateSep10({
      webAuthEndpoint: 'https://anchor.example.com/auth/',
      account: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
      signTransaction,
    });

    expect(token).toBe('sep10-anchor-jwt');
    expect(mockedAxios.get).toHaveBeenCalledWith(
      'https://anchor.example.com/auth',
      expect.objectContaining({
        params: {
          account: 'GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF',
        },
      }),
    );
    expect(signTransaction).toHaveBeenCalledWith(
      'AAAA-challenge-xdr',
      'Test SDF Network ; September 2015',
    );
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'https://anchor.example.com/auth',
      { transaction: 'AAAA-signed-xdr' },
      expect.any(Object),
    );
  });
});
