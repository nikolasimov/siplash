"use client";

import { QRCodeSVG } from "qrcode.react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useHostSession } from "@/src/lib/host/useHostSession";
import { MAX_PLAYERS, NAME_MAX_CHARS, NAME_MIN_CHARS, PLAYER_COLORS } from "@/src/lib/engine/constants";
import type { PublicPlayer } from "@/src/lib/engine/types";
import { DrinkCharacter } from "@/components/player/DrinkCharacter";
import { HostPlayerControls } from "./HostPlayerControls";

function Timer({ endsAt }: { endsAt: number | null }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, []);
  const remaining = endsAt && now !== null ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : null;
  const label = remaining === null ? endsAt ? "Timer starting" : "No timer" : `${remaining} seconds remaining`;
  return <strong className="timer" aria-label={label}>{remaining === null ? "—" : `0:${String(remaining).padStart(2, "0")}`}</strong>;
}

function Roster({ players }: { players: PublicPlayer[] }) {
  return (
    <div className="roster">
      {players.map(player => (
        <div className="player-pill" key={player.id}>
          <DrinkCharacter avatarId={player.avatarId} size={38} />
          <span style={{ background: PLAYER_COLORS[player.color] }} />
          <b>{player.name}</b>
          {!player.connected && <small>offline</small>}
        </div>
      ))}
    </div>
  );
}

function Dialog({ title, body, cancel, confirm, onCancel, onConfirm }: {
  title: string; body: ReactNode; cancel: string; confirm?: string;
  onCancel: () => void; onConfirm?: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCancelRef = useRef(onCancel);

  useEffect(() => {
    onCancelRef.current = onCancel;
  }, [onCancel]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const getFocusable = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ));
    (getFocusable()[0] ?? dialog).focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onCancelRef.current();
      } else if (event.key === "Tab") {
        const focusable = getFocusable();
        if (!focusable.length) {
          event.preventDefault();
          dialog.focus();
          return;
        }
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      previouslyFocused?.focus();
    };
  }, []);

  return (
    <div className="dialog-backdrop" role="presentation">
      <div className="dialog" ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="dialog-title">
        <h2 id="dialog-title">{title}</h2>
        <div className="dialog-body">{body}</div>
        <div className="dialog-actions">
          <button className="button secondary" onClick={onCancel}>{cancel}</button>
          {confirm && onConfirm && <button className="button destructive" onClick={onConfirm}>{confirm}</button>}
        </div>
      </div>
    </div>
  );
}

export function HostStage() {
  const host = useHostSession();
  const router = useRouter();
  const [dialog, setDialog] = useState<"finish" | "end" | "how" | null>(null);
  const [finishRound, setFinishRound] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [playerName, setPlayerName] = useState("Host");
  const [playerJoinError, setPlayerJoinError] = useState("");

  if (host.locked) {
    return (
      <main className="loading-screen">
        <h1>This game is already open in another tab.</h1>
        <p>Close the other host tab, or retry if you already closed it.</p>
        <button className="button primary" onClick={() => location.reload()}>Try again</button>
      </main>
    );
  }
  if (host.error) {
    return (
      <main className="loading-screen">
        <h1>Can&apos;t start the party network.</h1>
        <p>Check your connection, then try again.</p>
        <button className="button primary" onClick={() => location.reload()}>Retry</button>
      </main>
    );
  }
  if (!host.ready || !host.hostView) {
    return <main className="loading-screen" role="status"><div className="brand">SIPLASH</div><p>Waiting for the party network...</p><button className="button primary" onClick={() => location.reload()}>Retry</button></main>;
  }

  const view = host.hostView;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const invite = origin ? `${origin}/join?room=${encodeURIComponent(view.roomId)}` : "";
  const localhostInvite = typeof window !== "undefined" && (
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "[::1]"
  );
  const copyInvite = async () => {
    await navigator.clipboard?.writeText(invite);
    setCopied(true);
  };
  const joinAsPlayer = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = playerName.trim();
    const nameLength = [...name].length;
    if (nameLength < NAME_MIN_CHARS || nameLength > NAME_MAX_CHARS) {
      setPlayerJoinError("Name must contain 2–20 characters.");
      return;
    }
    if (view.players.length >= MAX_PLAYERS) {
      setPlayerJoinError("This room is full.");
      return;
    }
    if (view.players.some(player => player.name.toLowerCase() === name.toLowerCase())) {
      setPlayerJoinError("That name is already taken.");
      return;
    }
    if (!host.joinAsPlayer(name)) {
      setPlayerJoinError("Could not join as a player. Try again.");
      return;
    }
    setPlayerJoinError("");
  };

  if (view.phase === "lobby") {
    const connected = view.lobby?.connectedCount ?? 0;
    return (
      <main className="host-stage lobby-stage">
        <section className="lobby-main">
          <div className="brand huge">SIPLASH</div>
          <p className="tagline">Finish the sentence. Face the consequences.</p>
          <div className="players-block">
            <h2>Players in the room</h2>
            <p>{connected} of 8 players · {connected < 3 ? `need ${3 - connected} more` : "ready"}</p>
            <Roster players={view.players} />
            <button className="how-link" onClick={() => setDialog("how")}>How it works</button>
          </div>
          {host.hostPlayerView && (
            <HostPlayerControls
              view={host.hostPlayerView}
              submitAnswer={host.submitPlayerAnswer}
              vote={host.voteAsPlayer}
            />
          )}
        </section>
        <aside className="qr-panel">
          <h2>Scan to join</h2>
          <div className="qr"><QRCodeSVG value={invite} size={220} bgColor="#FFFFFF" fgColor="#0B0B0F" level="M" /></div>
          <input readOnly value={invite} aria-label="Invite link" onFocus={event => event.target.select()} />
          <button className="button acid" onClick={copyInvite}>{copied ? "Copied!" : "Copy link"}</button>
          {host.hostPlayerView ? (
            <p className="reminder">You&apos;re playing as {host.hostPlayerView.you.name}. Keep this tab open to host.</p>
          ) : (
            <form className="host-join-form" onSubmit={joinAsPlayer}>
              <label htmlFor="host-player-name">Want to play too? Choose your name</label>
              <input
                id="host-player-name"
                maxLength={NAME_MAX_CHARS}
                value={playerName}
                onChange={event => { setPlayerName(event.target.value); setPlayerJoinError(""); }}
              />
              {playerJoinError && <p className="inline-error" role="alert">{playerJoinError}</p>}
              <button className="button primary" type="submit">Join as a player</button>
            </form>
          )}
          {localhostInvite && <p className="local-invite-warning">This local QR only opens on this computer. For phone play, deploy and use the HTTPS invite; LAN HTTP is not reliable for WebRTC.</p>}
        </aside>
        <footer className="host-footer">
          <button className="button primary" disabled={!view.lobby?.canStart} onClick={host.startGame}>
            Start game
          </button>
          <small>{connected < 3 ? "Wait for at least 3 players." : connected >= 8 ? "Maximum 8 players." : "Host: keep this tab open."}</small>
          <button className="button quiet" onClick={() => setDialog("end")}>End room</button>
        </footer>
        {dialog === "end" && <Dialog title="End this room?" body="The game and all connected players will leave." cancel="Keep room" confirm="End room" onCancel={() => setDialog(null)} onConfirm={() => { setDialog(null); void host.endRoom(); router.push("/"); }} />}
        {dialog === "how" && <Dialog title="How it works" body={<><ol className="how-steps"><li><b>Warm-Up:</b> write two funny endings for the prompts.</li><li><b>Spicy:</b> vote on the room&apos;s answers and earn points.</li><li><b>No Filter:</b> one last round, then see the final standings.</li></ol><p>After each round, the players with the fewest votes land on the Shot List. Take a shot, a sip, or skip. Your call.</p></>} cancel="Got it" onCancel={() => setDialog(null)} />}
      </main>
    );
  }

  if (view.phase === "answering") {
    const answersReceived = view.answering?.answersReceived ?? 0;
    const answersTotal = view.answering?.answersTotal ?? 0;
    const progress = answersTotal ? Math.min(100, Math.round(answersReceived / answersTotal * 100)) : 0;
    return (
      <main className="host-stage phase-stage">
        <header className="phase-header"><span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span><Timer endsAt={view.phaseEndsAt} /></header>
        <section className="stage-center">
          <p className="eyebrow">The room is writing</p>
          <h1>Answers are coming in...</h1>
          <div className="answer-meter"><b>{answersReceived} of {answersTotal}</b> answers in</div>
          <div className="answer-progress" role="progressbar" aria-label="Answers received" aria-valuemin={0} aria-valuemax={answersTotal} aria-valuenow={answersReceived}>
            <span style={{ width: `${progress}%` }} />
          </div>
          <p className="answer-note">Write two endings for every prompt.</p>
          {host.hostPlayerView && (
            <HostPlayerControls
              view={host.hostPlayerView}
              submitAnswer={host.submitPlayerAnswer}
              vote={host.voteAsPlayer}
            />
          )}
        </section>
        <button className="button secondary" onClick={() => { setFinishRound(view.round); setDialog("finish"); }}>Finish answering now</button>
        {dialog === "finish" && finishRound === view.round && <Dialog title="Finish answering now?" body="Anyone who hasn't submitted will get a no-answer forfeit. This can't be undone." cancel="Keep waiting" confirm="Finish answers" onCancel={() => setDialog(null)} onConfirm={() => { setDialog(null); host.finishAnsweringNow(); }} />}
      </main>
    );
  }

  if (view.phase === "battle_vote" && view.battleVote) {
    const b = view.battleVote;
    return (
      <main className="host-stage phase-stage battle-stage">
        <header className="phase-header battle-phase-header">
          <div className="battle-phase-label">
            <span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span>
            <strong>Battle {b.index} of {b.count}</strong>
          </div>
          <Timer endsAt={view.phaseEndsAt} />
        </header>
        <h1 className="battle-stage-heading">Which one gets the laugh?</h1>
        <section className="battle-prompt-board">
          <span className="battle-prompt-kicker">Finish the sentence</span>
          <Prompt prompt={b.promptText} />
        </section>
        <section className="battle-versus-layout" aria-label="Choose the funnier answer">
          {b.options.map(option => (
            <article className={`answer-card battle-answer battle-answer-${option.side.toLowerCase()}`} key={option.side}>
              <span className="battle-answer-tag">Answer {option.side}</span>
              <p>{option.text}</p>
            </article>
          ))}
          <div className="versus-burst" aria-hidden="true"><span>VS</span></div>
        </section>
        <footer className="battle-vote-footer">
          <div className="battle-vote-copy">
            <strong>{b.votesCast} of {b.eligibleVoters} votes in</strong>
            <span>Players are casting their votes</span>
          </div>
          <div
            className="battle-vote-meter"
            role="progressbar"
            aria-label="Votes received"
            aria-valuemin={0}
            aria-valuemax={b.eligibleVoters}
            aria-valuenow={b.votesCast}
          >
            <span style={{ width: `${b.eligibleVoters ? b.votesCast / b.eligibleVoters * 100 : 0}%` }} />
          </div>
        </footer>
        {host.hostPlayerView && (
          <HostPlayerControls
            view={host.hostPlayerView}
            submitAnswer={host.submitPlayerAnswer}
            vote={host.voteAsPlayer}
          />
        )}
      </main>
    );
  }

  if (view.phase === "battle_reveal" && view.battleReveal) {
    const b = view.battleReveal;
    return (
      <main className="host-stage phase-stage battle-stage reveal-stage">
        <header className="phase-header battle-phase-header">
          <div className="battle-phase-label">
            <span>Round {view.round} · {["", "Warm-Up", "Spicy", "No Filter"][view.round]}</span>
            <strong>Battle {b.index} of {b.count}</strong>
          </div>
          <Timer endsAt={view.phaseEndsAt} />
        </header>
        <h1 className="battle-stage-heading">{b.winner === "tie" ? "Dead even." : "The room has spoken."}</h1>
        <section className="battle-prompt-board">
          <span className="battle-prompt-kicker">{b.winner === "tie" ? "The room couldn't decide" : "The room has spoken"}</span>
          <Prompt prompt={b.promptText} />
        </section>
        <section className="battle-versus-layout" aria-label="Battle results">
          {b.options.map(option => (
            <article
              className={`answer-card battle-answer battle-answer-${option.side.toLowerCase()} ${b.winner === option.side ? "battle-answer-winner" : ""}`}
              key={option.side}
            >
              <span className="battle-answer-tag">Answer {option.side}</span>
              <p>{option.text}</p>
              <strong className="battle-author">{option.authorName}</strong>
              <div className="point-chips">
                <span>{option.votes} votes · {option.votePoints} pts</span>
                {b.winner === option.side && <span className="winner">+200</span>}
                {b.winner === "tie" && <span>Tie</span>}
              </div>
            </article>
          ))}
          <div className="versus-burst" aria-hidden="true"><span>{b.winner === "tie" ? "TIE" : "VS"}</span></div>
        </section>
        <button className="button acid reveal-next" onClick={host.skipReveal}>
          {b.index < b.count ? "Next battle" : "Round results"}
        </button>
        {host.hostPlayerView && (
          <HostPlayerControls
            view={host.hostPlayerView}
            submitAnswer={host.submitPlayerAnswer}
            vote={host.voteAsPlayer}
          />
        )}
      </main>
    );
  }

  if (view.phase === "round_results" && view.roundResults) {
    const r = view.roundResults;
    const shotList = new Set(r.shotList);
    const safePlayers = r.allTied ? r.players : r.players.filter(player => !shotList.has(player.id));
    return (
      <main className="host-stage phase-stage results-stage">
        <header className="phase-header"><span>Round {r.round} of 3 · {["", "Warm-Up", "Spicy", "No Filter"][r.round]}</span></header>
        <h1>Round results.</h1>
        <div className="results-layout">
          <Scoreboard players={r.players} round />
          <section className="shot-card">
            <h2>The Shot List</h2>
            {r.allTied ? <p>A unanimous lack of comedy. Nobody drinks.</p> : r.shotList.map(id => <b key={id}>{r.players.find(p => p.id === id)?.name}</b>)}
            {!r.allTied && <p className="safety">Take a shot, a sip, or skip. Your call.</p>}
          </section>
        </div>
        <p className="safe-line"><b>Safe:</b> {safePlayers.length ? safePlayers.map(player => player.name).join(", ") : "No one this round."}</p>
        <button className="button primary" onClick={host.advanceRound}>{r.nextLabel}</button>
        {host.hostPlayerView && (
          <HostPlayerControls
            view={host.hostPlayerView}
            submitAnswer={host.submitPlayerAnswer}
            vote={host.voteAsPlayer}
          />
        )}
      </main>
    );
  }

  if (view.phase === "game_over" && view.gameOver) {
    const g = view.gameOver;
    const champion = g.standings.find(p => p.id === g.championId);
    const deadLast = g.standings.find(p => p.id === g.deadLastId);
    return (
      <main className="host-stage phase-stage gameover-stage">
        <h1>Splash Champion</h1>
        <div className="champion"><span className="champion-name"><i className="champion-color" style={{ background: champion ? PLAYER_COLORS[champion.color] : "transparent" }} />{champion?.name}</span><strong>{champion?.score} pts</strong></div>
        <p>Dead Last: {deadLast?.name}. No extra shot — the Shot List is done.</p>
        <Scoreboard players={g.standings} />
        <div className="game-actions"><button className="button primary" onClick={host.playAgain}>Play again</button><button className="button quiet" onClick={() => setDialog("end")}>End room</button></div>
        <p className="safety-note">Shot, sip, or skip. Thanks for playing.</p>
        {host.hostPlayerView && (
          <HostPlayerControls
            view={host.hostPlayerView}
            submitAnswer={host.submitPlayerAnswer}
            vote={host.voteAsPlayer}
          />
        )}
        {dialog === "end" && <Dialog title="End this room?" body="Leave the room and return home." cancel="Keep playing" confirm="End room" onCancel={() => setDialog(null)} onConfirm={() => { void host.endRoom(); router.push("/"); }} />}
      </main>
    );
  }

  return null;
}

function Prompt({ prompt }: { prompt: string }) {
  const parts = prompt.split("{blank}");
  return <div className="prompt">{parts[0]}<span>________</span>{parts[1]}</div>;
}

function Scoreboard({ players, round = false }: { players: PublicPlayer[]; round?: boolean }) {
  return (
    <section className="scoreboard">
      {players.map((player, index) => (
        <div key={player.id}>
          <b>{index + 1}</b><DrinkCharacter avatarId={player.avatarId} size={36} /><span style={{ background: PLAYER_COLORS[player.color] }} /><strong>{player.name}</strong>
          <span>{round ? `${player.score} total · ${player.roundPoints} round pts` : `${player.score} pts`}</span>
          <small>{round ? `${player.roundVotes} votes` : `${player.totalVotes} votes · ${player.battleWins} wins`}</small>
        </div>
      ))}
    </section>
  );
}
