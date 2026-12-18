import { useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useApi } from '../context/useApi';
import { TopbarStatus } from './ConnectionIndicators';
import {
  IconBell,
  IconBulb,
  IconChart,
  IconChip,
  IconClose,
  IconDroplet,
  IconLeaf,
  IconMenu,
  IconOverview,
  IconSettings,
  type IconProps,
} from './icons';

interface NavItem {
  to: string;
  label: string;
  icon: ComponentType<IconProps>;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: IconOverview },
  { to: '/fields', label: 'Fields', icon: IconLeaf },
  { to: '/analytics', label: 'Analytics', icon: IconChart },
  { to: '/irrigation', label: 'Irrigation', icon: IconDroplet },
  { to: '/alerts', label: 'Alerts', icon: IconBell },
  { to: '/recommendations', label: 'Recommendations', icon: IconBulb },
  { to: '/devices', label: 'Devices', icon: IconChip },
  { to: '/settings', label: 'Settings', icon: IconSettings },
];

export function Layout() {
  const api = useApi();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    closeButtonRef.current?.focus();
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [menuOpen]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>

      <aside
        id="app-sidebar"
        className={`sidebar ${menuOpen ? 'is-open' : ''}`}
        aria-label="Sidebar navigation"
      >
        <div className="sidebar__brand">
          <span className="brand__mark" aria-hidden="true">
            <IconLeaf size={22} />
          </span>
          <div>
            <p className="brand__name">Smart Agri</p>
            <p className="brand__tag">Virtual Farm Monitor</p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="icon-btn sidebar__close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <IconClose size={20} />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Primary">
          <ul>
            {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  className={({ isActive }) => `nav-link${isActive ? ' is-active' : ''}`}
                >
                  <Icon size={19} />
                  <span>{label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sidebar__footer">
          {api.mode === 'demo' ? (
            <p className="sidebar__note sidebar__note--demo">DEMO DATA is active</p>
          ) : null}
          <p className="sidebar__note">4 simulated fields · field-01 to field-04</p>
          <p className="sidebar__note">
            Soil moisture is simulated with a potentiometer, not a physical probe.
          </p>
        </div>
      </aside>

      {menuOpen ? (
        <button
          type="button"
          className="sidebar-overlay"
          aria-label="Close navigation menu"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}

      <div className="app-main-wrap">
        <header className="topbar">
          <button
            type="button"
            className="icon-btn topbar__menu"
            onClick={() => setMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={menuOpen}
            aria-controls="app-sidebar"
          >
            <IconMenu size={22} />
          </button>
          <span className="topbar__mobile-brand">Smart Agri</span>
          <TopbarStatus />
        </header>

        {api.mode === 'demo' ? (
          <div className="demo-banner" role="status">
            <strong>DEMO DATA</strong>
            <span>
              VITE_DEMO_MODE=true — all readings, alerts, recommendations and forecasts are synthetic
              fixtures, not live sensor or backend data.
            </span>
          </div>
        ) : null}

        <main id="main-content" className="app-main" tabIndex={-1}>
          <div className="app-content">
            <Outlet />
          </div>
          <footer className="app-footer">
            <p>
              Smart Agri · Virtual farm monitoring dashboard · Soil moisture is simulated via
              potentiometer; rainfall comes from the backend weather service.
            </p>
          </footer>
        </main>
      </div>
    </div>
  );
}
