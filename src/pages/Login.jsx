import { useState } from "react";
import { AlertCircle, ArrowRight, Repeat2 } from "lucide-react";
import { useReelBridge } from "../hooks/useReelBridge";
import { API_BASE_URL } from "../services/api";

function Login() {
  const { login } = useReelBridge();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      await login(username.trim(), password);
    } catch (err) {
      setError(err.message || "Unable to sign in. Check your credentials.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] px-4 py-12">
      <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-8">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111] text-white">
            <Repeat2 size={20} strokeWidth={2} />
          </div>
          <div>
            <span className="block text-base font-bold tracking-tight text-[#111111] leading-none">
              ReelBridge
            </span>
            <span className="mt-1 block text-xs text-[#737373] leading-none">
              Reels In. Shorts Out. Done.
            </span>
          </div>
        </div>

        <h1 className="mt-8 text-2xl font-bold tracking-tight text-[#111111]">
          Sign in to your workspace
        </h1>
        <p className="mt-1.5 text-sm text-[#737373]">
          Authenticate with your Django backend account to manage migrations.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs text-red-700"
          >
            <AlertCircle size={15} className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label
              htmlFor="login-username"
              className="mb-1.5 block text-xs font-medium text-[#737373]"
            >
              Username
            </label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter your username"
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none transition-colors focus:border-[#111111]"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="mb-1.5 block text-xs font-medium text-[#737373]"
            >
              Password
            </label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none transition-colors focus:border-[#111111]"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-neutral-800 disabled:opacity-50"
          >
            {submitting ? "Signing in..." : "Sign in"}
            {!submitting && <ArrowRight size={15} />}
          </button>
        </form>

        <div className="mt-6 border-t border-neutral-100 pt-4 text-center">
          <p className="text-[11px] text-[#737373]">
            API:{" "}
            <code className="rounded bg-neutral-100 px-1.5 py-0.5 text-[#111111]">
              {API_BASE_URL}
            </code>
          </p>
        </div>
      </div>
    </div>
  );
}

export default Login;
