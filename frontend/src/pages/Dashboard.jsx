import { useEffect, useState } from "react";
import { Phone, Calendar, AlertCircle, BarChart3, ArrowUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import api from "@/lib/api";

export default function Dashboard() {
  const [stats, setStats] = useState(null);
  const [recentCalls, setRecentCalls] = useState([]);

  useEffect(() => {
    api.get("/stats").then((r) => setStats(r.data)).catch(() => {});
    api.get("/calls", { params: { limit: 5 } }).then((r) => setRecentCalls(r.data || [])).catch(() => {});
  }, []);

  const cards = [
    { label: "Total calls", value: stats?.total_calls ?? "—", icon: Phone, link: "/admin/calls" },
    { label: "Appointments today", value: stats?.appointments_today ?? "—", icon: Calendar, link: "/admin/appointments" },
    { label: "Open complaints", value: stats?.open_complaints ?? "—", icon: AlertCircle, link: "/admin/complaints" },
    { label: "Total appointments", value: stats?.total_appointments ?? "—", icon: BarChart3, link: "/admin/appointments" },
  ];

  return (
    <div className="space-y-8" data-testid="dashboard-page">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="overline mb-2">Overview</div>
          <h1 className="font-heading text-4xl font-black tracking-tighter leading-none">Dashboard</h1>
        </div>
        <div className="border border-[#E5E7EB] bg-white px-4 py-3 text-xs font-mono">
          <span className="text-[#4B5563]">AI line · </span>
          <span className="text-[#0A0A0A] font-medium">{stats?.phone_number || "—"}</span>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {cards.map((c) => (
          <Link key={c.label} to={c.link} className="grid-card hover:border-[#0A0A0A] transition-colors group" data-testid={`stat-${c.label.replace(/\s+/g, '-').toLowerCase()}`}>
            <div className="flex items-start justify-between mb-6">
              <div className="w-9 h-9 bg-[#F8F9FA] flex items-center justify-center"><c.icon className="w-4 h-4 text-[#0A0A0A]" /></div>
              <ArrowUpRight className="w-4 h-4 text-[#4B5563] group-hover:text-[#002FA7] transition-colors" />
            </div>
            <div className="font-heading text-4xl font-black tracking-tighter leading-none">{c.value}</div>
            <div className="overline mt-3">{c.label}</div>
          </Link>
        ))}
      </div>

      <div className="grid-card">
        <div className="flex items-center justify-between mb-6">
          <div>
            <div className="overline mb-1">Recent calls</div>
            <h2 className="font-heading text-2xl font-bold tracking-tight">Live activity</h2>
          </div>
          <Link to="/admin/calls" className="btn-ghost text-xs" data-testid="view-all-calls">View all <ArrowUpRight className="w-3 h-3 ml-1" /></Link>
        </div>
        {recentCalls.length === 0 ? (
          <div className="text-sm text-[#4B5563] py-8 text-center font-mono">No calls yet — dial {stats?.phone_number} to test the line.</div>
        ) : (
          <div className="divide-y divide-[#E5E7EB]">
            {recentCalls.map((c) => (
              <div key={c.call_sid} className="py-4 flex items-center justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-sm truncate">{c.from_number || "Unknown"}</div>
                  <div className="text-xs text-[#4B5563] truncate">
                    {c.messages?.length || 0} messages · {c.duration_seconds || 0}s
                  </div>
                </div>
                <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${
                  c.status === "completed" ? "bg-[#D1FAE5] text-[#10B981]" :
                  c.status === "in_progress" ? "bg-[#FEF3C7] text-[#F59E0B]" :
                  "bg-[#F8F9FA] text-[#4B5563]"
                }`}>{c.status || "—"}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
