import { useCallback, useEffect, useState } from 'react';
import { useAuth } from './auth/authContext.js';
import { validateLoginCredentials } from './auth/loginValidation.js';
import { resolveRoute } from './auth/routeAccess.js';
import CompaniesPage from './pages/CompaniesPage.jsx';
import ContactsPage from './pages/ContactsPage.jsx';
import LeadsPage from './pages/LeadsPage.jsx';
import CampaignsPage from './pages/CampaignsPage.jsx';
import CompanyDetailsPage from './pages/CompanyDetailsPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import './App.css';

function useBrowserPath() {
  const [path, setPath] = useState(() => window.location.pathname);

  useEffect(() => {
    const updatePath = () => setPath(window.location.pathname);
    window.addEventListener('popstate', updatePath);
    return () => window.removeEventListener('popstate', updatePath);
  }, []);

  const navigate = useCallback((nextPath, replace = false) => {
    const method = replace ? 'replaceState' : 'pushState';
    window.history[method]({}, '', nextPath);
    setPath(nextPath);
  }, []);

  return { path, navigate };
}

function LoadingScreen({ message = 'Loading your workspace…' }) {
  return (
    <main className="auth-screen">
      <div className="loading-card" role="status">
        <span className="loading-indicator" aria-hidden="true" />
        <p>{message}</p>
      </div>
    </main>
  );
}

function LoginPage() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    const validationMessage = validateLoginCredentials(email, password);
    if (validationMessage) {
      setError(validationMessage);
      return;
    }

    setIsSubmitting(true);
    try {
      await signIn(email.trim(), password);
      setPassword('');
    } catch (loginError) {
      setError(loginError.message || 'Unable to log in. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="auth-screen">
      <section className="login-card" aria-labelledby="login-title">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span>MarketPulse</span>
        </div>
        <p className="eyebrow">Sales intelligence</p>
        <h1 id="login-title">Welcome back</h1>
        <p className="login-intro">Sign in to continue to your workspace.</p>

        <form onSubmit={handleSubmit} noValidate>
          <label htmlFor="email">Email address</label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="username"
            placeholder="you@company.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(error)}
            required
          />

          <label htmlFor="password">Password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(error)}
            required
          />

          {error && <p className="form-error" role="alert">{error}</p>}

          <button className="primary-button login-button" type="submit" disabled={isSubmitting}>
            {isSubmitting ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="login-footnote">Use your MarketPulse account credentials.</p>
      </section>
    </main>
  );
}

function RestoreError({ error, retryRestore, signOut }) {
  return (
    <main className="auth-screen">
      <section className="loading-card restore-error">
        <div className="brand-lockup">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span>MarketPulse</span>
        </div>
        <h1>Can’t verify your session</h1>
        <p role="alert">{error}</p>
        <div className="button-row">
          <button className="primary-button" type="button" onClick={retryRestore}>Try again</button>
          <button className="secondary-button" type="button" onClick={signOut}>Sign out</button>
        </div>
      </section>
    </main>
  );
}

function NotFound({ navigate }) {
  return (
    <section className="dashboard-placeholder">
      <p className="eyebrow">Page not found</p>
      <h2>This workspace page is not available.</h2>
      <button className="primary-button" type="button" onClick={() => navigate('/dashboard')}>
        Go to dashboard
      </button>
    </section>
  );
}

function App() {
  const { status, error, retryRestore, signOut } = useAuth();
  const { path, navigate } = useBrowserPath();
  const route = resolveRoute(path, status);

  useEffect(() => {
    if (route.type === 'redirect') {
      navigate(route.to, true);
    }
  }, [route.type, route.to, navigate]);

  if (status === 'error') {
    return <RestoreError error={error} retryRestore={retryRestore} signOut={signOut} />;
  }

  if (route.type === 'waiting' || route.type === 'redirect') {
    return <LoadingScreen />;
  }

  if (route.type === 'login') {
    return <LoginPage />;
  }

  if (route.type === 'dashboard') {
    return <DashboardPage navigate={navigate} />;
  }

  if (route.type === 'companies') {
    return <CompaniesPage navigate={navigate} />;
  }

  if (route.type === 'contacts') {
    return <ContactsPage navigate={navigate} />;
  }

  if (route.type === 'leads') {
    return <LeadsPage navigate={navigate} />;
  }

  if (route.type === 'campaigns') {
    return <CampaignsPage navigate={navigate} />;
  }

  if (route.type === 'company-details') {
    return <CompanyDetailsPage key={route.companyId} companyId={route.companyId} navigate={navigate} />;
  }

  return (
    <div className="crm-shell">
      <aside className="sidebar">
        <div className="brand-lockup sidebar-brand"><span className="brand-mark" aria-hidden="true">M</span><span>MarketPulse</span></div>
      </aside>
      <main className="workspace-main"><NotFound navigate={navigate} /></main>
    </div>
  );
}

export default App;
