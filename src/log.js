// One line per event, with a UTC time. Docker keeps these (docker compose logs).

function line(level, message, err) {
  const text = `${new Date().toISOString()} ${level} ${message}`;
  if (level === 'ERROR') {
    console.error(text, err ?? '');
  } else {
    console.log(text);
  }
}

export const log = {
  info: (message) => line('INFO', message),
  warn: (message) => line('WARN', message),
  error: (message, err) => line('ERROR', message, err),
};
