import { Link, useLocation } from 'react-router-dom';
import { PageHeader } from '../components/PageHeader';
import { IconArrowRight, IconLeaf } from '../components/icons';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  const location = useLocation();

  return (
    <>
      <PageHeader
        title="Page not found"
        subtitle="The address does not match any dashboard page."
      />
      <div className="card not-found-card">
        <p className="not-found-code" aria-hidden="true">
          404
        </p>
        <h2>We couldn't find that page</h2>
        <p>
          No dashboard route matches <code>{location.pathname}</code>. Check the address, or use one
          of the links below. Field detail pages look like <code>/fields/field-01</code>.
        </p>
        <div className="not-found-actions">
          <Link className="btn btn--primary" to="/dashboard">
            Go to dashboard <IconArrowRight size={16} />
          </Link>
          <Link className="btn btn--secondary" to="/fields">
            <IconLeaf size={16} /> Browse fields
          </Link>
        </div>
      </div>
    </>
  );
}
