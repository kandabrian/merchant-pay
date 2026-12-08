const { VUMBUA_URL, VUMBUA_API_KEY, MERCHANT_ID } = process.env;

async function call(path, options = {}) {
  const res = await fetch(VUMBUA_URL + path, {
    ...options,
    headers: { Authorization: `Bearer ${VUMBUA_API_KEY}`, "Content-Type": "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

export const requestPayment = (amount, phone, reference) =>
  call("/v1/payments", {
    method: "POST",
    body: JSON.stringify({
      amount, phone, reference,
      ...(MERCHANT_ID && { merchant_id: Number(MERCHANT_ID) }),
    }),
  });

export const getPayment = (reference) => call(`/v1/payments/${encodeURIComponent(reference)}`);
