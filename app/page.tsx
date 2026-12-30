"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { extractRoomId } from "@/src/lib/invites";

export default function Home() {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [inviteError, setInviteError] = useState("");

  const submitInvite = (event: React.FormEvent) => {
    event.preventDefault();
    const roomId = extractRoomId(invite);
    if (!roomId) {
      setInviteError("Paste the host's full invite link or full room ID. A short room code won't work.");
      return;
    }
    router.push(`/join?room=${encodeURIComponent(roomId)}`);
  };

  return (
    <main className="landing">
      <div className="landing-splash splash-one" />
      <div className="landing-splash splash-two" />
      <nav className="landing-nav">
        <div className="brand">SIPLASH</div>
      </nav>

      <section className="hero">
        <p className="eyebrow">The fill-in-the-blank party game</p>
        <h1>Finish the sentence. <span>Face the consequences.</span></h1>
        <p className="hero-copy">
          A party game for 3–8 players and one big screen. Make it funny.
          The room votes. The unfunniest answers take the Shot List.
        </p>
        <div className="hero-actions">
          <Link className="button primary" href="/host">Host a game</Link>
          <a className="button secondary" href="#join">I have an invite</a>
        </div>
      </section>

      <section className="how-strip">
        <article><b>01</b><h2>Write two endings.</h2></article>
        <article><b>02</b><h2>Vote on every battle except your own.</h2></article>
        <article><b>03</b><h2>Earn points. Avoid the Shot List.</h2></article>
      </section>

      <section className="join-strip" id="join">
        <form onSubmit={submitInvite}>
          <label htmlFor="invite">Paste a full invite link or full room ID</label>
          <input
            id="invite"
            value={invite}
            onChange={(event) => {
              setInvite(event.target.value);
              setInviteError("");
            }}
            placeholder="https://.../join?room=..."
          />
          {inviteError && <p className="inline-error" role="alert">{inviteError}</p>}
          <button className="button acid" type="submit">Go to game</button>
        </form>
      </section>

      <footer>
        <p><strong>What you need:</strong> one laptop/TV for the host and a phone for each player.</p>
        <p>18+ · please drink responsibly · Shot, sip, or skip.</p>
        <p>No accounts. No downloads. No database.</p>
      </footer>
    </main>
  );
}
