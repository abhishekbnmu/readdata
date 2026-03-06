// ===== Greeks Utility (Black-Scholes) =====

const normPDF = (x) =>
  (1 / Math.sqrt(2 * Math.PI)) * Math.exp(-0.5 * x * x);

const erf = (x) => {
  const sign = x >= 0 ? 1 : -1;
  x = Math.abs(x);

  const a1 = 0.254829592;
  const a2 = -0.284496736;
  const a3 = 1.421413741;
  const a4 = -1.453152027;
  const a5 = 1.061405429;
  const p = 0.3275911;

  const t = 1 / (1 + p * x);
  const y =
    1 -
    (((((a5 * t + a4) * t + a3) * t + a2) * t + a1) *
      t *
      Math.exp(-x * x));

  return sign * y;
};

const normCDF = (x) => (1 + erf(x / Math.sqrt(2))) / 2;

export const calculateGamma = (S, K, T, r, sigma) => {
  if (T <= 0 || sigma <= 0) return 0;

  const d1 =
    (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) /
    (sigma * Math.sqrt(T));

  return normPDF(d1) / (S * sigma * Math.sqrt(T));
};

export const calculateDelta = (S, K, T, r, sigma, type) => {
  if (T <= 0 || sigma <= 0) return 0;

  const d1 =
    (Math.log(S / K) + (r + 0.5 * sigma * sigma) * T) /
    (sigma * Math.sqrt(T));

  if (type === "call") return normCDF(d1);
  return normCDF(d1) - 1;
};