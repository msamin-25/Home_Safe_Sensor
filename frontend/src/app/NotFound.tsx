import { Link } from 'react-router';
import { EmptyState } from '@/components/ui';

export default function NotFound() {
  return (
    <div className="container-page py-12">
      <h1 className="sr-only">Page not found</h1>
      <EmptyState icon="map" title="We couldn't find that page" action={<Link to="/">Go to the home page</Link>}>
        The link may be old. Everything StillHot does is one tap away from the home page.
      </EmptyState>
    </div>
  );
}
