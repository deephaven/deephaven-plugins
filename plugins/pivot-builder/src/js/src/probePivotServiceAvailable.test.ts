import { probePivotServiceAvailable } from './probePivotServiceAvailable';

const table = {} as never;

function makeCorePlusDh(getInstance: (t: unknown) => Promise<unknown>): never {
  return {
    coreplus: { pivot: { PivotService: { getInstance } } },
  } as never;
}

describe('probePivotServiceAvailable', () => {
  it('returns false on a non-CorePlus dh (no getInstance call)', async () => {
    await expect(probePivotServiceAvailable({} as never, table)).resolves.toBe(
      false
    );
  });

  it('returns true when getInstance resolves, passing the source table', async () => {
    const getInstance = jest.fn(() => Promise.resolve({}));
    const dh = makeCorePlusDh(getInstance);
    await expect(probePivotServiceAvailable(dh, table)).resolves.toBe(true);
    expect(getInstance).toHaveBeenCalledWith(table);
  });

  it('returns false when getInstance rejects (older CorePlus server)', async () => {
    const dh = makeCorePlusDh(() => Promise.reject(new Error('no command')));
    await expect(probePivotServiceAvailable(dh, table)).resolves.toBe(false);
  });

  it('returns false when getInstance throws synchronously', async () => {
    const dh = makeCorePlusDh(() => {
      throw new Error('boom');
    });
    await expect(probePivotServiceAvailable(dh, table)).resolves.toBe(false);
  });
});
