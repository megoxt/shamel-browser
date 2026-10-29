const base = 'http://127.0.0.1:8765/test-control';

if (ACTION === 'reset') {
  const response = http.post(base + '/reset', {
    body: '{}',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!response.ok) {
    throw new Error('Fixture reset failed with HTTP ' + response.status);
  }
} else if (ACTION === 'wait') {
  const target = encodeURIComponent(PATH);
  const response = http.get(base + '/wait?path=' + target + '&timeout=20');
  if (!response.ok) {
    throw new Error('Fixture did not observe ' + PATH + ': HTTP ' + response.status + ' ' + response.body);
  }
} else {
  throw new Error('Unknown fixture action: ' + ACTION);
}
