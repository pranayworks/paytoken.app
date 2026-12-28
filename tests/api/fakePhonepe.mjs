export const phonepeConfigured = () => false;
export const createPayment = async () => { throw new Error("not used"); };
export const getPaymentStatus = async (id) => (globalThis.phonepeStatus || {})[id] || { state: "PENDING", amountPaise: 0 };
export const verifyWebhookAuth = () => false;
