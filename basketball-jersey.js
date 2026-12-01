// Two-digit keyboard entry pads 1–9. Preserve the distinct jerseys 0 and 00.
function basketballJerseyLabel(number) {
  return String(number).replace(/\b0([1-9])\b/g, '$1');
}
