import { AppLogger } from './app-logger';
import { requestContext } from './request-context';

describe('log format', () => {
  let output = '';
  const spy = () =>
    jest.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      output += String(chunk);
      return true;
    });

  beforeEach(() => (output = ''));
  afterEach(() => jest.restoreAllMocks());

  it('[LG-01] writes a readable line with the request id on a developer machine', () => {
    spy();
    const logger = new AppLogger(false);
    requestContext.run({ requestId: 'trace-dev' }, () => {
      logger.log({ msg: 'request', method: 'GET', path: '/api/items', status: 200, ms: 5 }, 'Http');
      logger.log('working', 'Items');
    });
    expect(output).toContain('[trace-dev]');
    expect(output).toContain('GET /api/items 200 5ms');
    expect(output).toContain('working');
    expect(() => JSON.parse(output.split('\n')[0])).toThrow();
  });

  it('[LG-05] keeps an error object and its stack on one JSON line', () => {
    spy();
    new AppLogger(true).log(new Error('first\nsecond'));
    expect(output.trimEnd().split('\n')).toHaveLength(1);
    expect(JSON.parse(output)).toMatchObject({ level: 'info', msg: 'first\nsecond', stack: expect.stringContaining('Error') });
  });
});
