// Each shop can be added to the customer's home screen as its own little app (see /api/shops/<id>/manifest).
export async function generateMetadata({ params }) {
  const { shopId } = await params;
  return { manifest: `/api/shops/${shopId}/manifest`, appleWebApp: { capable: true, title: "Order", statusBarStyle: "default" } };
}

export default function ShopLayout({ children }) {
  return children;
}
