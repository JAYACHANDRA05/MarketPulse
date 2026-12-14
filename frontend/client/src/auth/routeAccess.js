export function resolveRoute(path, authStatus) {
  if (authStatus === 'checking' || authStatus === 'error') {
    return { type: 'waiting' };
  }

  if (path === '/login' && authStatus === 'authenticated') {
    return { type: 'redirect', to: '/dashboard' };
  }

  if (path !== '/login' && authStatus !== 'authenticated') {
    return { type: 'redirect', to: '/login' };
  }

  if (path === '/login') {
    return { type: 'login' };
  }

  if (path === '/dashboard') {
    return { type: 'dashboard' };
  }

  if (path === '/companies') {
    return { type: 'companies' };
  }

  if (path === '/contacts') {
    return { type: 'contacts' };
  }

  if (path === '/leads') {
    return { type: 'leads' };
  }

  if (path === '/campaigns') {
    return { type: 'campaigns' };
  }

  const companyDetailsMatch = path.match(/^\/companies\/([^/]+)$/);
  if (companyDetailsMatch) {
    let companyId = companyDetailsMatch[1];
    try {
      companyId = decodeURIComponent(companyId);
    } catch {
      // Leave malformed encoded path text for the Company API to reject safely.
    }
    return { type: 'company-details', companyId };
  }

  return { type: 'not-found' };
}
