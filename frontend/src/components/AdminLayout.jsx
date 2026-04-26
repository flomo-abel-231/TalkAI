import { Outlet, NavLink, useNavigate, Link } from "react-router-dom";
import { LayoutDashboard, Phone, Calendar, AlertCircle, Settings as SettingsIcon, LogOut, Headphones } from "lucide-react";

const NAV = [
  { to: "/admin/dashboard", label: "Dashboard", icon: LayoutDashboard, testId: "nav-dashboard" },
  { to: "/admin/calls", label: "Calls", icon: Phone, testId: "nav-calls" },
  { to: "/admin/appointments", label: "Appointments", icon: Calendar, testId: "nav-appointments" },
  { to: "/admin/complaints", label: "Complaints", icon: AlertCircle, testId: "nav-complaints" },
  { to: "/admin/settings", label: "Settings", icon: SettingsIcon, testId: "nav-settings" },
];

export default function AdminLayout() {
  const nav = useNavigate();
  const user = JSON.parse(localStorage.getItem("user") || "{}");

  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    nav("/admin/login");
  };

  return (
    <div className="min-h-screen flex bg-[#F8F9FA]">
      {/* Sidebar */}
      <aside className="w-60 border-r border-[#E5E7EB] bg-white hidden md:flex flex-col">
        <Link to="/" className="px-6 py-5 border-b border-[#E5E7EB] flex items-center gap-2" data-testid="admin-logo">
          <div className="w-8 h-8 bg-[#002FA7] flex items-center justify-center">
            <Headphones className="w-4 h-4 text-white" />
          </div>
          <span className="font-heading font-black tracking-tight">ARIA<span className="text-[#002FA7]">.</span></span>
        </Link>
        <nav className="flex-1 py-4">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              data-testid={item.testId}
              className={({ isActive }) =>
                `flex items-center gap-3 px-6 py-3 text-sm border-l-2 transition-colors ${
                  isActive ? "border-[#002FA7] bg-[#F8F9FA] text-[#0A0A0A] font-medium" : "border-transparent text-[#4B5563] hover:text-[#0A0A0A] hover:bg-[#F8F9FA]"
                }`
              }
            >
              <item.icon className="w-4 h-4" /> {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-[#E5E7EB] p-4">
          <div className="text-xs font-mono text-[#4B5563] mb-2 truncate">{user.email}</div>
          <button onClick={logout} className="btn-ghost w-full justify-start" data-testid="logout-btn">
            <LogOut className="w-4 h-4 mr-2" /> Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top nav */}
      <div className="md:hidden fixed top-0 inset-x-0 bg-white border-b border-[#E5E7EB] z-40">
        <div className="flex items-center justify-between px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-7 h-7 bg-[#002FA7] flex items-center justify-center"><Headphones className="w-3 h-3 text-white" /></div>
            <span className="font-heading font-black text-sm">ARIA<span className="text-[#002FA7]">.</span></span>
          </Link>
          <button onClick={logout} className="btn-ghost text-xs"><LogOut className="w-3 h-3 mr-1" />Sign out</button>
        </div>
        <div className="flex overflow-x-auto border-t border-[#E5E7EB]">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} className={({ isActive }) =>
              `flex-1 min-w-[80px] text-center py-2 text-xs ${isActive ? "border-b-2 border-[#002FA7] text-[#0A0A0A]" : "text-[#4B5563]"}`
            }>
              {item.label}
            </NavLink>
          ))}
        </div>
      </div>

      <main className="flex-1 md:p-8 p-4 mt-24 md:mt-0 overflow-x-hidden">
        <Outlet />
      </main>
    </div>
  );
}
