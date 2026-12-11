import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';

export function CheckoutResultPage() {
  const [searchParams] = useSearchParams();
  const paymentId = searchParams.get('paymentId') ?? '';

  const paymentQuery = useQuery({
    queryKey: ['payment', paymentId],
    queryFn: () => api.paymentStatus(paymentId),
    enabled: paymentId.length > 0,
    refetchInterval: (query) =>
      query.state.data?.status === 'PENDING' ? 1000 : false,
  });

  return (
    <main className="page">
      <h1>Checkout result</h1>

      {!paymentId ? (
        <p role="alert">No payment specified.</p>
      ) : paymentQuery.isPending ? (
        <p>Waiting for payment confirmation…</p>
      ) : paymentQuery.isError ? (
        <p role="alert">Could not load the payment status.</p>
      ) : paymentQuery.data.status === 'SUCCEEDED' ? (
        <>
          <p>Order confirmed</p>
          <p>{`Order ID: ${paymentQuery.data.orderId ?? ''}`}</p>
        </>
      ) : paymentQuery.data.status === 'FAILED' ? (
        <p>Payment failed</p>
      ) : paymentQuery.data.status === 'LATE_SUCCEEDED' ? (
        <p>
          Payment arrived after the reservation expired — contact support for
          a refund.
        </p>
      ) : (
        <p>Waiting for payment confirmation…</p>
      )}
    </main>
  );
}
