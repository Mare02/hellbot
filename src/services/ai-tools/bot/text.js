function shorten(value, limit) {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > limit ? `${text.slice(0, limit).toWellFormed()}…` : text;
}

module.exports = { shorten };
