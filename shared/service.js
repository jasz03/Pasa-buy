// What customers can report about a booking.
export const problems = {
  wrong: 'Wrong item',
  missing: 'Missing item',
  amount: 'Wrong amount',
  rider: 'Rider behaviour',
  other: 'Other problem',
};

export const clock = time => {
  const [hour, minute] = time.split(':');
  return (hour % 12 || 12) + ':' + minute + (hour < 12 ? ' AM' : ' PM');
};

// Why customers cannot send a request now, or null when the service is open.
export function closedText({ paused, message, opens, closes }, now) {
  if (paused) return message || 'PASA-BUY is paused for now. Please try again later.';
  if (!opens) return null;
  // Manila is UTC+8 all year.
  const time = new Date(now + 8 * 3600000).toISOString().slice(11, 16);
  const open = opens < closes ? time >= opens && time < closes : time >= opens || time < closes;
  return open ? null : 'PASA-BUY is closed now. Open daily from ' + clock(opens) + ' to ' + clock(closes) + '.';
}
