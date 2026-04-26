import { useEffect, useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import api from "@/lib/api";

const STATUSES = ["scheduled", "completed", "cancelled"];

export default function Appointments() {
  const [appts, setAppts] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");

  const load = async () => {
    try {
      const r = await api.get("/appointments", { params: statusFilter ? { status: statusFilter } : {} });
      setAppts(r.data || []);
    } catch (e) { /* ignore */ }
  };

  useEffect(() => { load(); }, [statusFilter]);

  const update = async (id, status) => {
    try {
      await api.patch(`/appointments/${id}`, { status });
      toast.success(`Marked ${status}`);
      load();
    } catch (e) { toast.error("Update failed"); }
  };

  return (
    <div className="space-y-6" data-testid="appointments-page">
      <div className="flex items-end justify-between flex-wrap gap-4">
        <div>
          <div className="overline mb-2">Bookings</div>
          <h1 className="font-heading text-4xl font-black tracking-tighter leading-none">Appointments</h1>
        </div>
        <select data-testid="appt-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}
          className="px-4 py-2 border border-[#E5E7EB] bg-white outline-none focus:border-[#002FA7]">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      <div className="grid-card overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-[#E5E7EB] text-left">
              <Th>Confirmation</Th><Th>Customer</Th><Th>When</Th><Th>Reason</Th><Th>Status</Th><Th>Actions</Th>
            </tr>
          </thead>
          <tbody>
            {appts.length === 0 && <tr><td colSpan={6} className="text-center py-12 text-[#4B5563] font-mono text-xs">No appointments</td></tr>}
            {appts.map((a) => (
              <tr key={a.id} className="border-b border-[#E5E7EB] hover:bg-[#F8F9FA]">
                <Td><span className="font-mono text-xs">{a.confirmation_code}</span></Td>
                <Td>
                  <div className="font-medium">{a.customer_name}</div>
                  <div className="text-xs text-[#4B5563]">{a.customer_email} · {a.customer_phone}</div>
                </Td>
                <Td>{format(new Date(a.slot_start), "MMM d, h:mm a")}</Td>
                <Td className="max-w-xs truncate">{a.reason}</Td>
                <Td>
                  <span className={`px-2 py-1 text-xs font-bold uppercase tracking-wider ${
                    a.status === "scheduled" ? "bg-[#E6EBF5] text-[#002FA7]" :
                    a.status === "completed" ? "bg-[#D1FAE5] text-[#10B981]" :
                    "bg-[#FEECEB] text-[#FF3B30]"
                  }`}>{a.status}</span>
                </Td>
                <Td>
                  {a.status === "scheduled" && (
                    <div className="flex gap-2">
                      <button onClick={() => update(a.id, "completed")} className="btn-ghost text-xs" data-testid={`complete-${a.id}`}>Complete</button>
                      <button onClick={() => update(a.id, "cancelled")} className="btn-ghost text-xs" data-testid={`cancel-${a.id}`}>Cancel</button>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const Th = ({ children }) => <th className="px-3 py-3 text-xs font-bold uppercase tracking-wider text-[#4B5563]">{children}</th>;
const Td = ({ children, className = "" }) => <td className={`px-3 py-3 ${className}`}>{children}</td>;
