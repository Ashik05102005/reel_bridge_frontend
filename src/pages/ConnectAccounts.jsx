
import { useState } from "react";

import {
  Camera,
  PlayCircle,
  CheckCircle2,
  Plug,
  ShieldCheck,
  ExternalLink
} from "lucide-react";

function ConnectAccounts() {

  const [instagramConnected, setInstagramConnected] = useState(false);
  const [youtubeConnected, setYoutubeConnected] = useState(false);

  return (
    <div className="space-y-8">

      {/* Heading */}
      <div>
        <h1 className="text-2xl font-bold">
          Connect Accounts
        </h1>

        <p className="mt-2 text-sm text-zinc-400">
          Connect your social media accounts to start migrating videos.
        </p>
      </div>

      {/* Information */}
      <div className="flex items-start gap-3 rounded-xl
        border border-indigo-500/20 bg-indigo-500/10 p-4">

        <ShieldCheck className="mt-1 text-indigo-400" size={22} />

        <div>
          <h3 className="font-medium text-indigo-300">
            Secure account connection
          </h3>

          <p className="mt-1 text-sm text-zinc-400">
            ReelBridge uses official platform authorization.
            Your account passwords are never collected by this application.
          </p>
        </div>

      </div>

      {/* Account Cards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">

        {/* Instagram */}
        <div className="rounded-xl border border-zinc-800
          bg-zinc-900 p-6">

          <div className="flex items-center justify-between">

            <div className="flex h-14 w-14 items-center
              justify-center rounded-xl bg-pink-500/10">
              <Camera size={28} className="text-pink-500" />
            </div>

            {instagramConnected ? (
              <span className="flex items-center gap-2 rounded-full
                bg-green-500/10 px-3 py-1 text-xs text-green-400">
                <CheckCircle2 size={14} />
                Connected
              </span>
            ) : (
              <span className="rounded-full bg-yellow-500/10
                px-3 py-1 text-xs text-yellow-400">
                Not connected
              </span>
            )}

          </div>

          <h2 className="mt-6 text-xl font-semibold">
            Instagram
          </h2>

          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Connect an eligible Instagram professional account
            to retrieve supported videos and their metadata.
          </p>

          <div className="mt-6 border-t border-zinc-800 pt-5">

            <button
              onClick={() => setInstagramConnected(!instagramConnected)}
              className="flex w-full items-center justify-center
                gap-2 rounded-lg bg-indigo-600 px-4 py-3
                text-sm font-medium hover:bg-indigo-500"
            >
              <Plug size={17} />
              {instagramConnected ? "Disconnect (Demo)" : "Connect Instagram"}
            </button>

          </div>

        </div>

        {/* YouTube */}
        <div className="rounded-xl border border-zinc-800
          bg-zinc-900 p-6">

          <div className="flex items-center justify-between">

            <div className="flex h-14 w-14 items-center
              justify-center rounded-xl bg-red-500/10">
              <PlayCircle size={28} className="text-red-500" />
            </div>

            {youtubeConnected ? (
              <span className="flex items-center gap-2 rounded-full
                bg-green-500/10 px-3 py-1 text-xs text-green-400">
                <CheckCircle2 size={14} />
                Connected
              </span>
            ) : (
              <span className="rounded-full bg-yellow-500/10
                px-3 py-1 text-xs text-yellow-400">
                Not connected
              </span>
            )}

          </div>

          <h2 className="mt-6 text-xl font-semibold">
            YouTube
          </h2>

          <p className="mt-2 text-sm leading-6 text-zinc-400">
            Connect your Google account to upload videos
            to your selected YouTube channel.
          </p>

          <div className="mt-6 border-t border-zinc-800 pt-5">

            <button
              onClick={() => setYoutubeConnected(!youtubeConnected)}
              className="flex w-full items-center justify-center
                gap-2 rounded-lg bg-indigo-600 px-4 py-3
                text-sm font-medium hover:bg-indigo-500"
            >
              <Plug size={17} />
              {youtubeConnected ? "Disconnect (Demo)" : "Connect YouTube"}
            </button>

          </div>

        </div>

      </div>

      {/* Footer information */}
      <div className="rounded-xl border border-zinc-800
        bg-zinc-900/50 p-5">

        <h3 className="font-semibold">
          How account connections work
        </h3>

        <div className="mt-4 space-y-3 text-sm text-zinc-400">

          <p>1. Click the Connect button for a platform.</p>
          <p>2. Authorize ReelBridge through the official platform login.</p>
          <p>3. Grant the required permissions.</p>
          <p>4. Return to ReelBridge after successful authorization.</p>

        </div>

      </div>

    </div>
  );
}

export default ConnectAccounts;
