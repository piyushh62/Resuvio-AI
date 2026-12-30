type Checkout = new (options: Record<string, unknown>) => { open(): void };

declare global {
  interface Window {
    Razorpay?: Checkout;
  }
}

let loading: Promise<Checkout> | undefined;

// Share an in-flight download and allow a fresh attempt after a network error.
export function loadCheckout(): Promise<Checkout> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  if (loading) return loading;

  loading = new Promise<Checkout>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    const fail = () => {
      window.clearTimeout(timeout);
      script.onload = script.onerror = null;
      script.remove();
      reject(new Error("Checkout could not load"));
    };
    const timeout = window.setTimeout(fail, 15000);
    script.onerror = fail;
    script.onload = () => {
      window.clearTimeout(timeout);
      if (window.Razorpay) resolve(window.Razorpay);
      else fail();
    };
    document.head.appendChild(script);
  }).finally(() => { loading = undefined; });
  return loading;
}
