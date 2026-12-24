import { useState } from "react";
import { RotateCcw, Save, Server } from "lucide-react";
import StatusBadge from "../components/StatusBadge";
import ToggleSwitch from "../components/ToggleSwitch";
import { useReelBridge } from "../hooks/useReelBridge";
import { API_BASE_URL } from "../services/api";
import { isValidTimeZone } from "../utils/timeZone";

function Settings() {
  const { settings, updateSettings, resetDemoData, demoMode } = useReelBridge();
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!isValidTimeZone(form.timezone)) {
      setFormError("Enter a valid time zone, such as Asia/Kolkata or America/New_York.");
      return;
    }
    setFormError("");
    setSaving(true);
    try {
      await updateSettings(form);
    } catch {
      setFormError("Preferences could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#111111]">
            Settings
          </h1>
          <p className="mt-1.5 text-sm text-[#737373]">
            Configure default YouTube privacy, upload metadata rules,
            synchronization defaults, and account preferences.
          </p>
        </div>

        {demoMode && <StatusBadge status="demo" label="Local Preferences" />}
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Default YouTube Upload Preferences */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-base font-semibold text-[#111111]">
            YouTube Upload Preferences
          </h2>
          <p className="mt-1 text-xs text-[#737373]">
            Applied automatically across both Auto Sync and Bulk Migration jobs.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="default-privacy"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Default YouTube Privacy
              </label>
              <select
                id="default-privacy"
                value={form.defaultPrivacy}
                onChange={(e) => handleChange("defaultPrivacy", e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              >
                <option value="public">Public</option>
                <option value="unlisted">Unlisted</option>
                <option value="private">Private</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="timezone"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Scheduling Timezone
              </label>
              <input
                id="timezone"
                type="text"
                value={form.timezone}
                onChange={(e) => handleChange("timezone", e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="mt-6 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#111111]">
                  Preserve original Instagram caption
                </p>
                <p className="text-xs text-[#737373]">
                  Copy the original caption directly into the YouTube description.
                </p>
              </div>
              <ToggleSwitch
                checked={form.preserveCaption}
                onChange={(val) => handleChange("preserveCaption", val)}
                label="Preserve original Instagram caption"
              />
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#111111]">
                  Extract hashtags as YouTube tags
                </p>
                <p className="text-xs text-[#737373]">
                  Automatically detect #hashtags from captions and populate tags.
                </p>
              </div>
              <ToggleSwitch
                checked={form.autoExtractHashtags}
                onChange={(val) => handleChange("autoExtractHashtags", val)}
                label="Extract hashtags as YouTube tags"
              />
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#111111]">
                  Append #Shorts tag for Reels
                </p>
                <p className="text-xs text-[#737373]">
                  Include #Shorts when migrating vertical Instagram Reels.
                </p>
              </div>
              <ToggleSwitch
                checked={form.appendShortsTag}
                onChange={(val) => handleChange("appendShortsTag", val)}
                label="Append #Shorts tag for Reels"
              />
            </div>
          </div>
        </section>

        {/* Synchronization Preferences */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-base font-semibold text-[#111111]">
            Synchronization Preferences
          </h2>
          <p className="mt-1 text-xs text-[#737373]">
            Defaults for Auto Sync polling and notifications.
          </p>

          <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="default-sync-mode"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Default Sync Mode
              </label>
              <select
                id="default-sync-mode"
                value={form.defaultSyncMode}
                onChange={(e) => handleChange("defaultSyncMode", e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              >
                <option value="immediate">Upload immediately</option>
                <option value="scheduled">Upload on schedule</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="default-interval"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Default Poll Interval
              </label>
              <select
                id="default-interval"
                value={form.syncIntervalMinutes}
                onChange={(e) =>
                  handleChange("syncIntervalMinutes", Number(e.target.value))
                }
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              >
                <option value={15}>Every 15 minutes</option>
                <option value={30}>Every 30 minutes</option>
                <option value={60}>Every 1 hour</option>
                <option value={360}>Every 6 hours</option>
              </select>
            </div>
          </div>

          <div className="mt-6 divide-y divide-neutral-100 rounded-xl border border-neutral-200">
            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#111111]">
                  Notify on failed uploads
                </p>
                <p className="text-xs text-[#737373]">
                  Alert when a YouTube upload or API quota check fails.
                </p>
              </div>
              <ToggleSwitch
                checked={form.notifyOnFailure}
                onChange={(val) => handleChange("notifyOnFailure", val)}
                label="Notify on failed uploads"
              />
            </div>

            <div className="flex items-center justify-between gap-4 px-4 py-3.5">
              <div>
                <p className="text-sm font-medium text-[#111111]">
                  Notify when daily batch completes
                </p>
                <p className="text-xs text-[#737373]">
                  Send a summary after each scheduled bulk migration day.
                </p>
              </div>
              <ToggleSwitch
                checked={form.notifyOnBatchComplete}
                onChange={(val) => handleChange("notifyOnBatchComplete", val)}
                label="Notify when daily batch completes"
              />
            </div>
          </div>
        </section>

        {/* Account Settings */}
        <section className="rounded-2xl border border-neutral-200 bg-white p-6">
          <h2 className="text-base font-semibold text-[#111111]">
            Account Settings
          </h2>

          <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label
                htmlFor="display-name"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Display Name
              </label>
              <input
                id="display-name"
                type="text"
                value={form.displayName}
                onChange={(e) => handleChange("displayName", e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              />
            </div>

            <div>
              <label
                htmlFor="account-email"
                className="mb-1.5 block text-xs font-medium text-[#737373]"
              >
                Email Address
              </label>
              <input
                id="account-email"
                type="email"
                value={form.email}
                onChange={(e) => handleChange("email", e.target.value)}
                className="w-full rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm text-[#111111] outline-none focus:border-[#111111]"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end">
            {formError && <p role="alert" className="mr-4 text-sm text-red-700">{formError}</p>}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-neutral-800"
            >
              <Save size={15} />
              {saving ? "Saving..." : "Save Preferences"}
            </button>
          </div>
        </section>
      </form>

      {/* Backend Integration Readiness */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-[#FAFAFA] text-[#111111]">
              <Server size={18} />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-[#111111]">
                Backend API Endpoint
              </h3>
              <p className="mt-1 text-xs text-[#737373]">
                Configured for Django REST Framework + PostgreSQL + Celery + Redis.
              </p>
              <code className="mt-2 inline-block rounded-lg border border-neutral-200 bg-[#FAFAFA] px-2.5 py-1 text-xs text-[#111111]">
                {API_BASE_URL}
              </code>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-xs font-medium text-[#111111] hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <RotateCcw size={14} />
            Reset Demo Data
          </button>
        </div>
        {confirmReset && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
            <p className="text-sm text-red-800">Reset all local demo accounts, selections, settings, and migration history?</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => setConfirmReset(false)} className="rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium">Cancel</button>
              <button type="button" onClick={() => {
                setForm(resetDemoData());
                setFormError("");
                setConfirmReset(false);
              }} className="rounded-lg bg-red-700 px-3 py-2 text-xs font-medium text-white">Confirm Reset</button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default Settings;
