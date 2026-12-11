import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';

export function formatPurchaseTime(iso: string): string {
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(new Date(iso));
}

function formatPrice(amountCents: number, currency: string): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
  }).format(amountCents / 100);
}

export function PurchasesPage() {
  const purchasesQuery = useQuery({
    queryKey: ['purchases'],
    queryFn: () => api.purchases(),
  });

  return (
    <main className="page">
      <h1>Purchases</h1>

      {purchasesQuery.isPending ? (
        <p>Loading purchases…</p>
      ) : purchasesQuery.isError ? (
        <p role="alert">Failed to load purchases.</p>
      ) : purchasesQuery.data.length === 0 ? (
        <p>No purchases yet.</p>
      ) : (
        <div className="table-wrap">
          <table className="purchases-table">
            <thead>
              <tr>
                <th>Offer</th>
                <th>Game</th>
                <th>Quantity</th>
                <th>Amount</th>
                <th>Status</th>
                <th>Purchased</th>
              </tr>
            </thead>
            <tbody>
              {purchasesQuery.data.map((order) => (
                <tr key={order.id}>
                  <td>{order.offer.name}</td>
                  <td>{order.offer.gameName}</td>
                  <td>{order.quantity}</td>
                  <td>{formatPrice(order.amountCents, order.currency)}</td>
                  <td>{order.status}</td>
                  <td>{formatPurchaseTime(order.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
