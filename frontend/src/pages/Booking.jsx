import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import { Calendar as CalendarIcon, Loader2, ArrowLeft, CheckCircle2, Phone } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const DEMO_BG = "https://images.unsplash.com/photo-1774360502057-a934d7d0ce60?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1NzV8MHwxfHNlYXJjaHw0fHxhYnN0cmFjdCUyMHdoaXRlJTIwYmx1ZSUyMHRlY2hub2xvZ3l8ZW58MHx8fHwxNzc3MjIxOTYyfDA&ixlib=rb-4.1.0&q=85";

export default function Booking() {
  const [date, setDate] = useState(new Date());
  const [slots, setSlots] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState("");
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [form, setForm] = useState({ customer_name: "", customer_email: "", customer_phone: "", reason: "" });

  const fetchSlots = async (d) => {
    setLoadingSlots(true);
    setSelectedSlot("");
    try {
      const r = await api.get("/slots/available", { params: { date_str: format(d, "yyyy-MM-dd") } });
      setSlots(r.data.slots || []);
    } catch (e) {
      toast.error("Failed to load slots");
    } finally {
      setLoadingSlots(false);
    }
  };

  useEffect(() => { fetchSlots(date); }, [date]);

  const submit = async (e) => {
    e.preventDefault();
    if (!selectedSlot) return toast.error("Pick a time slot");
    setSubmitting(true);
    try {
      const r = await api.post("/appointments", { ...form, slot_start: selectedSlot, duration_minutes: 30 });
      setConfirmation(r.data);
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Booking failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (confirmation) {
    return (
      <div className="min-h-screen flex items-center justify-center px-6 bg-[#F8F9FA]">
        <div className="max-w-lg w-full bg-white border border-[#E5E7EB] p-10" data-testid="booking-confirmation">
          <div className="w-12 h-12 bg-[#10B981] text-white flex items-center justify-center mb-6">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <div className="overline text-[#10B981] mb-3">Appointment confirmed</div>
          <h1 className="font-heading text-4xl font-black tracking-tighter leading-none mb-6">You're booked.</h1>
          <div className="space-y-3 text-sm border-y border-[#E5E7EB] py-6 mb-6">
            <Row label="Confirmation" value={confirmation.confirmation_code} />
            <Row label="Name" value={confirmation.customer_name} />
            <Row label="Date & time" value={format(new Date(confirmation.slot_start), "EEEE, MMM d · h:mm a")} />
            <Row label="Duration" value={`${confirmation.duration_minutes} minutes`} />
          </div>
          <Link to="/" className="btn-primary w-full" data-testid="booking-return-home">Return home</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2">
      <div className="relative hidden lg:block bg-[#0A0A0A] text-white overflow-hidden">
        <div className="absolute inset-0 opacity-50" style={{ backgroundImage: `url(${DEMO_BG})`, backgroundSize: "cover", backgroundPosition: "center" }} />
        <div className="absolute inset-0 bg-gradient-to-br from-[#002FA7]/40 via-transparent to-[#0A0A0A]/80" />
        <div className="relative h-full flex flex-col p-12 justify-between">
          <Link to="/" className="inline-flex items-center text-sm font-mono text-white/70 hover:text-white" data-testid="booking-back">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to ARIA
          </Link>
          <div>
            <div className="overline text-white/60 mb-4">Book an appointment</div>
            <h2 className="font-heading text-5xl font-black tracking-tighter leading-none mb-6">
              Pick a time<br />that works.
            </h2>
            <p className="text-white/70 max-w-sm leading-relaxed">
              Or call <a href="tel:+19069366171" className="underline decoration-[#002FA7]">+1 (906) 936-6171</a> and let Aria book it for you in 30 seconds.
            </p>
          </div>
          <div className="text-xs font-mono text-white/40">© ARIA · CUSTOMER SERVICE</div>
        </div>
      </div>

      <div className="flex items-center justify-center px-6 py-12 bg-white">
        <form onSubmit={submit} className="w-full max-w-md space-y-6" data-testid="booking-form">
          <div>
            <Link to="/" className="lg:hidden inline-flex items-center text-sm font-mono text-[#4B5563] hover:text-[#0A0A0A] mb-4">
              <ArrowLeft className="w-4 h-4 mr-2" /> Back
            </Link>
            <div className="overline mb-3 text-[#002FA7]">Step 1 of 1</div>
            <h1 className="font-heading text-4xl font-black tracking-tighter leading-none mb-2">Your details</h1>
            <p className="text-sm text-[#4B5563]">We'll text the confirmation to the number you provide.</p>
          </div>

          <Field label="Full name" required>
            <input data-testid="booking-name" required value={form.customer_name} onChange={(e) => setForm({ ...form, customer_name: e.target.value })}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none transition-colors" />
          </Field>
          <Field label="Email" required>
            <input data-testid="booking-email" required type="email" value={form.customer_email} onChange={(e) => setForm({ ...form, customer_email: e.target.value })}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </Field>
          <Field label="Phone" required>
            <input data-testid="booking-phone" required value={form.customer_phone} onChange={(e) => setForm({ ...form, customer_phone: e.target.value })}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </Field>
          <Field label="What's this about?" required>
            <textarea data-testid="booking-reason" required rows={3} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none resize-none" />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Date" required>
              <Popover>
                <PopoverTrigger asChild>
                  <button type="button" data-testid="booking-date-btn" className="w-full px-4 py-3 border border-[#E5E7EB] hover:border-[#002FA7] flex items-center justify-between text-left">
                    <span>{format(date, "MMM d, yyyy")}</span>
                    <CalendarIcon className="w-4 h-4 text-[#4B5563]" />
                  </button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0 bg-white border border-[#E5E7EB] rounded-none">
                  <Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} disabled={(d) => d < new Date(new Date().setHours(0,0,0,0))} />
                </PopoverContent>
              </Popover>
            </Field>
            <Field label="Time slot" required>
              <select data-testid="booking-slot" required value={selectedSlot} onChange={(e) => setSelectedSlot(e.target.value)}
                className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none bg-white">
                <option value="">{loadingSlots ? "Loading…" : slots.length === 0 ? "No slots" : "Select"}</option>
                {slots.map((s) => (
                  <option key={s} value={s}>{format(new Date(s), "h:mm a")}</option>
                ))}
              </select>
            </Field>
          </div>

          <button type="submit" disabled={submitting} className="btn-primary w-full" data-testid="booking-submit">
            {submitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Phone className="w-4 h-4 mr-2" />}
            {submitting ? "Booking…" : "Confirm appointment"}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({ label, required, children }) {
  return (
    <label className="block">
      <span className="overline mb-2 inline-block">{label}{required && <span className="text-[#FF3B30] ml-1">*</span>}</span>
      {children}
    </label>
  );
}
function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="overline text-[#4B5563]">{label}</span>
      <span className="text-[#0A0A0A] text-sm font-medium text-right">{value}</span>
    </div>
  );
}
