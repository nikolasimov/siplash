"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { usePlayerRoom } from "@/src/lib/player/usePlayerRoom";
import { PLAYER_COLORS, ANSWER_MAX_CHARS, NAME_MIN_CHARS, NAME_MAX_CHARS } from "@/src/lib/engine/constants";
import { DEFAULT_DRINK_AVATAR, DRINK_AVATARS, isDrinkAvatarId, type DrinkAvatarId } from "@/src/lib/avatars";
import { DrinkCharacter } from "@/components/player/DrinkCharacter";
import { extractRoomId } from "@/src/lib/invites";

function InviteEntry({ message }: { message?: string }) {
  const router = useRouter();
  const [invite, setInvite] = useState("");
  const [error, setError] = useState("");

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const roomId = extractRoomId(invite);
    if (!roomId) {
      setError("Paste the host's full invite link or complete room ID. A short room code won't work.");
      return;
    }
    router.push(`/join?room=${encodeURIComponent(roomId)}`);
  };

  return (
    <main className="player-shell missing-invite">
      <div className="brand">SIPLASH</div>
      <section className="invite-entry-card">
        <h1>{message ?? "Join the party"}</h1>
        <p>Scan the host&apos;s QR code, or paste their full invite link here.</p>
        <form onSubmit={submit}>
          <label htmlFor="player-invite">Host invite link or full room ID</label>
          <input
            id="player-invite"
            autoComplete="url"
            value={invite}
            onChange={event => {
              setInvite(event.target.value);
              setError("");
            }}
            placeholder="https://.../join?room=..."
          />
          {error && <p className="inline-error" role="alert">{error}</p>}
          <button className="button primary" type="submit">Go to game</button>
        </form>
        <Link href="/">Back to home</Link>
      </section>
    </main>
  );
}

function PlayerTimer({ endsAt, offset }: { endsAt: number | null; offset: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  if (!endsAt) return <strong className="player-timer">Waiting</strong>;
  if (now === null) return <strong className="player-timer" aria-label="Timer starting">—</strong>;
  const remaining = Math.max(0, Math.ceil((endsAt - (now + offset)) / 1000));
  return <strong className="player-timer" aria-label={`${remaining} seconds remaining`}>0:{String(remaining).padStart(2, "0")}</strong>;
}

export function JoinClient() {
  const params = useSearchParams();
  const rawRoom = params.get("room");
  const initialRoom = extractRoomId(rawRoom ?? "") ?? "";
  const [name, setName] = useState("");
  const [avatarId, setAvatarId] = useState<DrinkAvatarId>(DEFAULT_DRINK_AVATAR);
  const [roomId, setRoomId] = useState<string | null>(null);
  const [profileReady, setProfileReady] = useState(false);
  const [nameError, setNameError] = useState("");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [selection, setSelection] = useState<"A" | "B" | null>(null);
  const [battleId, setBattleId] = useState<string | null>(null);
  const [voteBusy, setVoteBusy] = useState(false);
  const roomState = usePlayerRoom(roomId, name, avatarId);
  const previousPhase = useRef(roomState.view?.phase);
  const isNameRejection = roomState.connectionStatus === "rejected" &&
    (roomState.rejection?.code === "name_taken" || roomState.rejection?.code === "name_invalid");

  useEffect(() => {
    const currentPhase = roomState.view?.phase;
    if (previousPhase.current === "game_over" && currentPhase === "lobby") {
      // Discard inputs from the previous game when the host rematches in this room.
      setDrafts({});
      setBusy({});
      setSelection(null);
      setBattleId(null);
      setVoteBusy(false);
    }
    previousPhase.current = currentPhase;
  }, [roomState.view?.phase]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if (initialRoom) {
        let savedName = "";
        let savedAvatar: string | null = null;
        try {
          savedName = localStorage.getItem(`siplash:name:${initialRoom}`) ?? "";
          savedAvatar = localStorage.getItem(`siplash:avatar:${initialRoom}`);
        } catch {}
        setAvatarId(isDrinkAvatarId(savedAvatar) ? savedAvatar : DEFAULT_DRINK_AVATAR);
        if (savedName) {
          setName(savedName);
          setRoomId(initialRoom);
        }
      }
      setProfileReady(true);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [initialRoom]);

  if (!rawRoom) {
    return <InviteEntry />;
  }
  if (!initialRoom) {
    return <InviteEntry message="That invite link looks broken." />;
  }
  if (!profileReady) {
    return <main className="loading-screen" role="status"><div className="brand">SIPLASH</div><p>Checking your seat...</p></main>;
  }

  const join = (event: React.FormEvent) => {
    event.preventDefault();
    const normalized = name.trim();
    const length = [...normalized].length;
    if (length < NAME_MIN_CHARS || length > NAME_MAX_CHARS) {
      setNameError("Name must contain 2–20 characters.");
      return;
    }
    setNameError("");
    setName(normalized);
    try {
      localStorage.setItem(`siplash:name:${initialRoom}`, normalized);
      localStorage.setItem(`siplash:avatar:${initialRoom}`, avatarId);
    } catch {}
    setRoomId(initialRoom);
  };

  if (!roomId || isNameRejection) {
    return (
      <main className="player-shell name-screen">
        <div className="brand">SIPLASH</div>
        <section className="name-card">
          <p className="eyebrow">You&apos;re joining a Siplash game</p>
          <h1>What&apos;s your name?</h1>
          <fieldset className="avatar-picker">
            <legend>Pick your drink character</legend>
            <div className="avatar-grid" role="radiogroup" aria-label="Drink character">
              {DRINK_AVATARS.map(avatar => (
                <button
                  type="button"
                  key={avatar.id}
                  role="radio"
                  aria-checked={avatarId === avatar.id}
                  aria-label={`${avatar.name}, ${avatar.drink}`}
                  className={`avatar-option ${avatarId === avatar.id ? "selected" : ""}`}
                  onClick={() => setAvatarId(avatar.id)}
                >
                  <DrinkCharacter avatarId={avatar.id} size={76} />
                  <strong>{avatar.name}</strong>
                  <small>{avatar.drink}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <form onSubmit={join}>
            <label htmlFor="name">Display name</label>
            <input id="name" autoFocus maxLength={NAME_MAX_CHARS} value={name} onChange={event => { setName(event.target.value); setNameError(""); if (isNameRejection) setRoomId(null); }} placeholder="e.g. Dana" />
            <p className="counter">{[...name.trim()].length} / {NAME_MAX_CHARS}</p>
            {(nameError || (isNameRejection ? roomState.rejection?.message : "")) && <p className="inline-error" role="alert">{nameError || roomState.rejection?.message}</p>}
            <button className="button primary" type="submit" disabled={[...name.trim()].length < NAME_MIN_CHARS || [...name.trim()].length > NAME_MAX_CHARS || (isNameRejection && !!roomId)}>Join game</button>
          </form>
          <small>No account needed. Refresh and keep your seat.</small>
        </section>
        <p className="safety-note">18+ · please drink responsibly · Take a shot, a sip, or skip.</p>
      </main>
    );
  }

  if (roomState.connectionStatus === "rejected" && roomState.rejection && !isNameRejection &&
      roomState.rejection.code !== "name_taken" && roomState.rejection.code !== "name_invalid") {
    const rejectionCopy: Record<string, string> = {
      in_progress: "This game already started. Ask the host to start a new one.",
      room_full: "This room is full.",
      host_cannot_play: "Use the host screen's player controls to play from this browser.",
    };
    return <main className="player-shell missing-invite"><div className="brand">SIPLASH</div><h1>{roomState.rejection.code === "in_progress" ? "The game already started." : "Couldn't join."}</h1><p>{rejectionCopy[roomState.rejection.code] ?? roomState.rejection.message}</p><button className="button primary" onClick={() => { setRoomId(null); setName(""); }}>Try again</button></main>;
  }
  if (roomState.connectionStatus === "host_lost") {
    return <main className="player-shell missing-invite"><div className="brand">SIPLASH</div><h1>The host&apos;s screen left.</h1><p>This room is over. Ask for a fresh invite to start a new room.</p></main>;
  }
  if (!roomState.view) {
    const findingHost = roomState.connectionStatus === "connecting" || roomState.connectionStatus === "waiting";
    return (
      <main className="player-shell missing-invite">
        <div className="brand">SIPLASH</div>
        <h1>{roomState.connectionStatus === "connection_error" ? "Can’t find the host." : findingHost ? "Trying to find the host..." : "Connected. Waiting for the host to let you in."}</h1>
        <p>{roomState.connectionStatus === "connection_error" ? "We can't connect to the host's screen. Try everyone on the same Wi-Fi, then refresh." : "Keep this page open while we find the host."}</p>
        {roomState.connectionStatus === "connection_error" && (
          <button className="button primary" onClick={() => void roomState.resync()}>Try again</button>
        )}
      </main>
    );
  }

  const view = roomState.view;

  if (view.phase === "lobby") {
    return (
      <main className="player-shell lobby-player">
        <header><div className="brand">SIPLASH</div><p>You&apos;re in, <b>{view.you.name}</b>.</p></header>
        <section className="phone-card">
          <p className="eyebrow">Waiting for the host</p>
          <h1>The table is filling up.</h1>
          <div className="phone-roster">{view.players.map(player => <div key={player.id}><DrinkCharacter avatarId={player.avatarId} size={48} /><span style={{ background: PLAYER_COLORS[player.color] }} /><b>{player.name}</b>{!player.connected && <small>offline</small>}</div>)}</div>
        </section>
        <p className="safety-note">Keep this tab open. The host&apos;s screen runs the game.</p>
      </main>
    );
  }

  if (view.phase === "answering" && view.answering) {
    return (
      <main className="player-shell game-player">
        <header className="phone-header"><span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span><PlayerTimer endsAt={view.phaseEndsAt} offset={roomState.clockOffset} /></header>
        <h1 className="phone-phase">Write your endings.</h1>
        <section className="prompt-list">
          {view.answering.prompts.map(prompt => {
            const text = drafts[prompt.promptId] ?? "";
            const submitted = prompt.submitted;
            const parts = prompt.text.split("{blank}");
            return (
              <article className={`prompt-card ${submitted ? "locked" : ""}`} key={prompt.promptId}>
                <div className="prompt-copy">{parts[0]}<span>{submitted ? prompt.answerText : "________"}</span>{parts[1]}</div>
                {submitted ? <div className="locked-label">✓ Locked in</div> : (
                  <>
                    <label htmlFor={prompt.promptId}>Your ending</label>
                    <textarea id={prompt.promptId} rows={3} maxLength={ANSWER_MAX_CHARS} value={text} onChange={event => setDrafts(current => ({ ...current, [prompt.promptId]: event.target.value }))} placeholder="Make it funny..." />
                    <div className="answer-actions"><small>{[...text].length} / {ANSWER_MAX_CHARS}</small><button className="button primary" disabled={!text.trim() || busy[prompt.promptId]} onClick={async () => { setBusy(current => ({ ...current, [prompt.promptId]: true })); await roomState.submitAnswer(prompt.promptId, text); setBusy(current => ({ ...current, [prompt.promptId]: false })); }}>{busy[prompt.promptId] ? "Sending..." : "Send it"}</button></div>
                  </>
                )}
              </article>
            );
          })}
        </section>
        {view.answering.prompts.every(prompt => prompt.submitted) && <p className="waiting-banner">Both answers are in. Waiting for the room.</p>}
        {roomState.localError && <p className="inline-error" role="alert">{roomState.localError}</p>}
      </main>
    );
  }

  if (view.phase === "battle_vote" && view.battleVote) {
    const battle = view.battleVote;
    const lockedVote = battle.yourVote;
    const activeSelection = battleId === battle.battleId ? selection : null;
    const parts = battle.promptText.split("{blank}");
    return (
      <main className="player-shell game-player vote-player mobile-arena">
        <header className="phone-header mobile-arena-header">
          <span className="mobile-phase-tag">
            <span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span>
            <b>Battle {battle.index} of {battle.count}</b>
          </span>
          <PlayerTimer endsAt={view.phaseEndsAt} offset={roomState.clockOffset} />
        </header>
        <h1 className="phone-phase mobile-battle-title">Pick the funnier one.</h1>
        <section className="mobile-prompt-board" aria-label="The prompt">
          <span>Finish this</span>
          <div className="prompt-copy phone-prompt mobile-prompt-copy">{parts[0]}<i aria-label="blank">________</i>{parts[1]}</div>
        </section>
        <p className="mobile-choice-hint">Choose one answer</p>
        {battle.canVote ? (
          <>
            <section className="vote-options mobile-battle-options" aria-label="Answer choices">
              {battle.options.map(option => (
                <button
                  key={option.side}
                  type="button"
                  aria-pressed={activeSelection === option.side}
                  aria-label={`Choose answer ${option.side}: ${option.text}`}
                  className={`vote-card mobile-answer-card mobile-answer-${option.side.toLowerCase()} ${activeSelection === option.side ? "selected" : ""}`}
                  disabled={voteBusy}
                  onClick={() => { setBattleId(battle.battleId); setSelection(option.side); }}
                >
                  <span className="mobile-answer-label"><b>{option.side}</b><strong>Answer {option.side}</strong></span>
                  <span className="mobile-answer-text">{option.text}</span>
                  <span className="mobile-answer-select">{activeSelection === option.side ? "Selected" : "Tap to choose"}</span>
                </button>
              ))}
            </section>
            <div className="sticky-action mobile-vote-action">
              <button className="button primary" disabled={!activeSelection || voteBusy} onClick={async () => { if (!activeSelection) return; setBattleId(battle.battleId); setVoteBusy(true); await roomState.vote(battle.battleId, activeSelection); setVoteBusy(false); }}>
                {voteBusy ? "Locking..." : activeSelection ? `Lock in answer ${activeSelection}` : "Choose an answer"}
              </button>
            </div>
          </>
        ) : lockedVote ? (
          <div className="waiting-banner mobile-vote-locked" role="status">Vote locked in: Answer {lockedVote}. Waiting for the room.</div>
        ) : (
          <div className="waiting-banner mobile-vote-locked" role="status">You&apos;re in this battle. Sit tight — no self-votes.</div>
        )}
        <p className="vote-count mobile-vote-count">{battle.votesCast} of {battle.eligibleVoters} votes in</p>
        {roomState.localError && <p className="inline-error" role="alert">{roomState.localError}</p>}
      </main>
    );
  }

  if (view.phase === "battle_reveal" && view.battleReveal) {
    const reveal = view.battleReveal;
    const parts = reveal.promptText.split("{blank}");
    return (
      <main className="player-shell game-player reveal-player mobile-arena">
        <header className="phone-header mobile-arena-header">
          <span className="mobile-phase-tag">
            <span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span>
            <b>Battle {reveal.index} of {reveal.count}</b>
          </span>
          <PlayerTimer endsAt={view.phaseEndsAt} offset={roomState.clockOffset} />
        </header>
        <h1 className="phone-phase mobile-battle-title">{reveal.winner === "tie" ? "Dead even." : "The room has spoken."}</h1>
        <section className="mobile-prompt-board" aria-label="The prompt">
          <span>Finish this</span>
          <div className="prompt-copy phone-prompt mobile-prompt-copy">{parts[0]}<i aria-label="blank">________</i>{parts[1]}</div>
        </section>
        <section className="reveal-options mobile-battle-options" aria-label="Battle results">
          {reveal.options.map(option => (
            <article key={option.side} className={`mobile-result-card mobile-answer-${option.side.toLowerCase()} ${option.isYours ? "mine" : ""} ${option.isWinner ? "is-winner" : ""}`}>
              <span className="mobile-answer-label"><b>{option.side}</b><strong>Answer {option.side}</strong></span>
              <p>{option.text}</p>
              <strong className="mobile-result-author">{option.authorName}</strong>
              <span className="mobile-result-points">{option.votes} votes · {option.votePoints} pts {option.winBonus ? "· +200" : reveal.winner === "tie" ? "· TIE" : ""}</span>
            </article>
          ))}
        </section>
        <div className="waiting-banner mobile-vote-locked">Your outcome: {reveal.yourOutcome.replace("_", " ")}</div>
      </main>
    );
  }

  if (view.phase === "round_results" && view.roundResults) {
    const result = view.roundResults;
    const me = result.players.find(player => player.id === view.selfId);
    return (
      <main className="player-shell game-player results-stage">
        <header className="phone-header"><span>Round {result.round} · {["", "Warm-Up", "Spicy", "No Filter"][result.round]}</span></header>
        <h1 className="phone-phase">Round {result.round} results</h1>
        <div className={`shot-card phone-shot ${result.youOnShotList ? "you-shot" : "safe-shot"}`}>
          <h2>{result.allTied ? "Nobody's on the Shot List" : result.youOnShotList ? "You're on the Shot List" : "You're safe"}</h2>
          {!result.youOnShotList && <p className="personal-score">{me?.roundPoints ?? 0} round points · {me?.roundVotes ?? 0} votes</p>}
          {result.allTied
            ? <p>Everyone tied. Nobody drinks.</p>
            : <>
                <ul>{result.shotList.map(id => <li key={id}>{result.players.find(player => player.id === id)?.name}</li>)}</ul>
              </>}
        </div>
        <p className="safety-note">Take a shot, a sip, or skip. Your call.</p>
        <section className="phone-scoreboard">{result.players.map((player, index) => <div key={player.id}><b>{index + 1}</b><DrinkCharacter avatarId={player.avatarId} size={38} /><span style={{ background: PLAYER_COLORS[player.color] }} /><strong>{player.name}</strong><span>{player.score} total · {player.roundPoints} round</span><small>{player.roundVotes} votes</small></div>)}</section>
        <p className="waiting-banner">{result.round < 3 ? `Waiting for the host to start round ${result.round + 1}.` : "Waiting for final results."}</p>
      </main>
    );
  }

  if (view.phase === "game_over" && view.gameOver) {
    const game = view.gameOver;
    const champion = game.standings.find(player => player.id === game.championId);
    return (
      <main className="player-shell game-player gameover-player">
        <h1 className="phone-phase">{game.isChampion ? "You're the Splash Champion!" : "Game over."}</h1>
        <div className="phone-champion">{champion?.name}<strong>{champion?.score} pts</strong></div>
        <p>You placed #{game.youPlace} of {game.standings.length}.{!game.isChampion && ` The Splash Champion is ${champion?.name}.`}</p>
        {game.deadLastId === view.selfId && <p className="dead-last-label">Dead Last. No extra shot — the Shot List is done.</p>}
        <section className="phone-scoreboard">{game.standings.map((player, index) => <div key={player.id}><b>{index + 1}</b><DrinkCharacter avatarId={player.avatarId} size={38} /><span style={{ background: PLAYER_COLORS[player.color] }} /><strong>{player.name}</strong><span>{player.score} pts</span>{player.id === game.deadLastId && <small>Dead Last · no extra shot</small>}</div>)}</section>
        <p>Play again from the host screen if you want another round.</p>
        <p className="safety-note">Shot, sip, or skip. Thanks for playing.</p>
      </main>
    );
  }

  return null;
}
