import { expect, test } from 'bun:test';
import { entryRedirect, plainHome } from '../src/home-entry';

test('home keeps old bridge and payment request links working', () => {
  expect(entryRedirect('?view=bridge&environment=mainnet', '#x', false)).toBe('/bridge?environment=mainnet#x');
  expect(entryRedirect('?to=0xabc&amount=1', '', false)).toBe('/arc/tools?to=0xabc&amount=1');
});

test('signed-in referral visitors still reach the referred project', () => {
  expect(entryRedirect('?projectId=p1&linkId=l1', '', true)).toBe('/projects?projectId=p1&linkId=l1');
  expect(entryRedirect('?projectId=p1&linkId=l1', '', false)).toBeNull();
});

test('a plain visit stays on the Terminal', () => {
  expect(entryRedirect('', '', false)).toBeNull();
  expect(entryRedirect('?view=flow', '', true)).toBeNull();
  expect(entryRedirect('?login=1&next=%2Ffinance', '', false)).toBeNull();
});

test('the plain address leads to the Terminal inside the app, an address with a task stays', () => {
  expect(plainHome('/', '', '')).toBe('/arc');
  for (const [path, search, hash] of [['/', '?login=1', ''], ['/', '', '#email_token=1'], ['/arc', '', '']] as const) expect(plainHome(path, search, hash)).toBeNull();
});
