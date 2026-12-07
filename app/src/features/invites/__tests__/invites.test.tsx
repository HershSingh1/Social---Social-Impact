import { expect, test } from '@jest/globals';
import { inviteMessage } from '../message';

const MESSAGE = inviteMessage('Friday Crew', 'K7Q2MX');

test('the message is fixed and carries the group name and code', () => {
  expect(MESSAGE).toBe('Join Friday Crew on Figo with code K7Q2MX. Open Figo, tap Join with code and enter it.');
});

