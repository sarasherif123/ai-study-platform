import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { BookOpen, GraduationCap, LayoutDashboard, LogOut, Menu, ShieldCheck, Trophy, Upload, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function Navbar({ onOpenUpload }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const isTA = user?.role === 'TA';

  const linkClass = ({ isActive }) =>
    `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition ${
      isActive
        ? 'bg-teal-600 text-white'
        : 'text-slate-200 hover:bg-slate-800 hover:text-white'
    }`;

  function handleLogout() {
    logout();
    navigate('/auth');
  }

  return (
    <header className="sticky top-0 z-30 bg-navy-900 text-white border-b border-slate-800 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2.5 font-bold text-lg tracking-tight">
          <div className="w-9 h-9 rounded-lg bg-teal-600 flex items-center justify-center">
            <GraduationCap className="w-5 h-5 text-white" />
          </div>
          <span>AI Study Platform</span>
        </Link>

        {user && (
          <>
            <nav className="hidden md:flex items-center gap-2">
              <NavLink to="/dashboard" className={linkClass}>
                <LayoutDashboard className="w-4 h-4" />
                {isTA ? 'TA Console' : 'Dashboard'}
              </NavLink>
              <NavLink to="/library" className={linkClass}>
                <BookOpen className="w-4 h-4" />
                Course Library
              </NavLink>
              <NavLink to="/leaderboard" className={linkClass}>
                <Trophy className="w-4 h-4" />
                Leaderboard
              </NavLink>
              <button
                type="button"
                onClick={onOpenUpload}
                className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-amber-500 hover:bg-amber-600 text-slate-950 transition"
              >
                <Upload className="w-4 h-4" />
                {isTA ? 'Publish Material' : 'Submit Material'}
              </button>
            </nav>

            <div className="hidden md:flex items-center gap-3">
              <div className="text-right">
                <p className="text-sm font-medium leading-tight flex items-center justify-end gap-1.5">
                  {user.name}
                  {isTA && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/30">
                      <ShieldCheck className="w-3 h-3" />
                      TA
                    </span>
                  )}
                </p>
                <p className="text-xs text-slate-400">
                  {isTA ? 'Teaching Assistant' : `Year ${user.year} Student`}
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Log out"
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              className="md:hidden p-2 rounded-lg text-slate-200 hover:bg-slate-800"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle Menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </>
        )}
      </div>

      {user && mobileOpen && (
        <div className="md:hidden border-t border-slate-800 px-4 py-3 space-y-2 bg-navy-900">
          <NavLink to="/dashboard" className={linkClass} onClick={() => setMobileOpen(false)}>
            <LayoutDashboard className="w-4 h-4" />
            {isTA ? 'TA Console' : 'Dashboard'}
          </NavLink>
          <NavLink to="/library" className={linkClass} onClick={() => setMobileOpen(false)}>
            <BookOpen className="w-4 h-4" />
            Course Library
          </NavLink>
          <NavLink to="/leaderboard" className={linkClass} onClick={() => setMobileOpen(false)}>
            <Trophy className="w-4 h-4" />
            Leaderboard
          </NavLink>
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onOpenUpload();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-amber-500 text-slate-950"
          >
            <Upload className="w-4 h-4" />
            {isTA ? 'Publish Material' : 'Submit Material'}
          </button>
          <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
            <span>
              {user.name} ({user.role})
            </span>
            <button type="button" onClick={handleLogout} className="text-rose-400 font-medium">
              Log out
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
