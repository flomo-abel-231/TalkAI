import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Loader2, Headphones, ArrowLeft } from "lucide-react";
import { toast } from "sonner";
import api from "@/lib/api";

export default function Login() {
  const nav = useNavigate();
  const [email, setEmail] = useState("admin@aisupport.com");
  const [password, setPassword] = useState("Admin@12345");
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const r = await api.post("/auth/login", { email, password });
      localStorage.setItem("token", r.data.token);
      localStorage.setItem("user", JSON.stringify(r.data.user));
      toast.success(`Welcome ${r.data.user.name}`);
      nav("/admin/dashboard");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white">
      <div className="hidden lg:flex flex-col justify-between p-12 bg-[#0A0A0A] text-white relative">
        <Link to="/" className="inline-flex items-center text-sm font-mono text-white/70 hover:text-white" data-testid="login-back">
          <ArrowLeft className="w-4 h-4 mr-2" /> Public site
        </Link>
        <div>
          <div className="overline text-white/60 mb-4">Admin · Manager Console</div>
          <h2 className="font-heading text-5xl font-black tracking-tighter leading-none">
            Listen, read,<br />respond.
          </h2>
          <p className="text-white/70 mt-6 max-w-sm leading-relaxed">
            Every call Aria handles becomes a transcript on your dashboard with audio playback and one-click reply.
          </p>
        </div>
        <div className="text-xs font-mono text-white/40">© ARIA · CUSTOMER SERVICE</div>
      </div>

      <div className="flex items-center justify-center px-6 py-12">
        <form onSubmit={submit} className="w-full max-w-sm space-y-6 border border-[#E5E7EB] p-8" data-testid="login-form">
          <div>
            <div className="w-10 h-10 bg-[#002FA7] flex items-center justify-center mb-6">
              <Headphones className="w-5 h-5 text-white" />
            </div>
            <div className="overline text-[#002FA7] mb-2">Sign in</div>
            <h1 className="font-heading text-3xl font-black tracking-tighter leading-none">Admin console</h1>
          </div>
          <div>
            <label className="overline mb-2 inline-block">Email</label>
            <input data-testid="login-email" required type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </div>
          <div>
            <label className="overline mb-2 inline-block">Password</label>
            <input data-testid="login-password" required type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              className="w-full px-4 py-3 border border-[#E5E7EB] focus:border-[#002FA7] outline-none" />
          </div>
          <button data-testid="login-submit" type="submit" disabled={loading} className="btn-primary w-full">
            {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {loading ? "Signing in" : "Sign in"}
          </button>
          <div className="text-xs text-[#4B5563] font-mono pt-4 border-t border-[#E5E7EB]">
            Default: admin@aisupport.com / Admin@12345
          </div>
        </form>
      </div>
    </div>
  );
}
