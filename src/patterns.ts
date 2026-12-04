const SAFE_PATTERN = /^\^([A-Za-z0-9 ._-]|\\-|\[0-9\]|\[A-Za-z\]|\{[0-9]{1,2}(,[0-9]{1,2})?\})+\$$/;

export function isSafePattern(pattern: string): boolean {
  return pattern.length <= 80 && SAFE_PATTERN.test(pattern);
}
